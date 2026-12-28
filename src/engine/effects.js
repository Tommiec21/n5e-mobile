/**
 * Active Effects that items give the character (transfer effects), applied the way the System's actor
 * document does: "system.*" keys change the prepared data between its base and derived steps, "n5e.*" keys are
 * collected for the derived step. Mirrors module/documents/actor.mjs and active-effect.mjs.
 */
import { effectFormulaData, resolveEffectFormula, resolveLevelTables } from "../system/rules/effect-services.mjs";
import { optionChosen } from "../system/rules/features.mjs";
import { getPath } from "../system/rules/formula.mjs";

const MODE = { CUSTOM: 0, MULTIPLY: 1, ADD: 2, DOWNGRADE: 3, UPGRADE: 4, OVERRIDE: 5 };

/** Is this effect off for now: another stance is active, the wrong level, or an option that wasn't chosen? */
export function suppressed(actor, item, effect) {
  const f = effect.flags?.n5e ?? {}, level = actor.items.filter(i => i.type === "class").reduce((n, c) => n + (c.system.levels ?? 0), 0);
  if ( f.levels && ((f.levels.min && level < f.levels.min) || (f.levels.max && level > f.levels.max)) ) return true;
  const active = actor.system.combat?.activeStance;
  if ( f.requiresStance ) {
    const stance = actor.items.find(i => i.id === active);
    if ( ![...(stance?.system.categories ?? [])].includes(f.requiresStance) ) return true;
  }
  if ( f.requiresOption && !optionChosen(actor, f.requiresOption) ) return true;
  return item.type === "stance" && active !== item.id;
}

function setPath(target, key, change) {
  const parts = key.split("."), last = parts.pop(), at = parts.reduce((o, k) => o?.[k], target);
  if ( !at || !(last in at) ) return;
  const now = at[last], raw = change.value, num = Number(raw);
  if ( now instanceof Set ) { if ( change.mode === MODE.OVERRIDE ) at[last] = new Set([raw]); else now.add(raw); return; }
  if ( typeof now === "number" ) {
    if ( !Number.isFinite(num) ) return;
    at[last] = { [MODE.ADD]: now + num, [MODE.MULTIPLY]: now * num, [MODE.UPGRADE]: Math.max(now, num), [MODE.DOWNGRADE]: Math.min(now, num), [MODE.OVERRIDE]: num }[change.mode] ?? now;
  } else if ( typeof now === "boolean" ) at[last] = raw === true || raw === "true" || raw === "1";
  else if ( change.mode === MODE.ADD && now ) at[last] = `${now}${raw}`;
  else at[last] = raw;
}

export function applyItemEffects(actor) {
  const data = effectFormulaData(actor), changes = [];
  for ( const item of actor.items ) for ( const effect of item.effects ) {
    if ( effect.disabled || effect.transfer === false || suppressed(actor, item, effect) ) continue;
    for ( const change of effect.changes ?? [] ) {
      const c = { ...change, effect: { ...effect, parent: item } };
      if ( typeof c.value === "string" && c.value.includes("lvl(") ) c.value = resolveLevelTables(c.value, data.level);
      // A formula on a number ("@abilities.con.mod") is worked out here; n5e.* keys do their own.
      if ( c.key?.startsWith("system.") && /@/.test(String(c.value)) ) {
        try { c.value = String(resolveEffectFormula(c.value, { ...data, target: data, source: {}, base: getPath(data, c.key) ?? 0 })); } catch { continue; }
      }
      c.priority ??= c.mode * 10;
      if ( c.key?.startsWith("n5e.") ) actor._n5eChanges.push(c); else changes.push(c);
    }
  }
  for ( const c of changes.sort((a, b) => a.priority - b.priority) ) if ( c.key?.startsWith("system.") ) setPath(actor, c.key, c);
}
