import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { manifest, shelfCount, shelfEntries, shelves } from "../content/index.js";
import { UpdateNotice, useUpdates } from "../notices.jsx";
import { Chevron, Header, Tabs } from "../ui.jsx";

function useLoad(fn) {
  const [state, set] = useState({}), [turn, retry] = useState(0);
  useEffect(() => { let on = true; fn().then(data => on && set({ data }), error => on && set({ error })); return () => { on = false; }; }, [turn]);
  return { ...state, retry: () => { set({}); retry(n => n + 1); } };
}
const Trouble = ({ load }) => <div className="error" role="alert"><p>{load.error.message}</p><button className="btn" onClick={load.retry}>Try again</button></div>;

export function Library({ updates }) {
  const u = useUpdates(updates), load = useLoad(manifest);
  return <><Header title="Library" />
    <main className="page"><UpdateNotice updates={updates} />{load.error && <Trouble load={load} />}
      {load.data && <><ul className="rows">{shelves.map(s => <li key={s.key}><a href={`#library-${s.key}`}><b className="grow">{s.label}</b><span className="soft">{shelfCount(s, load.data).toLocaleString()}</span><Chevron /></a></li>)}</ul>
        <div className="stack"><p className="soft">Rules content from N5e System {load.data.version}{u.status === "current" && ". You have the newest."}</p>
          {u.error && !u.update && <p className="soft" role="status">{u.error}</p>}
          <button type="button" className="btn" disabled={["checking", "installing"].includes(u.status)} onClick={() => updates.check(true)}>{u.status === "checking" ? "Checking…" : "Check for updates"}</button></div></>}
    </main><Tabs on="library" /></>;
}

export function Shelf({ name }) {
  const shelf = shelves.find(s => s.key === name), [text, setText] = useState(""), find = useDeferredValue(text.trim().toLowerCase());
  const load = useLoad(() => shelf ? shelfEntries(shelf) : Promise.reject(new Error("That part of the library doesn't exist.")));
  const groups = useMemo(() => (load.data ?? []).map(g => ({ ...g, rows: g.rows.filter(r => r.name.toLowerCase().includes(find)) })).filter(g => g.rows.length), [load.data, find]);
  const n = groups.reduce((t, g) => t + g.rows.length, 0);
  return <><Header title={shelf?.label ?? "Library"} back="library" />
    <main className="page">{load.error && <Trouble load={load} />}
      {!load.data && !load.error && <p className="soft">Loading…</p>}
      {load.data && <><div><label htmlFor="find">Search by name</label><input id="find" type="search" autoComplete="off" value={text} onChange={e => setText(e.target.value)} /></div>
        <p className="soft" aria-live="polite">{n === 0 ? `Nothing named "${text.trim()}"` : n === 1 ? "1 entry" : `${n.toLocaleString()} entries`}</p>
        {groups.map(g => <section key={g.title}>{g.title && <h2 className="rank">{g.title}</h2>}<ul className="rows names">{g.rows.map(r => <li key={r.id}><b>{r.name}</b>{r.line && <span className="soft">{r.line}</span>}</li>)}</ul></section>)}</>}
    </main></>;
}
