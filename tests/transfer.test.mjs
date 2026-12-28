import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { freshChoices } from "../src/build/choices.js";
import { buildLevel1 } from "../src/build/level1.js";
import { planRefresh } from "../src/build/refresh.js";
import { pack, setContentReader } from "../src/content/index.js";
import { createStore, newRecord } from "../src/store/characters.js";
import { sampleRecord } from "../src/store/sample.js";
import { backupFile, characterFile, readFile } from "../src/store/transfer.js";

setContentReader(async f => JSON.parse(await fs.readFile(path.join(import.meta.dirname, "../public/content", f), "utf8")));
const memory = () => { const m = new Map(); return { all: async () => [...m.values()], put: async r => { m.set(r.id, structuredClone(r)); }, remove: async id => { m.delete(id); } }; };
const fresh = async () => { const s = createStore(memory()); await s.load(); return s; };

test("a character file opens on another device with everything in it", async () => {
  const rec = { ...await sampleRecord(), portrait: "data:image/jpeg;base64,AAAA", notes: "Likes ramen" }, f = characterFile(rec);
  assert.equal(f.name, "Ren Sorano.n5e.json");
  const { records, problems } = readFile(f.text), there = await fresh();
  assert.deepEqual(problems, []);
  assert.deepEqual(records[0], JSON.parse(JSON.stringify({ ...rec, choices: null })));
  assert.equal((await there.merge(records)).added.length, 1);
  assert.equal((await there.merge(records)).already.length, 1);
});

test("a changed copy of a character already here is added beside it, never over it", async () => {
  const store = await fresh(), rec = await sampleRecord();
  await store.add(rec);
  await store.update(rec.id, d => { d.actor.name = "Mine"; });
  const { added } = await store.merge(readFile(characterFile(rec).text).records);
  assert.deepEqual(store.get().characters.map(c => c.actor.name).sort(), ["Mine", "Ren Sorano (imported)"]);
  assert.ok(added[0].id !== rec.id && added[0].actor._id === added[0].id);
});

test("a backup keeps its good characters when one is damaged", async () => {
  const good = await sampleRecord(), draft = newRecord({ name: "Draft" }), bad = structuredClone(good);
  bad.actor.items[0].type = "spaceship"; bad.actor.name = "Bad";
  const { records, problems } = readFile(backupFile([good, draft, bad, { hello: 1 }]).text);
  assert.deepEqual(records.map(r => r.actor.name), ["Ren Sorano", "Draft"]);
  assert.equal(problems.length, 2);
});

test("files that aren't characters are refused, and unknown extras are dropped", async () => {
  for ( const t of ["", "hello", "null", "[]", "{}", "{\"format\":\"n5e-backup\"}", "{\"format\":\"n5e-backup\",\"v\":2,\"characters\":[]}"] ) assert.throws(() => readFile(t));
  const rec = { ...await sampleRecord(), portrait: "https://example.com/track.png", extra: 1, build: { step: "nowhere" } };
  assert.equal(readFile(JSON.stringify(rec)).problems.length, 1);
  const [r] = readFile(JSON.stringify({ ...rec, build: null })).records;
  assert.ok(r.portrait === null && !("extra" in r));
});

test("equipped gear and the stance survive a rebuild", async () => {
  const katana = (await pack("equipment")).find(d => d.name === "Katana"), who = { id: "TestCharacter001", name: "T" };
  const c = { ...freshChoices(), gear: { [katana.uuid]: 1 } }, on = i => i.name === "Katana";
  assert.equal((await buildLevel1(c, who)).actor.items.find(on).system.equipped, true);
  assert.equal((await buildLevel1({ ...c, worn: { [katana.uuid]: false } }, who)).actor.items.find(on).system.equipped, false);
});

test("a character made with newer content isn't taken back to older content", async () => {
  const rec = newRecord({ name: "New", content: "99.0.0" });
  rec.build = null; rec.choices = freshChoices();
  assert.equal(await planRefresh(rec), null);
});
