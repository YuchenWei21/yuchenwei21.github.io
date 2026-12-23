// Shared by every part of the page: talking to Python, showing files, and opening photos.
export const $ = (id) => document.getElementById(id);
export const site = JSON.parse($("site").textContent);
export const choice = (name) => document.querySelector(`input[name=${name}]:checked`).value;
const HEIC_READER = "https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/heic-to.min.js"; // only fetched for iPhone files
// Bigger photos are shrunk to save memory: to 12 megapixels, or 6 on phones and tablets (almost as good in our tests).
const MAX_PIXELS = matchMedia("(pointer: coarse)").matches ? 6e6 : 12.6e6;

// ---------------------------------------------------------------- Python (worker.js)
const worker = new Worker(`worker.js?v=${site.version}`, { type: "module" });
const waiting = new Map();
let state = "download", nextId = 0;
const FAILED = "The writing program couldn't be loaded. Check your internet connection, then reload the page.";

// A note in the corner while the writing program downloads (only if it takes a while: later visits are quick).
const note = document.createElement("div");
note.className = "loading";
note.setAttribute("role", "status");
note.hidden = true;
document.body.append(note);
const SAY = {
  download: "Getting the writing program ready… The first visit downloads about 26 MB.",
  start: "Almost ready…",
  failed: "The writing program couldn't be loaded. Check your internet connection, then reload the page.",
};
setTimeout(() => { if (state !== "ready") showStage(); }, 1500);
function showStage() {
  note.hidden = state === "ready";
  note.textContent = SAY[state] ?? "";
  note.classList.toggle("bad", state === "failed");
}

worker.onmessage = ({ data }) => {
  if (data.stage) {
    state = data.stage;
    if (!note.hidden || state === "failed") showStage();
    if (state === "failed") {
      for (const done of waiting.values()) done({ error: FAILED });
      waiting.clear();
    }
    return;
  }
  waiting.get(data.id)?.(data.result);
  waiting.delete(data.id);
};
worker.onerror = (e) => {
  console.error(e);
  worker.onmessage({ data: { stage: "failed" } });
};

export function python(job, ...args) {
  if (state === "failed") return Promise.resolve({ error: FAILED });
  const id = nextId++;
  return new Promise((done) => {
    waiting.set(id, done);
    worker.postMessage({ id, job, args });
  });
}

// ---------------------------------------------------------------- messages and files
export function show(line, text, bad = false) {
  line.textContent = text;
  line.classList.toggle("bad", bad);
}
export const working = (text) => (state === "ready" ? text : `${text} The first visit downloads about 26 MB, so this takes a little longer.`);

const links = new Map(); // element -> its file, so old ones can be released
export function setFile(el, property, bytes, type) {
  release(el);
  const url = URL.createObjectURL(bytes instanceof Blob ? bytes : new Blob([bytes], { type }));
  links.set(el, url);
  el[property] = url;
}
export function release(el) {
  if (links.has(el)) URL.revokeObjectURL(links.get(el));
  links.delete(el);
}
export function download(label, name, bytes, type) {
  const a = document.createElement("a");
  a.className = "button";
  a.textContent = label;
  a.download = name;
  setFile(a, "href", bytes, type);
  return a;
}

export const OFFLINE = "Couldn't load this. Check your internet connection, then try again.";
// One of the site's own files (an example, a test photo), as if it had been chosen on this computer.
export async function siteFile(path, type) {
  try {
    const answer = await fetch(path);
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return new File([await answer.blob()], path.split(/[/?]/).findLast((part) => part.includes(".")) ?? path, { type });
  } catch (e) {
    console.warn(e);
    throw new Error(OFFLINE);
  }
}

// ---------------------------------------------------------------- photos
export async function openPhoto(file) {
  let image;
  try {
    image = await createImageBitmap(file); // turns the photo upright too
  } catch {
    try {
      const { heicTo } = await import(HEIC_READER);
      image = await heicTo({ blob: file, type: "bitmap" });
    } catch (e) {
      console.error(e);
      throw new Error(`Couldn't open "${file.name}". Try saving the photo as a JPEG or PNG first.`);
    }
  }
  const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (image.width * image.height)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.fillStyle = "#fff"; // see-through images count as white paper
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.imageSmoothingQuality = "high";
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close?.();
  return canvas;
}
export function pixels(canvas) {
  const { data, width, height } = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  return [data, width, height];
}
