// Crab Lab front end: menu, item options, bag and checkout.
// Prices shown here are for display only; the server re-checks everything with Square.

const money = (pence) => `£${(pence / 100).toFixed(2)}`;
const $ = (id) => document.getElementById(id);

let menu = null;
let bag = loadBag();
let current = null; // { item, variationId, qty }

/* ---------- Menu ---------- */

async function loadMenu() {
  try {
    const res = await fetch("/api/menu");
    if (!res.ok) throw new Error();
    menu = await res.json();
    renderMenu();
    pruneBag();
  } catch {
    $("menu-sections").innerHTML =
      '<p class="error">The menu couldn\'t load. Please refresh, or call us on 020 4619 7622.</p>';
  }
}

function renderMenu() {
  $("menu-tabs").innerHTML = menu.sections
    .map((s) => `<a href="#sec-${s.id}">${escapeHtml(s.name)}</a>`)
    .join("");

  $("menu-sections").innerHTML = menu.sections
    .map(
      (s) => `
      <div class="menu-section" id="sec-${s.id}">
        <h3>${escapeHtml(s.name)}</h3>
        <div class="menu-grid">
          ${s.items.map(itemCard).join("")}
        </div>
      </div>`
    )
    .join("");

  document.querySelectorAll("[data-item]").forEach((el) =>
    el.addEventListener("click", () => openItem(el.dataset.item))
  );
}

function itemCard(item) {
  const allSoldOut = item.variations.every((v) => v.soldOut);
  const from = Math.min(...item.variations.map((v) => v.price));
  return `
    <button class="menu-card" data-item="${item.id}" ${allSoldOut ? "disabled" : ""}>
      ${item.image ? `<img src="${item.image}" alt="" loading="lazy">` : ""}
      <span class="menu-card-body">
        <span class="menu-card-name">${escapeHtml(item.name)}</span>
        ${item.description ? `<span class="muted small">${escapeHtml(item.description)}</span>` : ""}
        <span class="menu-card-price">${allSoldOut ? "Sold out" : (item.variations.length > 1 ? "from " : "") + money(from)}</span>
      </span>
    </button>`;
}

function findItem(id) {
  for (const s of menu.sections) for (const i of s.items) if (i.id === id) return i;
  return null;
}

/* ---------- Item options ---------- */

function openItem(id) {
  const item = findItem(id);
  if (!item) return;
  const firstAvailable = item.variations.find((v) => !v.soldOut);
  current = { item, variationId: firstAvailable.id, qty: 1 };

  $("item-title").textContent = item.name;
  $("item-desc").textContent = item.description;
  $("item-note").value = "";
  $("item-error").textContent = "";

  let html = "";
  if (item.variations.length > 1) {
    html += group("Size", "variation", true, item.variations.map((v) => ({
      id: v.id, name: v.name || "Regular", price: v.price, disabled: v.soldOut, checked: v.id === firstAvailable.id,
    })), true);
  }
  for (const g of item.optionGroups) {
    html += group(g.name, g.id, g.single, g.options.map((o) => ({ ...o, checked: g.single && g.options.length === 1 })), false, g.required);
  }
  $("item-options").innerHTML = html;
  $("item-options").onchange = updateItemPrice;
  updateQty(0);
  $("item-dialog").showModal();
}

function group(title, name, single, options, absolutePrice = false, required = false) {
  return `
    <fieldset class="option-group">
      <legend>${escapeHtml(title)} ${required ? '<span class="small muted">(choose one)</span>' : single ? "" : '<span class="small muted">(optional)</span>'}</legend>
      ${options
        .map(
          (o) => `
        <label class="option">
          <input type="${single ? "radio" : "checkbox"}" name="${name}" value="${o.id}" ${o.checked ? "checked" : ""} ${o.disabled ? "disabled" : ""}>
          <span>${escapeHtml(o.name)}${o.disabled ? " (sold out)" : ""}</span>
          <span class="muted">${o.price ? (absolutePrice ? money(o.price) : "+" + money(o.price)) : ""}</span>
        </label>`
        )
        .join("")}
    </fieldset>`;
}

function selectedModifiers() {
  return current.item.optionGroups.flatMap((g) =>
    [...document.querySelectorAll(`#item-options input[name="${g.id}"]:checked`)].map((i) => i.value)
  );
}

function unitPrice(item, variationId, modifierIds) {
  const v = item.variations.find((x) => x.id === variationId);
  const extras = item.optionGroups
    .flatMap((g) => g.options)
    .filter((o) => modifierIds.includes(o.id))
    .reduce((sum, o) => sum + o.price, 0);
  return (v ? v.price : 0) + extras;
}

function updateItemPrice() {
  const chosenVariation = document.querySelector('#item-options input[name="variation"]:checked');
  if (chosenVariation) current.variationId = chosenVariation.value;
  const total = unitPrice(current.item, current.variationId, selectedModifiers()) * current.qty;
  $("item-add").textContent = `Add to bag · ${money(total)}`;
}

function updateQty(delta) {
  current.qty = Math.min(20, Math.max(1, current.qty + delta));
  $("qty-value").textContent = current.qty;
  updateItemPrice();
}

$("qty-minus").addEventListener("click", () => updateQty(-1));
$("qty-plus").addEventListener("click", () => updateQty(1));

$("item-form").addEventListener("submit", (e) => {
  if (e.submitter?.value !== "add") return;
  const missing = current.item.optionGroups.find(
    (g) => g.required && !document.querySelector(`#item-options input[name="${g.id}"]:checked`)
  );
  if (missing) {
    e.preventDefault();
    $("item-error").textContent = `Please choose a ${missing.name.toLowerCase()}.`;
    return;
  }
  bag.push({
    itemId: current.item.id,
    variationId: current.variationId,
    modifiers: selectedModifiers(),
    quantity: current.qty,
    note: $("item-note").value.trim(),
  });
  saveBag();
  renderBag();
  bump();
});

/* ---------- Bag ---------- */

function describeLine(line) {
  const item = findItem(line.itemId);
  if (!item) return null;
  const v = item.variations.find((x) => x.id === line.variationId);
  const opts = item.optionGroups.flatMap((g) => g.options).filter((o) => line.modifiers.includes(o.id));
  const details = [v?.name, ...opts.map((o) => o.name), line.note && `"${line.note}"`].filter(Boolean);
  return {
    name: item.name,
    details: details.join(", "),
    total: unitPrice(item, line.variationId, line.modifiers) * line.quantity,
  };
}

function renderBag() {
  $("bag-count").textContent = bag.reduce((n, l) => n + l.quantity, 0);
  if (!menu) return;

  let total = 0;
  $("bag-lines").innerHTML = bag
    .map((line, i) => {
      const d = describeLine(line);
      if (!d) return "";
      total += d.total;
      return `
        <li>
          <div>
            <strong>${line.quantity} × ${escapeHtml(d.name)}</strong>
            ${d.details ? `<div class="muted small">${escapeHtml(d.details)}</div>` : ""}
          </div>
          <div class="bag-line-right">
            <span>${money(d.total)}</span>
            <button class="link-button" data-remove="${i}">Remove</button>
          </div>
        </li>`;
    })
    .join("");

  $("bag-total").textContent = money(total);
  $("bag-empty").hidden = bag.length > 0;
  $("checkout-form").hidden = bag.length === 0;

  document.querySelectorAll("[data-remove]").forEach((b) =>
    b.addEventListener("click", () => {
      bag.splice(Number(b.dataset.remove), 1);
      saveBag();
      renderBag();
    })
  );
}

// Drop anything from a saved bag that's no longer on the menu or is sold out.
function pruneBag() {
  bag = bag.filter((l) => {
    const item = findItem(l.itemId);
    const v = item?.variations.find((x) => x.id === l.variationId);
    return v && !v.soldOut;
  });
  saveBag();
  renderBag();
}

function bump() {
  const el = $("bag-open");
  el.classList.remove("bump");
  void el.offsetWidth;
  el.classList.add("bump");
}

$("bag-open").addEventListener("click", () => {
  renderBag();
  $("bag-dialog").showModal();
});
$("bag-close").addEventListener("click", () => $("bag-dialog").close());

/* ---------- Checkout ---------- */

$("checkout-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  const button = $("checkout-button");
  $("checkout-error").textContent = "";
  button.disabled = true;
  button.textContent = "Taking you to Square…";

  try {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer: { name: form.get("name"), phone: form.get("phone") },
        items: bag.map(({ variationId, modifiers, quantity, note }) => ({ variationId, modifiers, quantity, note })),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Checkout failed.");
    window.location.href = data.url;
  } catch (err) {
    $("checkout-error").textContent = err.message;
    button.disabled = false;
    button.textContent = "Check out with Square";
  }
});

/* ---------- Helpers ---------- */

function loadBag() {
  try {
    return JSON.parse(localStorage.getItem("crablab-bag")) || [];
  } catch {
    return [];
  }
}
function saveBag() {
  try {
    localStorage.setItem("crablab-bag", JSON.stringify(bag));
  } catch {}
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

renderBag();
loadMenu();
