/**
 * Content downloaded after the app was installed, kept in the browser database (on Android too: if the
 * phone ever clears it, the app falls back to the content it came with). Everything is replaced in one step,
 * so a half-finished update can't be left behind.
 */
export function installedContent(idb = globalThis.indexedDB) {
  let opening = null;
  const open = () => opening ??= new Promise((resolve, reject) => {
    const req = idb.open("n5e-content", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files");
    req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); opening = null; }; resolve(req.result); };
    req.onerror = () => { opening = null; reject(req.error); };
  });
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("files", mode), req = fn(tx.objectStore("files"));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Storing the update was interrupted"));
    });
  };
  return {
    manifest: () => run("readonly", s => s.get("manifest")),
    pack: name => run("readonly", s => s.get(`pack:${name}`)),
    replace: (manifest, packs) => run("readwrite", s => { s.clear(); for ( const [name, docs] of packs ) s.put(docs, `pack:${name}`); return s.put(manifest, "manifest"); }),
    clear: () => run("readwrite", s => s.clear())
  };
}
