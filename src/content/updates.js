/**
 * Content updates. The System publishes its newest content after each release (its docs/MOBILE_CONTENT.md).
 * The app checks when it opens and tells the player; nothing is downloaded until they say so. A download
 * is checked in full before it replaces anything.
 */
import { itemModels, prepareCharacter } from "../engine/index.js";
import { installContent, manifest, pack } from "./index.js";
import { compareVersions } from "./version.js";

export const SOURCE = import.meta.env?.VITE_CONTENT_URL ?? "https://raw.githubusercontent.com/Tommiec21/n5e-system/mobile-content/";
const FORMAT = 1;
const pause = () => new Promise(r => setTimeout(r));

async function get(file, { fresh = false, wait = 60_000 } = {}) {
  const res = await fetch(SOURCE + file, { cache: fresh ? "no-store" : "default", signal: AbortSignal.timeout(wait) });
  if ( !res.ok ) throw new Error(res.status === 404 ? "The update isn't on the server yet." : `The server answered ${res.status}.`);
  return res.text();
}
const wrong = why => { const err = new Error(why); err.tooNew = true; return err; };

/** The newer content on offer, or null. @returns {Promise<{manifest, changed: string[], tooNew: boolean}|null>} */
export async function findUpdate() {
  const [now, next] = [await manifest(), JSON.parse(await get("manifest.json", { fresh: true, wait: 15_000 }))];
  if ( next?.system !== "n5e" || !Array.isArray(next.packs) ) throw new Error("The server sent something that isn't N5e content.");
  if ( compareVersions(next.version, now.version) <= 0 ) return null;
  return { manifest: next, tooNew: next.format > FORMAT, changed: next.packs.filter(p => now.packs.find(x => x.name === p.name)?.hash !== p.hash).map(p => p.name) };
}

async function sha256(text) {
  if ( !globalThis.crypto?.subtle ) return null;
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, "0")).join("");
}

/** Throws unless every item can be used by this version of the app and every link leads somewhere. */
export async function checkContent(packs, changed) {
  const ids = new Set();
  for ( const [name, docs] of packs ) {
    if ( !Array.isArray(docs) || docs.some(d => !/^\w+$/.test(d?._id) || !d.name || !d.type || !d.system) ) throw new Error(`The ${name} download is damaged.`);
    for ( const d of docs ) ids.add(`${name}.${d._id}`);
  }
  for ( const [name, docs] of packs ) {
    for ( const m of JSON.stringify(docs).matchAll(/Compendium\.n5e\.([\w-]+)\.(?:Item|Actor)\.(\w{16})/g) ) if ( !ids.has(`${m[1]}.${m[2]}`) ) throw new Error(`The update is incomplete: ${name} links to a missing item.`);
    if ( name === "summons" || !changed.includes(name) ) continue;
    for ( const [i, d] of docs.entries() ) {
      if ( !itemModels[d.type] ) throw wrong("This update needs a newer version of the app.");
      try { prepareCharacter({ _id: "check", name: "check", system: {}, items: [d] }); } catch { throw wrong(`This update needs a newer version of the app (${d.name}).`); }
      if ( i % 100 === 99 ) await pause();
    }
  }
}

/** Download, check and switch to an update. @param {(done: number, of: number) => void} [progress] */
export async function applyUpdate({ manifest: next, changed }, progress = () => {}) {
  const packs = new Map();
  let done = 0;
  progress(0, changed.length);
  for ( const p of next.packs ) {
    if ( !changed.includes(p.name) ) { packs.set(p.name, await pack(p.name)); continue; }
    if ( !/^[\w.-]+\.json$/.test(p.file) ) throw new Error("The server sent something that isn't N5e content.");
    const text = await get(p.file), hash = await sha256(text);
    if ( hash && hash !== p.hash ) throw new Error(`The ${p.name} download is damaged.`);
    packs.set(p.name, JSON.parse(text));
    progress(++done, changed.length);
  }
  await checkContent(packs, changed);
  await installContent(next, packs);
}

/** What the screens show: { status, update, error, done, of }. */
export function createUpdates() {
  let state = { status: "idle", version: null, update: null, error: "", done: 0, of: 0 }, last = 0;
  const listeners = new Set(), set = patch => { state = { ...state, ...patch }; for ( const fn of listeners ) fn(); };
  const self = {
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    get: () => state,
    load: async () => set({ version: (await manifest()).version }),
    /** @param {boolean} asked  the player tapped Check: say so when it fails or finds nothing */
    async check(asked = false) {
      if ( ["checking", "installing"].includes(state.status) || (!asked && Date.now() - last < 6 * 3600_000) ) return;
      set({ status: "checking", error: "" });
      try { const update = await findUpdate(); last = Date.now(); set({ update, status: update ? "available" : asked ? "current" : "idle" }); }
      catch ( err ) { set({ status: state.update ? "available" : "idle", error: asked ? "Couldn't check for updates. Check your connection and try again." : "" }); if ( asked ) console.warn(err); }
    },
    async install() {
      if ( state.status === "installing" || !state.update ) return;
      set({ status: "installing", error: "", done: 0, of: state.update.changed.length });
      try { await applyUpdate(state.update, (done, of) => set({ done, of })); set({ status: "updated", version: state.update.manifest.version, update: null }); }
      catch ( err ) { console.warn(err); set({ status: "available", error: `The update wasn't installed, so nothing changed. ${err.name === "TypeError" || err.name === "TimeoutError" ? "Check your connection and try again." : err.message}` }); }
    },
    /** Hide the notice until the app is opened again, or the player checks. */
    later: () => set({ status: "hidden", error: "" })
  };
  return self;
}
