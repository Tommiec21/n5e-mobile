import N5E from "./system/config/index.mjs";
import { ABILITY_KEYS } from "./system/rules/ability-generation.mjs";

export const signed = n => (n < 0 ? `−${-n}` : `+${n}`);
export const mod = score => Math.floor((score - 10) / 2);
const cap = k => k[0].toUpperCase() + k.slice(1);

/** The character's main numbers: abilities, HP and Chakra, defenses, disciplines, saves, skills. */
export function Numbers({ system: s }) {
  const skills = Object.entries(s.skills).filter(([, v]) => v.isProficient).map(([k, v]) => ({ k, label: N5E.skills[k].label, total: v.total, mastery: v.mastery }));
  const tools = Object.entries(s.tools).filter(([, v]) => v.isProficient).map(([k]) => N5E.toolkits[k].label);
  return <>
    <div className="abilities">{ABILITY_KEYS.map(k => <div key={k}><b>{cap(k)}</b><strong>{signed(s.abilities[k].mod)}</strong><span>{s.abilities[k].value}</span></div>)}</div>
    <div className="pools"><div className="hp"><b>{s.hp.max}</b>Hit Points · {s.hitDice.max}{s.hitDice.die}</div><div className="cp"><b>{s.cp.max}</b>Chakra · {s.chakraDice.max}{s.chakraDice.die}</div></div>
    <div className="stats">{[["AC", s.ac.value], ["DR", s.dr], ["Init", signed(s.initiative.total)], ["Speed", s.speed.walk], ["Prof", signed(s.prof)]].map(([k, v]) => <div key={k}><b>{v}</b>{k}</div>)}</div>
    <table className="disciplines"><thead><tr><th scope="col">Discipline</th><th scope="col">Attack</th><th scope="col">Save DC</th></tr></thead>
      <tbody>{["nin", "gen", "tai"].map(k => <tr key={k}><th scope="row">{N5E.disciplines[k].label} <span className="soft">{cap(s.disciplines[k].ability)}</span></th><td>{signed(s.disciplines[k].attack)}</td><td>{s.disciplines[k].dc}</td></tr>)}</tbody></table>
    <dl className="wide"><div><dt>Saves</dt><dd>{ABILITY_KEYS.map(k => `${cap(k)} ${signed(s.saves[k].total)}`).join(", ")}</dd></div>
      <div><dt>Skills</dt><dd>{skills.map(x => `${x.label} ${signed(x.total)}`).join(", ") || "None"}</dd></div>
      <div><dt>Toolkits</dt><dd>{tools.join(", ") || "None"}</dd></div></dl>
  </>;
}
