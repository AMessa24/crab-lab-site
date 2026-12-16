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
  let state = { comboId: null, sauce: null, spice: null, extras: {} };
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

    root.addEventListener("change", (e) => {
      const t = e.target;
      if (t.name === "combo") state.comboId = t.value;
      if (t.name === "sauce") state.sauce = t.value;
      if (t.name === "spice") state.spice = t.value;
      update(t.name);
    });

    root.addEventListener("click", (e) => {
      const stepBtn = e.target.closest("[data-step]");
      if (stepBtn) {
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
    return c.variations[0].price + extrasTotal;
  }

  function update(changed) {
    const c = combo();
    const sauce = sauceGroup.options.find((o) => o.id === state.sauce);
    const spice = spiceGroup.options.find((o) => o.id === state.spice);
    const extrasText = Object.entries(state.extras)
      .map(([id, q]) => `${q} × ${titleCase(extrasGroup.options.find((o) => o.id === id).name).replace(/^1 /, "")}`)
      .join(", ");

    $("#builder-summary").innerHTML = `<b>${esc(c.name)}</b> · ${esc(sauce.name)} · ${esc(spice.name)}${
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
    CL.add({ itemId: c.id, variationId: c.variations[0].id, modifiers, quantity: 1, note: "" });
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
  const Pot = (() => {
    const layer = $("#pot-pieces");
    const pot = $("#pot");
    const heatEl = $("#pot-heat");
    const caption = $("#pot-caption");
    const IMG = "/img/pot/";
    // width = % of the pot, z = how high it sits in the pile
    const KINDS = {
      crab:    { src: ["crab-1", "crab-2"], w: 40, z: 2 },
      lobster: { src: ["lobster"], w: 50, z: 3 },
      prawn:   { src: ["prawn"], w: 25, z: 4 },
      corn:    { src: ["corn"], w: 30, z: 1 },
      potato:  { src: ["potato-1", "potato-2"], w: 16, z: 1 },
      lemon:   { src: ["lemon"], w: 21, z: 5 },
      egg:     { src: ["egg"], w: 15, z: 3 },
      sausage: { src: ["sausage-1", "sausage-2", "sausage-3"], w: 12, z: 2 },
      mussel:  { src: ["mussel"], w: 24, z: 3 },
    };
    // Spots in the pot (% from the top-left of the sauce), middle first.
    const SPOTS = [
      [44, 42], [60, 60], [62, 34], [34, 62], [30, 30], [50, 76], [72, 46], [24, 50], [54, 20],
      [76, 72], [26, 74], [76, 24], [46, 58], [58, 44], [38, 48], [66, 66], [48, 32], [16, 40],
      [84, 56], [40, 86], [62, 86], [36, 16], [18, 62], [84, 36], [50, 50], [30, 46], [70, 54],
      [54, 68], [42, 26], [64, 24], [28, 58],
    ];
    let last = [];

    function itemsFor({ combo, extras }) {
      const d = combo.description.toLowerCase();
      const num = (re, fallback = 0) => {
        const m = d.match(re);
        return m ? Number(m[1]) : fallback;
      };
      const crab = num(/(\d+)\s+snow crab/, /snow crab/.test(d) ? 1 : 0);
      const lobster = num(/(\d+)\s+lobster/, /lobster/.test(d) ? 1 : 0);
      const prawns = num(/(\d+)\s+xxl prawn/, /prawn/.test(d) ? 10 : 0);
      const big = crab + lobster;
      const list = [];
      const add = (k, n) => { for (let i = 0; i < n; i++) list.push(k); };
      add("crab", Math.min(crab, 4));
      add("lobster", Math.min(lobster, 4));
      add("corn", big > 2 ? 3 : 2);
      add("potato", 3);
      add("lemon", 2);
      add("prawn", Math.min(Math.max(Math.ceil(prawns / 2.5), 3), big > 2 ? 9 : 7));
      for (const e of extras) {
        const n = e.name.toLowerCase();
        const kind = /egg/.test(n) ? "egg" : /prawn/.test(n) ? "prawn" : /corn/.test(n) ? "corn" : /potato/.test(n) ? "potato"
          : /lobster/.test(n) ? "lobster" : /crab/.test(n) ? "crab" : /sausage/.test(n) ? "sausage" : /mussel/.test(n) ? "mussel" : null;
        if (!kind) continue;
        const per = kind === "prawn" || kind === "mussel" || kind === "sausage" ? 2 : 1;
        add(kind, Math.min(e.q * per, 4));
      }
      return list.slice(0, SPOTS.length);
    }

    function render(opts) {
      pot.style.setProperty("--sauce", sauceColour(opts.sauce));
      pot.style.setProperty("--herbs", /garlic/i.test(opts.sauce) ? 0.85 : 0.55);
      heatEl.innerHTML = "🌶".repeat(opts.heat + 1);
      heatEl.dataset.heat = opts.heat;
      root.style.setProperty("--steam", 0.2 + opts.heat * 0.2);

      const list = itemsFor(opts);
      // Big pieces get the middle spots; everything else fills around them.
      const order = list.map((k, i) => ({ k, i })).sort((a, b) => KINDS[b.k].w - KINDS[a.k].w || a.i - b.i);
      const crowd = Math.max(0.62, Math.min(1, 1.12 - list.length * 0.016));
      const seen = {};
      const next = order.map(({ k }, n) => {
        seen[k] = (seen[k] || 0) + 1;
        return { key: `${k}${seen[k]}`, k, spot: SPOTS[n], n };
      });
      const prevKeys = new Set(last);
      last = next.map((p) => p.key);

      layer.innerHTML = next
        .map(({ key, k, spot, n }) => {
          const spec = KINDS[k];
          const src = spec.src[(seen[k] + n) % spec.src.length];
          const rot = ((n * 67) % 300) - 150;
          const flip = n % 2 ? -1 : 1;
          const isNew = !prevKeys.has(key);
          return `<span class="food ${isNew ? "drop" : ""}" style="left:${spot[0]}%;top:${spot[1]}%;width:${(spec.w * crowd).toFixed(1)}%;z-index:${spec.z};--r:${rot}deg;--f:${flip};--d:${isNew ? (n % 8) * 45 : 0}ms"><img src="${IMG}${src}.webp" alt=""></span>`;
        })
        .join("");

      const counts = list.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {});
      if (caption) caption.textContent = `${opts.combo.name} in ${opts.sauce}`;
    }
    return { render };
  })();
})();
