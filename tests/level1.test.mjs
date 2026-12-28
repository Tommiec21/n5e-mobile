import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { freshChoices, toggle } from "../src/build/choices.js";
import { buildLevel1, jutsuTrouble } from "../src/build/level1.js";
import { fromLink, pack, setContentReader } from "../src/content/index.js";
import { prepareCharacter } from "../src/engine/index.js";

setContentReader(async f => JSON.parse(await fs.readFile(path.join(import.meta.dirname, "../public/content", f), "utf8")));
const who = { id: "TestCharacter001", name: "Test" };
const link = async (name, type, label) => (await pack(name)).find(d => d.type === type && d.name === label).uuid;

/** Make every open choice, taking the first options offered, until nothing is left to choose. */
async function fill(start) {
  let c = { ...start }, r;
  c.scores = { ...c.scores, pointBuy: [8, 14, 13, 15, 13, 12] };
  for ( let round = 0; round < 12; round++ ) {
    r = await buildLevel1(c, who);
    if ( !r.problems.length && r.jutsu.used === r.jutsu.max ) return { c, r };
    for ( const s of r.classSteps ) if ( s.picked.length < s.count ) c.classPicks = { ...c.classPicks, [s.id]: s.options.slice(0, s.count).map(o => o.value) };
    c.clanPlus = ["int", "con"];
    if ( r.clan ) {
      // Clan skills must differ, and Self-Taught wants proficient skills.
      const taken = new Set(Object.values(c.clanPicks).flat()), prof = new Set(Object.entries(r.prepared.system.skills).filter(([, s]) => s.isProficient).map(([k]) => k));
      for ( const f of r.clan.fields ) if ( f.picked.length < f.count || r.problems.some(p => /Self-Taught|different skills/.test(p.text)) ) {
        const from = f.id === "self-taught" ? f.options.filter(o => prof.has(o.value)) : f.options.filter(o => f.kind !== "skill" || !taken.has(o.value));
        if ( f.picked.length < f.count || f.id === "self-taught" ) { const got = from.slice(0, f.count).map(o => o.value); got.forEach(v => taken.add(v)); c.clanPicks = { ...c.clanPicks, [f.id]: got }; }
      }
    }
    if ( r.background ) {
      const b = r.background, got = b.slots.map(s => s.options.length === 1 ? s.options[0].value : "");
      c.bgSkills = b.slots.map((s, i) => got[i] || (got[i] = s.options.find(o => !got.includes(o.value)).value));
      c.bgTool = b.tools[0].value; c.bgPack = b.packs[0].value; c.bgPackTools = b.packToolOptions.slice(0, b.packToolCount).map(o => o.value);
    }
    if ( r.jutsu.slots.length && !r.problems.length ) {
      const docs = [...await pack("jutsu"), ...(await pack("clans")).filter(d => d.type === "jutsu")], known = new Set(r.jutsu.known);
      for ( const slot of r.jutsu.slots ) if ( slot.picked.length < slot.count ) {
        const fit = docs.filter(d => { const t = jutsuTrouble(r.jutsu.reader, d, slot); return !t.block && !t.problems.length && !known.has(d.system.identifier || d.name); }).slice(0, slot.count - slot.picked.length);
        fit.forEach(d => known.add(d.system.identifier || d.name));
        assert.ok(fit.length, `nothing fits ${slot.label} (${slot.limits})`);
        c.jutsu = { ...c.jutsu, [slot.key]: [...slot.picked.map(p => p.uuid), ...fit.map(d => d.uuid)] };
      }
    }
  }
  if ( process.env.SHOW ) console.log(JSON.stringify(r.clan?.fields.map(f => [f.id, f.title, f.count, f.picked, f.options.length])));
  assert.fail(`unfinished: ${JSON.stringify(r.problems)} jutsu ${r.jutsu.used}/${r.jutsu.max}`);
}

test("choices: one-of switches, sets stop when full, tapping again clears", () => {
  assert.deepEqual([toggle(["a"], "b", 1), toggle(["a", "b"], "c", 2), toggle(["a", "b"], "a", 2)], [["b"], ["a", "b"], ["b"]]);
});

test("a Ninjutsu Specialist of the Kashu clan comes out with the System's numbers, stamps and ids", async () => {
  const c = { ...freshChoices(), class: await link("classes", "class", "Ninjutsu Specialist"), clan: await link("clans", "clan", "Kashu"), background: await link("backgrounds", "background", "Hermit") };
  const start = await buildLevel1(c, who);
  assert.ok(["scores", "setup", "clan", "background"].every(s => start.problems.some(p => p.step === s)));
  const { c: done, r } = await fill(c), s = r.prepared.system;
  assert.deepEqual([s.level, s.hp.max, s.cp.max, s.ac.value, s.disciplines.nin.dc, s.abilities.int.value], [1, 18, 24, 13, 14, 17]);
  assert.equal(r.jutsu.max, 6);
  const items = r.actor.items, cls = items.find(i => i.type === "class"), clan = items.find(i => i.type === "clan"), bg = items.find(i => i.type === "background");
  assert.equal(items.filter(i => i.flags.n5e.advancement?.step === "class:jutsu").length, 6);
  assert.equal(items.find(i => i.name === "Refined Focus").flags.n5e.advancement.origin, cls._id);
  assert.equal(items.find(i => i.name === "Conductors Throne").flags.n5e.clanOrigin, clan._id);
  assert.ok(items.some(i => i.type === "loot" && i.flags.n5e.backgroundOrigin === bg._id));
  assert.deepEqual(clan.flags.n5e.clanAbilityIncreases, { int: 2, con: 1 });
  assert.equal(new Set(items.map(i => i._id)).size, items.length);
  // Building again gives exactly the same character, and saving and reloading it calculates the same.
  assert.deepEqual((await buildLevel1(done, who)).actor, r.actor);
  assert.equal(prepareCharacter(JSON.parse(JSON.stringify(r.actor))).system.hp.max, 18);
});

test("every class with every clan, and every background, can be finished", async () => {
  const classes = (await pack("classes")).filter(d => d.type === "class"), clans = (await pack("clans")).filter(d => d.type === "clan"), bgs = (await pack("backgrounds")).filter(d => d.type === "background");
  let n = 0;
  for ( const k of clans ) for ( const cl of classes ) {
    const b = bgs[n++ % bgs.length];
    const { r } = await fill({ ...freshChoices(), class: cl.uuid, clan: k.uuid, background: b.uuid }).catch(err => { throw new Error(`${cl.name} / ${k.name} / ${b.name}: ${err.message}`); });
    const ids = r.actor.items.map(i => i._id), names = r.actor.items.filter(i => ["feat", "stance", "jutsu"].includes(i.type) && !i.flags.n5e.repeatable).map(i => `${i.type}:${i.system.identifier || i.name}`);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(new Set(names).size, names.length, `${cl.name} / ${k.name}: duplicate items`);
  }
});

test("Active Effects from features count: hit points per level, and a stance only while active", async () => {
  const f = (await pack("clans")).concat(await pack("features")).find(d => d.name === "Built Different"), cls = await fromLink(await link("classes", "class", "Medical-Nin"));
  const base = { _id: "x", name: "x", system: {}, items: [{ ...cls, system: { ...cls.system, levels: 3 } }] };
  assert.equal(prepareCharacter({ ...base, items: [...base.items, f] }).system.hp.max - prepareCharacter(base).system.hp.max, 6);
  const st = (await pack("stances")).find(d => d.name === "Rabbit Fist Stance"), speed = system => prepareCharacter({ ...base, system, items: [...base.items, st] }).system.speed.walk;
  assert.equal(speed({ combat: { activeStance: st._id } }) - speed({}), 10);
});

test("changing the clan drops jutsu that no longer fit, and gear is paid for", async () => {
  const kunai = await link("equipment", "weapon", "Kunai"), c = { ...freshChoices(), class: await link("classes", "class", "Scout-Nin"), clan: await link("clans", "clan", "Uchiha") };
  const fire = await link("jutsu", "jutsu", "Fire Release: Fireball");
  c.jutsu = { class: [fire] }; c.gear = { [kunai]: 3 };
  const a = await buildLevel1(c, who);
  assert.deepEqual([a.jutsu.slots[0].picked[0].broken, a.gear.left, a.actor.system.currency.ryo], [[], 470, 470]);
  const b = await buildLevel1({ ...c, clan: await link("clans", "clan", "Nara"), gear: { [kunai]: 99 } }, who);
  assert.match(b.jutsu.slots[0].picked[0].broken[0], /affinity/);
  assert.ok(b.problems.some(p => p.step === "gear"));
});
