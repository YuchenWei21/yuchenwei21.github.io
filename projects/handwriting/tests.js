// "Test photos": real people's handwriting, shared with their permission, to try the learning on.
// Built from examples/tests.json by deploy/build_web.py; without it this page isn't offered.
import { $, openPhoto, pixels, python, show, site, siteFile, working } from "./core.js?v=8e881a66e3a9";
import { addStyle } from "./handwriting.js?v=8e881a66e3a9";
import * as ai from "./ai.js?v=8e881a66e3a9";

const photos = site.tests ?? [];
document.querySelector('#side a[href="#tests"]').hidden = !photos.length;

// How many of the letters the AI read right, compared with the checked text (1 − character error rate).
function lettersRight(read, checked) {
  const a = read.replace(/\s+/g, " ").trim(), b = checked.replace(/\s+/g, " ").trim();
  let row = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    const next = [j];
    for (let i = 1; i <= a.length; i++) next[i] = Math.min(row[i] + 1, next[i - 1] + 1, row[i - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return Math.max(0, 1 - row[a.length] / Math.max(1, b.length));
}
const percent = (x) => `${Math.round(100 * x)}%`;

function summaryTo(box, text) { // the learning summary's **bold** parts, as text (never as HTML)
  box.replaceChildren(...text.split("\n\n").map((part) => {
    const p = document.createElement("p");
    part.replace(/^- /, "").split("**").forEach((bit, i) => {
      const el = i % 2 ? document.createElement("strong") : document.createTextNode("");
      el.textContent = bit;
      p.append(el);
    });
    return p;
  }));
}

const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};

// ---------------------------------------------------------------- one card per photo
let model = null; // the local AI model, if there is one
const opened = new Map(); // photo number -> its canvas
async function photoOf(i) {
  if (!opened.has(i)) opened.set(i, await openPhoto(await siteFile(photos[i].image, "image/jpeg")));
  return opened.get(i);
}

const cards = photos.map((photo, i) => {
  const template = photo.kind === "template";
  const c = {
    text: make("textarea", { rows: 5, value: photo.text, id: `test-text-${i}` }),
    read: make("button", { type: "button", textContent: "Read it with AI", hidden: true }),
    learn: make("button", { type: "button", className: "main", textContent: "Learn this handwriting" }),
    status: make("p", { className: "status", role: "status" }),
    reading: make("div", { className: "reading", hidden: true }),
    result: make("div", { hidden: true }),
    preview: make("img", { className: "test-preview", alt: `New text written in ${photo.name}'s handwriting` }),
    summary: make("div"),
    use: make("button", { type: "button", textContent: "Use this handwriting" }),
    row: null,
  };
  c.result.append(c.preview, c.summary, make("p", {}, c.use));
  const label = make("label", { className: "field", htmlFor: c.text.id, textContent: "What it says" });
  const hint = make("p", { className: "hint", textContent: "Checked by hand. Change it to see how much the text matters." });
  const box = make("article", { className: "card-box test-card" },
    make("a", { href: photo.image, target: "_blank", rel: "noopener", className: "test-thumb" },
      make("img", { src: photo.thumb, alt: `${photo.name}'s ${template ? "filled-in template" : "notes"} (opens the full photo)`, loading: "lazy" })),
    make("div", { className: "test-body" },
      make("h2", { textContent: photo.name }),
      make("p", { className: "hint", textContent: `${photo.what}${template ? " (the text is known, so nothing to type)" : ""}` }),
      ...(template ? [] : [label, hint, c.text]),
      make("p", { className: "actions" }, c.learn, c.read),
      c.status, c.reading),
    c.result);
  $("test-cards").append(box);
  c.learn.addEventListener("click", () => learn(i));
  c.read.addEventListener("click", () => read(i));
  c.use.addEventListener("click", () => use(i));
  return c;
});

async function read(i) {
  const c = cards[i];
  if (!model) return null;
  c.read.disabled = true;
  try {
    show(c.status, `The AI (${model}) is reading the page. This takes about a minute.`);
    const start = performance.now();
    const text = await ai.readPage(model, await photoOf(i));
    const seconds = (performance.now() - start) / 1000, right = lettersRight(text, photos[i].text);
    c.reading.replaceChildren(make("p", {}, make("strong", { textContent: "The AI read: " }), text),
      make("p", { className: "hint", textContent: `${percent(right)} of the letters match the checked text, in ${Math.round(seconds)} s.` }));
    c.reading.hidden = false;
    if (photos[i].kind !== "template") c.text.value = text;
    show(c.status, photos[i].kind === "template" ? "" : "The AI's reading is in the box above. Learn from it to see if it's good enough.");
    return { right, seconds };
  } catch (e) {
    show(c.status, `The AI couldn't read it: ${e.message}`, true);
    return null;
  } finally {
    c.read.disabled = false;
  }
}

async function learn(i) {
  const c = cards[i], photo = photos[i], template = photo.kind === "template";
  if (!template && !c.text.value.trim()) {
    show(c.status, "Please type what the handwriting says.", true);
    return { error: "no text" };
  }
  c.learn.disabled = true;
  try {
    show(c.status, "Opening the photo…");
    const canvas = await photoOf(i);
    show(c.status, working("Learning the handwriting. This can take up to a minute."));
    const start = performance.now();
    const result = await python("learn_test", i, pixels(canvas), c.text.value, template);
    if (result.error) {
      c.result.hidden = true;
      show(c.status, result.error, true);
      return { error: result.error };
    }
    c.blob = new Blob([result.preview], { type: "image/jpeg" });
    URL.revokeObjectURL(c.preview.src);
    c.preview.src = URL.createObjectURL(c.blob);
    summaryTo(c.summary, result.summary);
    c.result.hidden = false;
    show(c.status, "Learned. Below: new text in this handwriting.");
    return { ...result.stats, seconds: (performance.now() - start) / 1000 };
  } catch (e) {
    show(c.status, e.message, true);
    return { error: e.message };
  } finally {
    c.learn.disabled = false;
  }
}

async function use(i) {
  const name = `${photos[i].name}'s handwriting`;
  const result = await python("use_test", i, name);
  if (result.error) return show(cards[i].status, result.error, true);
  addStyle(name, cards[i].blob);
  show(cards[i].status, `"${name}" is now chosen for pages and assignments, and offered in every handwriting menu.`);
}

// ---------------------------------------------------------------- all of them
$("test-all").addEventListener("click", async () => {
  const withAi = model && $("test-ai").checked;
  $("test-all").disabled = true;
  const body = $("test-table").querySelector("tbody");
  body.replaceChildren();
  $("test-table").hidden = false;
  $("test-ai-col").hidden = !withAi;
  try {
    for (const [i, photo] of photos.entries()) {
      show($("test-all-status"), `${photo.name}: ${withAi ? "reading, then learning" : "learning"} (${i + 1} of ${photos.length})…`);
      const reading = withAi ? await read(i) : null;
      const got = await learn(i);
      const cells = [photo.name, ...(withAi ? [reading ? `${percent(reading.right)} (${Math.round(reading.seconds)} s)` : "–"] : [])];
      if (got.error) cells.push("couldn't match the text", "–", "–");
      else cells.push(got.words ? `${got.words[0]} of ${got.words[1]}` : "–",
        `${got.lowercase}/26, ${got.capitals}/26, ${got.digits}/10`, `${Math.round(got.seconds)} s`);
      body.append(make("tr", {}, ...cells.map((text, k) => make(k ? "td" : "th", { textContent: text, ...(k ? {} : { scope: "row" }) }))));
    }
    show($("test-all-status"), "Done.");
  } finally {
    $("test-all").disabled = false;
  }
});

// ---------------------------------------------------------------- the local AI
async function lookForAi() {
  const found = await ai.models();
  model = found[0] ?? null;
  $("test-ai-ready").hidden = !model;
  $("test-ai-missing").hidden = !!model;
  $("test-model").replaceChildren(...found.map((m) => new Option(m, m)));
  $("test-pick").hidden = found.length < 2;
  for (const c of cards) c.read.hidden = !model;
}
$("test-model").addEventListener("change", () => (model = $("test-model").value));
$("test-ai-again").addEventListener("click", lookForAi);
let looked = false;
export function openTests() {
  if (!looked) lookForAi();
  looked = true;
}
