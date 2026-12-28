import { go } from "../App.jsx";
import { summary } from "../store/characters.js";
import { CharacterMenu, Header, Portrait } from "../ui.jsx";

/** A finished character. MOB4 replaces this with the full sheet. */
export function Character({ store, rec }) {
  const s = summary(rec);
  return <>
    <Header title={s.name} sub={`Level ${s.level}`} back="characters" plain><CharacterMenu store={store} rec={rec} name={s.name} onGone={() => go("characters", { replace: true })} /></Header>
    <main className="page">
      <Portrait large src={rec.portrait} name={s.name} />
      <dl>{[["Class", s.className], ["Subclass", s.subclass], ["Clan", s.clan], ["Background", s.background]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="note"><b>The full character sheet comes in a later build.</b></div>
    </main>
  </>;
}
