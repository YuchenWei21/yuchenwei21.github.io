// Handwriting the visitor saved: kept in this browser only (IndexedDB), never uploaded.
// A record is {id, name, style: the style .zip as bytes, preview: a JPEG, saved: time}.
const DB = "text-to-handwriting", STORE = "styles";

let opening = null;
function db() {
  opening ??= new Promise((done, fail) => {
    if (!globalThis.indexedDB) return fail(new Error("no IndexedDB"));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => done(req.result);
    req.onerror = () => fail(req.error);
    req.onblocked = () => fail(new Error("blocked"));
  });
  return opening;
}

async function run(mode, use) {
  const store = (await db()).transaction(STORE, mode).objectStore(STORE);
  return new Promise((done, fail) => {
    const req = use(store);
    req.onsuccess = () => done(req.result);
    req.onerror = () => fail(req.error);
  });
}

/** Every saved handwriting, oldest first. Empty when the browser can't keep anything (some private windows). */
export async function all() {
  try {
    return (await run("readonly", (s) => s.getAll())).sort((a, b) => a.saved - b.saved);
  } catch (e) {
    console.warn("Saved handwriting isn't available in this browser:", e);
    return [];
  }
}

/** Save or replace a record. Throws if this browser can't keep it. */
export async function put(record) {
  await run("readwrite", (s) => s.put(record));
  navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear it when space runs low
}

export async function remove(id) {
  await run("readwrite", (s) => s.delete(id));
}

export const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
