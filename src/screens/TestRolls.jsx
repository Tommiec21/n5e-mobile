import { useMemo, useState } from "react";
import { go } from "../App.jsx";
import { prepareCharacter } from "../engine/index.js";
import { signed } from "../numbers.jsx";
import { high, low, mean } from "../rolls/dice.js";
import { against, rollOnce, testList, testPlan } from "../rolls/plan.js";
import { summary } from "../store/characters.js";
import { Header } from "../ui.jsx";

const one = n => (Math.round(n * 10) / 10).toFixed(1), pct = p => `${Math.round(p * 100)}%`;
/** Up to three choices are buttons; more are a dropdown. */
const Choose = ({ label, options, onPick }) => (options.length < 2 ? null : options.length <= 3
  ? <div className="segments" role="group" aria-label={label}>{options.map(o => <button key={o.id} type="button" aria-pressed={!!o.on} onClick={() => onPick(o.id)}>{o.label}</button>)}</div>
  : <select aria-label={label} value={options.find(o => o.on)?.id} onChange={e => onPick(e.target.value)}>{options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select>);
const Step = ({ label, value, text = value, min, max, onChange }) => <div className="target"><span>{label}</span><button type="button" className="step" aria-label={`Lower ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
  <output aria-live="polite">{text}</output><button type="button" className="step" aria-label={`Raise ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button></div>;
/** "8 base, +4 Int, +4 Proficiency" */
const why = parts => parts.map(p => (p.label === "Base" ? `${p.value} base` : `${p.dice ? `+${p.dice.replace(/^\+/, "")}` : signed(p.value)} ${/^[A-Z]{3}$/.test(p.label) ? p.label[0] + p.label.slice(1).toLowerCase() : p.label}`)).join(", ");

/** What a roll comes to on average with every bonus the character has. Nothing is spent or saved. */
export function TestRolls({ rec, what }) {
  const actor = useMemo(() => prepareCharacter(rec.actor), [rec]), groups = useMemo(() => testList(actor), [actor]);
  const all = groups.flatMap(g => g.tests), id = all.some(t => t.id === what) ? what : all[0].id, name = summary(rec).name;
  const [aim, setAim] = useState({ ac: 14, save: 3, dc: 15 });
  return <><Header title="Test Rolls" sub={`${name}, all bonuses included`} back={`character-${rec.id}`} />
    <main className="page">
      <select aria-label="What to test" value={id} onChange={e => go(`test-${rec.id}-${e.target.value}`, { replace: true })}>{groups.map(g => <optgroup key={g.label} label={g.label}>{g.tests.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>)}</select>
      <Test key={id} actor={actor} id={id} aim={aim} setAim={setAim} />
    </main></>;
}

function Test({ actor, id, aim, setAim }) {
  const [pick, setPick] = useState({ on: {} }), [mode, setMode] = useState(""), [last, setLast] = useState(null);
  const plan = useMemo(() => testPlan(actor, id, pick), [actor, id, pick]);
  const set = more => { setPick(p => ({ ...p, ...more })); setLast(null); }, boost = (k, v) => set({ on: { ...pick.on, [k]: v } });
  const kind = { attack: "ac", save: "save", check: "dc" }[plan.kind], r = plan.problem ? null : against(plan, aim[kind] ?? 0, mode), aimAt = n => setAim({ ...aim, [kind]: n });
  return <>
    <Choose label="Cast as" options={plan.disciplines} onPick={discipline => set({ discipline })} />
    <Choose label="Cast rank" options={plan.ranks.map(x => ({ id: x.rank, on: x.on, label: `${x.rank}-Rank · ${x.cost > 0 ? `${x.cost} CP` : "Free"}` }))} onPick={rank => set({ rank, part: undefined })} />
    {plan.ranks.length === 1 && <p className="soft">{plan.ranks[0].rank}-Rank, {plan.cost > 0 ? `${plan.cost} Chakra` : "no Chakra cost"}</p>}
    <Choose label="Part of the jutsu" options={plan.parts.map((p, i) => ({ id: String(i), label: p.label, on: p.on }))} onPick={i => set({ part: Number(i) })} />
    <Choose label="Weapon" options={plan.weapons} onPick={weapon => set({ weapon })} />
    <Boosts list={plan.boosts} onSet={boost} />
    {plan.problem ? <p className="note">{plan.problem}</p> : <>
      <Result plan={plan} last={last} mode={r.mode} />
      {kind && <Step label={{ ac: "Target's AC", save: `Target's ${plan.save?.abilities.join(" or ")} save`, dc: "DC to beat" }[kind]} value={aim[kind]} text={kind === "save" ? signed(aim.save) : aim[kind]} min={kind === "save" ? -5 : 1} max={kind === "save" ? 20 : 40} onChange={aimAt} />}
      {kind && <Choose label={kind === "save" ? "How the target rolls" : "How you roll"} options={["normal", "advantage", "disadvantage"].map(m => ({ id: m, label: { normal: "Normal", advantage: "Advantage", disadvantage: "Disadvantage" }[m], on: r.mode === m }))} onPick={m => { setMode(m); setLast(null); }} />}
      <Sums plan={plan} r={r} />
      <div className="once"><button type="button" className="btn main" onClick={() => setLast(rollOnce(plan, mode))}>Roll once</button><p aria-live="polite">{last ? <Rolled last={last} plan={plan} /> : "Nothing rolled yet"}</p></div>
      {plan.notes.map((n, i) => <p key={i} className="soft">{n}</p>)}
    </>}
  </>;
}

/** Things to add to a roll: buttons for up to three, else a dropdown with the added ones listed under it. */
function Boosts({ list, onSet }) {
  if ( !list.length ) return null;
  const few = list.length <= 3, row = b => b.max ? <Step key={b.id} label={`${b.label} (${b.unit})`} value={b.on || 0} min={0} max={b.max} onChange={n => onSet(b.id, n)} />
    : <button key={b.id} type="button" className="boost" aria-pressed={!!b.on} onClick={() => onSet(b.id, !b.on)}><span>{b.label}</span><b>{b.on ? "On" : "Off"}</b></button>;
  return <div className="picks">{!few && <select aria-label="Add to this roll" value="" onChange={e => onSet(e.target.value, list.find(b => b.id === e.target.value).max ? 1 : true)}><option value="">Add to this roll…</option>{list.filter(b => !b.on).map(b => <option key={b.id} value={b.id}>{b.label}</option>)}</select>}
    {list.filter(b => few || b.on).map(row)}</div>;
}

function Result({ plan, last, mode }) {
  const d = plan.damage?.odds;
  if ( !d ) {
    const { bonus, dice } = plan.d20 ?? {};
    return !plan.d20 ? null : <section className="result"><div className="top"><div><b className="avg">{signed(bonus)}{dice.map(x => `+${x.replace(/^\+/, "")}`)}</b><span className="soft">to the d20{mode === "normal" ? `, ${one(10.5 + bonus)} on average` : ""}</span></div><p className="ends">Low <b>{1 + bonus}</b><br />High <b>{20 + bonus}</b></p></div></section>;
  }
  const lo = low(d), hi = high(d), size = Math.max(1, Math.ceil((hi - lo + 1) / 60)), bars = [];
  for ( let v = lo; v <= hi; v += size ) bars.push({ v, p: d.p.slice(v - d.min, v - d.min + size).reduce((a, b) => a + b, 0) });
  const top = Math.max(...bars.map(b => b.p)), total = last?.d20?.crit ? null : last?.damage?.total;
  return <section className="result"><div className="top"><div><b className="avg">{one(mean(d))}</b><span className="soft">average {plan.kind === "heal" ? plan.unit : plan.kind === "roll" ? "roll" : "damage"}, {plan.damage.text}</span></div><p className="ends">Low <b>{lo}</b><br />High <b>{hi}</b></p></div>
    {bars.length > 2 && <><div className="bars" role="img" aria-label="How often each total comes up">{bars.map(b => <i key={b.v} className={total >= b.v && total < b.v + size ? "hit" : ""} style={{ height: `${100 * b.p / top}%` }} />)}</div><div className="axis"><span>{lo}</span><span>{hi}</span></div></>}</section>;
}

function Sums({ plan, r }) {
  const rows = [], n = plan.count;
  if ( plan.save ) {
    rows.push(["Save DC", why(plan.save.parts), plan.save.dc], ["Target fails", plan.save.why.join(", "), pct(r.fail)]);
    if ( plan.damage ) rows.push(["Average after the save", plan.save.onSuccess === "half" ? "Half on a success" : "None on a success", one(r.each)]);
  } else if ( plan.d20 ) {
    rows.push([plan.kind === "attack" ? "To hit" : "Bonus", why(plan.d20.parts), signed(plan.d20.bonus)], [plan.kind === "attack" ? "Hits" : "Succeeds", plan.d20.why.join(", "), pct(r.hit)]);
    if ( plan.kind === "attack" ) rows.push(["Critical hit", plan.damage ? `${plan.d20.threshold < 20 ? `On ${plan.d20.threshold} to 20, ` : ""}${one(mean(plan.damage.critOdds))} average` : "", pct(r.crit)]);
    if ( plan.damage ) rows.push([n > 1 ? "Average per attack" : "Average with misses and crits", "", one(r.each)]);
    if ( plan.damage && n > 1 ) rows.push([`Average for all ${n} attacks`, "", one(r.each * n)]);
  }
  return rows.length > 0 && <><dl className="sums">{rows.map(([k, sub, v]) => <div key={k}><dt>{k}{sub && <span className="soft">{sub}</span>}</dt><dd>{v}</dd></div>)}</dl>{plan.damage && <p className="soft">Before the target's DR and resistances.</p>}</>;
}

function Rolled({ last: { d20, damage }, plan }) {
  const dice = damage?.dice.map(d => (d.max ? `${d.result}→${d.faces}` : d.result)).join(", ");
  return <>{d20 && <>d20: {d20.faces.join(", ")}. Total <b>{d20.total}</b>{d20.crit ? ", a critical hit" : d20.fumble ? ", a miss" : ""}{damage && !d20.fumble ? "; " : ""}</>}
    {damage && !d20?.fumble && <><b>{damage.total}</b> {plan.kind === "heal" ? plan.unit : plan.kind === "roll" ? "" : "damage"}{dice && ` (dice ${dice})`}</>}</>;
}
