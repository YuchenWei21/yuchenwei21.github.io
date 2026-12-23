// "Complete an assignment": open a worksheet, find where to write, get the answers, and write them by hand.
import { $, choice, download, OFFLINE, openPhoto, pixels, python, release, setFile, show, site, siteFile, working } from "./core.js?v=8e881a66e3a9";
import { currentStyle } from "./handwriting.js?v=8e881a66e3a9";
import * as ai from "./ai.js?v=8e881a66e3a9";
import { details } from "./profile.js?v=8e881a66e3a9";
import { wrongSums } from "./arithmetic.js?v=8e881a66e3a9";

const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/";
const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.esm.min.js"; // reads photos; ~5 MB, only then
const DPI = 200, MAX_PAGES = 10;

// {canvas, questions, img}; a question has spaces, a space has {kind, label, box, rules, text, draft, field, frame, home}.
// `home` is the page a space is on: a part with no room is on an answer sheet after the worksheet (`away`), though it
// belongs to its question.
let sheets = [];
const everySpace = () => sheets.flatMap((sheet) => sheet.questions.flatMap((q) => q.spaces));
const spacesOf = (sheet) => everySpace().filter((s) => s.home === sheet);

// ---------------------------------------------------------------- opening a worksheet
async function openPdf(data) {
  const pdfjs = await import(PDFJS + "build/pdf.min.mjs").catch((e) => { console.warn(e); throw new Error(OFFLINE); });
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + "build/pdf.worker.min.mjs";
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data, cMapUrl: PDFJS + "cmaps/", cMapPacked: true,
      standardFontDataUrl: PDFJS + "standard_fonts/", wasmUrl: PDFJS + "wasm/" }).promise;
  } catch (e) {
    throw new Error(e.name === "PasswordException" ? "This PDF is locked with a password. Save an unlocked copy first." : "Couldn't open this PDF.");
  }
  const out = [];
  for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGES); i++) {
    const page = await pdf.getPage(i);
    const size = page.getViewport({ scale: 1 }), inches = size.width / 72; // scans can claim to be posters: those count as normal paper
    const viewport = page.getViewport({ scale: DPI / 72 * (inches > 15 ? (size.width > size.height ? 11 : 8.5) / inches : 1) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const words = (await page.getTextContent()).items.filter((t) => t.str?.trim()).map((t) => {
      const [x, y] = viewport.convertToViewportPoint(t.transform[4], t.transform[5]);
      return [t.str, x, y, t.width * viewport.scale, (t.height || Math.hypot(t.transform[2], t.transform[3])) * viewport.scale];
    });
    const scanned = words.reduce((n, [text]) => n + text.trim().length, 0) < 25; // a picture of a page, without its text
    out.push(scanned ? await readPicture(canvas, true) : { canvas, words, photo: false });
  }
  out.cut = pdf.numPages > MAX_PAGES;
  return out;
}

let reader;
async function readWords(canvas) {
  const { createWorker } = (await import(TESSERACT)).default;
  reader ??= await createWorker("eng");
  const { data } = await reader.recognize(canvas, {}, { blocks: true });
  const words = [];
  for (const block of data.blocks ?? []) for (const par of block.paragraphs) for (const line of par.lines) {
    // Whole pieces of a line, split only at wide gaps: positions of single words are too shaky to sort by.
    const size = Math.max((line.rowAttributes?.rowHeight ?? line.bbox.y1 - line.bbox.y0) * 0.85, 12);
    const tilt = (line.baseline.y1 - line.baseline.y0) / Math.max(line.baseline.x1 - line.baseline.x0, 1);
    let piece = null;
    for (const w of line.words) {
      if (!/[\p{L}\p{N}]/u.test(w.text) || (w.confidence < 30 && w.text.length < 3 && !/^[a-h1-9][).]$/.test(w.text))) continue;
      if (piece && w.bbox.x0 - piece[1] - piece[3] < 1.5 * size) {
        piece[0] += " " + w.text;
        piece[3] = w.bbox.x1 - piece[1];
      } else words.push(piece = [w.text, w.bbox.x0, line.baseline.y0 + (w.bbox.x0 - line.baseline.x0) * tilt, w.bbox.x1 - w.bbox.x0, size]);
    }
  }
  return words;
}

async function readPicture(picture, scan) {
  const flat = await python("straighten", ...pixels(picture), scan);
  if (flat.error) throw new Error(flat.error);
  const canvas = document.createElement("canvas");
  canvas.width = flat.width;
  canvas.height = flat.height;
  canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(flat.pixels), flat.width, flat.height), 0, 0);
  show($("sheet-status"), "Reading the printed text…");
  return { canvas, words: await readWords(canvas), photo: true };
}

async function open(files) {
  const line = $("sheet-status");
  if (everySpace().some((s) => s.text.trim()) && !confirm("Open another worksheet? The answers on this one will be cleared.")) return;
  stopDrafting();
  $("sheet-file").disabled = $("try-example").disabled = true;
  $("work").hidden = true;
  show(line, working("Opening the worksheet…"));
  try {
    const opened = [];
    let cut = files.length > MAX_PAGES;
    for (const file of files.slice(0, MAX_PAGES)) {
      if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
        const pages = await openPdf(new Uint8Array(await file.arrayBuffer()));
        cut ||= pages.cut;
        opened.push(...pages);
      }
      else opened.push(await readPicture(await openPhoto(file), false));
    }
    cut ||= opened.length > MAX_PAGES;
    show(line, "Looking for the questions…");
    await python("clear_sheets");
    sheets = [];
    let last = 0, context = "";
    for (const { canvas, words, photo } of opened.slice(0, MAX_PAGES)) {
      const found = await python("read_sheet", ...pixels(canvas), JSON.stringify(words), last);
      if (found.error) throw new Error(found.error);
      const sheet = { canvas, questions: found.questions };
      for (const q of found.questions) {
        last = Number(q.label) || last;
        context = q.context ||= context; // a passage on page 1 belongs to the questions on page 2 as well
        q.picture ||= photo; // text read from a photo has mistakes, so the AI gets to see the question too
        q.spaces.forEach((s) => Object.assign(s, { text: "", draft: false, home: sheet }));
      }
      sheets.push(sheet);
    }
    const added = await addAnswerSheets();
    const n = everySpace().length, asked = sheets.flatMap((s) => s.questions).filter((q) => q.label).length;
    show(line, (cut ? `Only the first ${MAX_PAGES} pages are used. ` : "") + (n ? `Found ${asked} question${asked === 1 ? "" : "s"} and ${n} place${n === 1 ? "" : "s"} to write.`
      + (added ? ` Questions without room on the page are answered on ${added === 1 ? "an answer sheet" : `${added} answer sheets`} at the end.` : "")
      : "No places to write were found. Use “Add a space” to mark them yourself."));
    draw();
    const filled = fillDetails();
    if (filled) show(line, `${line.textContent} Your ${filled} ${filled.includes(" and ") ? "are" : "is"} filled in from your profile.`);
    $("work").hidden = false;
    lookForAi();
  } catch (e) {
    console.error(e);
    show(line, e.message, true);
  } finally {
    $("sheet-file").disabled = $("try-example").disabled = false;
  }
}
// "Name" and "Date" boxes at the top of a worksheet, from the profile. Returns what was filled in, in words.
function fillDetails() {
  const { name, date } = details(), done = [];
  for (const s of everySpace()) {
    const asks = (s.label ?? "").trim().toLowerCase().replace(/[:.]$/, "");
    const value = asks === "name" || asks === "student name" || asks === "full name" ? name : asks === "date" ? date : "";
    if (!value || s.text.trim() || s.kind === "choice" || s.sign) continue;
    s.put(value);
    mark(s, false);
    done.push(asks === "date" ? "date" : "name");
  }
  return [...new Set(done)].join(" and ");
}

// Parts with no room on the page (a study guide is only questions) get lines on answer sheets after the worksheet.
async function addAnswerSheets() {
  const parts = sheets.flatMap((sheet) => sheet.questions.flatMap((q) => (q.extra ?? []).map((p) => ({ ...p, q }))));
  if (!parts.length) return 0;
  const width = sheets[0].canvas.width, height = Math.round(width * 11 / 8.5);
  const { pages, error } = await python("answer_sheets", JSON.stringify(parts.map(({ label, lines }) => ({ label, lines }))), width, height);
  if (error) throw new Error(error);
  let k = 0;
  for (const page of pages) {
    const canvas = document.createElement("canvas");
    canvas.width = page.width;
    canvas.height = page.height;
    canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(page.pixels), page.width, page.height), 0, 0);
    const sheet = { canvas, questions: [], answers: true };
    for (const s of page.spaces) parts[k++].q.spaces.push(Object.assign(s, { text: "", draft: false, home: sheet, away: true }));
    sheets.push(sheet);
  }
  return pages.length;
}

// Before writing: the answer sheets again, with as many lines for each answer as it needs.
async function fitAnswerSheets() {
  const away = everySpace().filter((s) => s.away), old = sheets.filter((s) => s.answers).length;
  // In the order of the questions, and within one by label: a part moved there later (too long beside its question)
  // goes between the others, not after them.
  const question = new Map(sheets.flatMap((sheet) => sheet.questions).flatMap((q, k) => q.spaces.map((s) => [s, k])));
  away.sort((a, b) => question.get(a) - question.get(b) || a.label.length - b.label.length || (a.label > b.label) - (a.label < b.label));
  if (!away.length) {
    if (old) { // the answers moved there fit on the page again
      await python("answer_sheets", "[]", sheets[0].canvas.width, sheets[0].canvas.height, old);
      sheets = sheets.filter((s) => !s.answers);
      draw();
    }
    return;
  }
  const lines = (s) => { // about 20 pixels a letter at 200 per inch, as roomFor in ai.js says
    const per = Math.max(20, Math.floor((s.box[2] - s.box[0]) / 20 * 0.85));
    return Math.max(2, `${s.label}) ${s.text}`.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / per)), 0));
  };
  const width = sheets[0].canvas.width, height = Math.round(width * 11 / 8.5);
  const { pages, error } = await python("answer_sheets", JSON.stringify(away.map((s) => ({ label: s.label, lines: lines(s) }))), width, height, old);
  if (error) throw new Error(error);
  sheets = sheets.filter((s) => !s.answers);
  let k = 0;
  for (const page of pages) {
    const canvas = document.createElement("canvas");
    canvas.width = page.width;
    canvas.height = page.height;
    canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(page.pixels), page.width, page.height), 0, 0);
    const sheet = { canvas, questions: [], answers: true };
    for (const placed of page.spaces) Object.assign(away[k++], { box: placed.box, rules: placed.rules, home: sheet });
    sheets.push(sheet);
  }
  draw();
}

$("sheet-file").addEventListener("change", () => $("sheet-file").files.length && open([...$("sheet-file").files]));
$("try-example").addEventListener("click", async () => {
  try {
    open([await siteFile(`example.pdf?v=${site.version}`, "application/pdf")]);
  } catch (e) {
    show($("sheet-status"), e.message, true);
  }
});

// ---------------------------------------------------------------- the page with its spaces, and the list of answers
function draw() {
  $("sheets").replaceChildren(...sheets.map((sheet, i) => {
    const page = document.createElement("div");
    page.className = "page";
    sheet.img = document.createElement("img");
    sheet.img.alt = sheet.answers ? "Answer sheet" : `Worksheet page ${i + 1}`;
    sheet.page = page;
    page.append(sheet.img);
    sheet.canvas.toBlob((blob) => { sheet.blank = blob; if (choice("show") === "spaces") setFile(sheet.img, "src", blob); }, "image/jpeg", 0.92);
    return page;
  }));
  $("answers").replaceChildren(...sheets.flatMap((sheet) => sheet.questions.map((q) => questionBox(sheet, q))));
  sheets.forEach((sheet) => spacesOf(sheet).forEach((s) => frame(sheet, s)));
  $("show-switch").hidden = true;
  showWritten(false);
  $("sheet-downloads").replaceChildren();
  show($("fill-status"), "");
  show($("ai-status"), "");
  countUnchecked();
}

function questionBox(sheet, q) {
  const box = document.createElement("section");
  box.className = "question";
  const text = document.createElement("p");
  text.className = "asked";
  text.textContent = q.label ? q.text : "Top of the page";
  const note = document.createElement("p");
  note.className = "status bad";
  q.note = note;
  q.list = document.createElement("div");
  q.list.className = q.spaces.length > 3 && q.spaces.every((s) => ["cell", "blank", "label"].includes(s.kind)) ? "grid" : "";
  q.spaces.forEach((s) => q.list.append(answerField(sheet, q, s)));
  box.append(text, q.list, note);
  q.element = box;
  return box;
}

const nameOf = (s) => (s.label.includes("#") ? `Space ${s.label.split("#")[1]}` : s.label);

function approve(s) {
  const check = document.createElement("button");
  check.type = "button";
  check.className = "check";
  check.textContent = "Mark as checked";
  check.addEventListener("click", (e) => { e.preventDefault(); mark(s, false); });
  return check;
}

function answerField(sheet, q, s) {
  const label = document.createElement("label");
  label.className = "answer";
  const name = document.createElement("span");
  name.textContent = nameOf(s);
  if (s.sign) return signNote(s, name);
  if (s.kind === "choice") return choiceField(s, name);
  const small = ["blank", "cell", "label"].includes(s.kind);
  const field = document.createElement(small ? "input" : "textarea");
  if (!small) field.rows = s.kind === "pairs" ? s.options.length : Math.min(5, Math.max(1, Math.round((s.box[3] - s.box[1]) / 60)));
  if (s.kind === "pairs") field.placeholder = s.options.slice(0, 2).map((o, i) => `${o.text} - ${s.targets[(i + 1) % s.targets.length].text}`).join("\n") + "\n…";
  field.value = s.text;
  field.addEventListener("input", () => { s.text = field.value; mark(s, false); });
  field.addEventListener("focus", () => highlight(s, true));
  field.addEventListener("blur", () => highlight(s, false));
  const check = approve(s);
  label.append(name, field);
  s.put = (text) => { s.text = field.value = small ? text.replace(/\n/g, " ") : text; };
  return answerRow(s, label, field, check);
}

function answerRow(s, answer, field, check) {
  const row = document.createElement("div");
  row.className = "answer-row";
  const sums = document.createElement("p");
  sums.className = "sums";
  row.append(answer, sums, check);
  Object.assign(s, { field, row, check, sums });
  mark(s, s.draft);
  return row;
}

// Multiple choice, true or false: pick the option, and it gets circled on the page.
function choiceField(s, name) {
  const box = document.createElement("fieldset");
  box.className = "answer options";
  const title = document.createElement("legend");
  title.append(name.textContent + (s.several ? " (one or more)" : ""));
  const ticks = s.options.map((o) => {
    const label = document.createElement("label"), tick = document.createElement("input");
    tick.type = "checkbox";
    tick.value = o.name;
    tick.addEventListener("change", () => {
      if (tick.checked && !s.several) ticks.forEach((t) => { t.checked = t === tick; });
      s.text = ticks.filter((t) => t.checked).map((t) => t.value).join(", ");
      mark(s, false);
    });
    tick.addEventListener("focus", () => highlight(s, true));
    tick.addEventListener("blur", () => highlight(s, false));
    const letter = document.createElement("b");
    letter.textContent = o.name;
    label.append(tick, letter, o.text ? ` ${o.text}` : "");
    box.append(label);
    return tick;
  });
  box.prepend(title);
  s.put = (text) => {
    const said = text.toLowerCase().match(/[a-z]+/g) ?? [];
    ticks.forEach((t) => { t.checked = said.includes(t.value.toLowerCase()); });
    s.text = ticks.filter((t) => t.checked).map((t) => t.value).join(", ");
  };
  return answerRow(s, box, ticks[0], approve(s));
}

// A place for a signature: the person signs it. (Python leaves it empty too, wherever its space is moved.)
function signNote(s, name) {
  const box = document.createElement("p");
  box.className = "answer sign";
  box.tabIndex = -1;
  const title = document.createElement("b");
  title.textContent = s.label.includes("#") ? "Signature" : name.textContent;
  box.append(title, " Please sign this yourself: signatures aren't written here.");
  s.put = () => {};
  return answerRow(s, box, box, approve(s));
}

// Something the AI wrote stays marked until the person edits or approves it.
function mark(s, draft) {
  s.draft = draft;
  s.row.classList.toggle("draft", draft);
  s.check.hidden = !draft;
  s.sums.textContent = wrongSums(s.text).map((w) => `Check the sum: ${w.sum} is ${w.is}, not ${w.said}.`).join(" ");
  countUnchecked();
}
function countUnchecked() {
  const n = everySpace().filter((s) => s.draft && s.text.trim()).length;
  $("unchecked").hidden = !n;
  $("unchecked").textContent = `${n} AI answer${n === 1 ? " isn't" : "s aren't"} checked yet. The AI makes mistakes, so read ${n === 1 ? "it" : "them"} first.`;
}
function highlight(s, on) {
  s.frame?.classList.toggle("on", on);
  if (on && !matchMedia("(max-width: 1000px)").matches) s.frame?.scrollIntoView({ block: "nearest" });
}

// ---------------------------------------------------------------- moving, resizing, adding and removing spaces
function place(sheet, s) {
  const { width, height } = sheet.canvas, [x0, y0, x1, y1] = s.box;
  Object.assign(s.frame.style, { left: `${x0 / width * 100}%`, top: `${y0 / height * 100}%`, width: `${(x1 - x0) / width * 100}%`, height: `${(y1 - y0) / height * 100}%` });
}
function pick(el) {
  document.querySelectorAll(".space.picked").forEach((o) => o.classList.remove("picked"));
  el.classList.add("picked");
}
if (matchMedia("(pointer: coarse)").matches) $("drag-hint").textContent = "Tap a space to change it: drag it, or its corner. Tap it again to type.";
function frame(sheet, s) {
  const el = document.createElement("div");
  el.className = `space ${s.kind}`;
  el.innerHTML = `<span></span><button type="button" title="Remove this space">×</button><i></i>`;
  el.querySelector("span").textContent = s.label.includes("#") ? s.label.split("#")[1] : s.label;
  el.querySelector("button").setAttribute("aria-label", `Remove space ${s.label}`);
  el.querySelector("button").addEventListener("click", () => {
    for (const q of sheets.flatMap((o) => o.questions)) q.spaces = q.spaces.filter((o) => o !== s);
    el.remove();
    s.row.remove();
    countUnchecked();
  });
  s.frame = el;
  place(sheet, s);
  sheet.page.append(el);
  el.addEventListener("pointerdown", (e) => {
    if (e.target.tagName === "BUTTON" || s.kind === "pairs") return; // the lines go between the printed words: nothing to move
    const resize = e.target.tagName === "I", from = [...s.box], options = s.options.map((o) => [...o.box]), { width, height } = sheet.canvas;
    const scale = width / sheet.page.clientWidth, x = e.clientX, y = e.clientY;
    let moved = false;
    const finger = e.pointerType !== "mouse", again = el.classList.contains("picked");
    pick(el);
    el.setPointerCapture(e.pointerId);
    const move = (m) => {
      let dx = (m.clientX - x) * scale, dy = (m.clientY - y) * scale;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      moved = true;
      if (resize) {
        s.box = [from[0], from[1], Math.min(Math.max(from[2] + dx, from[0] + 40), width), Math.min(Math.max(from[3] + dy, from[1] + 36), height)].map(Math.round);
      } else {
        dx = Math.min(Math.max(dx, -from[0]), width - from[2]);
        dy = Math.min(Math.max(dy, -from[1]), height - from[3]);
        s.box = [from[0] + dx, from[1] + dy, from[2] + dx, from[3] + dy].map(Math.round);
      }
      if (s.options.length) { // the circles move with it
        const [ax, ay] = [s.box[0] - from[0], s.box[1] - from[1]];
        s.options.forEach((o, i) => { o.box = [options[i][0] + ax, options[i][1] + ay, options[i][2] + ax, options[i][3] + ay]; });
      }
      if (s.rules.length) Object.assign(s, { kind: "area", rules: [], line: null }); // no longer on its printed line
      s.on = null;
      place(sheet, s);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      if (!moved && (!finger || again)) s.field.focus(); // the first tap only shows the buttons to change the space
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up, { once: true });
    el.addEventListener("pointercancel", up, { once: true });
  });
}
$("add-space").addEventListener("click", () => {
  document.querySelector("input[name=show][value=spaces]").checked = true;
  showWritten(false);
  // On the page that's most in view, in the middle of what's visible.
  const seen = (sheet) => { const r = sheet.page.getBoundingClientRect(); return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0); };
  const sheet = sheets.reduce((a, b) => (seen(b) > seen(a) ? b : a));
  const r = sheet.page.getBoundingClientRect(), k = sheet.canvas.width / r.width;
  const y = Math.min(Math.max((innerHeight / 2 - r.top) * k, 0), sheet.canvas.height - 220);
  let q = sheet.questions.find((o) => o.added);
  if (!q) {
    q = { label: "+", text: "Added by you", added: true, box: [0, 0, sheet.canvas.width, sheet.canvas.height], spaces: [] };
    sheet.questions.push(q);
    const at = sheets.indexOf(sheet), next = sheets.slice(at + 1).flatMap((o) => o.questions)[0];
    $("answers").insertBefore(questionBox(sheet, q), next?.element ?? null);
  }
  const s = { kind: "area", label: `+${q.spaces.length + 1}`, rules: [], options: [], text: "", draft: false, home: sheet,
    box: [300, y, 1100, y + 160].map(Math.round) };
  q.spaces.push(s);
  q.list.append(answerField(sheet, q, s));
  frame(sheet, s);
  s.field.focus();
});

// ---------------------------------------------------------------- AI drafts
let drafting = null;
async function lookForAi() {
  const key = ai.savedKey(), found = [...await ai.models(), ...(key ? [ai.CLAUDE] : [])];
  $("ai-ready").hidden = !found.length;
  $("ai-missing").hidden = !!found.length;
  $("ai-model").replaceChildren(...found.map((m) => new Option(m === ai.CLAUDE ? "Claude (your API key)" : m, m)));
  $("ai-pick").hidden = found.length < 2;
  $("ai-key-forget").hidden = !key;
  $("ai-key").value = "";
  $("ai-key").placeholder = key ? "saved" : "sk-ant-…";
  if (key) $("ai-key-box").open = true;
  where();
}
function where() { // say where the worksheet goes with the model that's picked
  $("ai-where").textContent = $("ai-model").value === ai.CLAUDE
    ? "Claude reads the pages on Anthropic's computers, with your API key. It takes up to a minute for each question."
    : "It runs on this computer, so the worksheet isn't sent anywhere. It takes up to a minute for each question.";
}
$("ai-model").addEventListener("change", where);
$("ai-again").addEventListener("click", lookForAi);
$("ai-key-save").addEventListener("click", () => {
  const key = $("ai-key").value.trim();
  if (!key) return show($("ai-status"), "Please paste your API key first.", true);
  try { ai.saveKey(key); } catch { return show($("ai-status"), "This browser won't save the key.", true); }
  lookForAi().then(() => {
    $("ai-model").value = ai.CLAUDE;
    where();
    show($("ai-status"), "Claude is ready. Press “Draft the answers”.");
  });
});
$("ai-key-forget").addEventListener("click", () => {
  ai.saveKey("");
  lookForAi().then(() => show($("ai-status"), "The key is forgotten."));
});
$("ai-stop").addEventListener("click", stopDrafting);
function stopDrafting() { drafting?.abort(); }

$("ai-go").addEventListener("click", async () => {
  const line = $("ai-status"), todo = sheets.flatMap((sheet) => sheet.questions
    .filter((q) => q.label && !q.added && q.spaces.some((s) => !s.sign && (!s.text.trim() || s.draft))).map((q) => [sheet, q]));
  if (!todo.length) return show(line, "Every question already has an answer.");
  const stop = drafting = new AbortController();
  $("ai-go").disabled = true;
  $("ai-stop").hidden = false;
  let failed = 0, done = 0, problem = null;
  for (const [sheet, q] of todo) {
    show(line, `Working on question ${q.label} (${done + 1} of ${todo.length})…`);
    q.element.classList.add("thinking");
    q.note.textContent = "";
    try {
      const spaces = q.spaces.filter((s) => !s.sign);
      const texts = await ai.answer($("ai-model").value, sheet.canvas, { ...q, spaces }, stop.signal);
      spaces.forEach((s, i) => {
        if (s.text.trim() && !s.draft) return; // never overwrite what the person typed
        s.put(texts[i]);
        mark(s, !!s.text);
      });
    } catch (e) {
      if (stop.signal.aborted) break;
      console.error(e);
      failed++;
      q.note.textContent = "The AI couldn't answer this one. Please type the answer.";
      if (e.fatal) { // a wrong key, no credit: every other question would fail the same way
        problem = e.message;
        q.element.classList.remove("thinking");
        break;
      }
    } finally {
      q.element.classList.remove("thinking");
    }
    done++;
  }
  drafting = null;
  $("ai-go").disabled = false;
  $("ai-stop").hidden = true;
  if (stop.signal.aborted) show(line, `Stopped after ${done} question${done === 1 ? "" : "s"}.`);
  else if (problem) show(line, `${problem} ${done ? `Drafted ${done} of ${todo.length} questions before that.` : "No answers were drafted."}`, true);
  else if (failed === todo.length) { show(line, "The AI program didn't answer.", true); lookForAi(); }
  else show(line, `Drafted ${done - failed} of ${todo.length} questions. Read each answer: the AI makes mistakes.`);
});

// ---------------------------------------------------------------- writing by hand
function showWritten(on) {
  document.querySelector(`input[name=show][value=${on ? "written" : "spaces"}]`).checked = true;
  $("sheets").classList.toggle("written", on);
  $("drag-hint").hidden = on;
  for (const sheet of sheets) {
    const picture = on ? sheet.filled : sheet.blank;
    if (picture) setFile(sheet.img, "src", picture);
  }
}
$("show-switch").addEventListener("change", () => showWritten(choice("show") === "written"));

// Every page written once. Answers moved to an answer sheet leave a note in their own place.
async function writeAll() {
  await fitAnswerSheets();
  const lists = sheets.map(spacesOf);
  const answers = lists.map((list) => list.map(({ kind, label, box, rules, line, options, targets, text, away, on }) => ({ kind, label, box, rules, line, options, targets, on,
    text: away && text.trim() ? `${label}) ${text}` : text }))); // on an answer sheet, say which question it answers
  for (const s of everySpace()) {
    if (s.from && s.text.trim()) answers[sheets.indexOf(s.from.home)].push({ kind: s.from.kind, label: s.label, box: s.from.box, rules: s.from.rules,
      line: s.from.line, options: [], targets: [], on: s.from.on, text: "See answer sheet." });
  }
  const result = await python("write_sheets", currentStyle(), JSON.stringify(answers), $("sheet-pen").value, $("sheet-ink").value,
    Number($("sheet-size").value), Math.floor(Math.random() * 1e6));
  return { result, lists };
}

$("fill").addEventListener("click", async () => {
  const line = $("fill-status");
  if (!everySpace().some((s) => s.text.trim())) return show(line, "Type at least one answer first.", true);
  $("fill").disabled = true;
  show(line, working("Writing…"));
  for (const s of everySpace()) if (s.from) { Object.assign(s, s.from); delete s.from; } // moved before: try its own place again
  let { result, lists } = await writeAll();
  // A long answer beside a short question with no room under it would be tiny: on an answer sheet instead, and a note.
  const small = result.error ? [] : result.small.map(([page, k]) => lists[page][k]).filter((s) => !s.away);
  if (small.length) {
    for (const s of small) {
      s.from = { home: s.home, box: s.box, rules: s.rules, line: s.line, on: s.on, kind: s.kind, away: false };
      Object.assign(s, { away: true, on: null, line: null, kind: "lines" });
    }
    show(line, working("Writing…"));
    ({ result, lists } = await writeAll());
  }
  $("fill").disabled = false;
  if (result.error) return show(line, result.error, true);
  result.pages.forEach((bytes, i) => (sheets[i].filled = new Blob([bytes], { type: "image/jpeg" })));
  $("show-switch").hidden = false;
  showWritten(true);
  const tight = result.tight.map(([page, k]) => lists[page][k]);
  everySpace().forEach((s) => s.row.classList.toggle("tight", tight.includes(s)));
  let note = "Done. The finished pages are above, with a button to download them.";
  const moved = everySpace().filter((s) => s.from);
  if (moved.length) note += ` Written on an answer sheet, as ${moved.length === 1 ? "it was" : "they were"} too long to write beside the question at a readable size: ${moved.map((s) => s.label).join(", ")}.`;
  if (tight.length) note += ` Too long for ${tight.length === 1 ? "its space" : "their spaces"}: ${tight.map((s) => s.label).join(", ")}. Shorten the answer or enlarge the space.`;
  const signs = result.signs.map(([page, k]) => lists[page][k].label);
  if (signs.length) note += ` Left empty, because the paper asks for a signature there: ${signs.join(", ")}. Please sign it yourself.`;
  if (result.missing.length) note += ` These characters can't be written yet and were left out: ${result.missing.join(" ")}`;
  show(line, note, tight.length > 0 || result.missing.length > 0 || signs.length > 0);
  if (!tight.length) $("paper-side").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const { pdf, error } = await python("save_sheets");
  if (error) return show(line, error, true);
  [...$("sheet-downloads").children].forEach(release);
  $("sheet-downloads").replaceChildren(download("Download PDF", "worksheet.pdf", pdf, "application/pdf"));
});

// Typed or drafted answers that haven't been written and downloaded are lost on leaving: the browser asks first.
addEventListener("beforeunload", (e) => {
  if (!sheets.some((sheet) => sheet.filled) && everySpace().some((s) => s.text.trim() && !/^(name|date)$/i.test(s.label ?? ""))) e.preventDefault();
});
