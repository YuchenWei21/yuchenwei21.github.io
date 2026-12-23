// The menu, the home page and "Write a page".
import { $, download, python, release, setFile, show, site, working } from "./core.js?v=8e881a66e3a9";
import "./drop.js?v=8e881a66e3a9";
import "./profile.js?v=8e881a66e3a9";
import { currentStyle, isOwn, onStyleChange, start } from "./handwriting.js?v=8e881a66e3a9";
import "./assignment.js?v=8e881a66e3a9";
import "./continue.js?v=8e881a66e3a9";
import "./check.js?v=8e881a66e3a9";
import { openMap } from "./explore.js?v=8e881a66e3a9";
import { openTests } from "./tests.js?v=8e881a66e3a9";

// ---------------------------------------------------------------- menu: one view at a time, by address (#write)
const views = [...document.querySelectorAll("[data-view]")];
function go(first) {
  const name = views.some((v) => v.dataset.view === location.hash.slice(1)) ? location.hash.slice(1) : "home";
  if (location.hash === "#main") return;
  for (const v of views) v.hidden = v.dataset.view !== name;
  for (const a of document.querySelectorAll("#side a")) {
    if (a.getAttribute("href") === `#${name}` && !a.classList.contains("brand")) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  if (name.startsWith("uses-")) document.querySelector("#side .ideas").open = true;
  const title = document.querySelector(`[data-view=${name}] h1`).textContent;
  document.title = name === "home" ? "Text to Handwriting" : `${title} · Text to Handwriting`;
  menu(false);
  if (name === "explore") openMap();
  if (name === "tests") openTests();
  if (first !== true) {
    scrollTo(0, 0);
    $("main").focus({ preventScroll: true });
  }
}
function menu(open) {
  document.body.classList.toggle("menu-open", open);
  $("menu").setAttribute("aria-expanded", open);
}
$("menu").addEventListener("click", () => menu(!document.body.classList.contains("menu-open")));
addEventListener("keydown", (e) => e.key === "Escape" && menu(false));
addEventListener("hashchange", go);
go(true);

// ---------------------------------------------------------------- home: a line of handwriting as you type
const demo = $("demo-text");
demo.value = site.demo;
let shown = `${site.styles[0].name}|${site.demo}`, busy = false;
async function drawDemo() {
  const text = demo.value.trim() || site.demo, want = `${currentStyle()}|${text}`;
  if (busy || want === shown) return;
  busy = true;
  const result = await python("line", currentStyle(), text);
  busy = false;
  show($("demo-status"), result.error ?? "", true);
  if (result.error) return;
  shown = want;
  setFile($("demo"), "src", result.image, "image/png");
  drawDemo(); // the text may have changed meanwhile
}
demo.addEventListener("input", drawDemo);

// ---------------------------------------------------------------- write a page
for (const id of ["pen", "sheet-pen"]) for (const pen of site.pens) $(id).add(new Option(pen, pen));
// The text is kept in this browser while it's typed, so a reload or a closed tab doesn't lose it.
const DRAFT = "text-to-handwriting.text";
try { $("text").value = localStorage.getItem(DRAFT) ?? site.example; } catch { $("text").value = site.example; }
$("text").maxLength = site.maxChars;
let keeping = 0;
$("text").addEventListener("input", () => {
  const left = site.maxChars - $("text").value.length;
  $("count").textContent = left < 500 ? `${left} characters left` : "";
  clearTimeout(keeping);
  keeping = setTimeout(() => { try { localStorage.setItem(DRAFT, $("text").value); } catch { /* storage off */ } }, 400);
});
$("text").addEventListener("keydown", (e) => { // Ctrl+Enter or ⌘+Enter writes it
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !$("write-it").disabled) $("form").requestSubmit();
});
onStyleChange((style) => {
  $("highlight-line").hidden = !isOwn(style);
  drawDemo();
});
start();

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const line = $("status");
  $("write-it").disabled = true;
  show(line, working("Writing…"));
  const seed = $("seed").value === "" ? -1 : Number($("seed").value);
  const result = await python("write", currentStyle(), $("text").value, $("pen").value, $("paper").value, $("ink").value,
    Number($("size").value), Number($("variation").value), seed, $("highlight").checked, $("joined").value);
  $("write-it").disabled = false;
  if (result.error) return show(line, result.error, true);

  show(line, result.note);
  [...$("pages").children, ...$("downloads").children].forEach(release);
  $("downloads").replaceChildren();
  $("pages").replaceChildren(...result.pages.map((bytes, i) => {
    const img = document.createElement("img");
    img.alt = `Handwritten page ${i + 1} of ${result.pages.length}`;
    setFile(img, "src", bytes, "image/jpeg");
    return img;
  }));
  $("result").hidden = false;
  $("result").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

  const files = await python("save_pages");
  if (files.error) return show(line, files.error, true);
  const many = files.pngs.length > 1;
  $("downloads").replaceChildren(
    download("Download PDF", "handwriting.pdf", files.pdf, "application/pdf"),
    ...files.pngs.map((png, i) => download(many ? `Page ${i + 1} as a picture` : "Download picture",
      many ? `handwriting_page_${i + 1}.png` : "handwriting.png", png, "image/png")));
});
