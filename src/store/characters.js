/**
 * Saved characters. Each is one record on the device:
 *   { format, v, id, created, updated, content, build, portrait, actor }
 *   build    null when finished, else { step } while the character is being made
 *   choices  what the player picked at level 1 (build/choices.js), kept so it can be changed; null for others
 *   actor    plain Foundry actor data for the N5e System, so it can move to Foundry later
 *   notes    the player's own notes, plain text
 *   content  the System version the character was last saved with
 * Changes are written one at a time, and every change writes the whole record.
 */
export const FORMAT = "n5e-character";
export const VERSION = 1;
export const STEPS = [["scores", "Scores"], ["class", "Class"], ["clan", "Clan"], ["background", "Background"], ["review", "Review"]];

const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
/** A 16-character id, the kind Foundry uses. */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => CHARS[b % CHARS.length]).join("");

/** Bring an older record up to date. Throws when the record isn't a character or comes from a newer app. */
export function upgrade(rec) {
  if ( rec?.format !== FORMAT || !/^\w{16}$/.test(rec.id ?? "") || !Array.isArray(rec.actor?.items) || !rec.actor.system ) throw new Error("Not a saved N5e character");
  if ( rec.v > VERSION ) throw new Error("Saved by a newer version of the app");
  return rec;
}

export function newRecord({ name = "", content = "" } = {}) {
  const now = Date.now(), id = newId();
  return { format: FORMAT, v: VERSION, id, created: now, updated: now, content, build: { step: "scores" }, portrait: null, choices: null,
    actor: { _id: id, name, type: "character", img: "icons/svg/mystery-man.svg", system: {}, items: [], effects: [], flags: { n5e: {} } } };
}

/** What the character list shows. */
export function summary(rec) {
  const items = rec.actor.items, name = type => items.find(i => i.type === type)?.name ?? "";
  const level = items.filter(i => i.type === "class").reduce((n, c) => n + (c.system?.levels ?? 1), 0);
  const step = rec.build ? Math.max(0, STEPS.findIndex(([k]) => k === rec.build.step)) : -1;
  return { id: rec.id, name: rec.actor.name.trim() || "Unnamed character", className: name("class"), subclass: name("subclass"), clan: name("clan"),
    background: name("background"), level, portrait: rec.portrait, updated: rec.updated,
    status: rec.build ? { step: step + 1, of: STEPS.length, label: STEPS[step][1] } : null };
}

const same = (a, b) => JSON.stringify([a.actor, a.choices, a.build, a.portrait, a.notes ?? ""]) === JSON.stringify([b.actor, b.choices, b.build, b.portrait, b.notes ?? ""]);

/** @param {{all(): Promise<object[]>, put(rec: object): Promise<void>, remove(id: string): Promise<void>}} disk */
export function createStore(disk) {
  let records = new Map(), problems = [], snapshot = null, queue = Promise.resolve();
  const listeners = new Set();
  const changed = () => {
    snapshot = { characters: [...records.values()].sort((a, b) => b.updated - a.updated), problems };
    for ( const fn of listeners ) fn();
  };
  /** One write at a time; a failed write doesn't block the next. */
  const inOrder = fn => { const run = queue.then(fn); queue = run.catch(() => {}); return run; };
  const save = async rec => { await disk.put(rec); records.set(rec.id, rec); changed(); return rec; };

  return {
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    /** null until load() finishes, then { characters, problems }. */
    get: () => snapshot,
    find: id => records.get(id) ?? null,
    load: () => inOrder(async () => {
      records = new Map(); problems = [];
      for ( const raw of await disk.all() ) {
        try { const rec = upgrade(raw); records.set(rec.id, rec); }
        catch ( err ) { problems.push({ name: raw?.actor?.name ?? raw?.file ?? "Unknown", reason: err.message }); }
      }
      changed();
    }),
    create: init => inOrder(() => save(newRecord(init))),
    /** Save a finished or imported record as it is. */
    add: rec => inOrder(() => save(upgrade(rec))),
    /** @param {(draft: object) => void} edit  changes a copy; nothing is kept if saving fails */
    update: (id, edit) => inOrder(() => {
      const old = records.get(id);
      if ( !old ) throw new Error("That character is no longer saved");
      const draft = structuredClone(old);
      edit(draft);
      draft.updated = Math.max(Date.now(), old.updated + 1);
      return save(draft);
    }),
    /** Add records from a file. One that is already here unchanged is skipped; a different one with the same id comes in as a copy. */
    merge: recs => inOrder(async () => {
      const out = { added: [], already: [] };
      for ( const rec of recs.map(upgrade) ) {
        const here = records.get(rec.id), add = structuredClone(rec);
        if ( here && same(here, rec) ) { out.already.push(summary(rec).name); continue; }
        if ( here ) { add.id = add.actor._id = newId(); add.actor.name = `${rec.actor.name.trim() || "Unnamed character"} (imported)`; }
        out.added.push(await save(add));
      }
      return out;
    }),
    duplicate: id => inOrder(() => {
      const old = records.get(id);
      if ( !old ) throw new Error("That character is no longer saved");
      const draft = structuredClone(old), now = Date.now();
      draft.id = draft.actor._id = newId();
      draft.actor.name = `${old.actor.name.trim() || "Unnamed character"} (copy)`;
      draft.created = now; draft.updated = Math.max(now, old.updated + 1);
      return save(draft);
    }),
    remove: id => inOrder(async () => { await disk.remove(id); records.delete(id); changed(); })
  };
}
