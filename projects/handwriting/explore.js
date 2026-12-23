// "Explore all handwriting": a map of everybody the style space learned from. Any place on it is a handwriting.
import { $, python, setFile, show, site, working } from "./core.js?v=bb268e07700c";
import { addStyle, timesLearned } from "./handwriting.js?v=bb268e07700c";

const NAME = "From the map";
const canvas = $("map"), pen = canvas.getContext("2d");
let map = null;             // {people: [x, y, x, y, ...], styles: [{name, x, y}], mine: [x, y] or null}
let here = [0.5, 0.5], seen = 0;

function draw() {
  const size = canvas.clientWidth, k = Math.min(devicePixelRatio || 1, 2);
  if (!size || !map) return;
  canvas.width = canvas.height = size * k;
  pen.setTransform(size * k, 0, 0, size * k, 0, 0);
  const px = 1 / size;
  pen.fillStyle = "rgb(28 42 120 / .3)";
  for (let i = 0; i < map.people.length; i += 2) {
    pen.beginPath();
    pen.arc(map.people[i], map.people[i + 1], 2 * px, 0, 7);
    pen.fill();
  }
  const flag = ([x, y], text, color) => {
    pen.fillStyle = color;
    pen.beginPath();
    pen.arc(x, y, 11 * px, 0, 7);
    pen.fill();
    pen.save();                                       // text is drawn in pixels: browsers round tiny font sizes
    pen.setTransform(k, 0, 0, k, 0, 0);
    pen.fillStyle = "#fff";
    pen.font = "700 12px system-ui, sans-serif";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText(text, x * size, y * size + 0.5);
    pen.restore();
  };
  map.styles.forEach((s, i) => flag([s.x, s.y], i + 1, "#5b6484"));
  if (map.mine) flag(map.mine, "Me", "#1d6b42");
  pen.strokeStyle = "#c2410c";
  pen.lineWidth = 3 * px;
  pen.beginPath();
  pen.arc(here[0], here[1], 13 * px, 0, 7);
  pen.stroke();
}

// Only the last place asked for matters: while one line is being drawn, later ones replace each other.
let busy = false, again = false;
async function write() {
  if (!map) return;
  if (busy) return void (again = true);
  busy = true;
  do {
    again = false;
    const text = $("map-text").value.trim() || $("map-text").placeholder;
    const result = await python("map_line", here[0], here[1], text);
    show($("map-status"), result.error ?? "", !!result.error);
    $("map-line").hidden = !!result.error;
    if (result.error) continue; // (what was typed meanwhile is still tried)
    setFile($("map-line"), "src", result.image, "image/png");
    $("map-line").alt = `"${text}" in the handwriting at this place`;
  } while (again);
  busy = false;
}

function go(x, y) {
  here = [Math.min(Math.max(x, 0), 1), Math.min(Math.max(y, 0), 1)];
  show($("map-status"), "");
  draw();
  write();
}
const to = (e) => { const r = canvas.getBoundingClientRect(); go((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); to(e); });
canvas.addEventListener("pointermove", (e) => { if (canvas.hasPointerCapture(e.pointerId)) to(e); });
canvas.addEventListener("keydown", (e) => {
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!step) return;
  e.preventDefault();
  const by = e.shiftKey ? 0.08 : 0.02;
  go(here[0] + step[0] * by, here[1] + step[1] * by);
});
$("map-random").addEventListener("click", () => {
  if (!map) return;
  const i = 2 * Math.floor(Math.random() * map.people.length / 2);
  go(map.people[i], map.people[i + 1]);
});
$("map-mine").addEventListener("click", () => map?.mine && go(...map.mine));
let typing;
$("map-text").addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(write, 300); });
new ResizeObserver(draw).observe(canvas);

$("map-use").addEventListener("click", async () => {
  if (!map) return;
  const line = $("map-status");
  $("map-use").disabled = true;
  show(line, "Drawing all the letters…");
  const result = await python("use_map", here[0], here[1], NAME);
  $("map-use").disabled = false;
  if (result.error) return show(line, result.error, true);
  addStyle(NAME, new Blob([result.preview], { type: "image/png" }));
  show(line, `Done. "${NAME}" is now your chosen handwriting for pages, assignments and continued pages.`);
});

// Called each time the page is opened: someone may have learned their own handwriting since.
export async function openMap() {
  if (!site.map) return;
  if (map && seen === timesLearned()) return draw();
  const first = !map, now = timesLearned();
  if (first) show($("map-status"), working("Opening the map…"));
  const result = await python("open_map");
  if (result.error) return show($("map-status"), result.error, true);
  map = result;
  seen = now;
  $("map-mine").hidden = !map.mine;
  if (first) go(map.styles[0]?.x ?? 0.5, map.styles[0]?.y ?? 0.5);
  else draw();
}
$("no-map").hidden = !!site.map;
$("map-feature").hidden = !site.map;
$("with-map").hidden = !site.map;
