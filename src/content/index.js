/**
 * The rules content in use: what was downloaded last, or what the app came with if that is newer. Each
 * compendium loads the first time something needs it, then stays in memory.
 */
import { compareVersions } from "./version.js";

let bundled = async file => {
  const res = await fetch(`./content/${file}`);
  if ( !res.ok ) throw new Error(`Couldn't load ${file} (${res.status})`);
  return res.json();
};
let installed = null, choosing = null, cache = new Map();
const reset = () => { choosing = null; cache = new Map(); };
/** Tests read the files from disk instead. */
export const setContentReader = fn => { bundled = fn; reset(); };
/** Where downloaded content is kept (installed.js). */
export const setInstalled = store => { installed = store; reset(); };

const once = (key, load) => {
  const mine = cache;
  if ( !mine.has(key) ) mine.set(key, load().catch(err => { mine.delete(key); throw err; }));
  return mine.get(key);
};
/** Which content to use. An app update that brings newer content than the last download wins. */
const choose = () => choosing ??= (async () => {
  const own = await bundled("manifest.json"), mine = await installed?.manifest().catch(() => null);
  if ( !mine || compareVersions(mine.version, own.version) <= 0 ) return { manifest: own, read: name => bundled(`${name}.json`) };
  return { manifest: mine, read: async name => (await installed.pack(name)) ?? Promise.reject(new Error(`The downloaded ${name} is missing`)) };
})().catch(err => { choosing = null; throw err; });

export const manifest = async () => (await choose()).manifest;
/** Every item carries its Foundry link as `uuid`. It isn't enumerable, so copies and saves leave it out. */
export const pack = name => once(name, async () => link(name, await (await choose()).read(name)));
const link = (name, docs) => { for ( const d of docs ) if ( !d.uuid ) Object.defineProperty(d, "uuid", { value: `Compendium.n5e.${name}.${d.type === "npc" ? "Actor" : "Item"}.${d._id}` }); return docs; };

/** Switch to a downloaded update. Nothing changes if storing it fails. */
export async function installContent(man, packs) {
  await installed.replace(man, packs);
  reset();
}

/** Find an item by its Foundry link: Compendium.n5e.<pack>.Item.<id>. Null when it isn't in the content. */
export async function fromLink(uuid) {
  const m = /^Compendium\.n5e\.([\w-]+)\.(?:Item|Actor)\.(\w{16})$/.exec(uuid ?? "");
  if ( !m ) return null;
  if ( !(await manifest()).packs.some(p => p.name === m[1]) ) return null;
  return (await pack(m[1])).find(d => d._id === m[2]) ?? null;
}

const RANKS = ["E", "D", "C", "B", "A", "S"];
const DISC = { nin: "Ninjutsu", gen: "Genjutsu", tai: "Taijutsu", buki: "Bukijutsu" };
const of = type => d => d.type === type;
const jutsuLine = d => [DISC[d.system.discipline], d.system.cost?.text].filter(Boolean).join(" · ");

/** The Library's shelves, in the order shown. */
export const shelves = [
  { key: "jutsu", label: "Jutsu", from: [["jutsu", of("jutsu")]], line: jutsuLine, ranked: true },
  { key: "clan-jutsu", label: "Clan jutsu", from: [["clans", of("jutsu")]], line: jutsuLine, ranked: true },
  { key: "classes", label: "Classes", from: [["classes", of("class")]], line: d => `${d.system.hitDie} Hit, ${d.system.chakraDie} Chakra` },
  { key: "subclasses", label: "Subclasses", from: [["classes", of("subclass")]] },
  { key: "clans", label: "Clans", from: [["clans", of("clan")]] },
  { key: "backgrounds", label: "Backgrounds", from: [["backgrounds", of("background")]] },
  { key: "class-features", label: "Class features", from: [["features", of("feat")]] },
  { key: "clan-features", label: "Clan features", from: [["clans", of("feat")]] },
  { key: "feats", label: "Feats", from: [["feats", of("feat")]] },
  { key: "stances", label: "Stances", from: [["stances", of("stance")], ["clans", of("stance")]] },
  { key: "amps", label: "Amps", from: [["amps", of("amp")]] },
  { key: "conditions", label: "Conditions", from: [["conditions", of("condition")]] },
  { key: "gear", label: "Gear", from: [["equipment", () => true]], line: d => `${d.type[0].toUpperCase()}${d.type.slice(1)} · ${d.system.price ?? 0} Ryo` }
];

/** How many entries a shelf holds, from the manifest alone (no compendium is loaded). */
export function shelfCount(shelf, man) {
  const type = { jutsu: "jutsu", "clan-jutsu": "jutsu", classes: "class", subclasses: "subclass", clans: "clan", backgrounds: "background",
    "class-features": "feat", "clan-features": "feat", feats: "feat", stances: "stance", amps: "amp", conditions: "condition" }[shelf.key];
  return shelf.from.reduce((n, [name]) => { const p = man.packs.find(x => x.name === name); return n + (type ? p?.types[type] ?? 0 : p?.count ?? 0); }, 0);
}

/** A shelf's entries as groups: jutsu by rank (E to S), everything else as one list. */
export async function shelfEntries(shelf) {
  const docs = (await Promise.all(shelf.from.map(async ([name, keep]) => (await pack(name)).filter(keep)))).flat();
  const row = d => ({ id: d._id, name: d.name, line: shelf.line?.(d) ?? "" });
  if ( !shelf.ranked ) return [{ title: "", rows: docs.map(row) }];
  return RANKS.map(r => ({ title: `${r}-Rank`, rows: docs.filter(d => d.system.rank === r).map(row) })).filter(g => g.rows.length);
}
