/** The bundled rules content. Each compendium loads the first time something needs it, then stays in memory. */
let fetchJson = async file => {
  const res = await fetch(`./content/${file}`);
  if ( !res.ok ) throw new Error(`Couldn't load ${file} (${res.status})`);
  return res.json();
};
/** Tests read the files from disk instead. */
export const setContentReader = fn => { fetchJson = fn; cache.clear(); };

const cache = new Map();
const once = file => {
  if ( !cache.has(file) ) cache.set(file, fetchJson(file).catch(err => { cache.delete(file); throw err; }));
  return cache.get(file);
};

export const manifest = () => once("manifest.json");
/** Every item carries its Foundry link as `uuid`. It isn't enumerable, so copies and saves leave it out. */
export const pack = name => once(`${name}.json`).then(docs => {
  if ( docs.length && !docs[0].uuid ) for ( const d of docs ) Object.defineProperty(d, "uuid", { value: `Compendium.n5e.${name}.${d.type === "npc" ? "Actor" : "Item"}.${d._id}` });
  return docs;
});

/** Find an item by its Foundry link: Compendium.n5e.<pack>.Item.<id>. Null when it isn't in the content. */
export async function fromLink(uuid) {
  const m = /^Compendium\.n5e\.([\w-]+)\.(?:Item|Actor)\.(\w{16})$/.exec(uuid ?? "");
  if ( !m ) return null;
  const docs = await pack(m[1]).catch(() => null);
  return docs?.find(d => d._id === m[2]) ?? null;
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
