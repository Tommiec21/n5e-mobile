import { useEffect, useState, useSyncExternalStore } from "react";
import { applyRefresh, planRefresh } from "./build/refresh.js";
import { shelves } from "./content/index.js";
import { go } from "./App.jsx";

export const useUpdates = updates => useSyncExternalStore(updates.subscribe, updates.get);
/** Compendium names in the Library's words. */
const named = packs => { const words = shelves.filter(s => s.from.some(([p]) => packs.includes(p))).map(s => s.label); return packs.includes("summons") ? [...words, "Summons"] : words; };

/** "An update is available", shown on the home screen and in the Library. */
export function UpdateNotice({ updates }) {
  const u = useUpdates(updates);
  if ( u.status === "updated" ) return <div className="note" role="status"><b>Content updated to {u.version}.</b> Characters it affects will offer to update when you open them.</div>;
  if ( !["available", "installing"].includes(u.status) || !u.update ) return null;
  const words = named(u.update.changed);
  return <div className="note update" role="status"><b>An update is available</b>
    <p>N5e content {u.update.manifest.version}{words.length > 0 && `: changes in ${words.join(", ")}`}</p>
    {u.error && <p className="warn">{u.error}</p>}
    {u.update.tooNew ? <p>It needs a newer version of the app. Install that first.</p>
      : u.status === "installing" ? <><p className="soft">{u.done < u.of ? `Downloading ${u.done + 1} of ${u.of}…` : "Checking…"}</p><div className="progress"><div style={{ width: `${100 * u.done / Math.max(1, u.of)}%` }} /></div></>
        : <div className="pair flat"><button type="button" className="btn" onClick={updates.later}>Later</button><button type="button" className="btn main" onClick={updates.install}>Update now</button></div>}
  </div>;
}

const Names = ({ label, list }) => list.length > 0 && <p><b>{label}:</b> {list.slice(0, 12).join(", ")}{list.length > 12 && ` and ${list.length - 12} more`}</p>;
/** On a character made with older content: what would change, and the button to do it. */
export function RefreshNotice({ store, rec }) {
  const [plan, setPlan] = useState(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; setPlan(null);
    planRefresh(rec).then(async p => {
      if ( !on || !p ) return;
      // Nothing this character has is different: just note the new version.
      if ( !p.changed.length && !p.added.length && !p.removed.length && !p.todo.length ) await store.update(rec.id, d => { d.content = p.version; }); else setPlan(p);
    }).catch(err => { console.warn(err); if ( on ) setError("This character couldn't be compared with the new content. It still works as it is."); });
    return () => { on = false; }; }, [rec]);
  const update = async () => { setBusy(true); setError(""); try { await applyRefresh(store, rec, plan); if ( plan.todo.length ) go(`build-${rec.id}-review`, { replace: true }); } catch ( err ) { setError(`That didn't save. ${err.message}`); setBusy(false); } };
  if ( error && !plan ) return <p className="soft">{error}</p>;
  return plan && <div className="note update"><b>Rules content has changed for this character</b>
    <Names label="Changed" list={plan.changed} /><Names label="New" list={plan.added} /><Names label="Removed" list={plan.removed} />
    {plan.todo.length > 0 && <p>You'll need to choose again: {plan.todo.join("; ")}.</p>}{error && <p className="warn">{error}</p>}
    <button type="button" className="btn main" disabled={busy} onClick={update}>Update character</button></div>;
}
