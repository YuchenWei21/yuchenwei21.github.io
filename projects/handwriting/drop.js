// Every <input type="file"> becomes a drop zone: drag files onto it, click it, or paste a picture. While files are
// dragged over the window, the zones light up and a banner says where a drop outside them goes (the view's first
// zone). The input itself stays in the page, over the whole zone, so the keyboard and screen readers use it as usual.

const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

/** What kinds of file an input takes, in words. */
function kinds(input) {
  if (input.dataset.drop) return input.dataset.drop;
  const accept = input.accept;
  const pdf = /pdf/.test(accept), image = /image/.test(accept);
  if (/\.zip/.test(accept)) return "A .zip file you downloaded from here";
  const many = input.multiple;
  if (pdf && image) return many ? "PDF, scans or photos (JPEG, PNG, HEIC)" : "PDF or a photo";
  if (image) return many ? "Photos (JPEG, PNG, HEIC)" : "A photo (JPEG, PNG, HEIC)";
  return "A file";
}

/** Does this file match the input's accept list? */
function fits(input, file) {
  if (!input.accept) return true;
  const name = file.name.toLowerCase(), type = file.type.toLowerCase();
  return input.accept.split(",").map((a) => a.trim().toLowerCase()).some((a) =>
    a.startsWith(".") ? name.endsWith(a) : a.endsWith("/*") ? type.startsWith(a.slice(0, -1)) : type === a);
}

// Phones have nothing to drop from: there a tap opens the camera or the photo library.
const TOUCH = matchMedia("(hover: none) and (pointer: coarse)").matches;

/** What the zone asks for. */
function asks(input, chosen) {
  const many = input.multiple, one = many ? "files" : /pdf|zip/.test(input.accept) ? "a file" : "a photo";
  if (TOUCH) return `<b>${chosen ? "Chosen." : ""}</b> <u>${chosen ? "Tap to choose others" : `Tap to choose ${one}`}</u>`;
  return `<b>${chosen ? "Chosen. Drop others to replace" : `Drop ${many ? "files" : "a file"} here`}</b> or <u>choose ${many ? "files" : "one"}</u>`;
}

const size = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

function upgrade(input) {
  const zone = document.createElement("div");
  zone.className = "drop";
  input.replaceWith(zone);
  zone.innerHTML = `${ICON}<span class="drop-say">${asks(input, false)}</span>
    <span class="drop-kinds"></span><span class="drop-chosen" aria-live="polite"></span>`;
  zone.querySelector(".drop-kinds").textContent = kinds(input);
  zone.prepend(input);
  const chosen = zone.querySelector(".drop-chosen");
  let thumbs = [];

  const showChosen = () => {
    thumbs.forEach(URL.revokeObjectURL);
    thumbs = [];
    const files = [...input.files];
    zone.classList.toggle("has", files.length > 0);
    chosen.replaceChildren(...files.slice(0, 6).map((f) => {
      const item = document.createElement("span");
      item.className = "drop-file";
      if (f.type.startsWith("image/") && !/hei[cf]/.test(f.type)) {
        const img = new Image();
        img.alt = "";
        img.src = URL.createObjectURL(f);
        thumbs.push(img.src);
        item.append(img);
      }
      item.append(`${f.name} · ${size(f.size)}`);
      return item;
    }), ...(files.length > 6 ? [`and ${files.length - 6} more`] : []));
    zone.querySelector(".drop-say").innerHTML = asks(input, files.length > 0);
  };
  input.addEventListener("change", showChosen);
  zone.give = (list) => give(input, zone, list);
  zone.addEventListener("dragover", (e) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    zone.classList.add("over");
  });
  zone.addEventListener("dragleave", (e) => !zone.contains(e.relatedTarget) && zone.classList.remove("over"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    e.stopPropagation();
    zone.classList.remove("over");
    endDrag();
    zone.give(e.dataTransfer.files);
  });
}

/** Put dropped or pasted files into an input, as if they had been chosen. */
function give(input, zone, list) {
  const files = [...list], ok = files.filter((f) => fits(input, f));
  zone.querySelector(".drop-error")?.remove();
  if (!ok.length) {
    const error = document.createElement("span");
    error.className = "drop-error";
    error.setAttribute("role", "alert");
    error.textContent = `${files.length === 1 ? `"${files[0].name}" isn't` : "Those aren't"} the right kind of file here. ${kinds(input)}, please.`;
    zone.append(error);
    return;
  }
  const take = new DataTransfer();
  for (const f of input.multiple ? ok : ok.slice(0, 1)) take.items.add(f);
  input.files = take.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

// ---------------------------------------------------------------- the whole window while files are dragged
const banner = document.createElement("div");
banner.className = "drop-banner";
banner.setAttribute("aria-hidden", "true");
banner.hidden = true;
document.body.append(banner);

/** The zone a drop outside every zone goes to: the first one you can see in the open view. */
function mainZone() {
  return [...document.querySelectorAll("main .drop")].find((z) => z.offsetParent !== null && !z.querySelector("input").disabled);
}
let depth = 0;
function endDrag() {
  depth = 0;
  document.body.classList.remove("dragging");
  banner.hidden = true;
}
addEventListener("dragenter", (e) => {
  if (!e.dataTransfer?.types.includes("Files")) return;
  depth++;
  const zone = mainZone();
  if (!zone) return;
  document.body.classList.add("dragging");
  const what = zone.closest("section")?.querySelector(`label[for="${zone.querySelector("input").id}"]`)?.textContent
    ?? zone.closest(".card-box")?.querySelector("h2, .field")?.textContent ?? "";
  banner.textContent = `Drop anywhere to add it${what ? `: ${what.trim().replace(/[.:]$/, "")}` : ""}`;
  banner.hidden = false;
});
addEventListener("dragleave", () => --depth <= 0 && endDrag());
addEventListener("dragover", (e) => {
  if (!e.dataTransfer?.types.includes("Files")) return;
  e.preventDefault(); // otherwise the browser opens the file and the page is lost
  e.dataTransfer.dropEffect = mainZone() ? "copy" : "none";
});
addEventListener("drop", (e) => {
  if (!e.dataTransfer?.types.includes("Files")) return;
  e.preventDefault();
  endDrag();
  mainZone()?.give(e.dataTransfer.files);
});

// A picture pasted anywhere (not into a text box) goes to the open view's first zone.
addEventListener("paste", (e) => {
  if (e.target.closest?.("input, textarea, [contenteditable]")) return;
  const files = [...(e.clipboardData?.files ?? [])];
  const zone = mainZone();
  if (!files.length || !zone) return;
  e.preventDefault();
  zone.give(files);
  zone.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
});

export function upgradeAll(root = document) {
  root.querySelectorAll('input[type="file"]:not(.drop input)').forEach(upgrade);
}
upgradeAll();
