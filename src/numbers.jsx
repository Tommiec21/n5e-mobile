import N5E from "./system/config/index.mjs";
import { ABILITY_KEYS } from "./system/rules/ability-generation.mjs";

export const signed = n => (n < 0 ? `−${-n}` : `+${n}`);
export const mod = score => Math.floor((score - 10) / 2);
const cap = k => k[0].toUpperCase() + k.slice(1);

/** Where a long name may break inside a narrow tile. */
const BREAKS = { Handling: "Hand\u00adling", Medicine: "Medi\u00adcine", Illusions: "Illu\u00adsions", Acrobatics: "Acro\u00adbatics", Deception: "Decep\u00adtion", Intimidation: "Intimi\u00addation", Investigation: "Investi\u00adgation", Perception: "Percep\u00adtion", Performance: "Perfor\u00admance", Persuasion: "Persua\u00adsion", "Alchemist's": "Alche\u00admist's", "Trapper's": "Trap\u00adper's" };
const breakable = label => label.split(" ").map(w => BREAKS[w] ?? w).join(" ");

const Tile = ({ href, children }) => (href ? <a href={href}>{children}</a> : <div>{children}</div>);
/** Six equal columns; rows appear only as they are needed. */
const Tiles = ({ title, tiles }) => <section className="tiles"><h2 className="plain">{title}</h2>{tiles.length ? <ul>{tiles.map(t => <li key={t.key} className={t.strong ? "strong" : ""}><Tile href={t.href}>
  {t.value && <b>{t.value}</b>}<span>{breakable(t.label)}{t.mastery > 0 && <em title={`Mastery ${t.mastery}`}> ◆</em>}</span></Tile></li>)}</ul> : <p className="soft">None</p>}</section>;

const proficientSkills = (s, link, want = true) => Object.entries(s.skills).filter(([, v]) => !!v.isProficient === want).map(([k, v]) => ({ key: k, label: N5E.skills[k].label, value: signed(v.total), mastery: v.mastery, strong: want && !!link, href: link?.(`skill:${k}`) })).sort((a, b) => a.label.localeCompare(b.label));
const toolkits = (s, link) => <Tiles title="Toolkits" tiles={Object.entries(s.tools).filter(([, v]) => v.isProficient).map(([k]) => ({ key: k, label: N5E.toolkits[k].label.replace(/ Kit$/, ""), href: link?.(`tool:${k}`) }))} />;

/** Abilities, HP and Chakra, defenses, disciplines and saves. `link` makes the tiles open Test Rolls. */
export const MainNumbers = ({ system: s, link }) => <>
  <div className="abilities">{ABILITY_KEYS.map(k => <div key={k}><b>{cap(k)}</b><strong>{signed(s.abilities[k].mod)}</strong><span>{s.abilities[k].value}</span></div>)}</div>
  <div className="pools"><div className="hp"><b>{s.hp.max}</b>Hit Points · {s.hitDice.max}{s.hitDice.die}</div><div className="cp"><b>{s.cp.max}</b>Chakra · {s.chakraDice.max}{s.chakraDice.die}</div></div>
  <div className="stats">{[["AC", s.ac.value], ["DR", s.dr], ["Init", signed(s.initiative.total)], ["Speed", s.speed.walk], ["Prof", signed(s.prof)]].map(([k, v]) => <div key={k}><b>{v}</b>{k}</div>)}</div>
  <table className="disciplines"><thead><tr><th scope="col">Discipline</th><th scope="col">Attack</th><th scope="col">Save DC</th></tr></thead>
    <tbody>{["nin", "gen", "tai"].map(k => <tr key={k}><th scope="row">{N5E.disciplines[k].label} <span className="soft">{cap(s.disciplines[k].ability)}</span></th><td>{signed(s.disciplines[k].attack)}</td><td>{s.disciplines[k].dc}</td></tr>)}</tbody></table>
  <Tiles title="Saves" tiles={ABILITY_KEYS.map(k => ({ key: k, label: cap(k), value: signed(s.saves[k].total), strong: s.saves[k].isProficient, href: link?.(`save:${k}`) }))} />
</>;

/** The sheet's Skills tab: every skill, the proficient ones first. */
export const SkillNumbers = ({ system: s, link }) => <><Tiles title="Proficient skills" tiles={proficientSkills(s, link)} /><Tiles title="Other skills" tiles={proficientSkills(s, link, false)} />{toolkits(s, link)}</>;

/** Everything at once, for the Review step. */
export const Numbers = ({ system: s }) => <><MainNumbers system={s} /><Tiles title="Skills" tiles={proficientSkills(s)} />{toolkits(s)}</>;
