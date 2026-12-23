// Which handwriting is used, learning a new one, and the ones the visitor saved.
// A choice is a ready-made style's name, "mine" (just learned, not saved yet) or "saved:<id>".
import { $, choice, openPhoto, pixels, python, setFile, show, site, working } from "./core.js?v=bb268e07700c";
import * as store from "./saved.js?v=bb268e07700c";
import * as ai from "./ai.js?v=bb268e07700c";

const LAST = "text-to-handwriting.last"; // the choice made last time, so a saved handwriting is ready next visit
let current = site.styles[0].name;
let mineReady = false;
let mineSavedAs = null, mineChanged = false; // the saved handwriting "mine" was stored as, and whether it changed since
let latest = null; // the last learn/load result: {preview, style}, kept for saving
const saved = new Map(); // id -> {id, name, style, preview, url}
export const currentStyle = () => current;
export const hasMine = () => mineReady;
export const isOwn = (style) => style === "mine" || style.startsWith("saved:");
let learned = 0;
export const timesLearned = () => learned; // goes up when a handwriting is learned, loaded or added to
const listeners = [];
export const onStyleChange = (f) => listeners.push(f);

// ---------------------------------------------------------------- what can be chosen
const picture = (style) => (style.image.startsWith("blob:") ? style.image : `${style.image}?v=${site.version}`);
const mineInMenus = () => mineReady && (!mineSavedAs || mineChanged);

/** The choices, in groups: [{label, items: [{value, name}]}]. Used by every Handwriting menu. */
export function styleChoices() {
  const groups = [];
  const own = [...saved.values()].map((r) => ({ value: `saved:${r.id}`, name: r.name }));
  if (mineInMenus()) own.unshift({ value: "mine", name: mineSavedAs ? "My handwriting (changes not saved)" : "My handwriting (not saved)" });
  if (own.length) groups.push({ label: "My handwriting", items: own });
  groups.push({ label: "Ready-made", items: site.styles.map((s) => ({ value: s.name, name: s.name })) });
  return groups;
}

/** Fill a <select> with the choices, after any options it keeps at the start. */
export function fillMenu(select, keep = 0) {
  const was = select.value;
  while (select.options.length > keep) select.remove(keep);
  [...select.querySelectorAll("optgroup")].forEach((g) => g.remove());
  for (const group of styleChoices()) {
    const g = document.createElement("optgroup");
    g.label = group.label;
    for (const item of group.items) g.append(new Option(item.name, item.value));
    select.append(g);
  }
  if ([...select.options].some((o) => o.value === was)) select.value = was;
}

export function imageOf(style) {
  if (style === "mine") return $("learned-preview").src;
  if (style.startsWith("saved:")) return saved.get(style.slice(6))?.url ?? "";
  const preset = site.styles.find((s) => s.name === style);
  return preset ? picture(preset) : "";
}

function exists(style) {
  if (style === "mine") return mineReady;
  if (style.startsWith("saved:")) return saved.has(style.slice(6));
  return site.styles.some((s) => s.name === style);
}

export function choose(style) {
  current = exists(style) ? style : site.styles[0].name;
  try {
    localStorage.setItem(LAST, current);
  } catch { /* storage switched off: fine */ }
  refresh();
}

// ---------------------------------------------------------------- cards on "Choose a handwriting"
function card(value, name, image, into) {
  const label = document.createElement("label");
  label.className = "card";
  label.innerHTML = `<input type="radio" name="style"><span><img alt=""><b></b></span>`;
  label.querySelector("input").value = value;
  label.querySelector("img").src = image;
  label.querySelector("b").textContent = name;
  into.append(label);
  return label;
}
site.styles.forEach((style, i) => {
  card(style.name, style.name, picture(style), $("presets"));
  if (i < 4) $("strip").append(Object.assign(new Image(), { src: `${style.image}?v=${site.version}`, alt: "" }));
});

function drawSaved() {
  $("saved").replaceChildren(...[...saved.values()].map((r) => {
    const box = document.createElement("div");
    box.className = "saved-card";
    card(`saved:${r.id}`, r.name, r.url, box);
    const del = Object.assign(document.createElement("button"), { type: "button", className: "link", textContent: "Delete" });
    del.setAttribute("aria-label", `Delete ${r.name}`);
    del.addEventListener("click", () => forget(r.id));
    box.append(del);
    return box;
  }));
  $("saved-box").hidden = saved.size === 0;
}

document.querySelector("[data-view=handwriting]").addEventListener("change", (e) => {
  if (e.target.name === "style") choose(e.target.value);
  else refresh();
});

// The short "Handwriting" chooser shown on the pages that write something.
const bars = [...document.querySelectorAll("[data-hand]")].map((box, i) => {
  box.className = "hand";
  box.innerHTML = `<label class="field" for="hand-${i}">Handwriting</label><select id="hand-${i}"></select><img alt=""><a href="#handwriting">Use my own handwriting</a>`;
  const select = box.querySelector("select");
  select.addEventListener("change", () => choose(select.value));
  return { select, img: box.querySelector("img"), link: box.querySelector("a") };
});

function refresh() {
  const mineTab = choice("source") === "mine";
  if (mineTab) lookForReader();
  $("presets").hidden = mineTab;
  $("mine").hidden = !mineTab;
  $("from-photo").hidden = choice("kind") !== "photo";
  $("from-template").hidden = choice("kind") !== "template";
  $("use-it").hidden = mineTab && !mineReady && !saved.size;
  document.querySelectorAll("input[name=style]").forEach((r) => (r.checked = r.value === current));
  for (const { select, img, link } of bars) {
    fillMenu(select);
    select.value = current;
    link.hidden = mineReady || saved.size > 0;
    img.src = imageOf(current);
  }
  listeners.forEach((f) => f(current));
}

// A style found on the map: add it (or replace the last one) and choose it.
export function addStyle(name, file) {
  const old = site.styles.find((s) => s.name === name), image = URL.createObjectURL(file);
  if (old) {
    URL.revokeObjectURL(old.image);
    old.image = image;
    [...document.querySelectorAll("input[name=style]")].find((r) => r.value === name).closest("label").querySelector("img").src = image;
  } else {
    const style = { name, image };
    site.styles.push(style);
    card(name, name, image, $("presets"));
  }
  document.querySelector("input[name=source][value=preset]").checked = true;
  choose(name);
}

// ---------------------------------------------------------------- saving
function remember(record) {
  const old = saved.get(record.id);
  if (old) URL.revokeObjectURL(old.url);
  saved.set(record.id, { ...record, url: URL.createObjectURL(new Blob([record.preview], { type: "image/jpeg" })) });
}

function uniqueName(name, id) {
  const taken = new Set([...saved.values()].filter((r) => r.id !== id).map((r) => r.name));
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

function showSaveBox() {
  $("save-style").textContent = mineSavedAs && saved.has(mineSavedAs) ? "Save changes" : "Save to my handwriting";
}

$("save-style").addEventListener("click", async () => {
  const line = $("save-status");
  if (!latest?.style) return show(line, "Learn your handwriting first.", true);
  const id = mineSavedAs && saved.has(mineSavedAs) ? mineSavedAs : store.newId();
  const name = uniqueName($("save-name").value.trim() || "My handwriting", id);
  const record = { id, name, style: latest.style, preview: latest.preview, saved: saved.get(id)?.saved ?? Date.now() };
  $("save-style").disabled = true;
  try {
    await store.put(record);
  } catch (e) {
    console.error(e);
    return show(line, "This browser won't keep it (in a private window, perhaps). Use \"Download a copy\" instead.", true);
  } finally {
    $("save-style").disabled = false;
  }
  await python("keep_saved", id);
  remember(record);
  mineSavedAs = id;
  mineChanged = false;
  $("save-name").value = name;
  drawSaved();
  showSaveBox();
  choose(`saved:${id}`);
  show(line, `Saved as "${name}" in this browser, and it's now the handwriting of your profile: pages and assignments use it. You can change that in the Handwriting menu.`);
});

async function forget(id) {
  const r = saved.get(id);
  if (!r || !confirm(`Delete "${r.name}" from this browser? Download a copy first if you may want it again.`)) return;
  try {
    await store.remove(id);
  } catch (e) {
    console.error(e);
  }
  await python("forget_saved", id);
  URL.revokeObjectURL(r.url);
  saved.delete(id);
  if (mineSavedAs === id) {
    mineSavedAs = null;
    mineChanged = false;
    showSaveBox();
  }
  drawSaved();
  choose(current === `saved:${id}` ? (mineReady ? "mine" : site.styles[0].name) : current);
}

// Saved handwriting from earlier visits: shown at once, opened by Python in the background (before any later job).
let listed;
export const listedStyles = new Promise((done) => (listed = done)); // once saved handwriting can be chosen
const loading = store.all().then(async (records) => {
  for (const r of records) remember(r);
  drawSaved();
  if (records.length) document.querySelector("input[name=source][value=mine]").checked = true;
  let last = null;
  try {
    last = localStorage.getItem(LAST);
  } catch { /* storage switched off */ }
  if (last && exists(last) && last !== "mine") current = last;
  refresh();
  listed();
  for (const r of records) {
    const result = await python("keep_saved", r.id, r.style);
    if (result.error) {
      console.error(`Saved handwriting "${r.name}":`, result.error);
      saved.delete(r.id);
      drawSaved();
      if (current === `saved:${r.id}`) choose(site.styles[0].name);
      else refresh();
    }
  }
});
export const start = () => {
  refresh(); // called once the other parts are listening
  return loading;
};

// ---------------------------------------------------------------- learning
// The summary comes as simple text with **bold** parts and "- " notes.
function showSummary(text) {
  $("summary").replaceChildren(...text.split("\n\n").map((part) => {
    const p = document.createElement("p");
    part.replace(/^- /, "").split("**").forEach((bit, i) => {
      const el = i % 2 ? document.createElement("strong") : document.createTextNode("");
      el.textContent = bit;
      p.append(el);
    });
    return p;
  }));
}

function showLearned(result, addedTo = false) {
  mineReady = true;
  learned++;
  latest = { preview: result.preview, style: result.style };
  if (addedTo) mineChanged = true; // more photos for the same handwriting: "Save changes" updates it
  else {                           // a new handwriting: saved as a new one
    mineSavedAs = null;
    $("save-name").value = "My handwriting";
  }
  setFile($("learned-preview"), "src", result.preview, "image/jpeg");
  showSummary(result.summary);
  $("style-save").hidden = !result.style;
  if (result.style) setFile($("style-file"), "href", result.style, "application/zip");
  $("save-status").textContent = "";
  showSaveBox();
  $("learned").hidden = false;
  $("more").hidden = !result.ask;
  $("ask").textContent = $("more-text").value = result.ask ?? "";
  $("more-photo").value = "";
  choose("mine");
  showLetters(Boolean(result.check));
}

// ---------------------------------------------------------------- checking the learned letters
// Every sample taken from the photo, under the letter it was learned as; a click marks one as wrong.
let letterUrls = [];
async function showLetters(open) {
  const result = await python("letters");
  letterUrls.forEach((u) => URL.revokeObjectURL(u));
  letterUrls = [];
  if (result.error || !result.letters.length) return ($("check").hidden = true);
  const groups = new Map();
  for (const [c, i, png, unsure] of result.letters) {
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c).push({ i, png, unsure });
  }
  $("letters").replaceChildren(...[...groups].map(([c, samples]) => {
    const group = document.createElement("div");
    group.className = "letter-group";
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", `Your ${c}`);
    const label = document.createElement("b");
    label.textContent = c;
    group.append(label);
    for (const s of samples) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "sample" + (s.unsure ? " unsure" : "");
      button.setAttribute("aria-pressed", "false");
      button.dataset.c = c;
      button.dataset.i = s.i;
      button.title = s.unsure ? `Learned as ${c}, from a word that matched less well. Click if it isn't ${c}.` : `Learned as ${c}. Click if it isn't ${c}.`;
      const img = document.createElement("img");
      const url = URL.createObjectURL(new Blob([s.png], { type: "image/png" }));
      letterUrls.push(url);
      img.src = url;
      img.alt = `Your ${c}${s.unsure ? " (please check)" : ""}`;
      button.append(img);
      button.addEventListener("click", () => {
        button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true"));
        countMarked();
      });
      group.append(button);
    }
    return group;
  }));
  $("check").hidden = false;
  $("check").open = open;
  $("letters-status").textContent = "";
  countMarked();
}

function countMarked() {
  const n = document.querySelectorAll('#letters .sample[aria-pressed="true"]').length;
  $("remove-letters").disabled = !n;
  $("remove-letters").textContent = n ? `Remove ${n} marked letter${n > 1 ? "s" : ""}` : "Remove the marked letters";
}

$("remove-letters").addEventListener("click", async () => {
  const line = $("letters-status");
  const picks = [...document.querySelectorAll('#letters .sample[aria-pressed="true"]')].map((b) => [b.dataset.c, Number(b.dataset.i)]);
  if (!picks.length) return;
  $("remove-letters").disabled = true;
  try {
    show(line, working("Removing them…"));
    const result = await python("remove_letters", picks);
    if (result.error) return show(line, result.error, true);
    latest = { preview: result.preview, style: result.style };
    mineChanged = true;
    setFile($("learned-preview"), "src", result.preview, "image/jpeg");
    if (result.style) setFile($("style-file"), "href", result.style, "application/zip");
    $("more").hidden = !result.ask;
    $("ask").textContent = $("more-text").value = result.ask ?? "";
    showSaveBox();
    await showLetters(true);
    show(line, `Removed ${picks.length}. ${result.note} The picture above shows your handwriting without them.`.replace("  ", " "));
  } catch (e) {
    show(line, e.message, true);
  } finally {
    countMarked();
  }
});

$("learn").addEventListener("click", async () => {
  const line = $("learn-status");
  const template = choice("kind") === "template";
  const files = [...$(template ? "template" : "photo").files];
  if (!files.length) return show(line, "Please add a photo first.", true);
  if (!template && !$("photo-text").value.trim()) return show(line, "Please type what the handwriting says, so each letter can be matched.", true);
  if (!$("consent").checked) return show(line, "Please confirm this is your handwriting, or that you have permission to use it.", true);
  $("learn").disabled = true;
  try {
    show(line, "Opening the photo…");
    const photos = [];
    for (const file of files) photos.push(pixels(await openPhoto(file)));
    show(line, working("Reading your handwriting. This can take a minute, or a few on a slow phone."));
    const result = await python("learn", photos, $("photo-text").value, template, false, !template && $("more-letters").checked);
    if (result.error) return show(line, result.error, true);
    showLearned(result);
    show(line, "Done. Your handwriting is now used for pages and assignments. Save it below to keep it for next time.");
  } catch (e) {
    show(line, e.message, true);
  } finally {
    $("learn").disabled = false;
  }
});

// ---------------------------------------------------------------- "Read it for me": a local AI types what the photo says
let reader = null; // a promise of the first vision model on this computer, or of undefined
function lookForReader() {
  reader ??= ai.models().then((found) => {
    document.querySelectorAll(".read-for-me").forEach((p) => (p.hidden = !found.length));
    return found[0];
  });
}
async function readFor(input, box, button, line) {
  const file = $(input).files[0];
  if (!file) return show(line, "Please add a photo first.", true);
  const model = await reader;
  if (!model) return;
  button.disabled = true;
  try {
    show(line, "The AI is reading your photo. This takes about a minute.");
    $(box).value = await ai.readPage(model, await openPhoto(file));
    show(line, "Done. Please check the text against your photo and correct any mistakes.");
  } catch (e) {
    show(line, `The AI couldn't read it: ${e.message}`, true);
  } finally {
    button.disabled = false;
  }
}
$("photo-read").addEventListener("click", (e) => readFor("photo", "photo-text", e.target, $("photo-read-status")));
$("more-read").addEventListener("click", (e) => readFor("more-photo", "more-text", e.target, $("more-status")));

$("more-learn").addEventListener("click", async () => {
  const line = $("more-status"), file = $("more-photo").files[0];
  if (!file) return show(line, "Please add a photo first.", true);
  if (!$("more-text").value.trim()) return show(line, "Please type what the handwriting says, so each letter can be matched.", true);
  $("more-learn").disabled = true;
  try {
    show(line, "Reading your handwriting…");
    const result = await python("learn", [pixels(await openPhoto(file))], $("more-text").value, false, true, $("more-letters").checked);
    if (result.error) return show(line, result.error, true);
    showLearned(result, true);
    show(line, "Added. The picture above shows your handwriting with the new letters.");
  } catch (e) {
    show(line, e.message, true);
  } finally {
    $("more-learn").disabled = false;
  }
});

$("style-load").addEventListener("change", async () => {
  const file = $("style-load").files[0];
  if (!file) return;
  const line = $("learn-status");
  show(line, working("Opening your style…"));
  const result = await python("load_style", new Uint8Array(await file.arrayBuffer()));
  if (result.error) return show(line, result.error, true);
  showLearned(result);
  $("save-name").value = file.name.replace(/\.zip$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 40) || "My handwriting";
  show(line, "Your style is ready, and is now used for pages and assignments. Save it below to keep it in this browser.");
});

// Leaving with a learned handwriting that isn't saved loses it: the browser asks first.
addEventListener("beforeunload", (e) => {
  if (mineReady && (!mineSavedAs || mineChanged)) e.preventDefault();
});
