/**
 * Builds a level 1 character from the player's choices, from nothing, every time a choice changes. The
 * result is the same actor data the System would have made: the same grants, stamps and recorded picks.
 *
 * Follows module/advancement/manager.mjs (class), module/workflow/clan.mjs, background.mjs and
 * learn-jutsu.mjs. The planning and the rules come from the System's own files; only the writing is here.
 * Order matters and matches the app's steps: scores, class, clan, background, jutsu, gear. A proficiency a
 * later step repeats becomes a pick of another one.
 */
import { fromLink, pack } from "../content/index.js";
import { prepareCharacter, view } from "../engine/index.js";
import { clanSetupFields, clanSetupPlan } from "../system/advancement/clan.mjs";
import { itemChoiceAllowed } from "../system/advancement/eligibility.mjs";
import { featureChoiceSteps, masteryLabel, masteryTargets, stepsForLevel } from "../system/advancement/steps.mjs";
import N5E from "../system/config/index.mjs";
import { ABILITY_KEYS, pointBuyCost } from "../system/rules/ability-generation.mjs";
import { backgroundPacks, backgroundSkillSlots, validateBackgroundSelection } from "../system/rules/backgrounds.mjs";
import { existingCopy } from "../system/rules/item-audit.mjs";
import { conditionHolds, filterText, jutsuSlots, learnBlock, learnProblems, replacementFor } from "../system/rules/jutsu-slots.mjs";
import { featGroups, isFeatItem } from "../system/rules/keywords.mjs";
import { featPrereqProblems } from "../system/rules/feat-prereqs.mjs";

const LEVEL = 1;
const list = v => (v == null ? [] : Array.isArray(v) ? v : [...v]);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);
const source = i => i._stats?.compendiumSource ?? i.flags?.core?.sourceId;

/** The same 16 characters for the same item on the same character, so rebuilding doesn't change ids. */
function stableId(seed) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  // Four independent 32-bit hashes of the whole seed (cyrb128), four characters from each.
  let h = [1779033703, 3144134277, 1013904242, 2773480762];
  for ( const ch of seed ) { const k = ch.codePointAt(0); h = [h[1] ^ Math.imul(h[0] ^ k, 597399067), h[2] ^ Math.imul(h[1] ^ k, 2869860233), h[3] ^ Math.imul(h[2] ^ k, 951274213), h[0] ^ Math.imul(h[3] ^ k, 2716044179)]; }
  h = [Math.imul(h[2] ^ (h[0] >>> 18), 597399067), Math.imul(h[3] ^ (h[1] >>> 22), 2869860233), Math.imul(h[0] ^ (h[2] >>> 17), 951274213), Math.imul(h[1] ^ (h[3] >>> 19), 2716044179)];
  const all = h[0] ^ h[1] ^ h[2] ^ h[3];
  let out = "";
  for ( let n of [all, h[1] ^ all, h[2] ^ all, h[3] ^ all] ) { n >>>= 0; for ( let i = 0; i < 4; i++ ) { out += A[n % 62]; n = Math.floor(n / 62); } }
  return out;
}

const labels = { skill: k => N5E.skills[k]?.label ?? k, tool: k => N5E.toolkits[k]?.label ?? k, keyword: k => N5E.keywords[k]?.label ?? k,
  affinity: k => N5E.natureReleases?.[k]?.label ?? k, discipline: k => N5E.disciplines[k]?.label ?? k, section: k => N5E.jutsuSections?.[k]?.label ?? k };

/** The picks that are still on offer, in the order made, no more than the count. */
const valid = (picked, options, count) => [...new Set(list(picked))].filter(v => options.some(o => o.value === v)).slice(0, count);

/**
 * @param {object} choices   see choices.js
 * @param {{id: string, name: string}} who
 * @returns {Promise<{actor: object, prepared: object, problems: {step: string, text: string}[], scores, classSteps, clan, background, jutsu, gear}>}
 */
export async function buildLevel1(choices, { id, name }) {
  const problems = [], problem = (step, text) => problems.push({ step, text });
  const actor = { _id: id, name, type: "character", img: "icons/svg/mystery-man.svg", system: { abilities: {} }, items: [], effects: [], flags: { n5e: {} } };
  const used = new Map();
  /** A copy of a compendium item, ready to put on the character. */
  const copyOf = doc => {
    const n = used.get(doc.uuid) ?? 0;
    used.set(doc.uuid, n + 1);
    const item = structuredClone(doc);
    item._id = stableId(`${id}|${doc.uuid}|${n}`);
    item._stats = { ...item._stats, compendiumSource: doc.uuid };
    item.flags = { ...item.flags, core: { ...item.flags?.core, sourceId: doc.uuid }, n5e: { ...item.flags?.n5e } };
    return item;
  };
  const need = async uuid => { const doc = await fromLink(uuid); if ( !doc ) throw new Error(`The content is missing ${uuid}`); return doc; };
  const prepare = () => prepareCharacter(actor);
  const add = items => { const fresh = items.filter(d => !existingCopy(actor.items, d)); actor.items.push(...fresh); return fresh; };

  /* ---- Scores ---- */
  const method = choices.scores.method, scores = Object.fromEntries(ABILITY_KEYS.map((k, i) => [k, choices.scores[method][i]]));
  const spent = method === "pointBuy" ? pointBuyCost(scores) : null, total = N5E.abilityGeneration?.pointBuy.points ?? 30;
  if ( method === "pointBuy" && spent < total ) problem("scores", `${total - spent} ability ${total - spent === 1 ? "point" : "points"} left to spend`);
  actor.system.abilities = Object.fromEntries(ABILITY_KEYS.map(k => [k, { value: scores[k] }]));
  actor.flags.n5e.abilityBase = { method, scores };

  /** Jutsu a feature names outright; one already known becomes a slot for another like it (LVL1 L1). */
  const grantJutsu = async items => {
    for ( const item of items.filter(i => i.type === "feat") ) {
      const cls = actor.items.find(i => i.type === "class"), n5e = item.flags.n5e;
      const entries = [...list(item.system.grants?.jutsu).map(uuid => ({ uuid, stamp: n5e.advancement })),
        ...list(item.system.grants?.jutsuByLevel).filter(g => g.uuid && g.level <= LEVEL).map(g => ({ uuid: g.uuid, stamp: cls && { origin: cls._id, level: LEVEL, step: "granted" } }))];
      for ( const { uuid, stamp } of entries ) {
        const doc = await need(uuid);
        if ( actor.items.some(i => i.type === "jutsu" && (source(i) === uuid || (i.system.identifier || i.name) === (doc.system.identifier || doc.name))) ) {
          (n5e.replacementSlots ??= []).push({ ...replacementFor(doc), jutsu: uuid });
          continue;
        }
        const j = copyOf(doc);
        j.system.learned = { mode: "bonus", source: source(item), grantedBy: item.name };
        if ( stamp ) j.flags.n5e.advancement = stamp;
        for ( const k of ["clanOrigin", "clanLevel"] ) if ( n5e[k] != null ) j.flags.n5e[k] = n5e[k];
        actor.items.push(j);
      }
    }
  };
  /** Items by link, with whatever they bring along (flags.n5e.grants). */
  const withGrants = async (uuids, seen = new Set()) => {
    const out = [];
    for ( const uuid of uuids ) {
      if ( seen.has(uuid) ) continue;
      seen.add(uuid);
      const doc = await need(uuid);
      out.push(doc, ...await withGrants(doc.flags?.n5e?.grants ?? [], seen));
    }
    return out;
  };
  const record = (item, byId) => { item.system.advancement = list(item.system.advancement).map(a => (a.id in byId ? { ...a, chosen: byId[a.id] } : a)); };

  /* ---- Class ---- */
  const classDoc = choices.class ? await fromLink(choices.class) : null;
  let classSteps = [], classGrants = [];
  if ( !classDoc ) problem("class", "Choose a class");
  else {
    const cls = copyOf(classDoc), sys = cls.system;
    sys.levels = LEVEL;
    sys.skills = { ...sys.skills, chosen: [] }; sys.tools = { ...sys.tools, chosen: [] };
    sys.advancement = list(sys.advancement).map(a => ({ ...a, chosen: [] }));
    delete cls.flags.n5e.asi;
    const before = prepare();
    actor.items.push(cls);
    const now = prepare(), steps = stepsForLevel({ actor: now, cls: now.items.get(cls._id), level: LEVEL }).filter(s => !["pools", "jutsu", "subclass"].includes(s.type));
    const granted = (await Promise.all(steps.filter(s => s.type === "feature").flatMap(s => s.uuids).map(need))).map(view);
    const owned = [...now.items, ...granted], items = [], byAdv = {}, picksOf = {};
    const stamp = st => ({ origin: cls._id, level: LEVEL, step: st.id });
    const place = async (uuids, st) => { for ( const doc of await withGrants(uuids) ) { const d = copyOf(doc); d.flags.n5e.advancement = stamp(st); items.push(d); } };

    /** Work out one step's options and what is picked; returns what the screen shows. */
    const offer = (st, options, { kind = "pills" } = {}) => {
      const count = Math.min(st.count ?? 1, options.length), picked = valid(choices.classPicks[st.id], options, count);
      classSteps.push({ id: st.id, title: st.title, count, options, picked, kind, fixed: list(st.fixed) });
      if ( picked.length < count ) problem("setup", `${st.title}: choose ${count - picked.length} more`);
      return picked;
    };
    const featureSteps = async uuids => {
      for ( const uuid of uuids ) {
        const doc = await need(uuid);
        if ( doc.type !== "feat" ) continue;
        for ( const st of featureChoiceSteps(view(doc), LEVEL, { key: uuid, gained: true }) ) {
          const options = st.type === "trait" ? st.options : st.targets.length ? st.targets.map(t => ({ value: t, label: masteryLabel(t) })) : masteryTargets(now);
          (picksOf[uuid] ??= {})[st.advId] = offer(st, options.map(({ value, label }) => ({ value, label })));
        }
      }
    };
    for ( const st of steps ) {
      if ( st.type === "feature" ) { await place(st.uuids, st); classGrants.push(...st.uuids); await featureSteps(st.uuids); }
      else if ( st.type === "itemChoice" || st.type === "featChoice" ) {
        const docs = st.type === "featChoice" ? (await pack("feats")).filter(d => isFeatItem(view(d))) : await Promise.all(st.uuids.map(need));
        const options = docs.filter(d => st.type === "featChoice" || itemChoiceAllowed(view(d), { actor: now, level: LEVEL, owned, key: st.key }))
          .map(d => ({ value: d.uuid, label: d.name, doc: d }));
        const picked = offer(st, options, { kind: "items" });
        await place(picked, st);
        byAdv[st.advId] = picked;
        await featureSteps(picked);
      }
      else if ( st.type === "option" ) byAdv[st.advId] = offer(st, st.options);
      else if ( st.type === "masteryChoice" ) byAdv[st.advId] = offer(st, st.targets.length ? st.targets.map(t => ({ value: t, label: masteryLabel(t) })) : masteryTargets(now));
      else if ( st.type === "trait" ) {
        const picked = offer(st, st.options), key = /^class:(skills|tools)(:dup)?$/.exec(st.id)?.[1];
        if ( key ) sys[key].chosen = [...sys[key].chosen, ...picked]; else byAdv[st.advId] = picked;
      }
    }
    record(cls, byAdv);
    for ( const d of items ) {
      if ( d.type === "feat" && d.system.bonusJutsu?.condition ) d.flags.n5e.conditionMet = conditionHolds(before, d.system.bonusJutsu.condition);
      const picks = picksOf[source(d)];
      if ( picks ) { record(d, picks); d.flags.n5e.featPickLevels = Object.fromEntries(Object.keys(picks).map(k => [k, LEVEL])); }
    }
    await grantJutsu(add(items));
  }

  /* ---- Clan ---- */
  const clanDoc = choices.clan ? await fromLink(choices.clan) : null;
  let clan = null;
  if ( !clanDoc ) problem("clan", "Choose a clan");
  else {
    const now = prepare(), v = view(clanDoc), three = v.system.identifier === "non-clan";
    const links = v.system.advancement.filter(a => a.level <= LEVEL).flatMap(a => a.uuids);
    const docs = [...await withGrants(links), ...await pack("feats")].map(view);
    const fields = clanSetupFields(now, v, docs), isFixed = f => f.kind === "skill" && f.id.startsWith("fixed-") && f.options.length === 1;
    const mode = three && choices.clanMode === "three" ? "three" : "choose";
    const picks = Object.fromEntries(fields.filter(isFixed).map(f => [f.id, [f.options[0].value]]));
    for ( const f of fields.filter(f => !isFixed(f)) ) {
      // The same skill can't be taken twice: one picked in another box leaves this one's options.
      if ( f.kind === "skill" ) { const taken = fields.filter(o => o.kind === "skill" && o !== f).flatMap(o => picks[o.id] ?? []); f.options = f.options.filter(o => !taken.includes(o.value)); }
      picks[f.id] = valid(choices.clanPicks[f.id], f.options, f.count);
    }
    const branch = picks.branch?.[0] ?? "", shown = fields.filter(f => !isFixed(f) && (!f.branch || f.branch === branch));
    const abilities = Array.from({ length: mode === "three" ? 3 : 2 }, (_, i) => choices.clanPlus[i] || "");
    const plan = clanSetupPlan(now, v, fields, { mode, abilities, choices: picks }, docs);
    delete plan.increments[""];
    if ( Object.keys(plan.increments).length < abilities.length ) problem("clan", mode === "three" ? "Choose three abilities for +1" : "Choose an ability for +2 and another for +1");
    for ( const f of shown ) if ( picks[f.id].length < f.count ) problem("clan", `${f.label}: choose ${f.count - picks[f.id].length} more`);
    // Whatever the plan still objects to (the same skill twice, a Self-Taught skill without proficiency).
    if ( !problems.some(p => p.step === "clan") ) for ( const text of plan.errors ) problem("clan", text);
    const item = copyOf(clanDoc), s = item.system;
    s.skills = { fixed: plan.selectedSkills, choose: 0, from: [], chosen: [] };
    s.affinities = { ...s.affinities, chosen: plan.selectedAffinities };
    s.branch = plan.branch;
    s.asi = { ...s.asi, mode, plus2: abilities[0], plus1: abilities[1] };
    s.advancement = list(s.advancement).map(a => (picks[a.id] ? { ...a, chosen: picks[a.id] } : a.title === "Self-Taught Skills" && plan.mastery.length ? { ...a, chosen: plan.mastery } : a));
    Object.assign(item.flags.n5e, { clanAbilityIncreases: plan.increments, clanSetup: { version: 1, choices: picks },
      clanAppliedLevels: [...new Set(s.advancement.filter(a => a.level <= LEVEL).map(a => a.level))] });
    for ( const [k, n] of Object.entries(plan.increments) ) actor.system.abilities[k].value += n;
    actor.items.push(item);
    const grants = [];
    for ( const { doc, level } of plan.grants ) {
      const d = copyOf(await need(doc.uuid)), p = plan.featPicks[doc.uuid];
      Object.assign(d.flags.n5e, { clanOrigin: item._id, clanLevel: level });
      if ( p ) record(d, p);
      grants.push(d);
    }
    await grantJutsu(add(grants));
    clan = { doc: clanDoc, three, mode, abilities, increments: plan.increments, before: scores,
      skills: fields.filter(isFixed).map(f => f.options[0].label), affinities: list(v.system.affinities.fixed).map(k => N5E.affinities?.[k] ?? k), speed: v.system.speed,
      recommended: list(v.system.asi.recommended), grants: plan.grants.map(g => g.doc.uuid).filter(u => !Object.values(picks).flat().includes(u)),
      fields: shown.map(f => ({ id: f.id, title: f.label.replace(" (level 1)", ""), count: f.count, picked: picks[f.id], kind: f.kind === "itemChoice" ? "items" : "pills", fixed: [],
        options: f.kind === "itemChoice" ? f.options.map(o => ({ ...o, link: o.value })) : f.options })) };
    for ( const f of clan.fields ) if ( f.kind === "items" ) f.options = await Promise.all(f.options.map(async o => ({ value: o.value, label: o.label, doc: await need(o.value) })));
  }

  /* ---- Background ---- */
  const bgDoc = choices.background ? await fromLink(choices.background) : null;
  let background = null;
  if ( !bgDoc ) problem("background", "Choose a background");
  else {
    const now = prepare(), v = view(bgDoc), config = v.flags.n5e.background, have = o => new Set(Object.entries(o).filter(([, x]) => x.isProficient).map(([k]) => k));
    const skills = have(now.system.skills), tools = have(now.system.tools), slots = backgroundSkillSlots(v, skills);
    // The background's own skills come first; the rest only replace ones already known.
    for ( const s of slots ) s.options = [...s.options].sort((x, y) => config.skillChoices.from.includes(y) - config.skillChoices.from.includes(x));
    const chosen = [];
    for ( const [i, slot] of slots.entries() ) chosen.push(slot.options.length === 1 ? slot.options[0] : slot.options.includes(choices.bgSkills[i]) ? choices.bgSkills[i] : "");
    const original = v.system.tool ? [v.system.tool] : config.toolChoices;
    const toolKeys = original.some(k => tools.has(k)) ? Object.keys(N5E.toolkits).filter(k => !tools.has(k)) : original;
    const tool = toolKeys.length === 1 ? toolKeys[0] : toolKeys.includes(choices.bgTool) ? choices.bgTool : "";
    const packKeys = config.equipmentPacks, packKey = packKeys.length === 1 ? packKeys[0] : packKeys.includes(choices.bgPack) ? choices.bgPack : "";
    const packToolCount = { infiltrator: 1, crafter: 3 }[packKey] ?? 0;
    const packTools = valid(choices.bgPackTools, (packKey === "infiltrator" ? ["hackers", "security", "disguise"] : Object.keys(N5E.toolkits)).map(value => ({ value })), packToolCount);
    const feats = (await pack("feats")).filter(d => isFeatItem(view(d)) && featGroups(view(d)).some(g => ["general", "skill"].includes(g))
      && !existingCopy(actor.items, d)).map(d => ({ value: d.uuid, label: d.name, doc: d, missing: featPrereqProblems(now, view(d), { level: LEVEL, labels }) }));
    const feat = feats.some(f => f.value === choices.bgFeat) ? choices.bgFeat : "";
    const selection = { skills: chosen, tool, pack: packKey, packTools, feat };
    for ( const [i, slot] of slots.entries() ) if ( !chosen[i] ) problem("background", `${slot.label}: choose 1`);
    if ( !tool ) problem("background", "Choose a toolkit");
    if ( !packKey ) problem("background", "Choose an equipment pack");
    if ( packTools.length < packToolCount ) problem("background", `${backgroundPacks[packKey].label}: choose ${packToolCount - packTools.length} more toolkits`);
    if ( !problems.some(p => p.step === "background") ) { const error = validateBackgroundSelection(v, slots, selection, tools, skills); if ( error ) problem("background", error); }
    const item = copyOf(bgDoc);
    Object.assign(item.system, { skills: chosen.filter(Boolean), tool, feat });
    item.flags.n5e.backgroundSelection = selection;
    actor.items.push(item);
    const grants = [];
    for ( const uuid of [...config.featureUuids, config.equipmentUuid, ...(feat ? [feat] : [])] ) { const d = copyOf(await need(uuid)); d.flags.n5e.backgroundOrigin = item._id; grants.push(d); }
    if ( packKey ) grants.push({ _id: stableId(`${id}|pack`), name: backgroundPacks[packKey].label, type: "loot", img: bgDoc.img, effects: [],
      system: { identifier: `background-${bgDoc.system.identifier}-pack`, quantity: 1, bulk: 0, price: 0, source: { book: "Naruto 5e — Full Document", page: "Chapter 5: Equipment Packs", version: "4.0", custom: "" },
        description: `<p>${esc(backgroundPacks[packKey].contents)}</p>${packTools.length ? `<p>Selected toolkits: ${packTools.map(k => esc(N5E.toolkits[k].label)).join(", ")}.</p>` : ""}` },
      flags: { n5e: { backgroundOrigin: item._id } } });
    add(grants);
    background = { doc: bgDoc, slots: slots.map((s, i) => ({ label: s.label, picked: chosen[i], options: s.options.map(value => ({ value, label: labels.skill(value) })) })),
      tool, tools: toolKeys.map(value => ({ value, label: labels.tool(value) })), pack: packKey, packs: packKeys.map(value => ({ value, ...backgroundPacks[value] })),
      packTools, packToolCount, packToolOptions: (packKey === "infiltrator" ? ["hackers", "security", "disguise"] : Object.keys(N5E.toolkits)).map(value => ({ value, label: labels.tool(value) })),
      feat, feats, recommendation: String(config.recommendation ?? "").replace(/[()]/g, ""), grants: config.featureUuids };
  }

  /* ---- Jutsu ---- */
  let jutsu = { slots: [], maxRank: "", used: 0, max: 0 };
  if ( classDoc ) {
    const cls = actor.items.find(i => i.type === "class"), now = prepare(), all = jutsuSlots(now), maxRank = all.class.maxRank;
    const slots = [{ key: "class", label: "Class jutsu", count: all.class.open, maxRank, filter: null, step: "class:jutsu" },
      ...all.bonus.sources.filter(s => s.open > 0).map(s => ({ key: s.uuid, label: s.name, count: s.open, maxRank: s.filter.maxRank || maxRank, filter: s.filter, step: `bonus:${s.uuid}` }))];
    const known = new Set(actor.items.filter(i => i.type === "jutsu").map(i => i.system.identifier || i.name)), granted = actor.items.filter(i => i.type === "jutsu").map(source);
    for ( const slot of slots ) {
      slot.limits = slot.filter ? filterText(slot.filter, labels) : `${slot.maxRank}-Rank or lower`;
      slot.picked = [];
      for ( const uuid of list(choices.jutsu[slot.key]) ) {
        const doc = await fromLink(uuid), key = doc && (doc.system.identifier || doc.name);
        if ( doc?.type !== "jutsu" || known.has(key) || slot.picked.length >= slot.count || jutsuTrouble(now, doc, slot).block ) continue;
        known.add(key);
        const j = copyOf(doc);
        j.system.learned = slot.key === "class" ? { mode: "class", source: "", grantedBy: "" } : { mode: "bonus", source: slot.key, grantedBy: slot.label };
        j.flags.n5e.advancement = { origin: cls._id, level: LEVEL, step: slot.step };
        actor.items.push(j);
        slot.picked.push({ uuid, name: doc.name, rank: doc.system.rank, broken: jutsuTrouble(now, doc, slot).problems });
      }
    }
    jutsu = { slots, maxRank, granted, known, reader: now, used: slots.reduce((n, s) => n + s.picked.length, 0), max: slots.reduce((n, s) => n + s.count, 0) };
  }

  /* ---- Gear ---- */
  const gear = { items: [], spent: 0, start: choices.ryo };
  for ( const [uuid, n] of Object.entries(choices.gear) ) {
    const doc = n > 0 ? await fromLink(uuid) : null;
    if ( !doc ) continue;
    const d = copyOf(doc);
    d.system.quantity = n;
    if ( ["weapon", "armor"].includes(d.type) ) d.system.equipped = true;
    actor.items.push(d);
    gear.items.push({ uuid, name: doc.name, quantity: n });
    gear.spent += n * (doc.system.price ?? 0);
  }
  gear.left = gear.start - gear.spent;
  if ( gear.left < 0 ) problem("gear", `Gear costs ${-gear.left} Ryo more than you have`);
  actor.system.currency = { ryo: Math.max(0, gear.left) };

  for ( const i of actor.items ) if ( ["weapon", "armor"].includes(i.type) && choices.worn?.[source(i)] != null ) i.system.equipped = choices.worn[source(i)];
  const stance = choices.stance && actor.items.find(i => i.type === "stance" && source(i) === choices.stance);
  if ( stance ) actor.system.combat = { activeStance: stance._id };

  const prepared = prepare();
  actor.system.hp = { value: prepared.system.hp.max };
  actor.system.cp = { value: prepared.system.cp.max };
  if ( !name.trim() ) problem("review", "Give the character a name");
  return { actor, prepared, problems, points: spent == null ? null : total - spent, scores, classDoc, classSteps, classGrants, clan, background, jutsu, gear };
}

/** Why a jutsu can't go in a slot: `block` is a hard stop (ability score), `problems` are broken rules a GM may allow. */
export function jutsuTrouble(actor, doc, slot) {
  return { block: learnBlock(actor, doc), problems: learnProblems(actor, doc, { maxRank: slot.maxRank, filter: slot.filter, keywords: N5E.keywords }) };
}
