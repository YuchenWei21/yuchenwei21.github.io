// "Was it made here?": look for the hidden mark in a page.
import { $, openPhoto, pixels, python, show, working } from "./core.js?v=bb268e07700c";

const oneIn = (rarity) => {
  const n = 1 / rarity;
  if (n >= 1e4) return "Fewer than one in 10,000"; // rarer than we could test
  const step = 10 ** Math.max(Math.floor(Math.log10(n)), 0);
  return `About one in ${(Math.floor(n / step) * step).toLocaleString("en")}`;
};

$("check-file").addEventListener("change", async () => {
  const file = $("check-file").files[0], line = $("check-status");
  if (!file) return;
  $("check-result").hidden = true;
  $("check-file").disabled = true;
  try {
    show(line, "Opening the photo…");
    const photo = pixels(await openPhoto(file));
    show(line, working("Looking for the mark…"));
    const { error, rarity, gaps } = await python("check_page", ...photo);
    if (error) return show(line, error, true);
    show(line, `Measured ${gaps} gaps between words.`);
    const sure = rarity < 1e-3, maybe = rarity < 1e-2;
    $("check-result").classList.toggle("yes", sure);
    $("check-verdict").textContent = sure ? "Yes, almost certainly" : maybe ? "Possibly" : "No mark found";
    $("check-why").textContent = sure || maybe
      ? `The gaps fit our secret pattern. ${oneIn(rarity)} pages from somewhere else would fit it this well.${sure ? "" : " That can still be chance. A sharper photo or a longer page would tell more."}`
      : "The gaps fit our pattern no better than chance. The page was probably not made here, but that can't be ruled out.";
    $("check-result").hidden = false;
  } catch (e) {
    console.error(e);
    show(line, e.message, true);
  } finally {
    $("check-file").disabled = false;
  }
});
