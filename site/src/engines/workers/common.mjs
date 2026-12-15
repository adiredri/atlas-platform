// Shared by the engine workers. Bundled into each worker by scripts/prepare-assets.mjs.

/** Directory of the worker's own file, e.g. https://host/_f/v1/engines/ */
export function workerBase() {
  return new URL('.', self.location.href).href;
}

/**
 * Fetch an own file and report progress. Streams when the browser allows it.
 * @param {string} url
 * @param {(loaded: number, total: number) => void} [onProgress]
 * @returns {Promise<Uint8Array>}
 */
export async function fetchBytes(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !onProgress) {
    const buf = new Uint8Array(await res.arrayBuffer());
    onProgress?.(buf.length, total || buf.length);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress(loaded, total || loaded);
  }
  const out = new Uint8Array(loaded);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

/**
 * Wire a handler table to the page's request/response protocol (see ../rpc.ts).
 * Each handler receives (payload, progress) and returns the value to send back.
 * @param {Record<string, (payload: any, progress: (p: object) => void) => Promise<unknown> | unknown>} handlers
 */
export function serve(handlers) {
  self.onmessage = async (event) => {
    const { id, op, payload } = event.data;
    const progress = (p) => self.postMessage({ id, progress: p });
    try {
      const h = handlers[op];
      if (!h) throw new Error(`unknown op: ${op}`);
      const value = await h(payload, progress);
      self.postMessage({ id, ok: true, value });
    } catch (e) {
      self.postMessage({ id, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  };
}

/** Shrink a raw cell to something structured-clone-safe and JSON-friendly. */
export function normCell(v) {
  if (v === null || v === undefined) return null;
  const t = typeof v;
  if (t === 'number' || t === 'string' || t === 'boolean') return v;
  if (t === 'bigint') {
    return v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v.toString();
  }
  if (v instanceof Uint8Array) return `[blob ${v.length} bytes]`;
  if (v instanceof Date) return v.toISOString();
  try {
    return JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x));
  } catch {
    return String(v);
  }
}
