/** Bring a finished level 1 character up to date with the content in use, keeping every choice still on offer. */
import { manifest } from "../content/index.js";
import { compareVersions } from "../content/version.js";
import { buildLevel1 } from "./level1.js";

const link = i => i._stats?.compendiumSource ?? i._id;
const same = (a, b) => JSON.stringify([a.name, a.system, a.effects ?? []]) === JSON.stringify([b.name, b.system, b.effects ?? []]);

/**
 * @returns {Promise<{version, actor, changed: string[], added: string[], removed: string[], todo: string[]}|null>}
 *   null when it is up to date, or wasn't made with this app's choices
 */
export async function planRefresh(rec) {
  const { version } = await manifest();
  // Content newer than this device's (a character from someone who updated first) is left as it is.
  if ( rec.build || !rec.choices || (rec.content && compareVersions(rec.content, version) >= 0) ) return null;
  const { actor, problems } = await buildLevel1(rec.choices, { id: rec.actor._id, name: rec.actor.name });
  const old = new Map(rec.actor.items.map(i => [link(i), i])), now = new Map(actor.items.map(i => [link(i), i]));
  return { version, actor, todo: problems.map(p => p.text),
    changed: [...now].filter(([k, i]) => old.has(k) && !same(old.get(k), i)).map(([, i]) => i.name),
    added: [...now].filter(([k]) => !old.has(k)).map(([, i]) => i.name),
    removed: [...old].filter(([k]) => !now.has(k)).map(([, i]) => i.name) };
}

/** Save a planned refresh. With choices to make again, the character reopens at Review. */
export const applyRefresh = (store, rec, plan) => store.update(rec.id, d => {
  d.actor = plan.actor; d.content = plan.version;
  if ( plan.todo.length ) d.build = { step: "review" };
});
