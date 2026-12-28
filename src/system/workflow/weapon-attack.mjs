/** Taken from module/workflow/attack.mjs by tools/sync-system.mjs. Don't edit. */
import { isProficientWith } from "../rules/proficiency.mjs";
import { Breakdown } from "../rules/breakdown.mjs";
import { unarmedSpec, activeStance, isUnarmedStrike } from "../rules/unarmed.mjs";
import { weaponFacts } from "../rules/stance-weapons.mjs";
import { weaponCritBonus, deadlyDice, heavyPenalty, heavyDamage, volatileRank, attackMode, attackRange, rangeSources, rollsAmmo, evocationDie, evocationEcho } from "../rules/weapon-properties.mjs";

const breakdownTooltip = () => "";
const signedPart = n => (n ? ` ${n < 0 ? "-" : "+"} ${Math.abs(n)}` : "");

export function weaponAttackSpec(actor, weapon = null, { mode: requested = "", distance = null, closeHostiles = 0,
  twoHanded = false, bonusAction = false, light = false } = {}) {
  if ( isUnarmedStrike(weapon) ) weapon = null; // the Unarmed Strike item rolls as an unarmed strike
  const sys = actor.system;
  const mod = k => sys.abilities?.[k]?.mod ?? 0;
  const pen = sys.conditionPenalties?.sources ?? {};
  const unarmed = unarmedSpec(actor);
  let ability = unarmed.ability;
  let label = "Unarmed Strike";
  let proficient = true;
  let die = unarmed.die;
  let extra = unarmed.extra;
  let types = [unarmed.type];
  let scope = "unarmed";
  let mode = "melee";
  let critBonus = 0, critExtra = "", flat = 0, noMod = false, refuse = null;
  const disadvantage = [];
  if ( weapon ) {
    const w = weapon.system;
    const props = w.properties ?? {};
    mode = attackMode(weapon, { requested, distance });
    const better = mod("dex") > mod("str") ? "dex" : "str";
    // Finesse or Thrown weapons: the better of Str and Dex (Chapter 8; King 2026-11-13).
    ability = ("finesse" in props || "thrown" in props) ? better : mode === "ranged" ? "dex" : "str";
    label = `${weapon.name}${mode === "thrown" && w.weaponType !== "ranged" ? " (thrown)" : ""}`;
    // Category + group proficiency (DATA1b); a stored false stays a manual override.
    proficient = w.proficient !== false && isProficientWith(sys.grants?.weaponProf ?? [], { ...w, name: weapon.name }, { npc: actor.type === "npc" });
    die = (twoHanded && w.damage?.versatile) || w.damage?.die || "1d4";
    if ( twoHanded && w.damage?.versatile ) label += " (two hands)";
    extra = [];
    types = [...(w.damage?.types ?? [])];
    scope = "weapon";
    critBonus = weaponCritBonus(weapon);
    critExtra = deadlyDice(weapon, die.replace(/r<\d+|min\d+/g, ""));
    const heavy = heavyPenalty(sys.abilities?.str?.value, weapon);
    if ( heavy ) disadvantage.push(heavy);
    flat += heavyDamage(mod("str"), weapon);
    noMod = volatileRank(weapon) > 0;
    const ranged = rangeSources(mode, attackRange(weapon, mode), distance, closeHostiles);
    disadvantage.push(...ranged.disadvantage);
    refuse = ranged.refuse;
  }
  if ( bonusAction ) { noMod = true; label += " (bonus action)"; }
  if ( light ) label += " (Light extra attack)";
  // Evocation (Combat Scrolls): the sealed echo's discipline attack bonus and damage type, no ability
  // modifier, and the die grows with level.
  const echo = weapon ? evocationEcho(weapon) : null;
  if ( weapon && "evocation" in (weapon.system.properties ?? {}) ) {
    if ( !echo ) refuse ??= `Seal an echo into ${weapon.name} first (item sheet, Evocation).`;
    else {
      die = evocationDie(weapon, sys.level);
      types = echo.type ? [echo.type] : [];
      noMod = true;
      critExtra = deadlyDice(weapon, die);
      flat = 0;
    }
  }
  const bonuses = sys.weaponBonuses?.[scope] ?? { attack: [], damage: 0 };
  if ( !echo ) flat += bonuses.damage ?? 0;
  let b;
  if ( echo ) {
    const discLabel = { nin: "Ninjutsu", gen: "Genjutsu", tai: "Taijutsu" }[echo.discipline] ?? echo.discipline;
    b = new Breakdown(`${label} attack`).base(`${discLabel} attack (sealed echo)`, sys.disciplines?.[echo.discipline]?.attack ?? 0);
  } else {
    b = new Breakdown(`${label} attack`).base(ability.toUpperCase(), mod(ability)).add("Proficiency", proficient ? sys.prof : 0);
    for ( const p of bonuses.attack ?? [] ) b.add(p.label, p.value);
    for ( const p of [...(pen.allDice ?? []), ...(pen.d20Physical ?? []), ...(pen.checksAndAttacks ?? [])] ) b.add(p.label, p.value);
  }
  // Volatile and the Multiattack bonus attack add no ability modifier to damage.
  const abilityMod = noMod ? 0 : mod(ability);
  return {
    type: "weaponAttack", key: weapon?.id ?? "unarmed", kind: "attack", scope, label: `${label} attack`,
    ranged: mode !== "melee", mode, bonus: b.total,
    // STD6b: the weapon's groups and properties, and whether it qualifies for the active stance.
    facts: weaponFacts(weapon, activeStance(actor)), breakdown: b.toJSON(), ability, abilityMod,
    damage: { formula: `${die}${extra.map(x => ` + ${x}`).join("")}${signedPart(flat)}${signedPart(abilityMod)}`, die, extra, types, critExtra, flat },
    ammo: weapon?.system.ammo?.usesDie ? weapon.system.ammo : null,
    rollsAmmo: weapon ? rollsAmmo(weapon, mode, distance) : false,
    critBonus, disadvantageSources: disadvantage, refuse,
    volatile: weapon ? volatileRank(weapon) : 0,
    note: echo ? "Evocation: no more than 1 attack with it per Attack action." : undefined,
    tooltip: breakdownTooltip(b)
  };
}
