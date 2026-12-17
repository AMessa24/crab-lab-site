// Crab Lab server code. Runs on Cloudflare for any /api/* request.
//
//   GET  /api/health    quick check that the server is running
//   GET  /api/menu      the online menu, read live from your Square catalogue
//   GET  /api/slots     collection times customers can choose, from your Square opening hours
//   POST /api/checkout  turns the customer's bag into a Square checkout link
//   POST /api/contact   contact, careers (with CV) and press forms, emailed to you via Resend
//
// Settings (Cloudflare dashboard > crab-lab-site > Settings > Variables and Secrets):
//   SQUARE_ACCESS_TOKEN  (Secret)  your Square access token. Never put this in the code.
//   SQUARE_LOCATION_ID   (Text)    set in wrangler.jsonc
//   SQUARE_ENV           (Text)    "production" or "sandbox", set in wrangler.jsonc
//   RESEND_API_KEY       (Secret)  from resend.com, lets the forms send email
//   CONTACT_TO           (Text)    where form messages go, set in wrangler.jsonc
//   MAIL_FROM            (Text)    the "from" address, on your verified Resend domain

const SQUARE_VERSION = "2025-01-23";

// The menu shown on the site is whatever sits inside this Square menu.
const ONLINE_MENU_NAME = "Online Menu";
// Sections inside it that should never show on the website.
const HIDDEN_SECTIONS = ["Items"];
// Items from hidden sections the website still sells as add-ons (matched by name in Square).
const SERVICE_ITEMS = ["deveining"];
// Items still in Square but no longer offered: hidden from the website and can't be ordered.
const OFF_MENU_ITEMS = ["prawns and co"];

const MENU_CACHE_SECONDS = 300; // menu changes in Square show on the site within 5 minutes
// Collection times
const PREP_MINUTES = 35;        // how long an order takes to cook
const SLOT_MINUTES = 15;        // collection times every 15 minutes
const LAST_SLOT_BEFORE_CLOSE = 15; // last collection 15 minutes before closing
const DAYS_AHEAD = 3;          // how many open days customers can order ahead for
const MAX_QTY = 20;
const MAX_ADDON_QTY = 10;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    try {
      if (url.pathname === "/api/health") {
        return json({ ok: true, site: "Crab Lab" });
      }
      if (url.pathname === "/api/menu" && request.method === "GET") {
        return await handleMenu(request, env, ctx);
      }
      if (url.pathname === "/api/slots" && request.method === "GET") {
        return json(await collectionSlots(env), 200, { "Cache-Control": "no-store" });
      }
      if (url.pathname === "/api/checkout" && request.method === "POST") {
        return await handleCheckout(request, env, url);
      }
      if (url.pathname === "/api/contact" && request.method === "POST") {
        return await handleContact(request, env);
      }
      if (url.pathname.startsWith("/api/")) {
        return json({ error: "Not found" }, 404);
      }
      if ((url.pathname === "/menu" || url.pathname === "/menu.html") && request.method === "GET") {
        if (url.pathname === "/menu.html") return Response.redirect(new URL("/menu", url).toString(), 301);
        return await menuPage(request, env, ctx);
      }
    } catch (err) {
      console.error(err);
      if (err instanceof UserError) return json({ error: err.message }, 400);
      return json({ error: "Something went wrong. Please try again or call us." }, 500);
    }

    return env.ASSETS.fetch(request);
  },
};

class UserError extends Error {}

/* ---------------- Menu ---------------- */

// The Menu page, with today's menu already written into the HTML so Google can read it
// (the page's script then redraws it as normal), plus menu data for search engines.
async function menuPage(request, env, ctx) {
  const page = await env.ASSETS.fetch(new Request(new URL("/menu", request.url), request));
  if (!page.ok) return page;
  let menu;
  try {
    menu = await (await handleMenu(request, env, ctx)).clone().json();
  } catch (err) {
    console.error(err);
    return page;
  }
  const money = (p) => `£${(p / 100).toFixed(p % 100 ? 2 : 0)}`;
  const price = (i) => i.variations.map((v) => `${v.name ? v.name + " " : ""}${money(v.price)}`).join(" / ");
  const html = menu.sections
    .map((sec) => `<div><h2>${escHtml(sec.name)}</h2><ul class="catch-list">${sec.items
      .map((i) => `<li><span>${escHtml(i.name)}${i.description ? `<small>${escHtml(i.description)}</small>` : ""}</span><span class="price">${price(i)}</span></li>`)
      .join("")}</ul></div>`)
    .join("");
  const ld = {
    "@context": "https://schema.org",
    "@type": "Menu",
    name: "Crab Lab menu",
    url: "https://crablabldn.com/menu",
    inLanguage: "en-GB",
    hasMenuSection: menu.sections.map((sec) => ({
      "@type": "MenuSection",
      name: sec.name,
      hasMenuItem: sec.items.map((i) => ({
        "@type": "MenuItem",
        name: i.name,
        ...(i.description ? { description: i.description } : {}),
        offers: { "@type": "Offer", price: (i.variations[0].price / 100).toFixed(2), priceCurrency: "GBP" },
      })),
    })),
  };
  const ldText = JSON.stringify(ld).replace(/</g, "\\u003c");
  const res = new HTMLRewriter()
    .on("#catch", { element(e) { e.setInnerContent(`<div class="catch-more">${html}</div>`, { html: true }); } })
    .on("head", { element(e) { e.append(`<script type="application/ld+json">${ldText}</script>`, { html: true }); } })
    .transform(page);
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "public, max-age=300");
  return out;
}

function escHtml(v) {
  return String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function handleMenu(request, env, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(new URL("/api/menu", request.url).toString());
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const menu = buildMenu(await loadCatalog(env), env);
  const res = json(menu, 200, { "Cache-Control": `public, max-age=${MENU_CACHE_SECONDS}` });
  ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

async function loadCatalog(env) {
  const objects = [];
  let cursor;
  do {
    const q = new URLSearchParams({ types: "ITEM,CATEGORY,MODIFIER_LIST,IMAGE" });
    if (cursor) q.set("cursor", cursor);
    const data = await square(env, `/v2/catalog/list?${q}`);
    objects.push(...(data.objects || []));
    cursor = data.cursor;
  } while (cursor);
  return objects.filter((o) => !o.is_deleted);
}

// Turns Square's catalogue into a clean menu: sections > items > options.
function buildMenu(objects, env) {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const locationId = env.SQUARE_LOCATION_ID;

  const root = objects.find(
    (o) => o.type === "CATEGORY" && o.category_data.name.trim() === ONLINE_MENU_NAME
  );
  if (!root) throw new Error(`Square category "${ONLINE_MENU_NAME}" not found`);

  const sections = objects
    .filter(
      (o) =>
        o.type === "CATEGORY" &&
        o.category_data.parent_category?.id === root.id &&
        !HIDDEN_SECTIONS.includes(o.category_data.name.trim())
    )
    .sort(
      (a, b) =>
        Number(a.category_data.parent_category.ordinal ?? 0) -
        Number(b.category_data.parent_category.ordinal ?? 0)
    );

  const availableHere = (o) =>
    o.present_at_all_locations
      ? !(o.absent_at_location_ids || []).includes(locationId)
      : (o.present_at_location_ids || []).includes(locationId);

  return {
    currency: "GBP",
    sections: sections
      .map((cat) => ({
        id: cat.id,
        name: cat.category_data.name.trim(),
        items: objects
          .filter(
            (o) =>
              o.type === "ITEM" &&
              !o.item_data.is_archived &&
              availableHere(o) &&
              (o.item_data.categories || []).some((c) => c.id === cat.id) &&
              !OFF_MENU_ITEMS.includes(o.item_data.name.trim().toLowerCase())
          )
          .sort((a, b) => sectionOrdinal(a, cat.id) - sectionOrdinal(b, cat.id))
          .map((item) => shapeItem(item, byId, locationId, availableHere))
          .filter((item) => item.variations.length > 0),
      }))
      .filter((s) => s.items.length > 0),
    services: objects
      .filter(
        (o) =>
          o.type === "ITEM" &&
          !o.item_data.is_archived &&
          availableHere(o) &&
          SERVICE_ITEMS.includes(o.item_data.name.trim().toLowerCase())
      )
      .map((item) => shapeItem(item, byId, locationId, availableHere))
      .filter((item) => item.variations.length > 0),
  };
}

function sectionOrdinal(item, catId) {
  const c = (item.item_data.categories || []).find((c) => c.id === catId);
  return Number(c?.ordinal ?? 0);
}

function shapeItem(item, byId, locationId, availableHere) {
  const d = item.item_data;
  const image = (d.image_ids || []).map((id) => byId.get(id)).find(Boolean);

  const variations = (d.variations || [])
    .filter((v) => availableHere(v) && v.item_variation_data.price_money)
    .map((v) => {
      const vd = v.item_variation_data;
      const override = (vd.location_overrides || []).find((x) => x.location_id === locationId);
      return {
        id: v.id,
        name: vd.name && vd.name !== "Regular" ? vd.name : "",
        price: vd.price_money.amount,
        soldOut: Boolean(override?.sold_out),
      };
    })
    .sort((a, b) => a.price - b.price);

  const optionGroups = (d.modifier_list_info || [])
    .filter((info) => info.enabled !== false && byId.has(info.modifier_list_id))
    .map((info) => {
      const list = byId.get(info.modifier_list_id);
      const ld = list.modifier_list_data;
      const single = ld.selection_type === "SINGLE";
      return {
        id: list.id,
        name: ld.name.replace(/\s*Choice(\s*\(.*\))?$/i, "").trim() || ld.name,
        single,
        required: single,
        options: (ld.modifiers || [])
          .filter((m) => !m.is_deleted)
          .map((m) => ({
            id: m.id,
            name: m.modifier_data.name,
            price: m.modifier_data.price_money?.amount || 0,
          })),
      };
    })
    .filter((g) => g.options.length > 0)
    // Pick-one choices (sauce, spice) first, then extras.
    .sort((a, b) => Number(b.single) - Number(a.single));

  return {
    id: item.id,
    name: d.name.trim(),
    description: (d.description_plaintext || d.description || "").trim(),
    image: image?.image_data?.url || null,
    variations,
    optionGroups,
  };
}

/* ---------------- Checkout ---------------- */

async function handleCheckout(request, env, url) {
  let body;
  try {
    body = await request.json();
  } catch {
    throw new UserError("Invalid request.");
  }

  const customer = body.customer || {};
  const name = String(customer.name || "").trim();
  const phone = String(customer.phone || "").trim();
  if (!name || name.length > 60) throw new UserError("Please enter your name.");
  if (!/^[0-9+()\s-]{7,20}$/.test(phone)) throw new UserError("Please enter a valid phone number.");

  if (!Array.isArray(body.items) || body.items.length === 0) throw new UserError("Your bag is empty.");
  if (body.items.length > 30) throw new UserError("That's a big order! Please call us to place it.");

  // Collection time: "asap" (only while open) or one of the offered slots.
  const slots = await collectionSlots(env);
  const wanted = String(body.pickup || "");
  let fulfilmentTime;
  if (wanted === "asap") {
    if (!slots.asap) throw new UserError("We're not taking ASAP orders right now. Please choose a collection time.");
    fulfilmentTime = { schedule_type: "ASAP", prep_time_duration: `PT${PREP_MINUTES}M` };
  } else {
    const slot = slots.slots.find((s) => s.value === wanted);
    if (!slot) throw new UserError("That collection time isn't available any more. Please choose another.");
    // Sent the same way Square Online did: as "ASAP" with the collection time attached,
    // so the order lands in Active and the ticket prints as soon as it's paid.
    fulfilmentTime = {
      schedule_type: "ASAP",
      pickup_at: slot.utc,
      prep_time_duration: `PT${PREP_MINUTES}M`,
      note: `COLLECT ${slot.day.toUpperCase()} ${slot.label}`,
    };
  }

  // Check every item against the live menu, so prices can't be changed in the browser.
  const menu = buildMenu(await loadCatalog(env), env);
  const variationIndex = new Map();
  for (const section of [...menu.sections, { items: menu.services || [] }]) {
    for (const item of section.items) {
      for (const v of item.variations) variationIndex.set(v.id, { item, variation: v });
    }
  }

  const lineItems = body.items.map((line) => {
    const found = variationIndex.get(line.variationId);
    if (!found) throw new UserError("Something in your bag is no longer on the menu. Please refresh.");
    const { item, variation } = found;
    if (variation.soldOut) throw new UserError(`Sorry, ${item.name} is sold out.`);

    const qty = Number(line.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new UserError("Invalid quantity.");

    // Modifiers come as ids ("abc") or { id, quantity } for add-ons like "2 × lobster tail".
    const chosen = new Map();
    for (const m of Array.isArray(line.modifiers) ? line.modifiers : []) {
      const id = String(typeof m === "object" && m ? m.id : m);
      const q = typeof m === "object" && m ? Number(m.quantity ?? 1) : 1;
      if (!Number.isInteger(q) || q < 1 || q > MAX_ADDON_QTY) throw new UserError("Invalid add-on quantity.");
      chosen.set(id, (chosen.get(id) || 0) + q);
    }
    const modifiers = [];
    for (const group of item.optionGroups) {
      const picked = group.options.filter((o) => chosen.has(o.id));
      if (group.required && picked.length !== 1) {
        throw new UserError(`Please choose a ${group.name.toLowerCase()} for ${item.name}.`);
      }
      if (group.single && picked.length > 1) throw new UserError(`Pick one ${group.name.toLowerCase()} for ${item.name}.`);
      for (const o of picked) {
        const q = group.single ? 1 : chosen.get(o.id);
        modifiers.push({ catalog_object_id: o.id, quantity: String(q) });
      }
    }
    if (modifiers.length !== chosen.size) {
      throw new UserError(`Some options aren't available for ${item.name}. Please refresh.`);
    }

    const note = String(line.note || "").trim().slice(0, 200);
    return {
      catalog_object_id: variation.id,
      quantity: String(qty),
      modifiers,
      ...(note ? { note } : {}),
    };
  });

  const data = await square(env, "/v2/online-checkout/payment-links", {
    method: "POST",
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      order: {
        location_id: env.SQUARE_LOCATION_ID,
        line_items: lineItems,
        fulfillments: [
          {
            type: "PICKUP",
            state: "PROPOSED",
            pickup_details: {
              recipient: { display_name: name, phone_number: phone },
              ...fulfilmentTime,
            },
          },
        ],
      },
      checkout_options: {
        redirect_url: `${url.origin}/thanks.html`,
      },
    }),
  });

  return json({ url: data.payment_link.url });
}

// Collection times, worked out from the opening hours saved on your Square location.
async function collectionSlots(env) {
  const { location } = await square(env, `/v2/locations/${env.SQUARE_LOCATION_ID}`);
  const tz = location.timezone || "Europe/London";
  const periods = location.business_hours?.periods || [];
  const now = Date.now();
  const earliest = now + PREP_MINUTES * 60_000;
  const today = londonParts(now, tz);
  const slots = [];
  let asap = false;
  let openDays = 0;

  for (let d = 0; d < 14 && openDays < DAYS_AHEAD; d++) {
    const date = addDays(today.date, d);
    const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }).toUpperCase().slice(0, 3);
    const dayPeriods = periods.filter((p) => p.day_of_week === weekday);
    if (!dayPeriods.length) continue;
    let added = 0;
    for (const p of dayPeriods) {
      const open = toUtc(date, p.start_local_time, tz);
      const close = toUtc(date, p.end_local_time, tz);
      const last = close - LAST_SLOT_BEFORE_CLOSE * 60_000;
      if (d === 0 && now >= open && earliest <= last) asap = true;
      // First slot: opening time + cooking time (or now + cooking time), rounded up to the next 15 minutes
      let t = Math.max(open + PREP_MINUTES * 60_000, earliest);
      t = Math.ceil(t / (SLOT_MINUTES * 60_000)) * SLOT_MINUTES * 60_000;
      for (; t <= last; t += SLOT_MINUTES * 60_000) {
        const local = londonParts(t, tz);
        slots.push({
          value: `${local.date}T${local.time}`,
          utc: new Date(t).toISOString(),
          day: d === 0 ? "Today" : d === 1 ? "Tomorrow" : new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }),
          label: local.label,
        });
        added++;
      }
    }
    if (added) openDays++;
  }
  return { asap, prepMinutes: PREP_MINUTES, slots };
}

function londonParts(ms, tz) {
  const f = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value])
  );
  const h = Number(f.hour);
  const label = `${((h + 11) % 12) + 1}:${f.minute}${h < 12 ? "am" : "pm"}`;
  return { date: `${f.year}-${f.month}-${f.day}`, time: `${f.hour}:${f.minute}`, label };
}

function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// A local date + time in the restaurant's timezone, as a UTC timestamp (handles BST/GMT).
function toUtc(date, time, tz) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const p = londonParts(guess, tz);
  const shown = Date.UTC(...p.date.split("-").map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))), ...p.time.split(":").map(Number));
  return guess - (shown - guess);
}

/* ---------------- Contact forms ---------------- */

const FORMS = {
  general: "General enquiry",
  careers: "Job application",
  press: "Press & collaborations",
};
const CV_TYPES = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};
const MAX_CV_BYTES = 5 * 1024 * 1024;

async function handleContact(request, env) {
  const type = request.headers.get("content-type") || "";
  if (!type.includes("multipart/form-data")) throw new UserError("Invalid request.");
  if (Number(request.headers.get("content-length") || 0) > MAX_CV_BYTES + 200_000) {
    throw new UserError("That file is too big. Please upload a CV under 5 MB.");
  }
  const form = await request.formData();
  const get = (k, max = 200) => String(form.get(k) || "").trim().slice(0, max);

  const kind = get("form", 20);
  if (!FORMS[kind]) throw new UserError("Invalid form.");

  // Spam guards: a hidden field people never fill in, and forms sent impossibly fast.
  if (get("website")) return json({ ok: true });
  const started = Number(get("started", 20));
  if (started && Date.now() - started < 2500) return json({ ok: true });

  const name = get("name", 80);
  const email = get("email", 120);
  const phone = get("phone", 30);
  const message = get("message", 5000);
  if (!name) throw new UserError("Please enter your name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("Please enter a valid email address.");

  const rows = [["Name", name], ["Email", email]];
  if (phone) rows.push(["Phone", phone]);
  let subject = "";
  const attachments = [];

  if (kind === "general") {
    const topic = get("topic", 60) || "General";
    if (!message) throw new UserError("Please write a message.");
    rows.push(["Topic", topic]);
    subject = `${topic}: message from ${name}`;
  }

  if (kind === "careers") {
    const role = get("role", 60);
    const hours = get("hours", 60);
    const rtw = get("right_to_work", 10);
    if (!role) throw new UserError("Please choose the role you're applying for.");
    if (!rtw) throw new UserError("Please tell us if you have the right to work in the UK.");
    rows.push(["Role", role], ["Availability", hours || "Not given"], ["Right to work in the UK", rtw]);
    const cv = form.get("cv");
    if (!cv || typeof cv === "string" || !cv.size) throw new UserError("Please attach your CV.");
    if (cv.size > MAX_CV_BYTES) throw new UserError("That file is too big. Please upload a CV under 5 MB.");
    const ext = CV_TYPES[cv.type] || (/\.(pdf|docx?)$/i.exec(cv.name || "") || [])[1];
    if (!ext) throw new UserError("Please upload your CV as a PDF or Word document.");
    const safeName = `CV - ${name.replace(/[^\w .-]/g, "").trim() || "applicant"}.${String(ext).toLowerCase()}`;
    attachments.push({ filename: safeName, content: toBase64(await cv.arrayBuffer()) });
    subject = `Job application: ${role} – ${name}`;
  }

  if (kind === "press") {
    const what = get("enquiry", 60) || "Collaboration";
    const org = get("organisation", 120);
    const link = get("link", 300);
    if (!message) throw new UserError("Please tell us a bit about your idea.");
    rows.push(["Enquiry", what]);
    if (org) rows.push(["Organisation / handle", org]);
    if (link) rows.push(["Link", link]);
    subject = `${what}: ${org || name}`;
  }

  if (message) rows.push(["Message", message]);

  await sendMail(env, {
    subject,
    fromName: name,
    replyTo: email,
    rows,
    title: FORMS[kind],
    attachments,
  });
  return json({ ok: true });
}

async function sendMail(env, { subject, fromName, replyTo, rows, title, attachments }) {
  if (!env.RESEND_API_KEY) throw new Error("RESEND_API_KEY is not set");
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
    <h2 style="color:#CD1C1C;margin:0 0 12px">${esc(title)}</h2>
    <table cellpadding="6" style="border-collapse:collapse">${rows
      .map(([k, v]) => `<tr><td style="vertical-align:top;color:#666;white-space:nowrap"><b>${esc(k)}</b></td><td style="white-space:pre-wrap">${esc(v)}</td></tr>`)
      .join("")}</table>
    <p style="color:#888;font-size:13px">Sent from the form on your website. Hit reply to answer ${esc(rows[0][1])} directly.</p></div>`;
  const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      // Shows in your inbox as e.g. "Jo Bloggs via Crab Lab"
      from: fromName
        ? `${String(fromName).replace(/["<>\\,;]/g, "").trim().slice(0, 50)} via Crab Lab <${(env.MAIL_FROM.match(/<([^>]+)>/) || [, env.MAIL_FROM])[1]}>`
        : env.MAIL_FROM,
      to: String(env.CONTACT_TO).split(",").map((s) => s.trim()).filter(Boolean),
      reply_to: replyTo,
      subject,
      html,
      text,
      ...(attachments.length ? { attachments } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/* ---------------- Helpers ---------------- */

async function square(env, path, init = {}) {
  if (!env.SQUARE_ACCESS_TOKEN) throw new Error("SQUARE_ACCESS_TOKEN is not set");
  const base =
    env.SQUARE_ENV === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com";
  const res = await fetch(base + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.SQUARE_ACCESS_TOKEN}`,
      "Square-Version": SQUARE_VERSION,
      "Content-Type": "application/json",
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Square ${res.status}: ${JSON.stringify(data.errors || data)}`);
  return data;
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}
