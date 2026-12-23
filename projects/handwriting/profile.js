// Profiles: who is writing. Each one keeps a handwriting, the name to write where a worksheet asks for it, and the
// pen: ink, width, size and joining. Kept in this browser's localStorage only. Changing any of these anywhere on the
// site changes the profile in use, so it always holds the last choices. Several profiles share a computer
// (a family, or one person with a neat and a quick hand).
import { $, show, site } from "./core.js?v=bb268e07700c";
import { choose, currentStyle, fillMenu, imageOf, listedStyles, onStyleChange, styleChoices } from "./handwriting.js?v=bb268e07700c";

const KEY = "text-to-handwriting.profiles";
const BLANK = { label: "Me", name: "", style: "", ink: "blue", pen: "", size: 1, joined: "auto" };
let book = load(); // {active: id, list: [profile]}

function load() {
  try {
    const got = JSON.parse(localStorage.getItem(KEY));
    if (got?.list?.length) return got;
  } catch { /* nothing saved, or storage switched off */ }
  const id = newId();
  return { active: id, list: [{ id, ...BLANK }] };
}
function keep() {
  try {
    localStorage.setItem(KEY, JSON.stringify(book));
  } catch { /* storage switched off: the profile lasts until the page is closed */ }
}
function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}
export const active = () => book.list.find((p) => p.id === book.active) ?? book.list[0];

/** What a worksheet's own boxes ask for, from the profile: "Name" and "Date". */
export function details() {
  const p = active();
  return { name: p.name.trim(), date: new Date().toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) };
}

// ---------------------------------------------------------------- the controls a profile sets
const sizeOnPage = (k) => String(Math.round(34 * k)); // "Write a page" counts in pixels, assignments as a factor
const controls = [
  ["ink", "ink", (v) => v, (v) => v], ["sheet-ink", "ink", (v) => v, (v) => v],
  ["pen", "pen", (v) => v, (v) => v], ["sheet-pen", "pen", (v) => v, (v) => v],
  ["joined", "joined", (v) => v, (v) => v],
  ["size", "size", sizeOnPage, (v) => Number(v) / 34], ["sheet-size", "size", String, Number],
];
function apply(p) {
  if (p.style && styleChoices().some((g) => g.items.some((i) => i.value === p.style))) choose(p.style);
  for (const [id, field, out] of controls) {
    const el = $(id), value = p[field];
    if (!el || value === "" || value == null) continue;
    if (el.tagName === "SELECT" && ![...el.options].some((o) => o.value === out(value))) continue;
    el.value = out(value);
  }
  drawAll();
}
let applying = false, listedYet = false;
function update(field, value) {
  if (applying || (field === "style" && !listedYet)) return; // before saved handwriting is listed, the menus show a stand-in
  active()[field] = value;
  keep();
  drawAll();
}
for (const [id, field, , back] of controls) $(id)?.addEventListener("change", (e) => update(field, back(e.target.value)));
onStyleChange((style) => {
  if (active().style !== style) update("style", style);
});

// ---------------------------------------------------------------- the menu's card, and the profile view
const who = $("who");
function drawAll() {
  const p = active();
  who.querySelector("b").textContent = p.name.trim() || p.label;
  who.querySelector("small").textContent = handName(currentStyle());
  who.setAttribute("aria-label", `Your profile: ${p.name.trim() || p.label}, writing in ${handName(currentStyle())}`);
  who.querySelector("img").src = imageOf(currentStyle());
  drawView();
}
function handName(style) {
  for (const g of styleChoices()) for (const i of g.items) if (i.value === style) return i.name;
  return style;
}

function drawView() {
  const p = active();
  $("profiles").replaceChildren(...book.list.map((q) => {
    const label = document.createElement("label");
    label.className = "profile-pick";
    label.innerHTML = `<input type="radio" name="profile"><span><b></b><small></small></span>`;
    label.querySelector("input").value = q.id;
    label.querySelector("input").checked = q.id === p.id;
    label.querySelector("b").textContent = q.label;
    label.querySelector("small").textContent = q.name ? `Writes "${q.name}"` : "No name yet";
    return label;
  }));
  $("profiles-box").hidden = book.list.length < 2;
  if (document.activeElement !== $("profile-label")) $("profile-label").value = p.label;
  if (document.activeElement !== $("profile-name")) $("profile-name").value = p.name;
  fillMenu($("profile-hand"));
  $("profile-hand").value = currentStyle();
  $("profile-hand-img").src = imageOf(currentStyle());
  $("profile-ink").value = p.ink;
  if (p.pen) $("profile-pen").value = p.pen;
  $("profile-size").value = p.size;
  $("profile-joined").value = p.joined;
  $("profile-delete").hidden = book.list.length < 2;
}

for (const pen of site.pens) $("profile-pen").add(new Option(pen, pen));
$("profile-label").addEventListener("input", (e) => update("label", e.target.value.trim() || "Me"));
$("profile-name").addEventListener("input", (e) => update("name", e.target.value));
$("profile-hand").addEventListener("change", (e) => choose(e.target.value));
for (const field of ["ink", "pen", "size", "joined"]) {
  $(`profile-${field}`).addEventListener("change", (e) => {
    update(field, field === "size" ? Number(e.target.value) : e.target.value);
    applying = true;
    apply(active());
    applying = false;
  });
}
$("profiles").addEventListener("change", (e) => {
  book.active = e.target.value;
  keep();
  applying = true;
  apply(active());
  applying = false;
  show($("profile-status"), `Now writing as ${active().label}.`);
});
$("profile-add").addEventListener("click", () => {
  const id = newId();
  book.list.push({ id, ...BLANK, label: `Profile ${book.list.length + 1}`, style: currentStyle(), pen: $("sheet-pen").value });
  book.active = id;
  keep();
  drawAll();
  $("profile-label").focus();
  $("profile-label").select();
  show($("profile-status"), "A new profile. Give it a name, and choose its handwriting and pen.");
});
$("profile-delete").addEventListener("click", () => {
  const p = active();
  if (book.list.length < 2 || !confirm(`Delete the profile "${p.label}"? Its handwriting stays saved.`)) return;
  book.list = book.list.filter((q) => q.id !== p.id);
  book.active = book.list[0].id;
  keep();
  applying = true;
  apply(active());
  applying = false;
  show($("profile-status"), `Deleted. Now writing as ${active().label}.`);
});

// Saved handwriting opens in the background: apply the profile once it can be chosen.
listedStyles.then(() => {
  listedYet = true;
  if (!active().style) {
    active().style = currentStyle();
    keep();
  }
  applying = true;
  apply(active());
  applying = false;
});
drawAll();
