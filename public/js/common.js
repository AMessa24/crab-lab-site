// Crab Lab · shared code for every page: menu data, bag, checkout, header.
// Prices here are for display only; the server re-checks everything with Square.

window.CL = (() => {
  const money = (pence) => {
    const p = pence / 100;
    return `£${Number.isInteger(p) ? p : p.toFixed(2)}`;
  };
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- Menu (live from Square) ---------- */
  let menuPromise = null;
  let menu = null;
  function loadMenu() {
    menuPromise ||= fetch("/api/menu")
      .then((r) => {
        if (!r.ok) throw new Error("menu");
        return r.json();
      })
      .then((m) => (menu = m));
    return menuPromise;
  }
  function allItems() {
    if (!menu) return [];
    return [
      ...menu.sections.flatMap((s) => s.items.map((i) => ({ ...i, section: s.name }))),
      ...(menu.services || []).map((i) => ({ ...i, section: "Services" })),
    ];
  }
  function findItem(id) {
    return allItems().find((i) => i.id === id) || null;
  }
  // Square names options like "Spice Level"; find groups by what they're for.
  function group(item, kind) {
    const tests = {
      sauce: /sauce/i,
      spice: /spice|heat/i,
      extras: /add ?ons?|extra/i,
    };
    return item.optionGroups.find((g) => tests[kind].test(g.name)) || null;
  }

  /* ---------- Bag ---------- */
  // A line: { itemId, variationId, modifiers: [{ id, quantity }], quantity, note }
  let bag = load();
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem("crablab-bag")) || [];
      return raw.map((l) => ({
        ...l,
        modifiers: (l.modifiers || []).map((m) => (typeof m === "string" ? { id: m, quantity: 1 } : m)),
      }));
    } catch {
      return [];
    }
  }
  function save() {
    try {
      localStorage.setItem("crablab-bag", JSON.stringify(bag));
    } catch {}
    renderBag();
  }
  function add(line) {
    // Merge identical simple lines (e.g. two Cokes) instead of listing them twice.
    const same = bag.find(
      (l) =>
        l.variationId === line.variationId &&
        !l.note &&
        !line.note &&
        JSON.stringify(l.modifiers) === JSON.stringify(line.modifiers)
    );
    if (same) same.quantity = Math.min(20, same.quantity + line.quantity);
    else bag.push(line);
    save();
    bump();
  }
  function lineTotal(line) {
    const item = findItem(line.itemId);
    if (!item) return 0;
    const v = item.variations.find((x) => x.id === line.variationId);
    const opts = item.optionGroups.flatMap((g) => g.options);
    const extras = line.modifiers.reduce((sum, m) => {
      const o = opts.find((x) => x.id === m.id);
      return sum + (o ? o.price * m.quantity : 0);
    }, 0);
    return ((v ? v.price : 0) + extras) * line.quantity;
  }
  function describe(line) {
    const item = findItem(line.itemId);
    if (!item) return null;
    const v = item.variations.find((x) => x.id === line.variationId);
    const opts = item.optionGroups.flatMap((g) => g.options);
    const bits = [v?.name];
    for (const m of line.modifiers) {
      const o = opts.find((x) => x.id === m.id);
      if (o) bits.push(nice(o.name, m.quantity));
    }
    if (line.note) bits.push(`"${line.note}"`);
    return { name: item.name, details: bits.filter(Boolean).join(" · ") };
  }
  // "1 LOBSTER TAIL" ×2 -> "2 × Lobster Tail"
  function nice(name, q) {
    let n = /[a-z]/.test(name) ? name : name.toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase()).replace(/\bXxl\b/, "XXL").replace(/\bPc\b/, "pc");
    if (q > 1) n = `${q} × ${n.replace(/^1 /, "")}`;
    return n;
  }
  function prune() {
    bag = bag.filter((l) => {
      const v = findItem(l.itemId)?.variations.find((x) => x.id === l.variationId);
      return v && !v.soldOut;
    });
    save();
  }
  function count() {
    return bag.reduce((n, l) => n + l.quantity, 0);
  }

  /* ---------- Bag drawer UI ---------- */
  function renderBag() {
    document.querySelectorAll("[data-bag-count]").forEach((el) => (el.textContent = count()));
    const list = $("#bag-lines");
    if (!list || !menu) return;
    let total = 0;
    list.innerHTML = bag
      .map((line, i) => {
        const d = describe(line);
        if (!d) return "";
        const t = lineTotal(line);
        total += t;
        return `<li>
          <div><strong>${line.quantity} × ${esc(d.name)}</strong>
          ${d.details ? `<div class="muted small">${esc(d.details)}</div>` : ""}</div>
          <div class="bag-line-right">${money(t)}<button class="link-button" data-remove="${i}">Remove</button></div>
        </li>`;
      })
      .join("");
    $("#bag-total").textContent = money(total);
    $("#bag-empty").hidden = bag.length > 0;
    list.hidden = bag.length === 0;
    $("#checkout-form").hidden = bag.length === 0;
  }

  function bump() {
    document.querySelectorAll(".bag-button").forEach((el) => {
      el.classList.remove("bump");
      void el.offsetWidth;
      el.classList.add("bump");
    });
  }

  function toast(text) {
    let el = $(".toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      el.setAttribute("role", "status");
      document.body.append(el);
    }
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function openBag() {
    renderBag();
    $("#bag-dialog").showModal();
    loadSlots();
  }

  // Collection times come from the server (your Square opening hours + 35 min cooking time).
  async function loadSlots() {
    const sel = $("#pickup");
    if (!sel) return;
    const keep = sel.value;
    try {
      const res = await fetch("/api/slots");
      if (!res.ok) throw new Error();
      const { asap, slots } = await res.json();
      const days = [...new Set(slots.map((s) => s.day))];
      sel.innerHTML =
        `<option value="">Choose a time…</option>` +
        (asap ? `<option value="asap">As soon as possible (about 35 min)</option>` : "") +
        days
          .map((d) => `<optgroup label="${esc(d)}">${slots.filter((s) => s.day === d).map((s) => `<option value="${s.value}">${esc(d)} · ${esc(s.label)}</option>`).join("")}</optgroup>`)
          .join("");
      if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
      else if (asap) sel.value = "asap";
    } catch {
      sel.innerHTML = `<option value="">Couldn't load times. Please refresh.</option>`;
    }
  }

  async function checkout(e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const button = $("#checkout-button");
    const err = $("#checkout-error");
    err.textContent = "";
    if (!form.get("pickup")) {
      err.textContent = "Please choose a collection time.";
      $("#pickup").focus();
      return;
    }
    button.disabled = true;
    button.textContent = "Taking you to checkout…";
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: { name: form.get("name"), phone: form.get("phone") },
          pickup: form.get("pickup"),
          items: bag.map(({ variationId, modifiers, quantity, note }) => ({ variationId, modifiers, quantity, note })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Checkout failed.");
      window.location.href = data.url;
    } catch (error) {
      err.textContent = error.message;
      button.disabled = false;
      button.textContent = "Checkout";
    }
  }

  /* ---------- Opening hours ---------- */
  // 0 = Sunday. Matches the hours saved in Square.
  const HOURS = { 0: [15.5, 21], 1: null, 2: [15.5, 21], 3: [15.5, 21], 4: [15.5, 21], 5: [15.5, 21.5], 6: [15.5, 21.5] };
  function openStatus() {
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/London" }));
    const h = now.getHours() + now.getMinutes() / 60;
    const today = HOURS[now.getDay()];
    if (today && h >= today[0] && h < today[1]) return { open: true, text: `Open now · until ${today[1] === 21.5 ? "9:30pm" : "9pm"}` };
    if (today && h < today[0]) return { open: false, text: "Opens today at 3:30pm" };
    for (let i = 1; i <= 7; i++) {
      const d = (now.getDay() + i) % 7;
      if (HOURS[d]) return { open: false, text: `Opens ${i === 1 ? "tomorrow" : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d]} at 3:30pm` };
    }
    return { open: false, text: "" };
  }

  /* ---------- Wire up ---------- */
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".bag-button").forEach((b) => b.addEventListener("click", openBag));
    $("#bag-close")?.addEventListener("click", () => $("#bag-dialog").close());
    $("#bag-dialog")?.addEventListener("click", (e) => {
      if (e.target.id === "bag-dialog") e.target.close();
    });
    $("#bag-lines")?.addEventListener("click", (e) => {
      const i = e.target.dataset?.remove;
      if (i !== undefined) {
        bag.splice(Number(i), 1);
        save();
      }
    });
    $("#checkout-form")?.addEventListener("submit", checkout);
    $(".menu-toggle")?.addEventListener("click", (e) => {
      const nav = $(".nav");
      nav.classList.toggle("open");
      e.currentTarget.setAttribute("aria-expanded", nav.classList.contains("open"));
    });
    document.querySelectorAll("[data-open-status]").forEach((el) => {
      const s = openStatus();
      el.textContent = s.text;
      el.classList.toggle("is-open", s.open);
    });
    const day = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/London" })).getDay();
    document.querySelectorAll(`.hours tr[data-day="${day}"]`).forEach((tr) => tr.classList.add("today"));
    renderBag();
    loadMenu().then(prune).catch(() => {});
  });

  return { money, esc, $, loadMenu, allItems, findItem, group, add, toast, openBag, renderBag, get menu() { return menu; } };
})();
