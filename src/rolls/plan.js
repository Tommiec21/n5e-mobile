/**
 * Works out what a roll would be for a character, using the System's own rules: what can be tested, its
 * bonus or save DC with every part named, and its damage. Nothing here is saved or spent.
 *
 * Follows module/workflow/activity-buttons.mjs (damage), attack.mjs (weapons and strikes), cast.mjs (what a
 * cast can add) and dice/roll.mjs (d20 rolls).
 */
import N5E from "../system/config/index.mjs";
import { critThreshold, rollSpec } from "../system/dice/d20.mjs";
import { ABILITY_KEYS } from "../system/rules/ability-generation.mjs";
import { actionEffectsOf, cardElements } from "../system/rules/action-effects.mjs";
import { critFormula, effectiveActivities, unarmedFormula } from "../system/rules/activity-parse.mjs";
import { resolveMode } from "../system/rules/advantage.mjs";
import { castableDisciplines, castDisciplineOf } from "../system/rules/cast-discipline.mjs";
import { applyCastOptions, availableCastOptions, mergeExtraDamage, namedActionEffects } from "../system/rules/cast-options.mjs";
import { contextualAdvantage, contextualModifiers, contextualRoll, contextualSpec, shapeDice } from "../system/rules/elements.mjs";
import { replaceRefs } from "../system/rules/formula.mjs";
import { jutsuFacts } from "../system/rules/jutsu-facts.mjs";
import { activeStance, equippedWeapons, isUnarmedStrike, resolveFormula, stepDie, unarmedSpec } from "../system/rules/unarmed.mjs";
import { weaponFacts } from "../system/rules/stance-weapons.mjs";
import { weaponAttackSpec } from "../system/workflow/weapon-attack.mjs";
import { matchingWeapons, needText } from "../system/rules/weapon-properties.mjs";
import { add, d20, flat, map, mean, odds, roll } from "./dice.js";

const list = v => (v == null ? [] : Array.isArray(v) ? v : [...v]);
const cap = s => s && s[0].toUpperCase() + s.slice(1);
const signedPart = n => (n ? ` ${n < 0 ? "-" : "+"} ${Math.abs(n)}` : "");
const typeName = t => (N5E.damageTypes?.[t]?.label ?? cap(t) ?? "").toLowerCase();
/** A target with nothing on it: only the character's own effects count. */
const nobody = () => ({ system: {}, items: [], effects: [], statuses: new Set(), flags: {} });
/** Rule elements that change a number shown here. */
const COUNTS = ["advantage", "disadvantage", "modifier", "critRange", "maximizeDice", "minimumDie", "rerollBelow", "maximizeAfter", "critAbilityMod", "damage", "degreeShift"];

const rolls = a => ["attack", "save"].includes(a.type) || (a.type === "damage" && a.damage?.parts?.length) || (a.type === "heal" && a.heal?.formula) || (a.type === "roll" && a.roll?.formula);
const rolled = (actor, item, rank) => effectiveActivities(item, { rank }).filter(a => rolls(a) && !(a.minLevel > actor.system.level));

/** Everything on the character that can be tested, in groups. */
export function testList(actor) {
  const byName = (a, b) => a.name.localeCompare(b.name), RANKS = "EDCBAS";
  const jutsu = actor.items.filter(i => i.type === "jutsu" && rolled(actor, i).length).sort((a, b) => RANKS.indexOf(a.system.rank) - RANKS.indexOf(b.system.rank) || byName(a, b));
  const weapons = actor.items.filter(i => i.type === "weapon" && !isUnarmedStrike(i)).sort(byName);
  return [
    { label: "Jutsu", tests: jutsu.map(i => ({ id: `jutsu:${i.id}`, name: i.name })) },
    { label: "Attacks", tests: [...weapons.map(i => ({ id: `weapon:${i.id}`, name: i.name })), { id: "unarmed:", name: "Unarmed Strike" }] },
    { label: "Skills", tests: Object.keys(actor.system.skills).map(k => ({ id: `skill:${k}`, name: N5E.skills[k].label })).sort(byName) },
    { label: "Saves", tests: ABILITY_KEYS.map(k => ({ id: `save:${k}`, name: `${N5E.abilities[k].label} save` })) },
    { label: "Other checks", tests: [{ id: "initiative:", name: "Initiative" }, ...ABILITY_KEYS.map(k => ({ id: `ability:${k}`, name: `${N5E.abilities[k].label} check` })),
      ...Object.entries(actor.system.tools).filter(([, t]) => t.isProficient).map(([k]) => ({ id: `tool:${k}`, name: N5E.toolkits[k].label }))] }
  ].filter(g => g.tests.length);
}

/** Can this item be tested? */
export const testable = (actor, id) => testList(actor).some(g => g.tests.some(t => t.id === id));

/**
 * @param {object} actor  from prepareCharacter()
 * @param {string} id     from testList()
 * @param {{rank?, discipline?, part?: number, weapon?: string, on?: object}} [pick]  on: { [boost id]: true or an amount }
 */
export function testPlan(actor, id, pick = {}) {
  const [kind, key] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
  if ( kind === "jutsu" ) return jutsuPlan(actor, actor.items.get(key), pick);
  if ( kind === "weapon" || kind === "unarmed" ) return weaponPlan(actor, kind === "weapon" ? actor.items.get(key) : null, pick);
  const spec = rollSpec(actor, kind, key);
  if ( !spec ) throw new Error("That can't be tested");
  return { ...blank(spec.label), kind: "check", d20: d20Of(actor, spec) };
}

const blank = name => ({ name, kind: "", ranks: [], disciplines: [], parts: [], weapons: [], boosts: [], notes: [], count: 1, cost: null, d20: null, save: null, damage: null, problem: "" });

/** A d20 roll with everything the character adds to it. */
function d20Of(actor, spec, extra = []) {
  const full = contextualSpec(actor, spec, null, extra), fx = contextualRoll(actor, spec, null, extra), adv = contextualAdvantage(actor, spec, null, extra);
  adv.disadvantage.push(...(spec.disadvantageSources ?? []));
  const parts = full.breakdown.parts.filter(p => p.value || p.dice).map(p => ({ label: p.label, value: p.value, dice: p.dice ?? "" }));
  return { label: spec.label, bonus: full.bonus, parts, dice: parts.map(p => p.dice).filter(Boolean), mode: resolveMode(adv), why: [...adv.advantage, ...adv.disadvantage],
    threshold: critThreshold(actor, spec.scope, (Number(spec.critBonus) || 0) + fx.critRange), notes: fx.notes };
}

/**
 * Damage or healing as formulas and odds.
 * @param {{formula: string, type: string, abilityMod?: number|null}[]} parts
 */
function amount(actor, parts, spec, { extra = [], critExtra = "", refs = f => f } = {}) {
  const shaped = contextualRoll(actor, spec, null, extra), mods = contextualModifiers(actor, spec, null, extra);
  const all = [...parts, ...shaped.damage.filter(p => !p.optional).map(p => ({ formula: p.formula, type: p.type, abilityMod: 0 }))].map(p => ({ ...p, formula: refs(p.formula) }));
  mods.parts.filter(p => p.dice).forEach(p => all.push({ formula: p.dice.replace(/^\+/, ""), type: "", abilityMod: 0 }));
  if ( all.length && mods.bonus ) all[0].formula = `(${all[0].formula}) + (${mods.bonus})`;
  if ( !all.length ) return null;
  const text = all.map(p => p.formula);
  all[0].formula = shapeDice(all[0].formula, { maximize: shaped.maximizeDice, minimum: shaped.minimumDie, rerollBelow: shaped.rerollBelow });
  const crit = all.map((p, i) => critFormula(p.formula, p.abilityMod ?? null) + (i || !critExtra ? "" : ` + ${critExtra}`) + (i || !p.abilityMod ? "" : signedPart(p.abilityMod * shaped.critAbilityMod)));
  // Low ability scores can take a weak hit below 0; it deals none.
  const total = forms => atLeast0(forms.map((f, i) => odds(f, { best: i ? 0 : shaped.maximizeAfter })).reduce(add));
  return { text: text.map((f, i) => `${tidy(f)}${all[i].type ? ` ${typeName(all[i].type)}` : ""}`).join(" + "), forms: all.map(p => p.formula), critForms: crit, best: shaped.maximizeAfter,
    odds: total(all.map(p => p.formula)), critOdds: total(crit), notes: shaped.notes };
}

const atLeast0 = d => (d.min < 0 ? map(d, v => Math.max(0, v)) : d);

/** "(2d6 + 3) + (1d6)" reads as "3d6+3"; anything more involved stays as written. */
export function tidy(formula) {
  const f = String(formula).replace(/\s+/g, "");
  if ( /[*/a-ce-z]/i.test(f) || /-\(|-\d+d/.test(f) ) return f;
  const dice = new Map(); let n = 0;
  for ( const [, sign, count, faces, num] of f.replace(/[()]/g, "").matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g) ) {
    if ( faces ) dice.set(Number(faces), (dice.get(Number(faces)) ?? 0) + Number(count || 1)); else n += (sign === "-" ? -1 : 1) * Number(num);
  }
  return [...dice].sort(([a], [b]) => b - a).map(([d, c]) => `${c}d${d}`).join("+") + (n || !dice.size ? (dice.size && n > 0 ? `+${n}` : `${n}`) : "");
}

/** Fill in @mod.nin, @abilities.str.mod, @level, lvl(...) and the like. */
const refsFor = actor => { const data = actor.system.getRollData(); return f => replaceRefs(resolveFormula(f, actor), data); };

function weaponPlan(actor, weapon, pick) {
  const props = weapon?.system.properties ?? {}, on = pick.on ?? {}, plan = blank(weapon?.name ?? "Unarmed Strike");
  if ( weapon?.system.damage?.versatile ) plan.boosts.push({ id: "twoHanded", label: "Two hands", on: !!on.twoHanded });
  if ( "thrown" in props && weapon.system.weaponType !== "ranged" ) plan.boosts.push({ id: "thrown", label: "Thrown", on: !!on.thrown });
  const spec = weaponAttackSpec(actor, weapon, { twoHanded: !!on.twoHanded, mode: on.thrown ? "thrown" : "" });
  if ( spec.refuse ) return { ...plan, problem: spec.refuse };
  const refs = refsFor(actor);
  plan.kind = "attack";
  plan.d20 = d20Of(actor, spec);
  plan.damage = amount(actor, [{ formula: spec.damage.formula, type: spec.damage.types[0] ?? "", abilityMod: spec.abilityMod }],
    { kind: "damage", type: "damage", scope: "weapon", facts: weaponFacts(weapon, activeStance(actor)) }, { critExtra: spec.damage.critExtra, refs });
  if ( weapon && !spec.breakdown.parts.some(p => p.label === "Proficiency" && p.value) && !("evocation" in props) ) plan.notes.push("Not proficient with this weapon");
  if ( spec.damage.types.length > 1 ) plan.notes.push(`Or ${spec.damage.types.slice(1).map(typeName).join(" or ")} damage`);
  if ( spec.volatile ) plan.notes.push(`Volatile: a natural ${spec.volatile === 1 ? "1" : `1 to ${spec.volatile}`} backfires`);
  if ( spec.note ) plan.notes.push(spec.note);
  return done(plan);
}

/** Moldings and maneuvers the character could add to this cast (module/workflow/cast.mjs castOptions). */
const added = (actor, item) => actor.items.filter(i => {
  const tags = new Set(i.system.tags ?? []), n = i.flags?.n5e ?? {};
  if ( [n.castOption, ...(n.castOptions ?? [])].some(o => o?.rider) ) return false;
  return tags.has("nin-molding") ? castableDisciplines(item).includes("nin") : tags.has("assault-maneuver") || tags.has("scout-maneuver");
});
const matters = item => actionEffectsOf([item]).some(e => e.rules.some(r => COUNTS.includes(r.key)));

function jutsuPlan(actor, item, pick) {
  const sys = item.system, plan = blank(item.name), on = pick.on ?? {}, refs = refsFor(actor);
  const ranks = [...new Set([sys.rank, ...(sys.live.upcastRanks ?? [])])], rank = ranks.includes(pick.rank) ? pick.rank : sys.rank;
  const discs = castableDisciplines(item), disc = discs.includes(pick.discipline) ? pick.discipline : castDisciplineOf(actor, item), live = sys.liveAs(disc);
  const base = effectiveActivities(item, { rank });

  // What can be added to the cast, kept only when it changes something shown here.
  const options = availableCastOptions(actor, item, base, null, { discipline: disc }).filter(o => o.def.damage || o.def.heal || o.def.costDelta || o.def.actionEffect);
  for ( const o of options ) {
    const pool = actor.system.resources?.[o.def.cost?.pool], max = o.choose ? Math.max(o.max, pool?.maxValue ?? 0) : 0;
    if ( o.choose && !max ) continue;
    plan.boosts.push({ id: o.id, label: o.label, max, unit: pool?.label ?? "", on: o.choose ? Math.min(max, Number(on[o.id]) || 0) : on[o.id] ?? o.auto });
  }
  const extras = added(actor, item).filter(matters);
  for ( const i of extras ) plan.boosts.push({ id: i.id, label: i.name, on: !!on[i.id] });
  const picked = plan.boosts.filter(b => b.on), chosen = options.filter(o => picked.some(b => b.id === o.id)).map(o => ({ id: o.id, amount: Number(picked.find(b => b.id === o.id).on) || 0, def: o.def }));
  const result = applyCastOptions(actor, item, chosen, options, rank);
  const source = new Set([...chosen.filter(c => c.def.actionEffect).map(c => actor.items.find(i => c.id === i.id || c.id.startsWith(`${i.id}-`))), ...extras.filter(i => picked.some(b => b.id === i.id))]);
  const fx = actionEffectsOf([...source], { only: namedActionEffects(chosen, options) });
  for ( const f of fx ) for ( const r of f.rules ) if ( typeof r.value === "string" ) r.value = r.value.replace(/@rankValue/g, String("EDCBAS".indexOf(rank)));
  const mine = cardElements(fx, { isActor: true }), theirs = cardElements(fx, { isActor: false });

  const cost = r => (result.zeroCost && r === rank ? 0 : sys.computeCost(actor.system, r, { subtract: r === rank ? result.subtract : 0, discipline: disc }).cost);
  plan.ranks = ranks.map(r => ({ rank: r, cost: cost(r), on: r === rank }));
  plan.cost = cost(rank);
  plan.disciplines = discs.length > 1 ? discs.map(d => ({ id: d, label: N5E.disciplines[d].label, on: d === disc })) : [];

  const merged = mergeExtraDamage(base, result.damage), acts = merged.activities.filter(a => rolls(a) && !(a.minLevel > actor.system.level));
  for ( const d of merged.leftover ) acts.push({ type: "damage", label: d.label, damage: { parts: [d] } });
  for ( const h of result.heals ) acts.push({ type: "heal", label: h.label, heal: h });
  if ( !acts.length ) return { ...plan, problem: "This jutsu has nothing to roll. Its rules are on the Jutsu tab." };
  // Open on the part that deals damage, when there is one.
  const main = acts.findIndex(a => a.damage?.parts?.length || a.strike?.kind || a.heal), at = acts[pick.part] ? pick.part : Math.max(0, main), act = acts[at];
  plan.parts = acts.length > 1 ? acts.map((a, i) => ({ label: partLabel(a), on: i === at })) : [];

  // The weapon behind a weapon strike or [Weapon damage].
  const formulas = [...list(act.damage?.parts).map(p => p.formula), act.heal?.formula, act.strike?.extraDice].join(" ");
  let weapon = null;
  if ( act.strike?.kind === "weapon" || /@weapon|@wdie/.test(formulas) ) {
    const fit = matchingWeapons(equippedWeapons(actor), act.strike?.weapon ?? null);
    if ( !fit.length ) return { ...plan, problem: `Equip ${needText(act.strike?.weapon ?? null)} on the Gear tab to test this.` };
    weapon = fit.find(w => w.id === pick.weapon) ?? fit[0];
    plan.weapons = fit.length > 1 ? fit.map(w => ({ id: w.id, label: w.name, on: w === weapon })) : [];
    plan.notes.push(`With ${weapon.name}`);
  }
  const facts = jutsuFacts(item, { rank, discipline: disc }), buki = sys.keywords.has("bukijutsu");
  const dmgSpec = { kind: "damage", type: "damage", scope: buki ? "weapon" : disc === "gen" ? "gen" : "", facts: buki ? weaponFacts(weapon, activeStance(actor)) : facts };

  if ( act.type === "attack" && act.strike?.kind ) {
    const s = act.strike, spec = weaponAttackSpec(actor, weapon);
    if ( spec.refuse ) return { ...plan, problem: spec.refuse };
    let die = stepDie(spec.damage.die, s.dieSteps || 0);
    if ( s.maximize ) die = die.replace(/^(\d*)d(\d+)$/, (m, n, f) => `${n || 1}d${f}min${f}`);
    const more = String(s.extraDice || "").replace(/\(\s*\)\s*\+?/g, "").replace(/@poolRoll/g, "0").replace(/@wdie/g, spec.damage.die.replace(/min\d+|r<\d+/g, ""));
    const formula = `${die}${spec.damage.extra.map(x => ` + ${x}`).join("")}${more ? ` + ${more}` : ""}${signedPart(spec.damage.flat)}${signedPart(spec.abilityMod)}`;
    plan.kind = "attack";
    plan.count = Math.max(1, Number(resolveFormula(s.attacks || "1", actor)) || 1);
    plan.d20 = d20Of(actor, spec, mine);
    plan.damage = amount(actor, [{ formula, type: spec.damage.types[0] ?? "", abilityMod: spec.abilityMod }, ...list(act.damage?.parts).map(p => ({ ...p, abilityMod: null }))],
      { ...dmgSpec, scope: "weapon", facts: weaponFacts(weapon, activeStance(actor)) }, { extra: mine, critExtra: spec.damage.critExtra, refs });
  } else {
    const parts = list(act.damage?.parts).map(p => damagePart(actor, p, weapon));
    if ( parts.length ) plan.damage = amount(actor, parts, dmgSpec, { extra: mine, refs });
    if ( act.type === "attack" ) {
      const own = act.attack?.discipline && act.attack.discipline !== "discipline" ? act.attack.discipline : disc, bonus = live.attack + (Number(act.attack?.bonus) || 0);
      plan.kind = "attack";
      plan.count = Math.max(1, Number(act.attack?.count) || 1);
      plan.d20 = d20Of(actor, { type: "jutsuAttack", kind: "attack", label: `${item.name} attack`, bonus, scope: own === "buki" ? "tai" : own, ranged: act.attack?.range === "ranged", facts,
        breakdown: { parts: fitted(actor.system.breakdowns[`${live.discipline}.attack`]?.parts, bonus) } }, mine);
    } else if ( act.type === "save" ) {
      const spec = { type: "save", kind: "save", key: list(act.save.abilities)[0], label: "Save", bonus: 0, facts }, adv = contextualAdvantage(nobody(), spec, actor, theirs), mods = contextualModifiers(nobody(), spec, actor, theirs);
      plan.kind = "save";
      plan.save = { abilities: list(act.save.abilities).map(k => N5E.abilities[k].label), dc: live.dc, parts: fitted(actor.system.breakdowns[`${live.discipline}.dc`]?.parts, live.dc),
        onSuccess: act.save.onSuccess, fourTier: !!act.save.fourTier, mode: resolveMode(adv), why: [...adv.advantage, ...adv.disadvantage], shift: mods.bonus };
    } else if ( act.type === "heal" ) {
      const { type: _, ...heal } = damagePart(actor, { formula: act.heal.formula }, weapon);
      plan.kind = "heal";
      plan.damage = amount(actor, [heal], { kind: "healing", type: "healing", facts }, { extra: mine, refs });
      plan.unit = { cp: "Chakra", tempHp: "temporary Hit Points", tempCp: "temporary Chakra" }[act.heal.pool] ?? "Hit Points";
    } else if ( act.type === "roll" ) { plan.kind = "roll"; plan.damage = amount(actor, [{ formula: act.roll.formula, type: "" }], { kind: "roll", type: "roll", facts }, { refs }); if ( act.roll.note ) plan.notes.push(act.roll.note); }
    else plan.kind = "damage";
  }
  const inflicts = list(act.inflicts).map(i => `${i.label}${i.ranks > 1 ? ` ${i.ranks}` : ""}`);
  if ( inflicts.length ) plan.notes.push(`Inflicts ${inflicts.join(", ")}`);
  if ( act.text ) plan.notes.push(act.text);
  return done(plan);
}

const partLabel = a => { const what = { attack: "attack", save: `${list(a.save?.abilities).map(cap).join(" or ")} save`, damage: "damage", heal: "healing", roll: "roll" }[a.type]; return a.label && a.label.toLowerCase() !== what.toLowerCase() ? `${a.label} (${what})` : cap(what); };

/** A damage part with @unarmed, @weapon and @wdie filled in, as module/workflow/activity-buttons.mjs does. */
function damagePart(actor, { formula: f, type = "" }, weapon) {
  let formula = String(f), abilityMod = null;
  if ( formula.includes("@unarmed") ) { const u = unarmedSpec(actor); formula = formula.replace(/@unarmed/g, `(${unarmedFormula(actor)})`); type = u.type; abilityMod = u.mod; }
  if ( weapon && /@weapon|@wdie/.test(formula) ) {
    const { damage: d, abilityMod: m } = weaponAttackSpec(actor, weapon);
    if ( formula.includes("@weapon") ) abilityMod ??= m;
    formula = formula.replace(/@weapon/g, `(${d.die}${d.extra.map(x => ` + ${x}`).join("")}${signedPart(d.flat)})`).replace(/@wdie/g, d.die.replace(/min\d+|r<\d+/g, ""));
    type ||= d.types[0] ?? "";
  }
  return { formula, type, abilityMod };
}

/** Breakdown parts that add up to the total; a jutsu using another ability shows the difference. */
function fitted(parts = [], total) {
  const sum = parts.reduce((n, p) => n + (Number(p.value) || 0), 0);
  return sum === total ? parts : [...parts, { label: "Other", value: total - sum }];
}

function done(plan) {
  if ( plan.damage?.best ) plan.notes.unshift(`The ${plan.damage.best} dice furthest from their maximum count as it`);
  plan.notes.push(...(plan.d20?.notes ?? []), ...(plan.damage?.notes ?? []));
  return plan;
}

/* ---- Against a target ---- */

/** Chance that a d20 roll reaches a number. `always` and `never` are natural rolls that do or don't regardless. */
function reach({ bonus, extra = flat(0), need, mode, always = 21, never = 0 }) {
  let hit = 0;
  d20(mode).forEach((x, face) => { if ( x ) extra.p.forEach((y, i) => { if ( face > never && (face >= always || face + bonus + extra.min + i >= need) ) hit += x * y; }); });
  return hit;
}
const extraDice = d => d.dice.map(f => (f.startsWith("-") ? map(odds(f.slice(1)), v => -v) : odds(f.replace(/^\+/, "")))).reduce(add, flat(0));

/**
 * How a plan does against a target.
 * @param {number} target   its AC, its save bonus, or the DC to beat
 * @param {string} [mode]   normal | advantage | disadvantage; left out, what the character's effects give
 */
export function against(plan, target, mode = "") {
  const avg = plan.damage ? mean(plan.damage.odds) : 0;
  if ( plan.kind === "check" || plan.kind === "attack" ) {
    const attack = plan.kind === "attack", d = plan.d20, use = mode || d.mode;
    const hit = reach({ bonus: d.bonus, extra: extraDice(d), need: target, mode: use, ...(attack ? { always: d.threshold, never: 1 } : {}) });
    const crit = attack ? d20(use).reduce((s, x, f) => s + (f >= d.threshold ? x : 0), 0) : 0;
    return { mode: use, hit, crit, each: (hit - crit) * avg + crit * (plan.damage ? mean(plan.damage.critOdds) : 0) };
  }
  if ( plan.kind === "save" ) {
    const s = plan.save, use = mode || s.mode, bonus = target + s.shift, pass = reach({ bonus, need: s.dc, mode: use, always: 20 });
    // A four-tier save that beats the DC by 5 takes nothing (rules/resolution.mjs saveMode).
    const none = s.onSuccess !== "half" ? pass : s.fourTier ? reach({ bonus, need: s.dc + 5, mode: use }) : 0;
    const half = plan.damage ? mean(map(plan.damage.odds, v => Math.floor(v / 2))) : 0;
    return { mode: use, fail: 1 - pass, each: (1 - pass) * avg + (pass - none) * half };
  }
  return { each: avg };
}

/** Roll it once: the d20 (when the character rolls one) and the damage. */
export function rollOnce(plan, mode = "", random = Math.random) {
  const out = { d20: null, damage: null }, face = () => 1 + Math.floor(random() * 20);
  if ( plan.d20 ) {
    const use = mode || plan.d20.mode, faces = use === "normal" ? [face()] : [face(), face()], kept = use === "disadvantage" ? Math.min(...faces) : Math.max(...faces);
    const more = plan.d20.dice.map(f => (f.startsWith("-") ? -roll(f.slice(1), { random }).total : roll(f.replace(/^\+/, ""), { random }).total)).reduce((a, b) => a + b, 0);
    out.d20 = { faces, kept, total: kept + plan.d20.bonus + more, crit: plan.kind === "attack" && kept >= plan.d20.threshold, fumble: plan.kind === "attack" && kept === 1 };
  }
  if ( plan.damage ) {
    const forms = out.d20?.crit ? plan.damage.critForms : plan.damage.forms, got = forms.map((f, i) => roll(f, { best: i ? 0 : plan.damage.best, random }));
    out.damage = { total: Math.max(0, got.reduce((n, r) => n + r.total, 0)), dice: got.flatMap(r => r.dice) };
  }
  return out;
}
