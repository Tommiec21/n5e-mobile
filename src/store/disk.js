/**
 * Where records live. In the installed Android app: one JSON file per character in the app's private
 * storage, which the phone doesn't clear to free space. In a browser: IndexedDB, asking for storage that
 * the browser won't clear by itself.
 */
import { Capacitor } from "@capacitor/core";

export function browserDisk(idb = globalThis.indexedDB) {
  let opening = null;
  const open = () => opening ??= new Promise((resolve, reject) => {
    const req = idb.open("n5e-characters", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("characters", { keyPath: "id" });
    req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); opening = null; }; db.onclose = () => { opening = null; }; resolve(db); };
    req.onerror = () => { opening = null; reject(req.error); };
  });
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("characters", mode), req = fn(tx.objectStore("characters"));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Saving was interrupted"));
    });
  };
  return {
    all: () => run("readonly", s => s.getAll()),
    put: async rec => { await run("readwrite", s => s.put(rec)); },
    remove: async id => { await run("readwrite", s => s.delete(id)); }
  };
}

/** @param {object} fs  the Capacitor Filesystem plugin */
export function fileDisk(fs, { directory = "DATA", encoding = "utf8" } = {}) {
  const dir = "characters", at = name => ({ path: `${dir}/${name}`, directory });
  let ready = null;
  const ensure = () => ready ??= fs.mkdir({ path: dir, directory, recursive: true }).catch(() => {});
  return {
    async all() {
      await ensure();
      const { files } = await fs.readdir({ path: dir, directory });
      const names = files.map(f => f.name ?? f), out = [];
      // A leftover .new file means a save was cut off: use it only when it is whole and the main file is gone or broken.
      const read = async n => { try { return JSON.parse((await fs.readFile({ ...at(n), encoding })).data); } catch { return null; } };
      for ( const id of new Set(names.filter(n => /\.json(\.new)?$/.test(n)).map(n => n.split(".")[0])) ) {
        out.push(await read(`${id}.json`) ?? await read(`${id}.json.new`) ?? { file: `${id}.json` });
      }
      return out;
    },
    /** Write beside the old file, then swap, so a crash can't leave half a character. */
    async put(rec) {
      await ensure();
      const main = `${rec.id}.json`, next = `${main}.new`;
      await fs.writeFile({ ...at(next), data: JSON.stringify(rec), encoding });
      await fs.deleteFile(at(main)).catch(() => {});
      await fs.rename({ from: `${dir}/${next}`, to: `${dir}/${main}`, directory, toDirectory: directory });
    },
    async remove(id) {
      await fs.deleteFile(at(`${id}.json.new`)).catch(() => {});
      await fs.deleteFile(at(`${id}.json`));
    }
  };
}

export async function openDisk() {
  if ( Capacitor.isNativePlatform() ) {
    const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
    return fileDisk(Filesystem, { directory: Directory.Data, encoding: Encoding.UTF8 });
  }
  return browserDisk();
}
/** Ask the browser not to clear saved characters. Browsers may say no without asking. */
export const keepStorage = () => navigator.storage?.persist?.().catch(() => false);
