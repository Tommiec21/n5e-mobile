/** A finished level 5 character, for trying the app. */
import { pack, manifest } from "../content/index.js";
import { newId, newRecord } from "./characters.js";

export async function sampleRecord() {
  const [classes, clans, backgrounds, jutsu, man] = await Promise.all([pack("classes"), pack("clans"), pack("backgrounds"), pack("jutsu"), manifest()]);
  const take = (docs, packName, type, name, edit) => {
    const doc = docs.find(d => d.type === type && d.name === name);
    if ( !doc ) throw new Error(`${name} isn't in the content`);
    const item = structuredClone(doc);
    item._id = newId();
    item._stats = { ...item._stats, compendiumSource: `Compendium.n5e.${packName}.Item.${doc._id}` };
    edit?.(item.system);
    return item;
  };
  const rec = newRecord({ name: "Ren Sorano", content: man.version });
  rec.build = null;
  rec.actor.system = {
    abilities: { str: { value: 8 }, dex: { value: 14 }, con: { value: 14 }, int: { value: 18 }, wis: { value: 13 }, cha: { value: 12 } },
    mastery: { sources: [{ target: "skill.nin", source: "Scholar" }] }
  };
  rec.actor.items = [
    take(classes, "classes", "class", "Ninjutsu Specialist", s => { s.levels = 5; s.skills.chosen = ["cha", "ins", "inv", "prc"]; }),
    take(classes, "classes", "subclass", "Blaze Walker"),
    take(clans, "clans", "clan", "Kashu"),
    take(backgrounds, "backgrounds", "background", "Hermit"),
    ...["Blue Flame Dance", "Dragon Flame Bolt", "Erupting Flame", "Fireball", "Dragon Flame Bombs"].map(n => take(jutsu, "jutsu", "jutsu", `Fire Release: ${n}`))
  ];
  return rec;
}
