// "Continue a page": a photo of a half-written page, and the same page with more text on it.
import { $, choice, download, openPhoto, pixels, python, release, setFile, show, site, siteFile, working } from "./core.js?v=bb268e07700c";
import { fillMenu, onStyleChange } from "./handwriting.js?v=bb268e07700c";
import * as ai from "./ai.js?v=bb268e07700c";

const page = $("start-page"), img = page.querySelector("img"), hand = $("start-hand");
let before = null, after = null, end = null, moved = null, letter = 0.01, photo = null, model = "";

fillMenu(hand, 1); // after "The handwriting on this page"
onStyleChange(() => fillMenu(hand, 1));
hand.addEventListener("change", () => ($("start-consent-line").hidden = hand.value !== "page"));

// ---------------------------------------------------------------- opening the photo
function mark() {
  const [x, y] = moved ?? end, here = $("start-here");
  here.style.left = `${100 * x}%`;
  here.style.top = `${100 * (y - 2.2 * letter)}%`;
  here.style.height = `${100 * 2.8 * letter}%`;
}

async function open(file) {
  const line = $("start-status");
  $("start-file").disabled = $("start-example").disabled = true;
  $("start-work").hidden = true;
  show(line, working("Looking at your page…"));
  try {
    const canvas = await openPhoto(file);
    const found = await python("open_page", ...pixels(canvas));
    if (found.error) throw new Error(found.error);
    before = new Blob([found.page], { type: "image/jpeg" });
    photo = await createImageBitmap(before); // flattened, so easier to read than the photo itself
    ({ end, letter } = found);
    moved = after = null;
    $("start-says").value = $("start-text").value = "";
    $("start-switch").hidden = true;
    [...$("start-downloads").children].forEach(release);
    $("start-downloads").replaceChildren();
    show($("start-go-status"), "");
    show($("start-ai-status"), "");
    showAfter(false);
    mark();
    show(line, `Found where your writing stops${found.ruled ? ", and the lines on the paper" : ""}.`);
    $("start-work").hidden = false;
    [model] = await ai.models();
    document.querySelectorAll("[data-ai]").forEach((el) => (el.hidden = !model));
    return true;
  } catch (e) {
    console.error(e);
    show(line, e.message, true);
  } finally {
    $("start-file").disabled = $("start-example").disabled = false;
  }
}
$("start-file").addEventListener("change", () => $("start-file").files.length && open($("start-file").files[0]));
$("start-example").addEventListener("click", async () => {
  const example = await siteFile(`example_page.jpg?v=${site.version}`, "image/jpeg").catch((e) => show($("start-status"), e.message, true));
  if (!example || !await open(example)) return;
  $("start-says").value = site.pageSays;
  $("start-text").value = site.pageGoesOn;
});
page.addEventListener("click", (e) => {
  if (page.classList.contains("after")) return;
  const r = img.getBoundingClientRect();
  moved = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  mark();
});

// ---------------------------------------------------------------- help from the AI on this computer
async function withAi(button, doing, job) {
  const line = $("start-ai-status");
  button.disabled = true;
  show(line, doing);
  try {
    show(line, await job());
  } catch (e) {
    console.error(e);
    show(line, "The AI program didn't answer. Please type the text instead.", true);
  } finally {
    button.disabled = false;
  }
}
$("start-read").addEventListener("click", () => withAi($("start-read"), "Reading your page. This can take a minute…", async () => {
  $("start-says").value = await ai.readPage(model, photo);
  return "Compare the text with your page and correct any mistakes.";
}));
$("start-suggest").addEventListener("click", () => {
  if (!$("start-says").value.trim()) return show($("start-ai-status"), "First fill in what the page says.", true);
  withAi($("start-suggest"), "Thinking of how it could go on…", async () => {
    $("start-text").value = await ai.goOn(model, $("start-says").value.trim(), $("start-idea").value.trim());
    return "A suggestion by the AI. Change it so it says what you mean.";
  });
});

// ---------------------------------------------------------------- writing
function showAfter(on) {
  document.querySelector(`input[name=start-show][value=${on ? "after" : "before"}]`).checked = true;
  page.classList.toggle("after", on);
  $("start-tip").hidden = on;
  setFile(img, "src", on ? after[0] : before);
  [...$("start-more").children].forEach(release);
  $("start-more").replaceChildren(...(on ? after.slice(1) : []).map((sheet, i) => {
    const more = Object.assign(new Image(), { alt: `Extra sheet ${i + 1}` });
    setFile(more, "src", sheet);
    return more;
  }));
}
$("start-switch").addEventListener("change", () => showAfter(choice("start-show") === "after"));

$("start-go").addEventListener("click", async () => {
  const line = $("start-go-status");
  if (!$("start-text").value.trim()) return show(line, "Please type how the page goes on.", true);
  if (hand.value === "page" && !$("start-says").value.trim()) return show(line, "Please type what the page says, so each letter can be matched.", true);
  if (hand.value === "page" && !$("start-consent").checked) return show(line, "Please confirm this is your handwriting, or that you have permission to use it.", true);
  $("start-go").disabled = true;
  show(line, working("Writing. The first time can take up to a minute…"));
  const result = await python("continue_page", hand.value, $("start-says").value, $("start-text").value, JSON.stringify(moved),
    $("start-newline").checked, $("start-clean").checked, Math.floor(Math.random() * 1e6));
  $("start-go").disabled = false;
  if (result.error) return show(line, result.error, true);
  after = result.pages.map((bytes) => new Blob([bytes], { type: "image/jpeg" }));
  $("start-switch").hidden = false;
  showAfter(true);
  show(line, `Done. ${result.note} Press the button again for another version.`);
  $("start-side").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const { pdf, error } = await python("save_continued");
  if (error) return show(line, error, true);
  [...$("start-downloads").children].forEach(release);
  $("start-downloads").replaceChildren(download("Download PDF", "page.pdf", pdf, "application/pdf"),
    ...after.map((sheet, i) => download(after.length > 1 ? `Page ${i + 1} as a picture` : "Download picture", `page_${i + 1}.jpg`, sheet, "image/jpeg")));
});
