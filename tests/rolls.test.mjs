import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { pack, setContentReader } from "../src/content/index.js";
import { prepareCharacter } from "../src/engine/index.js";
import { d20, high, low, mean, odds, roll } from "../src/rolls/dice.js";
import { against, rollOnce, testList, testPlan, tidy } from "../src/rolls/plan.js";
import { sampleRecord } from "../src/store/sample.js";

setContentReader(async f => JSON.parse(await fs.readFile(path.join(import.meta.dirname, "../public/content", f), "utf8")));
const near = (a, b, off = 1e-9) => assert.ok(Math.abs(a - b) < off, `${a} should be ${b}`);
/** Every result of n dice, counted one by one. */
const brute = (n, faces, total) => { const out = {}; for ( let k = 0; k < faces ** n; k++ ) { const d = []; for ( let q = k, i = 0; i < n; i++, q = Math.floor(q / faces) ) d.push(1 + q % faces); const t = total(d); out[t] = (out[t] ?? 0) + faces ** -n; } return out; };
const same = (d, want) => { for ( const [t, p] of Object.entries(want) ) near(d.p[t - d.min] ?? 0, p); near(d.p.reduce((a, b) => a + b, 0), 1); };
const sum = d => d.reduce((a, b) => a + b, 0);
const link = (name, doc, id, system = {}) => ({ ...structuredClone(doc), _id: id, system: { ...structuredClone(doc.system), ...system }, _stats: { compendiumSource: `Compendium.n5e.${name}.Item.${doc._id}` } });

test("dice odds match counting every result", () => {
  same(odds("4d6 + 4"), brute(4, 6, d => sum(d) + 4));
  same(odds("(2d8 + 3) + (1d8)"), brute(3, 8, d => sum(d) + 3));
  same(odds("floor(3d6 / 2)"), brute(3, 6, d => Math.floor(sum(d) / 2)));
  same(odds("3d6min3"), brute(3, 6, d => sum(d.map(x => Math.max(3, x)))));
  same(odds("5d6 + 2", { best: 3 }), brute(5, 6, d => sum(d.sort((a, b) => a - b).map((x, i) => (i < 3 ? 6 : x))) + 2));
  near(mean(odds("2d10r<=2")), 2 * (0.8 * 6.5 + 0.2 * 5.5));
  assert.throws(() => odds("2d6 + fire"));
});

test("mixed dice: the ones furthest from their maximum are maximized", () => {
  const want = {}; for ( let a = 1; a <= 6; a++ ) for ( let b = 1; b <= 10; b++ ) for ( let c = 1; c <= 10; c++ ) { const gap = [6 - a, 10 - b, 10 - c].sort((x, y) => x - y), t = 26 - gap[0]; want[t] = (want[t] ?? 0) + 1 / 600; }
  same(odds("1d6 + 2d10", { best: 2 }), want);
});

test("N5e adds before it multiplies", () => {
  assert.equal(mean(odds("2 * (3) + 4")), 14);
  assert.equal(mean(odds("4 + 2 * floor((11 + 1) / 6)")), 12);
});

test("rolling follows the odds", () => {
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for ( const [f, best] of [["3d8 + 2", 0], ["4d6", 2], ["2d10r<=2 + 1d4", 0], ["2 * (1d6 + 3)", 0]] ) {
    const d = odds(f, { best }), got = Array.from({ length: 20000 }, () => roll(f, { best, random }).total);
    near(sum(got) / got.length, mean(d), 0.15);
    assert.ok(Math.min(...got) >= low(d) && Math.max(...got) <= high(d));
  }
});

test("a d20's odds add up, and advantage helps", () => {
  for ( const m of ["normal", "advantage", "disadvantage"] ) near(sum(d20(m)), 1);
  near(d20("advantage")[20], 39 / 400);
});

test("formulas read cleanly", () => {
  assert.equal(tidy("(2d6 + 3) + (1d6)"), "3d6+3");
  assert.equal(tidy("1d8 + 2d6 - 1"), "1d8+2d6-1");
  assert.equal(tidy("2 * (1d6 + 2)"), "2*(1d6+2)");
});

test("the sample character's Fireball", async () => {
  const actor = prepareCharacter((await sampleRecord()).actor), id = testList(actor)[0].tests.find(t => t.name === "Fire Release: Fireball").id;
  const base = testPlan(actor, id), dc = base.save.dc;
  assert.equal(dc, actor.system.disciplines.nin.dc);
  assert.equal(sum(base.save.parts.map(p => p.value)), dc);
  assert.deepEqual([base.kind, base.cost, base.damage.text], ["save", 5, "4d6+4 fire"]); near(mean(base.damage.odds), 18);
  const c = testPlan(actor, id, { rank: "C" });
  assert.deepEqual([c.cost, c.damage.text], [8, "5d6+5 fire"]);
  // Fails on a natural roll below DC - 3, and a natural 20 always passes.
  const r = against(base, 3);
  near(r.fail, (dc - 4) / 20);
  near(r.each, r.fail * 18 + (1 - r.fail) * mean(odds("floor((4d6 + 4) / 2)")));
  near(against(base, -50).fail, 0.95);
});

test("Moldings change the roll", async () => {
  const rec = await sampleRecord(), feats = await pack("features"), take = (n, i) => link("features", feats.find(d => d.name === n), `Molding${i}00000000`);
  rec.actor.items.push(take("Potent Ninjutsu", 1), take("Heightened Ninjutsu", 2), take("Precise Ninjutsu", 3), take("Subtle Ninjutsu", 4));
  const actor = prepareCharacter(rec.actor), id = testList(actor)[0].tests.find(t => t.name === "Fire Release: Fireball").id;
  const labels = testPlan(actor, id).boosts.map(b => b.label), pick = l => testPlan(actor, id, { on: { [testPlan(actor, id).boosts.find(b => b.label === l).id]: true } });
  assert.ok(labels.includes("Potent Ninjutsu") && !labels.includes("Subtle Ninjutsu"));
  near(mean(pick("Potent Ninjutsu").damage.odds), mean(odds("4d6 + 4", { best: 3 })));
  assert.equal(pick("Heightened Ninjutsu").save.mode, "disadvantage");
});

test("weapons use the character's numbers, and a critical hit doubles dice and the ability modifier", async () => {
  const rec = await sampleRecord(), gear = await pack("equipment"), katana = gear.find(d => d.name === "Katana");
  rec.actor.items.push(link("equipment", katana, "TestKatana000001", { equipped: true }));
  const actor = prepareCharacter(rec.actor), p = testPlan(actor, "weapon:TestKatana000001"), dex = actor.system.abilities.dex.mod;
  assert.equal(p.damage.text, `1d8+${dex} slashing`);
  near(mean(p.damage.critOdds), 3 * 4.5 + 2 * dex); // doubled, plus Deadly 1
  const r = against(p, p.d20.bonus + 11);
  near(r.hit, 0.5); near(r.crit, 0.05); near(r.each, 0.45 * (4.5 + dex) + 0.05 * (13.5 + 2 * dex));
  near(against(p, 99).hit, 0.05); near(against(p, -99).hit, 0.95);
});

test("every jutsu can be tested at every rank, at level 20", async () => {
  const rec = await sampleRecord(), gear = await pack("equipment"), docs = [...await pack("jutsu"), ...(await pack("clans")).filter(d => d.type === "jutsu")];
  rec.actor.items = rec.actor.items.filter(i => i.type !== "jutsu");
  rec.actor.items.find(i => i.type === "class").system.levels = 20;
  rec.actor.items.push(link("equipment", gear.find(d => d.name === "Katana"), "TestKatana000001", { equipped: true }));
  docs.forEach((d, i) => rec.actor.items.push(link("jutsu", d, `J${String(i).padStart(15, "0")}`)));
  const actor = prepareCharacter(rec.actor), tests = testList(actor)[0].tests, bad = [];
  let plans = 0;
  for ( const t of tests ) for ( const { rank } of testPlan(actor, t.id).ranks ) {
    const first = testPlan(actor, t.id, { rank });
    for ( let part = 0; part < Math.max(1, first.parts.length); part++ ) try {
      const p = testPlan(actor, t.id, { rank, part });
      if ( p.problem ) throw new Error(p.problem);
      const r = against(p, 14), once = rollOnce(p);
      if ( ![r.each, r.hit ?? 0, r.fail ?? 0].every(Number.isFinite) || r.each < 0 ) throw new Error(`gives ${JSON.stringify(r)}`);
      if ( p.damage && once.damage.total < low(p.damage.odds) ) throw new Error("rolled under the lowest");
      if ( p.damage ) near(sum(p.damage.odds.p), 1, 1e-6);
      plans++;
    } catch ( err ) { bad.push(`${t.name} ${rank}: ${err.message}`); }
  }
  console.log(`${tests.length} jutsu, ${plans} tests`);
  assert.deepEqual(bad.slice(0, 10), []);
});

test("skills, saves and checks", async () => {
  const actor = prepareCharacter((await sampleRecord()).actor);
  for ( const g of testList(actor).slice(1) ) for ( const t of g.tests ) {
    const p = testPlan(actor, t.id);
    assert.equal(sum(p.d20.parts.map(x => x.value)), p.d20.bonus, t.name);
    const [kind, key] = t.id.split(":");
    if ( kind === "skill" ) assert.equal(p.d20.bonus, actor.system.skills[key].total);
    if ( kind === "save" ) assert.equal(p.d20.bonus, actor.system.saves[key].total);
  }
});
