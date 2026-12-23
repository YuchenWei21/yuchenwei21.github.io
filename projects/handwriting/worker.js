// Runs the project's Python code inside the visitor's browser, away from the page so that it never freezes.
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/"; // pinned: check a page and a photo before changing it
const version = new URL(self.location).searchParams.get("v");
const say = (stage) => self.postMessage({ stage });

const ready = (async () => {
  say("download");
  const { loadPyodide } = await import(PYODIDE + "pyodide.mjs");
  const [py, code] = await Promise.all([
    loadPyodide({ indexURL: PYODIDE, packages: ["numpy", "pillow", "opencv-python"] }),
    fetch(`app.zip?v=${version}`).then((r) => {
      if (!r.ok) throw new Error(`app.zip: ${r.status}`);
      return r.arrayBuffer();
    }),
  ]);
  say("start");
  py.unpackArchive(code, "zip", { extractDir: "/app" });
  await py.runPythonAsync("import sys; sys.path.insert(0, '/app')");
  const bridge = py.pyimport("web.bridge");
  say("ready");
  return { py, bridge };
})();
ready.catch((e) => { console.error(e); say("failed"); });

// Python dictionaries and bytes -> plain JavaScript objects and Uint8Arrays.
const toJs = (result) => {
  const out = result.toJs({ dict_converter: Object.fromEntries });
  result.destroy();
  return out;
};

let queue = Promise.resolve(); // one job at a time, in order
self.onmessage = ({ data: { id, job, args } }) => {
  queue = queue.then(async () => {
    try {
      const { py, bridge } = await ready;
      const given = args.map((a) => (typeof a === "object" ? py.toPy(a) : a));
      const result = toJs(bridge[job](...given));
      given.forEach((g) => g?.destroy?.());
      self.postMessage({ id, result });
    } catch (e) {
      console.error(e);
      self.postMessage({ id, result: { error: "Something went wrong. Please reload the page and try again." } });
    }
  });
};
