// Crab Lab server code. Runs on Cloudflare for any /api/* request.
//
//   GET  /api/health    quick check that the server is running
//   GET  /api/menu      the online menu, read live from your Square catalogue
//   POST /api/checkout  turns the customer's bag into a Square checkout link
//
// Settings (Cloudflare dashboard > crab-lab-site > Settings > Variables and Secrets):
//   SQUARE_ACCESS_TOKEN  (Secret)  your Square access token. Never put this in the code.
//   SQUARE_LOCATION_ID   (Text)    set in wrangler.jsonc
//   SQUARE_ENV           (Text)    "production" or "sandbox", set in wrangler.jsonc
//   ALLOW_CLOSED_ORDERS  (Text)    set to "true" only while testing outside opening hours

const SQUARE_VERSION = "2025-01-23";

// The menu shown on the site is whatever sits inside this Square menu.
const ONLINE_MENU_NAME = "Online Menu";
// Sections inside it that should never show on the website.
const HIDDEN_SECTIONS = ["Items"];

const MENU_CACHE_SECONDS = 300; // menu changes in Square show on the site within 5 minutes
const PREP_TIME = "PT25M"; // how long Square tells customers the order takes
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
      if (url.pathname === "/api/checkout" && request.method === "POST") {
        return await handleCheckout(request, env, url);
      }
      if (url.pathname.startsWith("/api/")) {
        return json({ error: "Not found" }, 404);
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
              (o.item_data.categories || []).some((c) => c.id === cat.id)
          )
          .sort((a, b) => sectionOrdinal(a, cat.id) - sectionOrdinal(b, cat.id))
          .map((item) => shapeItem(item, byId, locationId, availableHere))
          .filter((item) => item.variations.length > 0),
      }))
      .filter((s) => s.items.length > 0),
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

  if (env.ALLOW_CLOSED_ORDERS !== "true") {
    const open = await isOpenNow(env);
    if (!open) throw new UserError("Sorry, we're closed right now. Online orders open during our opening hours.");
  }

  // Check every item against the live menu, so prices can't be changed in the browser.
  const menu = buildMenu(await loadCatalog(env), env);
  const variationIndex = new Map();
  for (const section of menu.sections) {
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
              schedule_type: "ASAP",
              prep_time_duration: PREP_TIME,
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

// Uses the opening hours saved on your Square location.
async function isOpenNow(env) {
  const { location } = await square(env, `/v2/locations/${env.SQUARE_LOCATION_ID}`);
  const periods = location.business_hours?.periods || [];
  const now = new Date();
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: location.timezone || "Europe/London",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  const day = parts.weekday.toUpperCase().slice(0, 3);
  const time = `${parts.hour}:${parts.minute}:00`;
  return periods.some(
    (p) => p.day_of_week === day && time >= p.start_local_time && time < p.end_local_time
  );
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
