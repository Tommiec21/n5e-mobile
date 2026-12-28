import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { manifest, pack, fromLink, setContentReader, shelves, shelfCount, shelfEntries } from "../src/content/index.js";
import { prepareCharacter } from "../src/engine/index.js";
import { createStore, newRecord, summary, upgrade } from "../src/store/characters.js";
import { browserDisk, fileDisk } from "../src/store/disk.js";
import { sampleRecord } from "../src/store/sample.js";
import { compareVersions } from "../src/content/version.js";

setContentReader(async f => JSON.parse(await fs.readFile(path.join(import.meta.dirname, "../public/content", f), "utf8")));

/** The Filesystem plugin's calls, over a Map. */
function memoryFs() {
  const files = new Map(), gone = () => { throw new Error("File does not exist"); };
  return { files, mkdir: async () => {}, readdir: async () => ({ files: [...files.keys()].map(p => ({ name: p.split("/")[1] })) }),
    readFile: async ({ path: p }) => (files.has(p) ? { data: files.get(p) } : gone()), writeFile: async ({ path: p, data }) => { files.set(p, data); },
    deleteFile: async ({ path: p }) => { if ( !files.delete(p) ) gone(); },
    rename: async ({ from, to }) => { files.set(to, files.get(from) ?? gone()); files.delete(from); } };
}

test("release tags sort by number, alphas before finals", () => {
  assert.deepEqual(["v0.117.1-alpha.1", "v0.9.2-alpha.10", "v0.9.2-alpha.2", "v0.117.1"].sort(compareVersions), ["v0.9.2-alpha.2", "v0.9.2-alpha.10", "v0.117.1-alpha.1", "v0.117.1"]);
});

test("every shelf's count matches what it lists, and links resolve", async () => {
  const man = await manifest();
  for ( const s of shelves ) {
    const n = (await shelfEntries(s)).reduce((t, g) => t + g.rows.length, 0);
    assert.ok(n > 0, s.key);
    assert.equal(n, shelfCount(s, man), s.key);
  }
  const cls = (await pack("classes")).find(d => d.type === "class");
  assert.equal((await fromLink(cls.system.subclasses[0]))?.type, "subclass");
  assert.equal(await fromLink("Compendium.n5e.jutsu.Item.0000000000000000"), null);
});

test("every item loads in its data model, and every class and clan pair calculates", async () => {
  const man = await manifest();
  for ( const p of man.packs ) {
    if ( p.name === "summons" ) continue;
    for ( const d of await pack(p.name) ) assert.doesNotThrow(() => prepareCharacter({ name: "x", system: {}, items: [d] }), `${p.name}: ${d.name}`);
  }
  const classes = (await pack("classes")).filter(d => d.type === "class"), clans = (await pack("clans")).filter(d => d.type === "clan");
  for ( const c of classes ) for ( const k of clans ) for ( const levels of [1, 20] ) {
    const s = prepareCharacter({ name: "x", system: {}, items: [{ ...c, system: { ...c.system, levels } }, k] }).system;
    assert.ok([s.hp.max, s.cp.max, s.ac.value, s.disciplines.nin.dc].every(Number.isFinite), `${c.name} ${k.name} ${levels}`);
  }
});

test("the sample character matches the System's numbers and isn't changed by preparing it", async () => {
  const rec = await sampleRecord(), before = JSON.stringify(rec), s = prepareCharacter(rec.actor).system;
  assert.deepEqual([s.level, s.hp.max, s.cp.max, s.ac.value, s.disciplines.nin.dc, s.skills.nin.total], [5, 50, 80, 14, 16, 10]);
  assert.equal(JSON.stringify(rec), before);
  assert.deepEqual((({ className, clan, level, status }) => ({ className, clan, level, status }))(summary(rec)), { className: "Ninjutsu Specialist", clan: "Kashu", level: 5, status: null });
});

for ( const [label, make] of [["browser", () => browserDisk(new IDBFactory())], ["phone files", () => fileDisk(memoryFs())]] ) {
  test(`${label}: create, edit, copy, delete and reopen`, async () => {
    const disk = make(), store = createStore(disk);
    await store.load();
    assert.deepEqual(store.get().characters, []);
    const a = await store.create({ name: "Mika" });
    assert.equal(summary(a).status.label, "Scores");
    // Two edits at once both land.
    await Promise.all([store.update(a.id, d => { d.actor.name = "Mika T"; }), store.update(a.id, d => { d.build.step = "class"; })]);
    const b = await store.duplicate(a.id);
    assert.equal(b.actor.name, "Mika T (copy)");
    assert.equal(b.actor._id, b.id);
    const again = createStore(disk);
    await again.load();
    assert.equal(again.get().characters.length, 2);
    assert.equal(again.find(a.id).actor.name, "Mika T");
    assert.equal(again.find(a.id).build.step, "class");
    await again.remove(a.id);
    await again.load();
    assert.deepEqual(again.get().characters.map(c => c.id), [b.id]);
    await assert.rejects(again.update(a.id, () => {}), /no longer saved/);
  });
}

test("a failed save keeps the old character, and the next save works", async () => {
  const disk = browserDisk(new IDBFactory()), store = createStore(disk), put = disk.put;
  await store.load();
  const a = await store.create({ name: "Old" });
  disk.put = async () => { throw new Error("Storage is full"); };
  await assert.rejects(store.update(a.id, d => { d.actor.name = "New"; }), /full/);
  assert.equal(store.find(a.id).actor.name, "Old");
  disk.put = put;
  await store.update(a.id, d => { d.actor.name = "New"; });
  assert.equal(store.find(a.id).actor.name, "New");
});

test("phone files: an interrupted save recovers, and a damaged file is reported without hiding the rest", async () => {
  const mem = memoryFs(), store = createStore(fileDisk(mem));
  const cut = newRecord({ name: "Cut off" }), ok = newRecord({ name: "Fine" });
  mem.files.set(`characters/${cut.id}.json.new`, JSON.stringify(cut));
  mem.files.set(`characters/${ok.id}.json`, JSON.stringify(ok));
  mem.files.set("characters/brokenbrokenbrok.json", "{\"format\":");
  await store.load();
  assert.deepEqual(store.get().characters.map(c => c.actor.name).sort(), ["Cut off", "Fine"]);
  assert.equal(store.get().problems.length, 1);
  assert.throws(() => upgrade({ ...ok, v: 99 }), /newer version/);
});
