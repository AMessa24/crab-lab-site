// Crab Lab · Build-a-boil. Everything comes live from Square:
// combos = Boil Bags + Platters, sauce/heat/extras = their Square options.

(() => {
  const { money, esc, $ } = CL;
  const root = $("#builder");
  if (!root) return;

  const COMBO_SECTIONS = /boil|platter/i;
  const SIDE_SECTIONS = /side|dip|drink|appet|starter|roll/i;
  const SPICE_ORDER = ["mild", "medium", "hot", "extra hot"];

  let combos = [];
  let state = { comboId: null, sauce: null, spice: null, extras: {}, devein: false };
  let devein = null; // the Deveining item from Square
  let sauceGroup, spiceGroup, extrasGroup;

  CL.loadMenu()
    .then(init)
    .catch(() => {
      $("#builder-steps").innerHTML =
        '<p class="error">The menu couldn\'t load. Please refresh, or call us on 020 4619 7622.</p>';
    });

  function init(menu) {
    combos = menu.sections
      .filter((s) => COMBO_SECTIONS.test(s.name))
      .flatMap((s) => s.items)
      .filter((i) => CL.group(i, "sauce") && CL.group(i, "spice"));
    if (!combos.length) return;
    devein = (menu.services || []).find((s) => /devein/i.test(s.name) && !s.variations[0].soldOut) || null;

    const first = combos.find((c) => !c.variations[0].soldOut) || combos[0];
    sauceGroup = CL.group(first, "sauce");
    spiceGroup = CL.group(first, "spice");
    extrasGroup = CL.group(first, "extras");

    state.comboId = first.id;
    state.sauce = sauceGroup.options[0].id;
    state.spice = sortedSpice()[0].id;

    renderSteps(menu);
    update();
  }

  function sortedSpice() {
    const rank = (o) => {
      const i = SPICE_ORDER.indexOf(o.name.toLowerCase());
      return i === -1 ? 99 : i;
    };
    return [...spiceGroup.options].sort((a, b) => rank(a) - rank(b));
  }

  function serves(item) {
    const m = item.description.match(/serves\s+([0-9][0-9\s\-–to]*)/i);
    return m ? `Serves ${m[1].trim()}` : "";
  }

  // The menu description from Square, minus the "Serves 1." bit (shown separately).
  function contents(item) {
    return item.description.replace(/^serves\s+[0-9][0-9\s\-–to]*[,.!]?\s*/i, "").trim();
  }

  /* ---------- Steps ---------- */
  function renderSteps(menu) {
    const comboHtml = combos
      .map((c) => {
        const v = c.variations[0];
        return `<label class="combo ${v.soldOut ? "is-soldout" : ""}">
          <input type="radio" name="combo" value="${c.id}" ${c.id === state.comboId ? "checked" : ""} ${v.soldOut ? "disabled" : ""}>
          <span class="combo-name">${esc(c.name)}<span class="combo-serves">${v.soldOut ? "Sold out today" : esc(serves(c))}</span></span>
          <span class="combo-price">${money(v.price)}</span>
          ${contents(c) ? `<span class="combo-desc">${esc(contents(c))}</span>` : ""}
        </label>`;
      })
      .join("");

    const sauceHtml = sauceGroup.options
      .map(
        (o, i) => `<label class="sauce">
          <input type="radio" name="sauce" value="${o.id}" ${i === 0 ? "checked" : ""}>
          <span class="swatch" style="--sauce:${sauceColour(o.name)}"></span>
          <span>${esc(o.name)}</span>
        </label>`
      )
      .join("");

    const spiceHtml = sortedSpice()
      .map(
        (o, i) => `<label class="heat">
          <input type="radio" name="spice" value="${o.id}" ${i === 0 ? "checked" : ""}>
          <span class="chillies">${"🌶".repeat(i + 1)}</span>
          <span>${esc(o.name)}</span>
        </label>`
      )
      .join("");

    const extrasHtml = (extrasGroup?.options || [])
      .map(
        (o) => `<div class="extra" data-extra="${o.id}">
          <div><span class="extra-name">${esc(titleCase(o.name))}</span><span class="extra-price">${money(o.price)}</span></div>
          <div class="stepper">
            <button type="button" data-step="-1" aria-label="Remove ${esc(o.name)}" disabled>−</button>
            <output>0</output>
            <button type="button" data-step="1" aria-label="Add ${esc(o.name)}">+</button>
          </div>
        </div>`
      )
      .join("");

    $("#builder-steps").innerHTML = `
      <fieldset class="step">
        <legend><span class="step-no">1</span>Pick your combo</legend>
        <div class="combo-list">${comboHtml}</div>
        <div class="prawn-note" id="prawn-note">
          <p>Heads up: our prawns come whole, shell-on and <b>not deveined</b>, the proper boil way. Peeling is half the fun, and you can pull the vein out as you go.</p>
          ${devein ? `<details class="devein-more">
            <summary>Need them deveined?</summary>
            <label class="devein-check"><input type="checkbox" name="devein"> Devein my prawns <span id="devein-price"></span></label>
            <small>Done by hand, so it's charged at ${money(devein.variations[0].price)} per 10 prawns and adds to the wait.</small>
          </details>` : ""}
        </div>
      </fieldset>
      <fieldset class="step">
        <legend><span class="step-no">2</span>Choose your sauce</legend>
        <div class="sauce-list">${sauceHtml}</div>
      </fieldset>
      <fieldset class="step">
        <legend><span class="step-no">3</span>How spicy?</legend>
        <div class="heat-list">${spiceHtml}</div>
      </fieldset>
      <fieldset class="step">
        <legend><span class="step-no">4</span>Throw in extras</legend>
        <div class="extra-list">${extrasHtml}</div>
      </fieldset>
      <div class="step">
        <h3 class="step-title"><span class="step-no">5</span>Anything on the side?</h3>
        <p class="muted small">Tap to add straight to your bag.</p>
        ${sidesHtml(menu)}
      </div>`;

    // Mobile: the order bar stays hidden until the customer picks something themselves.
    const start = () => root.classList.add("is-started");
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([e]) => root.classList.toggle("in-view", e.isIntersecting), { rootMargin: "0px 0px -20% 0px" }).observe(root);
    } else root.classList.add("in-view");

    root.addEventListener("change", (e) => {
      const t = e.target;
      start();
      if (t.name === "combo") state.comboId = t.value;
      if (t.name === "sauce") state.sauce = t.value;
      if (t.name === "spice") state.spice = t.value;
      if (t.name === "devein") state.devein = t.checked;
      update(t.name);
    });

    root.addEventListener("click", (e) => {
      // Tapping any option counts, even the one that's already selected (e.g. Seafood Boil Bag Combo).
      if (e.target.closest(".step label, .step input, .step button, .devein-more")) start();
      const stepBtn = e.target.closest("[data-step]");
      if (stepBtn) {
        start();
        const id = stepBtn.closest("[data-extra]").dataset.extra;
        const next = Math.max(0, Math.min(10, (state.extras[id] || 0) + Number(stepBtn.dataset.step)));
        if (next) state.extras[id] = next;
        else delete state.extras[id];
        update(Number(stepBtn.dataset.step) > 0 ? "extra-add" : "extra");
      }
      const side = e.target.closest("[data-side]");
      if (side) addSide(side);
    });

    $("#builder-add").addEventListener("click", addBoil);
  }

  function sidesHtml(menu) {
    return menu.sections
      .filter((s) => SIDE_SECTIONS.test(s.name) && !COMBO_SECTIONS.test(s.name))
      .map((s) => {
        const chips = s.items.flatMap((item) => sideChoices(item)).join("");
        return chips ? `<div class="side-group"><span class="stamp">${esc(s.name)}</span><div class="side-chips">${chips}</div></div>` : "";
      })
      .join("");
  }

  // One chip per thing a customer can pick: sizes and required options become separate chips.
  function sideChoices(item) {
    const required = item.optionGroups.find((g) => g.required && g.options.length > 1);
    const autoPick = item.optionGroups.filter((g) => g.required && g.options.length === 1).map((g) => g.options[0].id);
    const chips = [];
    for (const v of item.variations) {
      const base = item.name + (v.name ? ` (${v.name})` : "");
      const opts = required ? required.options : [null];
      for (const o of opts) {
        const label = o ? `${item.name} · ${o.name}` : base;
        const mods = [...autoPick, ...(o ? [o.id] : [])].join(",");
        chips.push(`<button type="button" class="chip" data-side data-item="${item.id}" data-variation="${v.id}" data-mods="${mods}" ${v.soldOut ? "disabled" : ""}>
          <span>${esc(label)}</span><b>${v.soldOut ? "sold out" : "+" + money(v.price + (o?.price || 0))}</b>
        </button>`);
      }
    }
    return chips;
  }

  function addSide(btn) {
    CL.add({
      itemId: btn.dataset.item,
      variationId: btn.dataset.variation,
      modifiers: btn.dataset.mods ? btn.dataset.mods.split(",").map((id) => ({ id, quantity: 1 })) : [],
      quantity: 1,
      note: "",
    });
    btn.classList.remove("added");
    void btn.offsetWidth;
    btn.classList.add("added");
    CL.toast(`Added ${btn.querySelector("span").textContent} to your bag`);
  }

  /* ---------- Summary + pot ---------- */
  function combo() {
    return combos.find((c) => c.id === state.comboId);
  }

  function total() {
    const c = combo();
    const extrasTotal = Object.entries(state.extras).reduce((sum, [id, q]) => {
      const o = extrasGroup.options.find((x) => x.id === id);
      return sum + (o ? o.price * q : 0);
    }, 0);
    return c.variations[0].price + extrasTotal + (deveined() ? deveinUnits(combo()) * devein.variations[0].price : 0);
  }

  function hasPrawns(c) {
    return /prawn|shrimp/i.test(c.description || "");
  }
  // £X per 10 prawns, so a 30-prawn platter = 3 lots. Counted from the menu description.
  function deveinUnits(c) {
    const m = (c.description || "").match(/(\d+)\s+(?:xxl\s+)?(?:prawns|shrimp)/i);
    return Math.max(1, Math.ceil((m ? Number(m[1]) : 10) / 10));
  }
  function deveined() {
    return Boolean(devein && state.devein && hasPrawns(combo()));
  }

  function update(changed) {
    const c = combo();
    const note = $("#prawn-note");
    if (note) note.hidden = !hasPrawns(c);
    const dp = $("#devein-price");
    if (dp && devein) dp.textContent = `(+${money(deveinUnits(c) * devein.variations[0].price)})`;
    const sauce = sauceGroup.options.find((o) => o.id === state.sauce);
    const spice = spiceGroup.options.find((o) => o.id === state.spice);
    const extrasText = Object.entries(state.extras)
      .map(([id, q]) => `${q} × ${titleCase(extrasGroup.options.find((o) => o.id === id).name).replace(/^1 /, "")}`)
      .join(", ");

    $("#builder-summary").innerHTML = `<b>${esc(c.name)}</b> · ${esc(sauce.name)} · ${esc(spice.name)}${deveined() ? " · Deveined prawns" : ""}${
      extrasText ? `<br><span class="muted">+ ${esc(extrasText)}</span>` : ""
    }`;
    $("#builder-total").textContent = money(total());

    document.querySelectorAll("[data-extra]").forEach((row) => {
      const q = state.extras[row.dataset.extra] || 0;
      row.querySelector("output").textContent = q;
      row.querySelector('[data-step="-1"]').disabled = q === 0;
      row.classList.toggle("has-qty", q > 0);
    });

    Pot.render({
      combo: c,
      sauce: sauce.name,
      heat: sortedSpice().findIndex((o) => o.id === state.spice),
      extras: Object.entries(state.extras).map(([id, q]) => ({ name: extrasGroup.options.find((o) => o.id === id).name, q })),
      changed,
    });
  }

  function addBoil() {
    const c = combo();
    const modifiers = [
      { id: state.sauce, quantity: 1 },
      { id: state.spice, quantity: 1 },
      ...Object.entries(state.extras).map(([id, quantity]) => ({ id, quantity })),
    ];
    const dv = deveined();
    CL.add({ itemId: c.id, variationId: c.variations[0].id, modifiers, quantity: 1, note: dv ? "Devein the prawns" : "" });
    if (dv) CL.add({ itemId: devein.id, variationId: devein.variations[0].id, modifiers: [], quantity: deveinUnits(c), note: `For ${c.name}` });
    CL.toast(`${c.name} added to your bag 🦀`);
    state.extras = {};
    update();
    const btn = $("#builder-add");
    btn.textContent = "Added! Build another?";
    setTimeout(() => (btn.textContent = "Add this boil to bag"), 2200);
  }

  function sauceColour(name) {
    if (/creamy|pepper/i.test(name)) return "#D99A3A";
    if (/garlic/i.test(name)) return "#D8B24A";
    return "#B8360F"; // Crab Lab's Classic (Cajun)
  }
  function titleCase(s) {
    return s.toLowerCase().replace(/\b(\w)/g, (m) => m.toUpperCase()).replace(/\bXxl\b/, "XXL").replace(/\bPc\b/, "pc");
  }

  /* ---------- The pot ---------- */
  // Real photo cut-outs, piled into a steel pot of the chosen sauce.
  // Counts follow the menu description (e.g. "10 XXL prawns"), and everything shrinks to fit.
  const Pot = (() => {
    const layer = $("#pot-pieces");
    const pot = $("#pot");
    const heatEl = $("#pot-heat");
    const caption = $("#pot-caption");
    const IMG = "/img/pot/";
    // w = width as % of the pot at full size, a = how much of its box it fills, z = height in the pile
    const KINDS = {
      lobster: { src: ["lobster"], w: 46, a: 0.42, z: 3 },
      crab:    { src: ["crab-1", "crab-2"], w: 36, a: 0.5, z: 2 },
      corn:    { src: ["corn"], w: 28, a: 0.6, z: 1 },
      potato:  { src: ["potato-1", "potato-2"], w: 16, a: 0.8, z: 1 },
      lemon:   { src: ["lemon"], w: 18, a: 0.8, z: 5 },
      mussel:  { src: ["mussel"], w: 20, a: 0.45, z: 3 },
      egg:     { src: ["egg"], w: 13, a: 0.8, z: 3 },
      sausage: { src: ["sausage-1", "sausage-2", "sausage-3"], w: 11, a: 0.8, z: 2 },
      prawn:   { src: ["prawn"], w: 19, a: 0.6, z: 4 },
    };
    const ORDER = ["lobster", "crab", "corn", "potato", "sausage", "mussel", "egg", "lemon", "prawn"];
    let last = [];
    // Pieces the customer has dragged somewhere else, kept until they pick another combo.
    const moved = new Map();
    let topZ = 20;

    function count(d, re, fallback = 0) {
      const m = d.match(re);
      return m ? Number(m[1]) : fallback;
    }

    function itemsFor({ combo, extras }) {
      const d = combo.description.toLowerCase();
      const crab = count(d, /(\d+)\s+snow crab/, /snow crab/.test(d) ? 1 : 0);
      const lobster = count(d, /(\d+)\s+lobster/, /lobster/.test(d) ? 1 : 0);
      const prawns = count(d, /(\d+)\s+xxl prawn/, /prawn/.test(d) ? 10 : 0);
      const platter = crab + lobster > 2 || prawns > 16;
      const size = Math.max(1, Math.round(prawns / 10)); // 1 for a bag, 3–4 for platters
      // Corn: 1 piece in a bag, 2 in Double Trouble (crab + lobster), 5 on the platters.
      const corn = platter ? 5 : crab && lobster ? 2 : 1;
      const base = { crab, lobster, prawn: prawns, corn, potato: platter ? size + 1 : 2, lemon: platter ? size - 1 : 1 };

      const list = [];
      for (const k of ORDER) for (let i = 0; i < (base[k] || 0); i++) list.push(k);
      list.baseLen = list.length;
      // Extras go on top in the order they were added, so the base pile doesn't move.
      for (const e of extras) {
        const n = e.name.toLowerCase();
        const per = Number((n.match(/^(\d+)/) || [])[1]) || 1; // "5 XXL PRAWNS" = 5, "2 PC CORN" = 2
        const kind = /egg/.test(n) ? "egg" : /prawn/.test(n) ? "prawn" : /corn/.test(n) ? "corn" : /potato/.test(n) ? "potato"
          : /lobster/.test(n) ? "lobster" : /crab/.test(n) ? "crab" : /sausage/.test(n) ? "sausage" : /mussel/.test(n) ? "mussel" : null;
        if (!kind) continue;
        const qty = kind === "mussel" ? 5 : kind === "sausage" ? 3 : per;
        for (let i = 0; i < Math.min(e.q * qty, 25); i++) list.push(kind);
      }
      return list;
    }

    // Small seeded random so a combo always lays out the same way.
    function rng(seed) {
      let t = seed >>> 0;
      return () => {
        t += 0x6d2b79f5;
        let r = Math.imul(t ^ (t >>> 15), 1 | t);
        r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
      };
    }
    const hash = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);

    function layout(list, comboId) {
      // Shrink everything so the pile covers about three quarters of the sauce.
      // Sized from the combo itself, so adding extras doesn't reshuffle the pot.
      const area = list.slice(0, list.baseLen || list.length).reduce((sum, k) => sum + KINDS[k].w ** 2 * KINDS[k].a, 0);
      const scale = Math.max(0.42, Math.min(1, Math.sqrt((Math.PI * 50 * 50 * 0.72) / area))) * 1.12; // 1.12 = a little fuller
      const placed = [];
      return list.map((k, i) => {
        const rand = rng(hash(comboId) + i * 977);
        const w = KINDS[k].w * scale;
        const maxR = Math.max(4, 44 - w * 0.38);
        let best = null;
        // Try a few random spots and keep the one furthest from things already in the pot.
        for (let t = 0; t < 18; t++) {
          const ang = rand() * Math.PI * 2;
          const rad = Math.sqrt(rand()) * maxR;
          const x = 50 + Math.cos(ang) * rad;
          const y = 50 + Math.sin(ang) * rad;
          let gap = Infinity;
          for (const p of placed) gap = Math.min(gap, Math.hypot(p.x - x, p.y - y) - (p.w + w) * 0.3);
          if (!best || gap > best.gap) best = { x, y, gap };
        }
        const spot = { k, x: best.x, y: best.y, w, rot: Math.round(rand() * 300 - 150), flip: rand() > 0.5 ? -1 : 1, src: KINDS[k].src[Math.floor(rand() * KINDS[k].src.length)] };
        placed.push(spot);
        return spot;
      });
    }

    function render(opts) {
      pot.style.setProperty("--sauce", sauceColour(opts.sauce));
      pot.style.setProperty("--herbs", /garlic/i.test(opts.sauce) ? 0.85 : 0.55);
      heatEl.innerHTML = "🌶".repeat(opts.heat + 1);
      heatEl.dataset.heat = opts.heat;
      root.style.setProperty("--steam", 0.2 + opts.heat * 0.2);

      const list = itemsFor(opts);
      const spots = layout(list, opts.combo.id);
      const keys = spots.map((s, i) => `${opts.combo.id}:${i}:${s.k}:${s.w.toFixed(1)}`);
      const prev = new Set(last);
      if (last.length && last[0].split(":")[0] !== String(opts.combo.id)) moved.clear();
      last = keys;

      layer.innerHTML = spots
        .map((s, i) => {
          const isNew = !prev.has(keys[i]);
          const m = moved.get(keys[i]);
          const x = m ? m.x : s.x, y = m ? m.y : s.y;
          return `<span class="food ${isNew ? "drop" : ""}" data-key="${keys[i]}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;width:${s.w.toFixed(1)}%;z-index:${m ? m.z : KINDS[s.k].z};--r:${s.rot}deg;--f:${s.flip};--d:${isNew ? Math.min(i, 24) * 28 : 0}ms"><img src="${IMG}${s.src}.webp" alt=""></span>`;
        })
        .join("");

      if (caption) {
        const n = list.filter((k) => k === "prawn").length;
        caption.textContent = `${opts.combo.name} in ${opts.sauce}${n ? ` · ${n} prawns` : ""}`;
      }
    }
    // Drag the seafood around the pot.
    layer.addEventListener("pointerdown", (e) => {
      const el = e.target.closest(".food");
      if (!el) return;
      e.preventDefault();
      const box = layer.getBoundingClientRect();
      const r = parseFloat(el.style.width) / 2;
      const startX = e.clientX, startY = e.clientY;
      let travelled = 0;
      el.setPointerCapture(e.pointerId);
      el.classList.remove("drop");
      el.classList.add("dragging");
      el.style.zIndex = ++topZ;
      const move = (ev) => {
        travelled = Math.max(travelled, Math.hypot(ev.clientX - startX, ev.clientY - startY));
        let x = ((ev.clientX - box.left) / box.width) * 100 - 50;
        let y = ((ev.clientY - box.top) / box.height) * 100 - 50;
        const max = Math.max(4, 46 - r * 0.6); // keep it inside the sauce
        const d = Math.hypot(x, y);
        if (d > max) { x = (x / d) * max; y = (y / d) * max; }
        el.style.left = `${(50 + x).toFixed(1)}%`;
        el.style.top = `${(50 + y).toFixed(1)}%`;
      };
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.classList.remove("dragging");
        if (travelled < 4) {
          el.classList.remove("wiggle");
          void el.offsetWidth;
          el.classList.add("wiggle");
        } else {
          moved.set(el.dataset.key, { x: parseFloat(el.style.left), y: parseFloat(el.style.top), z: topZ });
        }
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up, { once: true });
      el.addEventListener("pointercancel", up, { once: true });
    });

    return { render };
  })();
})();
