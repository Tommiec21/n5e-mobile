import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { go } from "../App.jsx";
import { chooseBackground, chooseClan, chooseClass, freshChoices, toggle } from "../build/choices.js";
import { buildLevel1, jutsuTrouble } from "../build/level1.js";
import { fromLink, manifest, pack } from "../content/index.js";
import { mod, Numbers, signed } from "../numbers.jsx";
import { STEPS, summary } from "../store/characters.js";
import N5E from "../system/config/index.mjs";
import { ABILITY_KEYS } from "../system/rules/ability-generation.mjs";
import { costText, plain } from "../text.jsx";
import { Brush, CharacterMenu, Detail, Header, Info, Portrait } from "../ui.jsx";

/** Screens in order. `setup` belongs to the Class step; `jutsu` and `gear` open from Review. */
const TITLES = { scores: "Scores", class: "Class", setup: "Class", clan: "Clan", background: "Background", review: "Review", jutsu: "Jutsu", gear: "Gear" };
const TAB = { setup: "class", jutsu: "review", gear: "review" };
const NEXT = { scores: "class", class: "setup", setup: "clan", clan: "background", background: "review" };
const cap = k => k[0].toUpperCase() + k.slice(1);

export function Build({ store, rec, step }) {
  const [choices, setChoices] = useState(() => ({ ...freshChoices(), ...rec.choices })), [name, setName] = useState(rec.actor.name);
  const [built, setBuilt] = useState(null), [error, setError] = useState(""), [detail, setDetail] = useState(null);
  const turn = useRef(0), first = useRef(true), saved = useRef(rec.actor.name), leave = useRef(null);
  const at = TITLES[step] ? step : Object.hasOwn(TITLES, rec.build.step) ? rec.build.step : "scores";
  const href = s => `#build-${rec.id}-${s}`, open = s => go(`build-${rec.id}-${s}`);

  // Every change rebuilds the character, then saves it. Only the newest change counts.
  useEffect(() => {
    const mine = ++turn.current;
    const run = async () => {
      try {
        const r = await buildLevel1(choices, { id: rec.actor._id, name: name.trim() });
        if ( mine !== turn.current ) return;
        setBuilt(r);
        if ( first.current ) { first.current = false; return; }
        const version = (await manifest()).version;
        if ( mine !== turn.current ) return;
        await store.update(rec.id, d => { d.choices = choices; d.actor = r.actor; d.content = version; });
        saved.current = name.trim(); setError("");
      } catch ( err ) { if ( mine === turn.current && store.find(rec.id) ) { console.error(err); setError(`That change isn't saved. ${err.message}`); } }
    };
    run();
  }, [choices, name]);
  // Leaving mid-change still saves the choices; the character is rebuilt when it is opened again.
  leave.current = () => { const now = store.find(rec.id); if ( now?.build && !first.current && (now.choices !== choices || saved.current !== name.trim()) ) store.update(rec.id, d => { d.choices = choices; d.actor.name = name.trim(); }).catch(() => {}); };
  useEffect(() => () => leave.current(), []);
  useEffect(() => { if ( rec.actor.name !== saved.current ) { saved.current = rec.actor.name; setName(rec.actor.name); } }, [rec.actor.name]);
  // The list shows how far this character got.
  useEffect(() => { const tab = TAB[at] ?? at; if ( rec.build.step !== tab ) store.update(rec.id, d => { if ( d.build ) d.build.step = tab; }).catch(() => {}); }, [at]);

  const set = patch => setChoices(c => ({ ...c, ...(typeof patch === "function" ? patch(c) : patch) }));
  const problems = built?.problems ?? [], here = problems.filter(p => p.step === at);
  const finish = async () => {
    try {
      const r = await buildLevel1(choices, { id: rec.actor._id, name: name.trim() });
      if ( r.problems.length ) return;
      turn.current++;
      await store.update(rec.id, d => { d.choices = choices; d.actor = r.actor; d.build = null; });
      go(`character-${rec.id}`, { replace: true });
    } catch ( err ) { setError(`The character isn't finished. ${err.message}`); }
  };
  const s = summary(rec), tab = TAB[at] ?? at, shared = { choices, set, built, setDetail, open };
  const back = { scores: "characters", jutsu: href("review").slice(1), gear: href("review").slice(1) }[at] ?? href(Object.keys(NEXT).find(k => NEXT[k] === at) ?? "scores").slice(1);
  const Step = { scores: Scores, class: PickClass, setup: Setup, clan: PickClan, background: PickBackground, review: Review, jutsu: PickJutsu, gear: PickGear }[at];
  return <>
    <Header title={at === "jutsu" || at === "gear" ? TITLES[at] : at === "setup" && built?.classDoc ? built.classDoc.name : "New Character"} back={back}>
      <CharacterMenu store={store} rec={rec} name={s.name} onGone={() => go("characters", { replace: true })} /></Header>
    <nav aria-label="Steps"><ol className="steps">{STEPS.map(([k, label], i) => { const now = STEPS.findIndex(([x]) => x === tab);
      return <li key={k} className={i < now ? "done" : i === now ? "now" : ""}><a href={href(k)} aria-current={i === now ? "step" : undefined}>{label}</a></li>; })}</ol></nav>
    <main className="page">
      {error && <p className="error" role="alert">{error}</p>}
      {built ? <Step {...shared} problems={problems} name={name} setName={setName} rec={rec} href={href} /> : !error && <p className="soft">Loading…</p>}
    </main>
    {built && <footer className="foot"><div>
      {here.length > 0 && at !== "review" && <p className="soft" aria-live="polite">{here[0].text}{here.length > 1 ? ` (${here.length} left)` : ""}</p>}
      {NEXT[at] && <a className="btn main tall" href={href(NEXT[at])}>Next: {{ setup: "class choices" }[NEXT[at]] ?? TITLES[NEXT[at]].toLowerCase()}</a>}
      {(at === "jutsu" || at === "gear") && <a className="btn main tall" href={href("review")}>Done</a>}
      {at === "review" && <button className="btn main tall" disabled={problems.length > 0} onClick={finish}>{problems.length ? `${problems.length} ${problems.length === 1 ? "choice" : "choices"} left` : "Finish character"}</button>}
    </div></footer>}
    {detail && <Detail doc={detail} onClose={() => setDetail(null)} />}
  </>;
}

/* ---- Shared pieces ---- */
const Count = ({ n, of }) => <span className={n >= of ? "count ok" : "count"}>{n} of {of}</span>;
const Pills = ({ options, picked, count, onPick, label }) => <div className="pills" role="group" aria-label={label}>{options.map(o => { const on = picked.includes(o.value);
  return <button type="button" key={o.value} aria-pressed={on} disabled={!on && count > 1 && picked.length >= count} onClick={() => onPick(o.value)}>{o.label}</button>; })}</div>;
const Items = ({ options, picked, count, onPick, setDetail, label }) => <ul className="picks" aria-label={label}>{options.map(o => { const on = picked.includes(o.value);
  return <li key={o.value} className={on ? "on" : ""}><button type="button" aria-pressed={on} disabled={!on && count > 1 && picked.length >= count} onClick={() => onPick(o.value)}><b>{o.label}</b><span className="soft two">{o.line ?? plain(o.doc?.system.description)}</span></button>
    {o.doc && <Info name={o.label} onClick={() => setDetail(o.doc)} />}</li>; })}</ul>;
/** More than this many options become dropdowns instead of showing every option. */
const DROPDOWN_OVER = 3;
const Select = ({ label, value, options, onChange, blank = "Choose…" }) => <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
  <option value="">{blank}</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
/** One dropdown for each pick. An option picked in one leaves the others. */
const Selects = ({ options, picked, count, onChange, setDetail, label, blank }) => <div className="selects">{Array.from({ length: count }, (_, i) => {
  const value = picked[i] ?? "", chosen = options.find(o => o.value === value), text = chosen && (chosen.line ?? (chosen.doc ? plain(chosen.doc.system.description) : ""));
  const put = v => { const list = [...picked]; if ( v ) list[Math.min(i, list.length)] = v; else list.splice(i, 1); onChange(list); };
  return <div key={i}><Select label={count > 1 ? `${label} ${i + 1}` : label} value={value} blank={blank} options={options.filter(o => o.value === value || !picked.includes(o.value))} onChange={put} />
    {text && <div className="about"><p className="soft two">{text}</p>{chosen.doc && <Info name={chosen.label} onClick={() => setDetail(chosen.doc)} />}</div>}</div>; })}</div>;
const Options = ({ field: f, onChange, setDetail }) => { const onPick = v => onChange(toggle(f.picked, v, f.count));
  return f.options.length > DROPDOWN_OVER ? <Selects {...f} label={f.title} onChange={onChange} setDetail={setDetail} />
    : f.kind === "items" ? <Items {...f} label={f.title} onPick={onPick} setDetail={setDetail} /> : <Pills {...f} label={f.title} onPick={onPick} />; };
/** @param onChange  gets the whole new list of picks */
const Choice = ({ field: f, onChange, setDetail }) => <section><div className="head"><h2 className="plain">{f.title}</h2><Count n={f.picked.length} of={f.count} /></div>
  {f.fixed?.length > 0 && <p className="soft">Already included: {f.fixed.join(", ")}</p>}<Options field={f} onChange={onChange} setDetail={setDetail} /></section>;

/** Features a class, clan or background brings, by name; tap one to read it. */
function Brings({ links, setDetail }) {
  const [docs, setDocs] = useState([]);
  useEffect(() => { let on = true; Promise.all(links.map(fromLink)).then(d => on && setDocs(d.filter(Boolean))); return () => { on = false; }; }, [links.join()]);
  return docs.length > 0 && <div><p className="soft">You also get</p><div className="links">{docs.map(d => <button type="button" key={d._id} onClick={() => setDetail(d)}>{d.name}</button>)}</div></div>;
}

/** One pick from a whole compendium type (class, clan, background). */
function Catalog({ from, type, chosen, noun, line, onChoose, children, setDetail }) {
  const [docs, setDocs] = useState(null);
  useEffect(() => { let on = true; pack(from).then(d => on && setDocs(d.filter(x => x.type === type))); return () => { on = false; }; }, []);
  if ( !docs ) return <p className="soft">Loading…</p>;
  const doc = docs.find(d => d.uuid === chosen);
  return <><div><label htmlFor={`pick-${type}`}>{cap(noun)}</label><select id={`pick-${type}`} value={doc ? chosen : ""} onChange={e => onChoose(e.target.value)}>
      <option value="" disabled>Choose a {noun}…</option>{docs.map(d => <option key={d._id} value={d.uuid}>{d.name}</option>)}</select></div>
    {doc && <div className="chosen"><div className="head"><h2 className="plain">{doc.name}</h2><Info name={doc.name} onClick={() => setDetail(doc)} /></div><p className="soft">{line(doc)}</p></div>}{doc && children}</>;
}
const skillNames = keys => keys.map(k => N5E.skills[k]?.label ?? k).join(", ");

/* ---- Scores ---- */
function Scores({ choices, set, built }) {
  const { method } = choices.scores, v = choices.scores[method], cost = N5E.abilityGeneration?.pointBuy.cost ?? { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  const put = (i, n) => set(c => { const list = [...c.scores[method]]; if ( method === "standard" ) { const j = list.indexOf(n); if ( j < 0 ) return c; list[j] = list[i]; } list[i] = n; return { scores: { ...c.scores, [method]: list } }; });
  const left = built.points ?? 0;
  const can = (i, d) => { const n = v[i] + d; if ( method === "standard" ) return v.includes(n); if ( method === "manual" ) return n >= 3 && n <= 20; return n >= 8 && n <= 15 && (d < 0 || cost[n] - cost[v[i]] <= left); };
  return <>
    <div className="segments" role="group" aria-label="How to set scores">{[["pointBuy", "Point buy"], ["standard", "Standard array"], ["manual", "Enter my own"]].map(([k, l]) => <button type="button" key={k} aria-pressed={method === k} onClick={() => set(c => ({ scores: { ...c.scores, method: k } }))}>{l}</button>)}</div>
    {method === "pointBuy" ? <div className="head"><span>Points left of 30</span><b className="big">{left}</b></div>
      : <p className="soft">{method === "standard" ? "15, 14, 13, 12, 11 and 10. Plus and minus swap with the ability that holds the next score." : "For rolled scores or a group's own array. Enter them before clan increases."}</p>}
    <ul className="scores">{ABILITY_KEYS.map((k, i) => { const label = N5E.abilities[k].label; return <li key={k}><div className="grow"><b>{label}</b>{method === "pointBuy" && <span className="soft">{cost[v[i]]} {cost[v[i]] === 1 ? "point" : "points"}</span>}</div>
      <button type="button" aria-label={`Lower ${label}`} disabled={!can(i, -1)} onClick={() => put(i, v[i] - 1)}>−</button><b className="score" aria-live="polite">{v[i]}</b>
      <button type="button" aria-label={`Raise ${label}`} disabled={!can(i, 1)} onClick={() => put(i, v[i] + 1)}>+</button><span className="mod">{signed(mod(v[i]))}</span></li>; })}</ul>
  </>;
}

/* ---- Class ---- */
const PickClass = ({ choices, set, built, setDetail }) => <Catalog from="classes" type="class" noun="class" chosen={choices.class} setDetail={setDetail} onChoose={u => set(c => chooseClass(c, u))}
  line={d => `${d.system.hitDie} Hit, ${d.system.chakraDie} Chakra · Saves: ${d.system.saves.map(cap).join(", ")}`}><Brings links={built.classGrants} setDetail={setDetail} /></Catalog>;

const Setup = ({ set, built, setDetail, open }) => !built.classDoc ? <button type="button" className="btn" onClick={() => open("class")}>Choose a class first</button>
  : built.classSteps.map(f => <Choice key={f.id} field={f} setDetail={setDetail} onChange={list => set(c => ({ classPicks: { ...c.classPicks, [f.id]: list } }))} />);

/* ---- Clan ---- */
function PickClan({ choices, set, built, setDetail }) {
  const k = built.clan;
  const size = k?.abilities.length ?? 2, plus = (i, key) => set(c => ({ clanPlus: Array.from({ length: size }, (_, n) => (n === i ? key : c.clanPlus[n] === key ? "" : c.clanPlus[n] ?? "")) }));
  const abilities = ABILITY_KEYS.map(value => ({ value, label: N5E.abilities[value].label }));
  return <Catalog from="clans" type="clan" noun="clan" chosen={choices.clan} setDetail={setDetail} onChoose={u => set(c => chooseClan(c, u))}
    line={d => [skillNames(d.system.skills.fixed) || (d.system.skills.choose ? `Choose ${d.system.skills.choose} ${d.system.skills.choose === 1 ? "skill" : "skills"}` : ""), `Speed ${d.system.speed} ft`].filter(Boolean).join(" · ")}>
    {k && <><section><div className="head"><h2 className="plain">Ability increases</h2><Count n={Object.keys(k.increments).length} of={k.abilities.length} /></div>
      {k.recommended.length > 0 && <p className="soft">Recommended: {k.recommended.map(cap).join(", ")}</p>}
      {k.three && <div className="segments"><button type="button" aria-pressed={k.mode === "choose"} onClick={() => set({ clanMode: "choose", clanPlus: ["", ""] })}>+2 and +1</button><button type="button" aria-pressed={k.mode === "three"} onClick={() => set({ clanMode: "three", clanPlus: ["", "", ""] })}>+1 to three</button></div>}
      <div className="plus">{k.abilities.map((v, i) => { const amount = k.mode === "three" || i ? "+1" : "+2"; return <div key={i}><b>{amount}</b><Select label={`Ability for ${amount}${k.mode === "three" ? ` (${i + 1})` : ""}`} value={v} onChange={a => plus(i, a)}
        options={abilities.filter(a => a.value === v || !k.abilities.includes(a.value))} /></div>; })}</div>
      <div className="abilities">{ABILITY_KEYS.map(a => <div key={a}><b>{cap(a)}</b><strong>{k.before[a] + (k.increments[a] ?? 0)}</strong><span className={k.increments[a] ? "up" : "none"}>{k.increments[a] ? `+${k.increments[a]}` : "–"}</span></div>)}</div></section>
      {k.fields.map(f => <Choice key={f.id} field={f} setDetail={setDetail} onChange={list => set(c => ({ clanPicks: { ...c.clanPicks, [f.id]: list } }))} />)}
      {k.skills.length > 0 && <p className="soft">Skills: {k.skills.join(", ")}</p>}<Brings links={k.grants} setDetail={setDetail} /></>}
  </Catalog>;
}

/* ---- Background ---- */
function PickBackground({ choices, set, built, setDetail }) {
  const b = built.background;
  return <Catalog from="backgrounds" type="background" noun="background" chosen={choices.background} setDetail={setDetail} onChoose={u => set(c => chooseBackground(c, u))}
    line={d => [skillNames(d.system.skills) || "Choose two skills", d.system.tool && N5E.toolkits[d.system.tool]?.label].filter(Boolean).join(" · ")}>
    {b && <>{b.slots.map((s, i) => s.options.length > 1 && <Choice key={i} setDetail={setDetail} field={{ title: s.label.replace(" (replace duplicates if needed)", ""), count: 1, picked: s.picked ? [s.picked] : [], options: s.options.filter(o => !b.slots.some((x, n) => n !== i && x.picked === o.value)) }}
        onChange={([v = ""]) => set(() => ({ bgSkills: b.slots.map((x, n) => (n === i ? v : x.picked)) }))} />)}
      {b.tools.length > 1 && <Choice field={{ title: "Toolkit", count: 1, picked: b.tool ? [b.tool] : [], options: b.tools }} onChange={([v = ""]) => set({ bgTool: v })} />}
      <Choice setDetail={setDetail} field={{ title: "Equipment pack", kind: "items", count: 1, picked: b.pack ? [b.pack] : [], options: b.packs.map(p => ({ value: p.value, label: p.label, line: p.contents })) }} onChange={([v = ""]) => set({ bgPack: v, bgPackTools: [] })} />
      {b.packToolCount > 0 && <Choice field={{ title: "Toolkits in the pack", count: b.packToolCount, picked: b.packTools, options: b.packToolOptions }} onChange={list => set({ bgPackTools: list })} />}
      <section><div className="head"><h2 className="plain">Free feat</h2><span className="soft">{b.feat ? "" : "Can be chosen later"}</span></div>{b.recommendation && <p className="soft">{b.recommendation}</p>}
        <Options setDetail={setDetail} onChange={([v = ""]) => set({ bgFeat: v })} field={{ title: "Free feat", kind: "items", blank: "Choose later", count: 1, picked: b.feat ? [b.feat] : [], options: b.feats.map(f => (f.missing.length ? { ...f, line: `Needs ${f.missing.join(", ")}` } : f)) }} /></section>
      <Brings links={b.grants} setDetail={setDetail} /></>}
  </Catalog>;
}

/* ---- Review ---- */
function Review({ built, problems, name, setName, href, rec }) {
  const { jutsu, gear } = built, left = jutsu.max - jutsu.used;
  const rows = [["Class", built.classDoc?.name, "class"], ["Clan", built.clan?.doc.name, "clan"], ["Background", built.background?.doc.name, "background"],
    ["Jutsu", built.classDoc ? `${jutsu.used} of ${jutsu.max} chosen` : "Choose a class first", "jutsu"], ["Gear", gear.items.length ? gear.items.map(g => (g.quantity > 1 ? `${g.name} × ${g.quantity}` : g.name)).join(", ") : `${gear.start} Ryo to spend`, "gear"]];
  return <>
    <div className="who"><Portrait src={rec.portrait} name={name || "?"} /><div className="grow"><label htmlFor="name">Name</label><input id="name" autoComplete="off" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></div></div>
    {problems.filter(p => p.step !== "review").length > 0 && <div className="note"><b>Still to choose</b><ul className="todo">{problems.filter(p => p.step !== "review").map((p, i) => <li key={i}><a href={href(p.step)}>{p.text}</a></li>)}</ul></div>}
    {!problems.length && left > 0 && <div className="note">{left} jutsu {left === 1 ? "slot is" : "slots are"} open. You can finish now and fill {left === 1 ? "it" : "them"} later.</div>}
    <ul className="rows">{rows.map(([k, v, s]) => <li key={k}><a href={href(s)}><span className="key soft">{k}</span><b className="grow">{v || "Not chosen"}</b></a></li>)}</ul>
    {built.classDoc && <Numbers system={built.prepared.system} />}
  </>;
}

/* ---- Jutsu ---- */
const DISC = { nin: "Ninjutsu", gen: "Genjutsu", tai: "Taijutsu" }, RANKS = ["E", "D", "C", "B", "A", "S"];
function PickJutsu({ built, set, setDetail, open }) {
  const { slots, reader, granted = [] } = built.jutsu;
  const [docs, setDocs] = useState(null), [key, setKey] = useState("class"), [text, setText] = useState(""), [disc, setDisc] = useState(""), [all, setAll] = useState(false);
  useEffect(() => { let on = true; Promise.all([pack("jutsu"), pack("clans")]).then(([a, b]) => on && setDocs([...a, ...b.filter(d => d.type === "jutsu")])); return () => { on = false; }; }, []);
  const slot = slots.find(s => s.key === key) ?? slots[0], find = useDeferredValue(text.trim().toLowerCase());
  const mine = slot?.picked.map(p => p.uuid) ?? [], elsewhere = new Set([...slots.filter(s => s !== slot).flatMap(s => s.picked.map(p => p.uuid)), ...granted]);
  const groups = useMemo(() => {
    if ( !docs || !slot ) return [];
    const rows = docs.filter(d => !elsewhere.has(d.uuid) && d.name.toLowerCase().includes(find) && (!disc || d.system.discipline === disc || (d.system.disciplines ?? []).includes(disc)))
      .map(d => ({ d, ...jutsuTrouble(reader, d, slot) })).filter(r => mine.includes(r.d.uuid) || (all ? RANKS.indexOf(r.d.system.rank) <= RANKS.indexOf(slot.maxRank) + 1 : !r.block && !r.problems.length));
    return RANKS.map(r => ({ r, rows: rows.filter(x => x.d.system.rank === r) })).filter(g => g.rows.length);
  }, [docs, slot, find, disc, all, built]);
  if ( !slot ) return <button type="button" className="btn" onClick={() => open("class")}>Choose a class first</button>;
  const full = mine.length >= slot.count;
  return <>
    {slots.length > DROPDOWN_OVER && <Select label="Which slots to fill" value={slot.key} onChange={v => setKey(v || "class")} blank="Choose slots…" options={slots.map(s => ({ value: s.key, label: `${s.label} ${s.picked.length}/${s.count}` }))} />}
    {slots.length > 1 && slots.length <= DROPDOWN_OVER && <div className="pills" role="group" aria-label="Which slots to fill">{slots.map(s => <button type="button" key={s.key} aria-pressed={s === slot} onClick={() => setKey(s.key)}>{s.label} {s.picked.length}/{s.count}</button>)}</div>}
    <div className="head"><div><h2 className="plain">{slot.label}</h2><p className="soft">{slot.limits}</p></div><Count n={mine.length} of={slot.count} /></div>
    <div><label htmlFor="find-jutsu">Search by name</label><input id="find-jutsu" type="search" autoComplete="off" value={text} onChange={e => setText(e.target.value)} /></div>
    <Pills label="Discipline" options={Object.entries(DISC).map(([value, label]) => ({ value, label }))} picked={[disc]} count={1} onPick={v => setDisc(disc === v ? "" : v)} />
    <label className="check"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />Show jutsu this character can't normally learn</label>
    {!docs ? <p className="soft">Loading…</p> : groups.length === 0 ? <p className="soft">No jutsu match.</p> : groups.map(g => <section key={g.r}><h2 className="rank">{g.r}-Rank</h2><ul className="picks jutsu">{g.rows.map(({ d, block, problems }) => { const on = mine.includes(d.uuid), stop = !!block && !on;
      return <li key={d._id} className={on ? "on" : ""}><button type="button" aria-pressed={on} disabled={stop || (!on && full)} onClick={() => set(c => ({ jutsu: { ...c.jutsu, [slot.key]: toggle(mine, d.uuid, Math.max(2, slot.count)).slice(0, slot.count) } }))}>
        <b>{d.name}</b><span className="soft">{[costText(d), (d.system.disciplines?.length ? d.system.disciplines : [d.system.discipline]).map(x => DISC[x]).filter(Boolean).join(", "), d.system.target?.range?.text].filter(Boolean).join(" · ")}</span>{(block || problems[0]) && <span className="warn">{block || problems[0]}</span>}</button>
        <Info name={d.name} onClick={() => setDetail(d)} /></li>; })}</ul></section>)}
  </>;
}

/* ---- Gear ---- */
function PickGear({ built, choices, set, setDetail }) {
  const [docs, setDocs] = useState(null), [text, setText] = useState(""), { gear } = built;
  // Level 1 buys unranked, E and D-Rank gear. Items with no price are made by features, not bought.
  useEffect(() => { let on = true; pack("equipment").then(d => on && setDocs(d.filter(x => x.system.price > 0 && ["", "E", "D", undefined].includes(x.system.rank) && !/\((C|B|A|S)-Rank\)/.test(x.name)))); return () => { on = false; }; }, []);
  const change = (uuid, n) => set(c => { const g = { ...c.gear }; if ( n > 0 ) g[uuid] = n; else delete g[uuid]; return { gear: g }; }), find = text.trim().toLowerCase();
  const roll = () => { const d = Array.from({ length: 5 }, () => 1 + Math.floor(Math.random() * 6)); set({ ryo: d.reduce((a, b) => a + b, 0) * 30 }); };
  return <>
    <div className="head"><div><h2 className="plain">{gear.left} Ryo left</h2><p className="soft">Started with {gear.start}</p></div></div>
    <div className="pair flat"><button type="button" className="btn" onClick={() => set({ ryo: 500 })}>Start with 500</button><button type="button" className="btn" onClick={roll}>Roll 5d6 × 30</button></div>
    <div><label htmlFor="find-gear">Search gear</label><input id="find-gear" type="search" autoComplete="off" value={text} onChange={e => setText(e.target.value)} /></div>
    {!docs ? <p className="soft">Loading…</p> : <ul className="picks gear">{docs.filter(d => d.name.toLowerCase().includes(find)).map(d => { const n = choices.gear[d.uuid] ?? 0; return <li key={d._id} className={n ? "on" : ""}>
      <div className="grow"><b>{d.name}</b><span className="soft">{[`${d.system.price} Ryo`, d.system.damage?.die, `Bulk ${d.system.bulk ?? 0}`].filter(Boolean).join(" · ")}</span></div>
      {n > 0 && <><button type="button" className="step" aria-label={`Remove one ${d.name}`} onClick={() => change(d.uuid, n - 1)}>−</button><b className="qty">{n}</b></>}
      <button type="button" className="step" aria-label={`Buy ${d.name}`} disabled={d.system.price > gear.left} onClick={() => change(d.uuid, n + 1)}>+</button><Info name={d.name} onClick={() => setDetail(d)} /></li>; })}</ul>}
  </>;
}
