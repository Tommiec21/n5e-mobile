import { useMemo, useState } from "react";
import { go } from "../App.jsx";
import { prepareCharacter } from "../engine/index.js";
import { RefreshNotice } from "../notices.jsx";
import { MainNumbers, SkillNumbers, signed } from "../numbers.jsx";
import { testPlan, testable } from "../rolls/plan.js";
import { summary } from "../store/characters.js";
import N5E from "../system/config/index.mjs";
import { jutsuColors } from "../system/config/jutsu-colors.mjs";
import { colorKeys } from "../system/rules/jutsu-colors.mjs";
import { jutsuSlots } from "../system/rules/jutsu-slots.mjs";
import { RulesText, costText, plain } from "../text.jsx";
import { Brush, CharacterMenu, Detail, Header, Portrait, Sheet } from "../ui.jsx";

const TABS = [["overview", "Overview"], ["skills", "Skills"], ["jutsu", "Jutsu"], ["features", "Features"], ["gear", "Gear"]];
const RANKS = ["E", "D", "C", "B", "A", "S"];
const byName = (a, b) => a.name.localeCompare(b.name);
const source = i => i._stats?.compendiumSource;

/** A finished character, one tab at a time. */
export function Character({ store, rec, tab }) {
  const s = summary(rec), actor = useMemo(() => prepareCharacter(rec.actor), [rec]), [error, setError] = useState("");
  const at = TABS.some(([k]) => k === tab) ? tab : "overview", link = id => `#test-${rec.id}-${id}`;
  const canEdit = !!rec.choices && s.level === 1;
  const edit = async (step = "review") => { await store.update(rec.id, d => { d.build = { step: "review" }; }); go(`build-${rec.id}-${step}`); };
  const save = async fn => { setError(""); try { await store.update(rec.id, fn); } catch ( err ) { setError(`That didn't save. ${err.message}`); } };
  const Tab = { overview: Overview, skills: Skills, jutsu: Jutsu, features: Features, gear: Gear }[at];
  return <>
    <Header title={s.name} sub={`Level ${s.level}`} back="characters" plain><a className="icon framed word" href={`#test-${rec.id}`}>Test</a>
      <CharacterMenu store={store} rec={rec} name={s.name} onEdit={canEdit ? () => edit() : null} onGone={() => go("characters", { replace: true })} /></Header>
    <main className="page" key={at}>
      {error && <p className="error" role="alert">{error}</p>}
      <Tab {...{ store, rec, actor, s, link, save }} change={canEdit ? step => edit(step).catch(err => setError(`That didn't save. ${err.message}`)) : null} />
    </main>
    <nav className="tabs sheet-tabs" aria-label="Character">{TABS.map(([k, label]) => <a key={k} href={`#character-${rec.id}-${k}`} aria-current={k === at ? "page" : undefined} onClick={e => { e.preventDefault(); go(`character-${rec.id}-${k}`, { replace: true }); }}>{label}</a>)}</nav>
  </>;
}

const Overview = ({ store, rec, actor, s, link }) => <>
  <RefreshNotice store={store} rec={rec} />
  <div className="who"><Portrait large src={rec.portrait} name={s.name} /><p className="grow"><b>{s.className}</b><br />{s.subclass && <>{s.subclass}<br /></>}{s.clan === "Non-Clan" ? s.clan : `${s.clan} clan`}<br />{s.background}</p></div>
  <MainNumbers system={actor.system} link={link} />
</>;

const Skills = ({ actor, link }) => <><p className="soft">Tap one to test it. ◆ marks Mastery.</p><SkillNumbers system={actor.system} link={link} /></>;

/* ---- Jutsu ---- */

const label = k => N5E.keywords[k]?.label ?? k;
/** What a jutsu does at a glance: "Dex 14 · 4d6+4 fire". */
function line(plan) {
  const hit = plan.d20 ? `${signed(plan.d20.bonus)} to hit${plan.count > 1 ? ` × ${plan.count}` : ""}` : plan.save ? `${plan.save.abilities.map(a => a.slice(0, 3)).join("/")} ${plan.save.dc}` : "";
  return [hit, plan.damage && `${plan.damage.text}${plan.kind === "heal" ? ` ${plan.unit}` : ""}`].filter(Boolean).join(" · ");
}
const planOf = (actor, item) => (testable(actor, `jutsu:${item.id}`) ? testPlan(actor, `jutsu:${item.id}`) : null);

function Jutsu({ actor, link, change }) {
  const [only, setOnly] = useState(""), [open, setOpen] = useState(null), slots = useMemo(() => jutsuSlots(actor), [actor]);
  const all = useMemo(() => actor.items.filter(i => i.type === "jutsu").map(i => ({ i, plan: planOf(actor, i) })), [actor]);
  const shown = all.filter(({ i }) => !only || i.system.castingDisciplines.includes(only)), max = slots.class.max;
  return <>
    <div className="head"><h2 className="plain">{max == null ? `${all.length} known` : `${slots.class.used} of ${max} known`}{slots.bonus.used > 0 && `, ${slots.bonus.used} bonus`}</h2>{slots.class.maxRank && <span className="soft">Highest rank {slots.class.maxRank}</span>}</div>
    <select aria-label="Discipline" value={only} onChange={e => setOnly(e.target.value)}><option value="">All disciplines</option>{["nin", "gen", "tai"].map(k => <option key={k} value={k}>{N5E.disciplines[k].label}</option>)}</select>
    {!shown.length && <p className="soft">{all.length ? "None in this discipline." : "No jutsu yet."}</p>}
    {RANKS.map(r => { const here = shown.filter(({ i }) => i.system.rank === r).sort((a, b) => byName(a.i, b.i)); return here.length > 0 && <section key={r}><h2 className="rank">{r}-Rank</h2><ul className="rows">{here.map(({ i, plan }) => <li key={i.id}>
      <button type="button" className="row" onClick={() => setOpen(i)}><span className="swatch" aria-hidden="true" style={{ background: jutsuColors[colorKeys(i.system).at(-1)]?.color ?? "#e7d9bd" }} />
        <span className="grow"><b>{i.name}</b><span className="soft">{(plan && !plan.problem && line(plan)) || i.system.castingDisciplines.map(d => N5E.disciplines[d]?.label).join(", ")}</span></span><Cost j={i} /></button></li>)}</ul></section>; })}
    {change && <button type="button" className="btn" onClick={() => change("jutsu")}>Change jutsu</button>}
    {open && <JutsuDetail item={open} plan={all.find(x => x.i === open)?.plan} link={link} onClose={() => setOpen(null)} />}
  </>;
}
const Cost = ({ j }) => <span className="cost">{j.system.live.cost > 0 ? `${j.system.live.cost} CP` : /^special/i.test(j.system.cost.text) ? "Special" : "Free"}</span>;

const PARTS = { hs: "Hand seals", cm: "Chakra molding", cs: "Chakra seal", m: "Mobility" };
function JutsuDetail({ item, plan, link, onClose }) {
  const j = item.system, act = { action: "Action", bonus: "Bonus action", reaction: "Reaction" }[j.activation.type] ?? "";
  const when = item.flags?.n5e?.jutsuBookImport?.header?.time ?? act, needs = [...Object.entries(PARTS).filter(([k]) => j.components[k]).map(([, v]) => v), j.components.weapon.required && (j.components.weapon.text || "Weapon"), j.components.tool.required && (j.components.tool.text || "Toolkit")].filter(Boolean);
  const boxes = [["Chakra", j.live.cost > 0 ? j.live.cost : "Free"], plan?.damage && [plan.kind === "heal" ? "Healing" : "Damage", plan.damage.text.replace(/ [a-z ]+(?= \+|$)/g, "")], plan?.d20 ? ["To hit", signed(plan.d20.bonus)] : plan?.save && [`${plan.save.abilities.map(a => a.slice(0, 3)).join("/")} save`, plan.save.dc]].filter(Boolean);
  return <Sheet title={item.name} onClose={onClose}><div className="scroll flow">
    <div className="labels"><span>{j.rank}-Rank</span>{[...j.keywords].map(k => <span key={k} style={{ background: jutsuColors[{ ninjutsu: "nin", taijutsu: "tai", genjutsu: "gen", bukijutsu: "buki" }[k] ?? k]?.color }}>{label(k)}</span>)}</div>
    {!plan?.problem && <div className="stats three" style={{ gridTemplateColumns: `repeat(${boxes.length}, 1fr)` }}>{boxes.map(([k, v]) => <div key={k}><b>{v}</b>{k}</div>)}</div>}
    <dl className="facts">{[["Casting time", when], ["Range", j.target.range.text], ["Duration", j.duration.text], ["Components", needs.join(", ")], ["Cost", costText(item)], ["From", j.learned.grantedBy]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <RulesText html={j.description} />{plain(j.upcast.text) && <RulesText html={j.upcast.text} />}
    {[1, 2, 3].map(n => plain(j.chainEffects[n]) && <RulesText key={n} html={j.chainEffects[n]} />)}{plain(j.finisher.text) && <RulesText html={j.finisher.text} />}{plain(j.overcharge.text) && <RulesText html={j.overcharge.text} />}
  </div><div className={plan ? "pair flat" : ""}><button className="btn" onClick={e => e.currentTarget.closest("dialog").close()}>Close</button>{plan && <a className="btn main" href={link(`jutsu:${item.id}`)}>Test this jutsu</a>}</div></Sheet>;
}

/* ---- Features ---- */

const groupOf = i => (i.flags?.n5e?.backgroundKey || i.system.category === "feat" ? "Feats and Background" : i.system.category === "clanFeature" || i.system.requirement?.clan ? "Clan" : "Class");
/** The first sentence, without a repeat of the name. */
const first = i => { const t = plain(i.system.description).replace(/^\d+\w\w Level Clan Feature\s*/, ""); return (/^.{12,}?[.!?](?=\s|$)/.exec(t)?.[0] ?? t); };

function Features({ rec, actor, save }) {
  const [open, setOpen] = useState(null), stances = actor.items.filter(i => i.type === "stance").sort(byName), active = actor.system.combat?.activeStance ?? "";
  const pick = id => save(d => { d.actor.system.combat = { ...d.actor.system.combat, activeStance: id }; if ( d.choices ) d.choices.stance = id ? source(d.actor.items.find(i => i._id === id)) ?? "" : ""; });
  const feats = rec.actor.items.filter(i => i.type === "feat"), main = ["class", "subclass", "clan", "background"].map(t => rec.actor.items.find(i => i.type === t)).filter(Boolean);
  const rows = { Class: main.filter(i => ["class", "subclass"].includes(i.type)), Clan: main.filter(i => i.type === "clan"), "Feats and Background": main.filter(i => i.type === "background") };
  for ( const f of [...feats].sort((a, b) => (a.system.requirement?.level ?? 0) - (b.system.requirement?.level ?? 0)) ) rows[groupOf(f)].push(f);
  return <>
    {stances.length > 0 && <section><Brush>Stances</Brush><label htmlFor="stance">Stance you're in</label><select id="stance" value={stances.some(i => i.id === active) ? active : ""} onChange={e => pick(e.target.value)}><option value="">None</option>{stances.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
      <p className="soft">The numbers on this sheet include it.</p><List items={stances.map(i => rec.actor.items.find(x => x._id === i.id))} onOpen={setOpen} /></section>}
    {Object.entries(rows).map(([title, items]) => items.length > 0 && <section key={title}><Brush>{title}</Brush><List items={items} onOpen={setOpen} /></section>)}
    {open && <Detail doc={open} onClose={() => setOpen(null)} />}
  </>;
}
const List = ({ items, onOpen }) => <ul className="rows">{items.map(i => <li key={i._id}><button type="button" className="row" onClick={() => onOpen(i)}><span className="grow"><b>{i.name}</b><span className="soft two">{{ class: "Class", subclass: "Subclass", clan: "Clan", background: "Background" }[i.type] ?? first(i)}</span></span>
  {i.system.requirement?.level > 0 && <span className="soft">Level {i.system.requirement.level}</span>}</button></li>)}</ul>;

/* ---- Gear ---- */

const KINDS = { consumable: "Consumable", toolkit: "Toolkit", container: "Container", loot: "Item" };
function Gear({ rec, actor, save, change }) {
  const [open, setOpen] = useState(null), inv = actor.system.inventory, of = types => rec.actor.items.filter(i => types.includes(i.type)).sort(byName);
  const wear = (i, on) => save(d => { d.actor.items.find(x => x._id === i._id).system.equipped = on; if ( d.choices && source(i) ) d.choices.worn = { ...d.choices.worn, [source(i)]: on }; });
  const about = i => i.type === "weapon" ? [i.system.damage?.die, (i.system.damage?.types ?? []).map(t => N5E.damageTypes[t]?.label.toLowerCase()).join(" or ")].filter(Boolean).join(" ") : i.type === "armor" ? `${i.system.category[0].toUpperCase()}${i.system.category.slice(1)} armor` : KINDS[i.type];
  const groups = [["Weapons", of(["weapon"])], ["Armor", of(["armor"])], ["Tools and Items", of(Object.keys(KINDS))]].filter(([, l]) => l.length);
  return <>
    <div className="boxes"><div><b>{rec.actor.system.currency?.ryo ?? 0} Ryo</b>Carried</div><div><b>{inv.used} of {inv.slots}</b>Equipment Slots (Bulk)</div></div>
    {inv.encumbered && <p className="warn">Encumbered</p>}
    {!groups.length && <p className="soft">No gear yet.</p>}
    {groups.map(([title, items]) => <section key={title}><Brush right="Bulk">{title}</Brush><ul className="rows">{items.map(i => <li key={i._id} className="gear-row"><button type="button" className="row" onClick={() => setOpen(i)}><span className="grow"><b>{i.name}{i.system.quantity > 1 && ` × ${i.system.quantity}`}</b><span className="soft">{about(i)}</span></span></button>
      {["weapon", "armor"].includes(i.type) && <label className="check"><input type="checkbox" checked={!!i.system.equipped} onChange={e => wear(i, e.target.checked)} aria-label={`${i.name} equipped`} /><span className="soft">Equipped</span></label>}
      <span className="bulk">{(i.system.bulk ?? 0) * Math.max(1, i.system.quantity ?? 1)}</span></li>)}</ul></section>)}
    {change && <button type="button" className="btn" onClick={() => change("gear")}>Change gear</button>}
    {open && <Detail doc={open} onClose={() => setOpen(null)} />}
  </>;
}
