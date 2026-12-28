import { useRef, useState } from "react";
import mountains from "../assets/mountains.svg";
import { go } from "../App.jsx";
import { manifest } from "../content/index.js";
import { summary } from "../store/characters.js";
import { keepStorage } from "../store/disk.js";
import { sampleRecord } from "../store/sample.js";
import { UpdateNotice } from "../notices.jsx";
import { backupFile, readFile, shareFile } from "../store/transfer.js";
import { Dots, Header, Portrait, Sheet, Tabs } from "../ui.jsx";

export function Characters({ store, updates, characters, problems }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const make = async fn => {
    setBusy(true); setError("");
    try { const rec = await fn(); keepStorage(); go(`${rec.build ? "build" : "character"}-${rec.id}`); }
    catch ( err ) { setError(`The character wasn't created. ${err.message}`); setBusy(false); }
  };
  const n = characters.length, file = useRef(null), [menu, setMenu] = useState(false), [note, setNote] = useState("");
  const open = async e => {
    const f = e.target.files[0]; e.target.value = "";
    if ( !f ) return;
    setMenu(false); setError(""); setNote("");
    try {
      const { records, problems: bad } = readFile(await f.text()), { added, already } = await store.merge(records);
      if ( bad.length ) setError(`${bad.length === 1 ? "1 character" : `${bad.length} characters`} in that file couldn't be added. ${bad.map(p => `${p.name}: ${p.reason}.`).join(" ")}`);
      setNote([added.length && `Added ${added.map(r => summary(r).name).join(", ")}.`, already.length && `${already.join(", ")} ${already.length === 1 ? "is" : "are"} already here.`].filter(Boolean).join(" "));
      if ( added.length ) keepStorage();
    } catch ( err ) { setError(err.message); }
  };
  const backUp = async () => { setMenu(false); setError(""); try { await shareFile(backupFile(characters)); } catch ( err ) { setError(`The backup wasn't made. ${err.message}`); } };
  return <>
    <Header title="N5e Character Builder" sub={n === 1 ? "1 character saved" : `${n} characters saved`}><button className="icon framed" aria-label="Import and back up" onClick={() => setMenu(true)}><Dots /></button></Header>
    <input ref={file} type="file" hidden onChange={open} aria-label="Choose a character file" />
    {menu && <Sheet title="Import and back up" onClose={() => setMenu(false)}><div className="menu"><button onClick={() => file.current.click()}>Import a character or backup file</button>{n > 0 && <button onClick={backUp}>Back up all characters</button>}</div></Sheet>}
    <main className="page">
      <UpdateNotice updates={updates} />
      {problems.length > 0 && <div className="error" role="alert"><b>{problems.length === 1 ? "1 character couldn't be opened." : `${problems.length} characters couldn't be opened.`}</b>
        {problems.map((p, i) => <div key={i}>{p.name}: {p.reason}</div>)}Nothing was deleted.</div>}
      {error && <p className="error" role="alert">{error}</p>}
      {note && <p className="note" role="status">{note}</p>}
      {n === 0 && <div className="empty"><h2 className="plain">No characters yet</h2><p>Characters you make are saved on this device.</p></div>}
      {characters.map(rec => <Card key={rec.id} s={summary(rec)} />)}
      <div className="stack">
        <button className="btn main tall" disabled={busy} onClick={() => make(async () => store.create({ content: (await manifest()).version }))}>New character</button>
        {n === 0 && <button className="btn tall" disabled={busy} onClick={() => make(async () => store.add(await sampleRecord()))}>Add a sample character</button>}
      </div>
    </main>
    <img className="mountains" src={mountains} alt="" />
    <Tabs on="characters" />
  </>;
}

const Card = ({ s }) => <a className={s.status ? "card draft" : "card"} href={`#${s.status ? "build" : "character"}-${s.id}`}>
  <Portrait src={s.portrait} name={s.name} />
  <div className="grow"><h2 className="plain">{s.name}</h2>
    {s.className && <p className="soft">{[s.className, s.subclass].filter(Boolean).join(", ")}</p>}
    {s.clan && <p className="soft">{s.clan === "Non-Clan" ? "Non-Clan" : `${s.clan} clan`}</p>}
    {s.status && <><p className="soft">In progress: step {s.status.step} of {s.status.of}, {s.status.label.toLowerCase()}</p>
      <div className="progress"><div style={{ width: `${100 * (s.status.step - 1) / s.status.of}%` }} /></div></>}
  </div>
  {!s.status && <div className="level"><b>{s.level}</b>Level</div>}
</a>;
