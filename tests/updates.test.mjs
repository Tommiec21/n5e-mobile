import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import test, { beforeEach } from "node:test";
import { freshChoices } from "../src/build/choices.js";
import { buildLevel1 } from "../src/build/level1.js";
import { applyRefresh, planRefresh } from "../src/build/refresh.js";
import { fromLink, manifest, pack, setContentReader, setInstalled } from "../src/content/index.js";
import { installedContent } from "../src/content/installed.js";
import { createUpdates, findUpdate, SOURCE } from "../src/content/updates.js";
import { createStore, newRecord } from "../src/store/characters.js";
import { browserDisk } from "../src/store/disk.js";

const read = async f => JSON.parse(await fs.readFile(path.join(import.meta.dirname, "../public/content", f), "utf8"));
let served, asked;
globalThis.fetch = async url => { const f = String(url).slice(SOURCE.length); asked.push(f); return served.has(f) ? new Response(served.get(f)) : new Response("", { status: 404 }); };

/** Publish the bundled content with edits, as version 9.0.0. edits: {pack: docs => docs} */
async function publish(edits, over = {}) {
  const man = await read("manifest.json");
  for ( const p of man.packs ) {
    p.file = `${p.name}.${p.hash.slice(0, 12)}.json`;
    if ( !edits[p.name] ) continue;
    const docs = edits[p.name](await read(`${p.name}.json`)), text = JSON.stringify(docs);
    p.hash = crypto.createHash("sha256").update(text).digest("hex"); p.count = docs.length; p.file = `${p.name}.${p.hash.slice(0, 12)}.json`;
    served.set(p.file, text);
  }
  served.set("manifest.json", JSON.stringify({ ...man, version: "9.0.0", ...over }));
}
beforeEach(() => { served = new Map(); asked = []; setContentReader(read); setInstalled(installedContent(new IDBFactory())); });

test("an update is announced, downloads only what changed, and survives reopening the app", async () => {
  const idb = new IDBFactory(); setInstalled(installedContent(idb));
  await publish({ jutsu: docs => docs.map(d => (d.name === "Fire Release: Fireball" ? { ...d, name: "Fire Release: Great Ball" } : d)) });
  const u = createUpdates(); await u.load(); await u.check();
  assert.equal(u.get().status, "available");
  assert.deepEqual(u.get().update.changed, ["jutsu"]);
  assert.ok(!(await pack("jutsu")).some(d => d.name === "Fire Release: Great Ball"), "nothing changes before the player agrees");
  assert.deepEqual(asked, ["manifest.json"]);
  await u.install();
  assert.deepEqual([u.get().status, u.get().version, asked.length], ["updated", "9.0.0", 2]);
  setInstalled(installedContent(idb));
  const doc = (await pack("jutsu")).find(d => d.name === "Fire Release: Great Ball");
  assert.equal((await fromLink(doc.uuid)).name, doc.name);
  assert.equal((await pack("clans")).length, (await read("clans.json")).length);
  assert.equal(await findUpdate(), null);
  // An app version that ships newer content than the download uses its own.
  setContentReader(async f => (f === "manifest.json" ? { ...await read(f), version: "10.0.0" } : read(f)));
  assert.equal((await manifest()).version, "10.0.0");
  assert.ok((await pack("jutsu")).some(d => d.name === "Fire Release: Fireball"));
});

for ( const [label, edits, over, why] of [
  ["a damaged download", { feats: d => d }, null, /damaged/],
  ["a link to a missing item", { features: d => d.slice(1) }, {}, /missing item/],
  ["an item type this app doesn't know", { feats: d => [...d, { ...d[0], _id: "NewKindOfThing01", type: "tattoo" }] }, {}, /newer version of the app/]
] ) test(`${label} is refused and the old content stays`, async () => {
  await publish(edits, over ?? {});
  if ( !over ) { const man = JSON.parse(served.get("manifest.json")), p = man.packs.find(x => x.name === "feats"); p.hash = "0".repeat(64); served.set("manifest.json", JSON.stringify(man)); }
  const before = (await manifest()).version, u = createUpdates(); await u.load(); await u.check(); await u.install();
  assert.equal(u.get().status, "available"); assert.match(u.get().error, why);
  assert.equal((await manifest()).version, before); assert.ok((await pack("features")).length);
});

test("offline: opening says nothing, a tapped check explains, and a newer format asks for a new app", async () => {
  const u = createUpdates(); await u.load(); await u.check();
  assert.deepEqual([u.get().status, u.get().error], ["idle", ""]);
  await u.check(true); assert.match(u.get().error, /connection/);
  await publish({}, { format: 2 }); await u.check(true); assert.equal(u.get().update.tooNew, true);
});

test("a character keeps its choices, lists what changed, and reopens when a pick is gone", async () => {
  const link = async (n, t, l) => (await pack(n)).find(d => d.type === t && d.name === l).uuid, ball = await link("jutsu", "jutsu", "Fire Release: Fireball"), ember = await link("jutsu", "jutsu", "Fire Release: Ember");
  const choices = { ...freshChoices(), class: await link("classes", "class", "Hunter-Nin"), clan: await link("clans", "clan", "Uchiha"), background: await link("backgrounds", "background", "Hermit"), jutsu: { class: [ball, ember] } };
  const store = createStore(browserDisk(new IDBFactory())); await store.load();
  const rec = newRecord({ name: "Ren", content: (await manifest()).version }), r = await buildLevel1(choices, { id: rec.id, name: "Ren" });
  const saved = await store.add({ ...rec, build: null, choices, actor: r.actor });
  assert.equal(await planRefresh(saved), null);
  await publish({ jutsu: docs => docs.filter(d => d.name !== "Fire Release: Ember").map(d => (d.name === "Fire Release: Fireball" ? { ...d, system: { ...d.system, description: "<p>New text</p>" } } : d)) });
  const u = createUpdates(); await u.check(); await u.install(); assert.equal(u.get().status, "updated", u.get().error);
  const plan = await planRefresh(saved);
  assert.deepEqual([plan.changed, plan.removed, plan.added], [["Fire Release: Fireball"], ["Fire Release: Ember"], []]);
  const now = await applyRefresh(store, saved, plan);
  assert.deepEqual([now.content, now.build?.step, now.actor.items.find(i => i.name === "Fire Release: Fireball").system.description], ["9.0.0", "review", "<p>New text</p>"]);
});
