// Crab Lab · Today's Catch: a plain, live menu from Square.

(() => {
  const { money, esc, $ } = CL;
  const SPICE_ORDER = ["mild", "medium", "hot", "extra hot"];

  CL.loadMenu()
    .then(render)
    .catch(() => {
      $("#catch").innerHTML = '<p class="error" style="text-align:center">The menu couldn\'t load. Please refresh, or call us on 020 4619 7622.</p>';
    });

  function priceOf(item) {
    const live = item.variations.filter((v) => !v.soldOut);
    const vs = live.length ? live : item.variations;
    if (vs.length === 1) return money(vs[0].price);
    return vs.map((v) => `${v.name ? v.name + " " : ""}${money(v.price)}`).join(" / ");
  }
  const soldOut = (item) => item.variations.every((v) => v.soldOut);
  const short = (d) => d.replace(/^serves\s+[0-9][0-9\s\-–to]*[,.]?\s*/i, "").trim();

  function row(item, withDesc) {
    return `<li class="${soldOut(item) ? "soldout" : ""}">
      <span>${esc(item.name)}${withDesc && item.description ? `<small>${esc(short(item.description))}</small>` : ""}</span>
      <span class="price">${priceOf(item)}</span>
    </li>`;
  }

  function render(menu) {
    const sections = menu.sections;
    const combos = sections.filter((s) => /boil|platter/i.test(s.name)).flatMap((s) => s.items);
    const withOptions = combos.find((c) => CL.group(c, "sauce")) || combos[0];
    const sauces = CL.group(withOptions, "sauce")?.options || [];
    const spice = [...(CL.group(withOptions, "spice")?.options || [])].sort(
      (a, b) => SPICE_ORDER.indexOf(a.name.toLowerCase()) - SPICE_ORDER.indexOf(b.name.toLowerCase())
    );
    const extras = CL.group(withOptions, "extras")?.options || [];

    const arrow = `<svg class="catch-arrow" viewBox="0 0 80 30" aria-hidden="true"><path d="M3 18 C 25 8, 48 8, 70 15" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M60 6 L72 15 L59 23" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

    const others = sections.filter((s) => !/boil|platter|add ?on/i.test(s.name));
    const order = (n) => ["appet", "starter", "roll", "side", "dip", "drink"].findIndex((k) => n.toLowerCase().includes(k));
    others.sort((a, b) => order(a.name) - order(b.name));
    const rename = (n) => (/dip/i.test(n) ? "Butter dips" : /appet/i.test(n) ? "Starters" : n);

    $("#catch").innerHTML = `
      <div class="catch-steps">
        <div class="catch-step">
          <h2><span class="num">1</span><span>Pick your<br>bag</span></h2>
          <ul class="catch-list">${combos.map((c) => row(c, true)).join("")}</ul>
          <p class="catch-note">Our prawns come shell-on and <b>are not deveined</b>. Peeling is half the fun, and you can devein them as you go.</p>
          ${arrow}
        </div>
        <div class="catch-step">
          <h2><span class="num">2</span><span>Add some<br>sauce</span></h2>
          <ul class="catch-list">${sauces.map((s) => `<li><span>${esc(s.name)}</span></li>`).join("")}</ul>
          ${arrow}
        </div>
        <div class="catch-step">
          <h2><span class="num">3</span><span>Pick your<br>heat</span></h2>
          <ul class="catch-list">${spice.map((s) => `<li><span>${esc(s.name)}</span></li>`).join("")}</ul>
        </div>
      </div>
      <div class="catch-more">
        ${extras.length ? `<div><h3>Throw in extras</h3><ul class="catch-list">${extras
          .map((o) => `<li><span>${esc(o.name.toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase()).replace("Xxl", "XXL").replace(" Pc ", " pc "))}</span><span class="price">${money(o.price)}</span></li>`)
          .join("")}</ul></div>` : ""}
        ${others.map((s) => `<div><h3>${esc(rename(s.name))}</h3><ul class="catch-list">${s.items.map((i) => row(i, false)).join("")}</ul></div>`).join("")}
      </div>`;
  }
})();
