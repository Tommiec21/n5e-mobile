/**
 * Runs a saved character through the System's own rules. The saved character is plain Foundry actor
 * data; this builds a prepared copy with every derived number and never changes what was saved.
 *
 * Not applied yet: Active Effects from items (planned with the character sheet, MOB4).
 */
import "./foundry-host.js";
import CharacterData from "../system/data/actor/character.mjs";
import JutsuData from "../system/data/item/jutsu.mjs";
import { WeaponData, ArmorData, ConsumableData, ToolkitData, ContainerData, LootData } from "../system/data/item/equipment.mjs";
import { ClassData, SubclassData, ClanData, BackgroundData, FeatData, StanceData } from "../system/data/item/character-options.mjs";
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
    const item = { id: src._id, name: src.name, img: src.img, type: src.type, actor, flags: structuredClone(src.flags ?? {}), effects: src.effects ?? [] };
    item.getFlag = (scope, key) => item.flags?.[scope]?.[key];
    item.system = new Model(src.system, { parent: item });
    actor.items.push(item);
  }
  actor.items.get = id => actor.items.find(i => i.id === id);
  actor.system = new CharacterData(data.system, { parent: actor });
  for ( const i of actor.items ) { i.system.prepareBaseData?.(); i.system.prepareDerivedData?.(); }
  actor.system.prepareBaseData();
  actor.system.prepareDerivedData();
  return actor;
}
