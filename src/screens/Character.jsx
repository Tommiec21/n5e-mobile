import { useMemo, useState } from "react";
import { go } from "../App.jsx";
import { prepareCharacter } from "../engine/index.js";
import { Numbers } from "../numbers.jsx";
import { RefreshNotice } from "../notices.jsx";
import { summary } from "../store/characters.js";
import { costText } from "../text.jsx";
import { Brush, CharacterMenu, Detail, Header, Portrait } from "../ui.jsx";

const RANKS = "EDCBAS";
const GROUPS = [["Jutsu", ["jutsu"]], ["Features and Stances", ["feat", "stance"]], ["Gear", ["weapon", "armor", "consumable", "toolkit", "container", "loot"]]];

/** A finished character: numbers and everything they have. MOB4 replaces this with the tabbed sheet. */
export function Character({ store, rec }) {
  const s = summary(rec), system = useMemo(() => prepareCharacter(rec.actor).system, [rec]), [detail, setDetail] = useState(null);
  const edit = rec.choices && s.level === 1 ? async () => { await store.update(rec.id, d => { d.build = { step: "review" }; }); go(`build-${rec.id}-review`); } : null;
  return <>
    <Header title={s.name} sub={`Level ${s.level}`} back="characters" plain><CharacterMenu store={store} rec={rec} name={s.name} onEdit={edit} onGone={() => go("characters", { replace: true })} /></Header>
    <main className="page">
      <RefreshNotice store={store} rec={rec} />
      <div className="who"><Portrait large src={rec.portrait} name={s.name} /><p className="grow"><b>{s.className}</b><br />{s.subclass && <>{s.subclass}<br /></>}{s.clan === "Non-Clan" ? s.clan : `${s.clan} clan`}<br />{s.background}<br />{rec.actor.system.currency?.ryo != null && `${rec.actor.system.currency.ryo} Ryo`}</p></div>
      <Numbers system={system} />
      {GROUPS.map(([title, types]) => { const items = rec.actor.items.filter(i => types.includes(i.type)).sort((a, b) => RANKS.indexOf(a.system.rank) - RANKS.indexOf(b.system.rank) || a.name.localeCompare(b.name));
        return items.length > 0 && <section key={title}><Brush right={items.length}>{title}</Brush><ul className="rows names">{items.map(i => <li key={i._id}><button type="button" className="line" onClick={() => setDetail(i)}><b>{i.name}{i.system.quantity > 1 && ` × ${i.system.quantity}`}</b>
          <span className="soft">{i.type === "jutsu" ? [`${i.system.rank}-Rank`, costText(i), i.system.learned?.grantedBy].filter(Boolean).join(" · ") : i.type === "stance" ? "Stance" : ""}</span></button></li>)}</ul></section>; })}
    </main>
    {detail && <Detail doc={detail} onClose={() => setDetail(null)} />}
  </>;
}
