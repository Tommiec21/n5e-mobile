import { useEffect, useRef, useState } from "react";
import { go } from "../App.jsx";
import { STEPS, summary } from "../store/characters.js";
import { CharacterMenu, Header, Portrait } from "../ui.jsx";

/** A character being made. MOB3 adds the five steps; until then this keeps the name and portrait. */
export function Build({ store, rec }) {
  const s = summary(rec), [name, setName] = useState(rec.actor.name), [state, setState] = useState("saved");
  const latest = useRef(name), saved = useRef(rec.actor.name), timer = useRef(0);
  const save = () => {
    clearTimeout(timer.current);
    const value = latest.current.trim();
    if ( value === saved.current ) return;
    saved.current = value;
    store.update(rec.id, d => { d.actor.name = value; }).then(() => setState("saved"), err => { saved.current = null; setState(`Not saved. ${err.message}`); });
  };
  const type = e => { setName(e.target.value); latest.current = e.target.value; setState("saving"); clearTimeout(timer.current); timer.current = setTimeout(save, 400); };
  // A rename from the menu shows here too.
  useEffect(() => { if ( rec.actor.name !== saved.current ) { saved.current = latest.current = rec.actor.name; setName(rec.actor.name); } }, [rec.actor.name]);
  // Leaving the screen or the app saves what was typed.
  useEffect(() => { const hide = () => { if ( document.hidden ) save(); }; document.addEventListener("visibilitychange", hide); return () => { document.removeEventListener("visibilitychange", hide); if ( store.find(rec.id) ) save(); }; }, []);
  return <>
    <Header title="New Character" back="characters"><CharacterMenu store={store} rec={rec} name={s.name} onGone={() => go("characters", { replace: true })} /></Header>
    <ol className="steps">{STEPS.map(([k, label], i) => <li key={k} className={i + 1 < s.status.step ? "done" : i + 1 === s.status.step ? "now" : ""} aria-current={i + 1 === s.status.step ? "step" : undefined}>{label}</li>)}</ol>
    <main className="page">
      <Portrait large src={rec.portrait} name={s.name} />
      <div><label htmlFor="name">Name</label><input id="name" autoComplete="off" maxLength={80} value={name} onChange={type} onBlur={save} />
        <p className="soft" aria-live="polite">{state === "saved" ? "Saved on this device" : state === "saving" ? "Saving…" : state}</p></div>
      <div className="note"><b>Scores, class, clan and background come in the next build.</b> This character is saved, and you can finish it then.</div>
    </main>
  </>;
}
