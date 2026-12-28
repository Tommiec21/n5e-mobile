import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { characterFile, shareFile } from "./store/transfer.js";
import { RulesText } from "./text.jsx";
import branches from "./assets/branches.svg";
import brush from "./assets/brush.svg";

const Icon = ({ d, w = 2 }) => <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
export const Chevron = () => <Icon d="M9 5l7 7-7 7" />;
export const Dots = () => <Icon d="M5 12h.01M12 12h.01M19 12h.01" w={4} />;

export const Header = ({ title, sub, back, plain, children }) => <header className={back ? "bar" : "bar home"}>
  <img src={branches} alt="" />
  {back && <a className="icon" href={`#${back}`} aria-label="Back"><Icon d="M15 5l-7 7 7 7" /></a>}
  <div className="titles"><h1 className={plain ? "plain" : ""}>{title}</h1>{sub && <p>{sub}</p>}</div>
  {children}
</header>;

export const Brush = ({ children, right }) => <div className="brush"><h2><img src={brush} alt="" /><span>{children}</span></h2>{right && <span className="soft">{right}</span>}</div>;

export const Tabs = ({ on }) => <nav className="tabs" aria-label="App">
  {[["characters", "Characters"], ["library", "Library"]].map(([k, label]) => <a key={k} href={`#${k}`} aria-current={on === k ? "page" : undefined}>{label}</a>)}
</nav>;

export const Portrait = ({ src, name, large }) => <div className={large ? "portrait large" : "portrait"}>{src ? <img src={src} alt={`Portrait of ${name}`} /> : <span aria-hidden="true">{name.trim()[0]?.toUpperCase() ?? "?"}</span>}</div>;

/** A sheet from the bottom of the screen. Closes on Escape, the back button and a tap outside. */
export function Sheet({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return createPortal(<dialog ref={ref} aria-label={title} onClose={onClose} onClick={e => { if ( e.target === ref.current ) ref.current.close(); }}>
    <div className="sheet"><h2 className="plain">{title}</h2>{children}</div>
  </dialog>, document.body);
}

/** The ••• menu for one character: rename, portrait, copy, delete. */
export function CharacterMenu({ store, rec, name, onGone, onEdit }) {
  const [view, setView] = useState(null), [text, setText] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const file = useRef(null), close = () => { setView(null); setError(""); };
  const act = async (fn, then = close) => {
    setBusy(true); setError("");
    try { await fn(); then(); } catch ( err ) { setError(`That didn't work. ${err.message}`); } finally { setBusy(false); }
  };
  const pick = e => { const f = e.target.files[0]; e.target.value = ""; if ( f ) act(async () => { const src = await shrink(f); await store.update(rec.id, d => { d.portrait = src; }); }); };
  const title = { menu: name, rename: "Rename", notes: "Notes", remove: `Delete ${name}?` }[view];
  return <>
    <button className="icon framed" aria-label={`Options for ${name}`} onClick={() => setView("menu")}><Dots /></button>
    <input ref={file} type="file" accept="image/*" hidden onChange={pick} aria-label="Choose a portrait" />
    {view && <Sheet key={view} title={title} onClose={close}>
      {error && <p className="error" role="alert">{error}</p>}
      {view === "menu" && <div className="menu">
        {onEdit && <button disabled={busy} onClick={() => act(onEdit)}>Change level 1 choices</button>}
        <button onClick={() => { setText(rec.actor.name); setView("rename"); }}>Rename</button>
        <button disabled={busy} onClick={() => file.current.click()}>{rec.portrait ? "Change portrait" : "Add a portrait"}</button>
        {rec.portrait && <button disabled={busy} onClick={() => act(() => store.update(rec.id, d => { d.portrait = null; }))}>Remove portrait</button>}
        <button onClick={() => { setText(rec.notes ?? ""); setView("notes"); }}>Notes</button>
        <button disabled={busy} onClick={() => act(() => shareFile(characterFile(rec)))}>Share character file</button>
        <button disabled={busy} onClick={() => act(() => store.duplicate(rec.id), () => { close(); onGone(); })}>Duplicate</button>
        <button className="danger" onClick={() => setView("remove")}>Delete character</button>
      </div>}
      {view === "rename" && <form onSubmit={e => { e.preventDefault(); act(() => store.update(rec.id, d => { d.actor.name = text.trim(); })); }}>
        <label htmlFor="rename">Name</label><input id="rename" autoFocus autoComplete="off" maxLength={80} value={text} onChange={e => setText(e.target.value)} />
        <div className="pair"><button type="button" className="btn" onClick={close}>Cancel</button><button className="btn main" disabled={busy}>Save name</button></div></form>}
      {view === "notes" && <form onSubmit={e => { e.preventDefault(); act(() => store.update(rec.id, d => { d.notes = text; })); }}>
        <label htmlFor="notes">Appearance, goals, anything to remember</label><textarea id="notes" maxLength={20000} value={text} onChange={e => setText(e.target.value)} />
        <div className="pair"><button type="button" className="btn" onClick={close}>Cancel</button><button className="btn main" disabled={busy}>Save notes</button></div></form>}
      {view === "remove" && <><p>This removes the character from this device. It can't be undone.</p>
        <div className="pair"><button className="btn" autoFocus onClick={close}>Keep</button><button className="btn main" disabled={busy} onClick={() => act(() => store.remove(rec.id), onGone)}>Delete</button></div></>}
    </Sheet>}
  </>;
}

/** A portrait small enough to store with the character: at most 480 × 640. */
async function shrink(file) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("That picture couldn't be opened. Try a JPEG or PNG."); });
  const scale = Math.min(1, 480 / bmp.width, 640 / bmp.height), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
  const g = c.getContext("2d");
  g.fillStyle = "#e7d9bd"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return c.toDataURL("image/jpeg", 0.85);
}

/** An item's full rules text. */
export const Detail = ({ doc, onClose }) => <Sheet title={doc.name} onClose={onClose}><div className="scroll"><RulesText html={doc.system.description} /></div>
  <button className="btn" onClick={e => e.currentTarget.closest("dialog").close()}>Close</button></Sheet>;
export const Info = ({ name, onClick }) => <button type="button" className="info" aria-label={`Read about ${name}`} onClick={onClick}><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg></button>;
