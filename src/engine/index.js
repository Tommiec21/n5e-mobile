/**
 * Runs a saved character through the System's own rules. The saved character is plain Foundry actor
 * data; this builds a prepared copy with every derived number and never changes what was saved.
 */
import "./foundry-host.js";
import CharacterData from "../system/data/actor/character.mjs";
import JutsuData from "../system/data/item/jutsu.mjs";
import { WeaponData, ArmorData, ConsumableData, ToolkitData, ContainerData, LootData } from "../system/data/item/equipment.mjs";
import { ClassData, SubclassData, ClanData, BackgroundData, FeatData, StanceData } from "../system/data/item/character-options.mjs";
import { applyItemEffects, suppressed } from "./effects.js";
import { ConditionCardData } from "../system/data/item/condition-card.mjs";
import { AmpCardData } from "../system/data/item/amp-card.mjs";

export const itemModels = { jutsu: JutsuData, weapon: WeaponData, armor: ArmorData, consumable: ConsumableData, toolkit: ToolkitData,
  container: ContainerData, loot: LootData, class: ClassData, subclass: SubclassData, clan: ClanData, background: BackgroundData,
  feat: FeatData, stance: StanceData, condition: ConditionCardData, amp: AmpCardData };

/** @param {object} data  Foundry actor data ({name, system, items, flags}) */
export function prepareCharacter(data) {
  const actor = { id: data._id, name: data.name, img: data.img, type: "character", items: [], effects: [], appliedEffects: [],
    statuses: new Set(), _n5eChanges: [], flags: structuredClone(data.flags ?? {}) };
  actor.getFlag = (scope, key) => actor.flags?.[scope]?.[key];
  for ( const src of data.items ?? [] ) {
    const Model = itemModels[src.type];
    if ( !Model ) throw new Error(`"${src.name}" has a type this app doesn't know: ${src.type}`);
    const item = { id: src._id, name: src.name, img: src.img, type: src.type, actor, flags: structuredClone(src.flags ?? {}), _stats: src._stats, effects: src.effects ?? [] };
    item.getFlag = (scope, key) => item.flags?.[scope]?.[key];
    item.system = new Model(src.system, { parent: item });
    actor.items.push(item);
  }
  actor.items.get = id => actor.items.find(i => i.id === id);
  actor.system = new CharacterData(data.system, { parent: actor });
  actor._source = { system: { ...structuredClone(data.system ?? {}), abilities: structuredClone(actor.system.abilities) } };
  for ( const i of actor.items ) { i.system.prepareBaseData?.(); i.system.prepareDerivedData?.(); }
  actor.system.prepareBaseData();
  applyItemEffects(actor);
  actor.system.prepareDerivedData();
  // Rule elements skip effects that are off for now (another stance, too low a level).
  for ( const i of actor.items ) i.effects = i.effects.map(e => ({ ...e, isSuppressed: suppressed(actor, i, e) }));
  for ( const i of actor.items ) if ( i.type === "jutsu" ) i.system.prepareActorDerived(actor);
  return actor;
}

/** A compendium item with its data model's defaults filled in, for the System's planning code. */
const views = new WeakMap();
export function view(doc) {
  if ( !views.has(doc) ) {
    const v = { uuid: doc.uuid, id: doc._id, name: doc.name, type: doc.type, img: doc.img, flags: doc.flags ?? {}, _stats: doc._stats ?? {} };
    v.system = new itemModels[doc.type](doc.system, { parent: v });
    views.set(doc, v);
  }
  return views.get(doc);
}
