import { wrongSums } from "./arithmetic.js?v=8e881a66e3a9";

// Drafting answers with a vision model that runs on the visitor's own computer, through Ollama.
export const OLLAMA = "http://localhost:11434";
export const RECOMMENDED = "qwen3-vl:4b-instruct";   // read and answered as well as 8B at half the size and time (SYNC.md, 2026-12-21)
export const DOWNLOAD = "3.3 GB";     // how big RECOMMENDED is

// How to set up the AI: every <ol class="ai-steps"> on the page gets these steps, so the model is named in one place.
export function fillSetupSteps() {
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const step = (...parts) => {
    const li = document.createElement("li");
    li.append(...parts);
    return li;
  };
  const code = (text) => Object.assign(document.createElement("code"), { textContent: text });
  const link = Object.assign(document.createElement("a"), { href: "https://ollama.com", target: "_blank", rel: "noopener", textContent: "Ollama" });
  for (const list of document.querySelectorAll("ol.ai-steps")) {
    list.replaceChildren(
      step("Install the free program ", link.cloneNode(true), " and open it."),
      step("In a terminal, run ", code(`ollama pull ${RECOMMENDED}`), ` (a ${DOWNLOAD} download).`),
      ...(local ? [] : [step("Allow this website to use it: run ", code(`launchctl setenv OLLAMA_ORIGINS "${location.origin}"`), " and restart Ollama.")]),
    );
  }
}
if (typeof document !== "undefined") fillSetupSteps(); // not when eval/ai_answers.mjs runs it in Node

async function call(path, body, signal) {
  const r = await fetch(OLLAMA + path, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }
    : { signal });
  if (!r.ok) throw new Error(`The AI program answered with an error (${r.status}).`);
  return r.json();
}

// Or Claude, with the visitor's own Anthropic API key. Only when they add one, because then the worksheet is sent to
// Anthropic. The key is kept in this browser's localStorage and goes only to Anthropic.
export const CLAUDE = "claude-opus-5-5";
const SDK = "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.24.0/+esm";
const KEY = "anthropic-api-key";
export function savedKey() {
  try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } // storage can be blocked
}
export function saveKey(key) {
  if (key) localStorage.setItem(KEY, key);
  else localStorage.removeItem(KEY);
}
let sdk = null;
async function claude(messages, format, signal) {
  sdk ??= import(SDK).catch(() => {
    sdk = null;
    throw Object.assign(new Error("Claude's library couldn't be loaded. Is this computer online?"), { fatal: true });
  });
  const { default: Anthropic } = await sdk;
  const client = new Anthropic({ apiKey: savedKey(), dangerouslyAllowBrowser: true });
  const image = (data) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } });
  let r;
  try {
    r = await client.beta.messages.create({
      model: CLAUDE, max_tokens: 16000,
      messages: messages.map((m) => ({ role: m.role, content: [...(m.images ?? []).map(image), { type: "text", text: m.content || "(nothing)" }] })),
      output_config: { effort: "medium", ...(format && { format: { type: "json_schema", schema: { ...format, additionalProperties: false } } }) },
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", // if Claude declines, another Claude model answers
    }, { signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw Object.assign(new Error(e.status === 401 ? "Anthropic didn't accept the API key."
      : e.status === 429 ? "Anthropic says too many questions at once. Try again in a minute."
      : `Anthropic answered with an error${e.status ? ` (${e.status})` : ""}: ${e.error?.error?.message ?? e.message}`),
    { fatal: [401, 402, 403, 429].includes(e.status) || /credit/i.test(e.message) }); // the same for every question: stop asking
  }
  if (r.stop_reason === "refusal") throw new Error("Claude declined to answer this.");
  return r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}

// One request to whichever model was picked; returns its text. limit and temperature are for the local models.
async function chat(model, messages, { format, limit, temperature = 0, signal } = {}) {
  if (model === CLAUDE) return claude(messages, format, signal);
  return (await call("/api/chat", {
    model, messages, format, stream: false, options: { temperature, num_ctx: 8192, num_predict: limit }, // without num_ctx Ollama reserves tens of GB
  }, signal)).message.content;
}

// Models on this computer that can look at pictures. Ollama's "cloud" models are left out: they'd send the worksheet away.
export async function models() {
  try {
    const { models: all } = await call("/api/tags", null, AbortSignal.timeout(2500));
    const names = all.filter((m) => !m.remote_host && !/cloud/i.test(m.name)).map((m) => m.name);
    const able = await Promise.all(names.map((model) => call("/api/show", { model }, AbortSignal.timeout(5000))
      .then((d) => d.capabilities?.includes("vision")).catch(() => false)));
    return names.filter((_, i) => able[i]).sort((a, b) => (b === RECOMMENDED) - (a === RECOMMENDED));
  } catch {
    return [];
  }
}

const roomFor = (space) => {
  if (space.kind === "choice") {
    return `${space.several ? "all the right ones, separated by commas" : "only one"} of these: ${space.options.map((o) => o.name).join(", ")}`;
  }
  if (space.kind === "pairs") {
    const left = space.options.map((o) => o.text), right = space.targets.map((o) => o.text);
    return `${left.length} lines, one for each of ${left.join(", ")}, each written as "${left[0]} - its match", where its match `
      + `is one of ${right.join(", ")}, written exactly like that`;
  }
  if (space.kind === "label" || space.points_at) {
    return "the name of the part its pointer line points to (where the line ends, marked with the same number in an orange circle): one to three words";
  }
  if (space.kind === "blank" || space.kind === "cell") return "only a word, a number or a short phrase fits";
  const [x0, y0, x1, y1] = space.box; // in pixels at 200 per inch
  const lines = space.kind === "lines" ? space.rules.length : Math.max(1, Math.floor((y1 - y0) / 50));
  return `room for ${lines} ${lines > 1 ? "lines" : "line"} of about ${Math.floor((x1 - x0) / 20)} characters`;
};

function placesFor(spaces) {
  return spaces.map((s, i) => {
    const parts = spaces.filter((o) => o !== s && /^\d+[a-z]$/.test(o.label) && o.label.slice(0, -1) === s.label).map((o) => o.label);
    const what = parts.length ? `whatever ${s.label} asks for besides ${parts.join(", ")}, such as an explanation; don't repeat those answers, `
      : s.label.includes("#") ? "" : `the answer to ${s.label}, `;
    return `${i + 1}: ${what}${roomFor(s)}`;
  }).join("\n");
}

function prompt(question, context, spaces, picture) {
  return `You are filling in a worksheet. ${context ? `This is printed above its questions:

${context.slice(0, 4000)}

` : ""}This is one question from it:

${question}

${picture ? "The picture shows the question. The empty places to write in are outlined in orange and numbered. Read everything in the picture, such as table headings and given values, before answering.\n\n" : ""}Places to write in:
${placesFor(spaces)}

Work it out step by step, in under 200 words, without repeating yourself. Cover every quantity, explanation and justification the question asks for. Check your arithmetic, powers of ten, signs, units and significant figures. (For pH and other logarithms, the digits after the decimal point equal the number of significant figures: pH 4.32 means 4.8 × 10⁻⁵.)`;
}

const PLAIN = "Plain text only: no LaTeX, no Markdown, no headings. Write formulas like H₂O, 10⁻³, x², ×, →, ⇌, √( ).";

const clean = (room) => `Now write the clean copy to hand in, as a good student would:
- For a calculation: the formula with the numbers filled in, one step per line, ending in the value with its unit. Say what each value is. Write each result once, without a summary at the end.
- For "why", "explain", "justify" or "describe": one or two full sentences that answer it.
- Leave out notes about checking, rounding and significant figures, and anything the question doesn't ask for.
- Keep it short enough for the paper: ${room}.
- ${PLAIN}
Reply with only the text to write.`;

const fillIn = (spaces) => `Now give the text to write in each place, by its number:
${placesFor(spaces)}

- Where only a word, a number or a short phrase fits, write only that, rounded as the question asks.
- Where there's more room, write one or two full sentences, or the steps of the calculation, one per line.
- Leave out notes about checking and the numbers of the places. Never leave a place empty.
- ${PLAIN}`;

const tidy = (text) => String(text ?? "")
  .replace(/\*\*|\$/g, "").replace(/\\times/g, "×").replace(/\\(?:right)?arrow/g, "→").replace(/\\text\{([^}]*)\}/g, "$1")
  .replace(/\\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{2,}/g, "\n").replace(/^\s*→\s*/gm, "").trim();

// The part of the page with this question, with its places to write outlined and numbered.
function picture(canvas, question, spaces) {
  const [x0, y0, x1, y1] = question.box;
  const out = document.createElement("canvas");
  out.width = x1 - x0;
  out.height = y1 - y0;
  const pen = out.getContext("2d");
  pen.drawImage(canvas, -x0, -y0);
  pen.translate(-x0, 0);
  pen.lineWidth = 3;
  pen.strokeStyle = "#e07000";
  pen.font = "bold 24px sans-serif";
  spaces.forEach((s, i) => {
    if (s.kind === "choice" || s.away) return; // the options are printed there already; or it's on an answer sheet
    const [a, b, c, d] = s.box;
    pen.strokeRect(a, b - y0, c - a, d - b);
    pen.fillStyle = "#e07000";
    pen.fillText(i + 1, a + 5, b - y0 + 24);
    if (s.points_at) { // where its pointer line ends: the part to name
      const [px, py] = s.points_at;
      pen.beginPath();
      pen.arc(px, py - y0, 17, 0, 2 * Math.PI);
      pen.fillStyle = "rgba(255, 255, 255, 0.85)";
      pen.fill();
      pen.stroke();
      pen.fillStyle = "#e07000";
      pen.fillText(i + 1, px - 7 * String(i + 1).length, py - y0 + 9);
    }
  });
  return out.toDataURL("image/jpeg", 0.9).split(",")[1];
}

const small = (canvas, side) => { // a smaller copy: big photos only make the model slower
  const k = Math.min(1, side / Math.max(canvas.width, canvas.height));
  const out = document.createElement("canvas");
  out.width = Math.round(canvas.width * k);
  out.height = Math.round(canvas.height * k);
  out.getContext("2d").drawImage(canvas, 0, 0, out.width, out.height);
  return out.toDataURL("image/jpeg", 0.9).split(",")[1];
};
const ask = (model, content, images, limit, temperature = 0) => chat(model, [{ role: "user", content, images }], { limit, temperature });

// What a page of handwriting says. Line breaks stay: where a line of writing starts helps to find its words
// (typed_breaks in ingest/align.py). Keep the prompt in step with ingest/transcribe.py (the
// Python app's auto-detect): eval/read_photos.py measures it on real photos.
export const readPage = async (model, canvas) => (await ask(model, "Transcribe the handwriting in this photo exactly as written. "
  + "Keep the spelling, capitals and punctuation, even if they look like mistakes. Leave out crossed-out words and anything printed. "
  + "Output only the text, nothing else.", [small(canvas, 1800)], 1500)).split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");

// A few sentences that could come next.
export const goOn = async (model, text, idea) => tidy(await ask(model, `Someone is writing this by hand and wants to go on:

${text}

${idea ? `They want the next part to be about: ${idea}\n\n` : ""}Write the next two to four sentences in the same voice, person, tense and level of language. Continue the thought instead of repeating it. If the text stops in the middle of a sentence, finish that sentence first. Plain text only. Output only the new sentences.`, undefined, 400, 0.6));

// What a calculator says about the sums in a text, as an instruction for the model.
function corrections(texts) {
  const wrong = texts.flatMap(wrongSums).slice(0, 5);
  return wrong.length ? `A calculator found mistakes. ${wrong.map((w) => `${w.sum} is ${w.is}, not ${w.said}.`).join(" ")} Correct them, and everything that follows from them.\n\n` : "";
}

// Returns one text per space. Two steps, because the model sometimes rambles: its working is cut off at a limit, and the
// answers are asked for separately, so they always arrive.
export async function answer(model, canvas, question, signal) {
  const spaces = question.spaces;
  const keys = spaces.map((_, i) => String(i + 1));
  const see = question.picture;
  const messages = [{ role: "user", content: prompt(question.text, question.context, spaces, see), ...(see && { images: [picture(canvas, question, spaces)] }) }];
  const shape = { type: "object", properties: Object.fromEntries(keys.map((k, i) => [k, spaces[i].kind === "choice" && !spaces[i].several
    ? { type: "string", enum: spaces[i].options.map((o) => o.name) } : { type: "string" }])), required: keys };
  const say = (limit, format) => chat(model, messages, { limit, format, signal });
  const working = await say(700 + 40 * spaces.length);
  // Plain text: in JSON it leaves out the steps, and of matching pairs it kept only the first line.
  const only = spaces.length === 1 && !["blank", "cell", "choice", "label"].includes(spaces[0].kind);
  messages.push({ role: "assistant", content: working },
    { role: "user", content: corrections([working]) + (only ? clean(roomFor(spaces[0])) : fillIn(spaces)) });
  const final = only ? async () => [tidy(await say(500))] : async () => {
    const answers = JSON.parse(await say(1500, shape));
    return keys.map((k) => tidy(answers[k]));
  };
  const first = await final(), slips = corrections(first);
  if (!slips) return first;
  messages.push({ role: "assistant", content: only ? first[0] : JSON.stringify(Object.fromEntries(keys.map((k, i) => [k, first[i]]))) },
    { role: "user", content: `${slips}Give the whole answer again with that put right, in the same form.` });
  const second = await final();
  return corrections(second).length < slips.length ? second : first;
}
