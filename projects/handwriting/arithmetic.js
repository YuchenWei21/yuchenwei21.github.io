// Recalculates the steps in a written-out calculation. Language models are good at choosing the steps and bad at the sums.
//     wrongSums("[OH⁻] = 1.0 × 10⁻¹⁴ / 0.25 = 4.0 × 10⁻¹³ M")  ->  [{ sum: "1.0 × 10⁻¹⁴ / 0.25", said: "4.0 × 10⁻¹³", is: "4.0 × 10⁻¹⁴" }]
// Only what it understands completely is checked; anything with unknown letters in it is left alone.
const UP = "⁰¹²³⁴⁵⁶⁷⁸⁹", raised = (s) => [...s].map((c) => (UP.includes(c) ? UP.indexOf(c) : { "⁻": "-", "⁺": "+", "·": ".", "˙": "." }[c] ?? c)).join("");
const NAME = "(?:mol|mmol|atm|kPa|Pa|kJ|kg|mg|km|cm|mm|mL|min|Hz|cal|kcal|°\\s?[CF]|[mgLJNWVAKMhs]|hours?|minutes?|seconds?|meters?|grams?|%)[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]*";
const UNIT = new RegExp(`([\\d)⁰¹²³⁴⁵⁶⁷⁸⁹])\\s*${NAME}(?:\\s?[/·]\\s?${NAME})*(?![a-zA-Z(])`, "g");

function plain(text) {
  return text.replace(/[−–—‑]/g, "-").replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/log₁₀|log10/g, "log").replace(/½/g, "0.5").replace(/¼/g, "0.25").replace(/¾/g, "0.75")
    .replace(/log/g, "§").replace(UNIT, "$1") // units don't change the sum
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+(?:[·˙][⁰¹²³⁴⁵⁶⁷⁸⁹]+)?/g, (m) => `^(${raised(m)})`)
    .replace(/([\d)])\s*[×✕*·⋅]\s*(?=[\d.(√§-])/g, "$1*").replace(/([\d)])\s+x\s+(?=[\d(√])/g, "$1*").replace(/÷/g, "/").replace(/\[/g, "(").replace(/\]/g, ")")
    .replace(/\s+/g, "");
}

// A small calculator: + - * / ^ √ log and brackets. Returns NaN for anything else.
function calculate(source) {
  let at = 0;
  const eat = (c) => source[at] === c && ++at;
  const fail = () => { throw new Error("not a sum"); };
  function atom() {
    if (eat("(")) { const v = sum(); return eat(")") ? v : fail(); }
    if (eat("√")) return Math.sqrt(atom());
    if (eat("§")) return Math.log10(atom());
    const m = /^(?:\d+\.?\d*|\.\d+)/.exec(source.slice(at));
    if (!m) fail();
    at += m[0].length;
    return Number(m[0]);
  }
  function power() {
    if (eat("-")) return -power();
    if (eat("+")) return power();
    let v = atom();
    while (eat("^")) v = v ** (source[at] === "-" ? (at++, -atom()) : atom());
    return v;
  }
  // "a × 10^b" is one number, so 1.0 × 10⁻¹⁴ / 5.0 × 10⁻² divides by all of it, as people mean it.
  function number() {
    const from = at, v = power();
    const m = /^\*10\^\(?(-?\+?\d+)\)?/.exec(source.slice(at));
    if (m && /^-?[\d.]+$/.test(source.slice(from, at))) { at += m[0].length; return v * 10 ** Number(m[1]); }
    return v;
  }
  function product() {
    let v = number();
    for (;;) {
      if (eat("*")) v *= number();
      else if (eat("/")) v /= number();
      else if (/[(√]/.test(source[at] ?? "")) v *= number();
      else return v;
    }
  }
  function sum() {
    let v = product();
    for (;;) {
      if (eat("+")) v += product();
      else if (eat("-")) v -= product();
      else return v;
    }
  }
  try {
    const v = sum();
    return at === source.length ? v : NaN;
  } catch {
    return NaN;
  }
}

const isSum = (s) => /[+/√§]|\)\(|[\d)]-|\*(?!10\^)|\^(?!\(?[-+]?\d+\)?$)|\)\^/.test(s) || /^10\^/.test(s);
const digitsOf = (s) => (/^-?0*\.?0*([\d.]*)/.exec(s)?.[1] ?? "").replace(".", "").length || 1;

export function show(value, digits) {
  if (value === 0) return "0";
  const n = Math.floor(Math.log10(Math.abs(value)) + 1e-9);
  if (n >= -2 && n < 5) return String(Number(value.toPrecision(digits)).toFixed(Math.max(digits - 1 - n, 0)));
  const [m, e] = value.toExponential(digits - 1).split("e");
  return `${m} × 10${[...String(Number(e))].map((c) => (c === "-" ? "⁻" : UP[c])).join("")}`;
}

export function wrongSums(text) {
  const wrong = [];
  for (const statement of String(text).split(/\n|;|→|⇒|,\s|\.\s|:\s/)) {
    const parts = statement.split(/[=≈]/).map((raw) => ({ raw: raw.trim(), clean: plain(raw) }));
    for (let i = 0; i + 1 < parts.length; i++) {
      const [a, b] = [parts[i], parts[i + 1]];
      if (!isSum(a.clean)) continue;
      const is = calculate(a.clean), said = calculate(b.clean);
      if (!Number.isFinite(is) || !Number.isFinite(said)) continue;
      const digits = Math.min(Math.max(digitsOf(b.clean), 1), 6);
      const rounding = is ? 10 ** (Math.floor(Math.log10(Math.abs(is))) - digits + 1) : 0.01;
      const exact = /^[\d+*()-]+$/.test(a.clean) && /^-?\d+$/.test(b.clean) && Math.abs(is) < 1e5; // whole numbers: no rounding
      if (Math.abs(is - said) <= (exact ? 0.01 : Math.max(1.2 * rounding, 0.02 * Math.abs(is)))) continue;
      wrong.push({ sum: a.raw, said: isSum(b.clean) ? b.raw : b.raw.replace(/\s*[a-zA-Z(][^×]*$/, ""), is: show(is, Math.max(digits, 2)) });
    }
  }
  return wrong;
}
