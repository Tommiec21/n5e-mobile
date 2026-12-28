import { Component, useEffect, useState, useSyncExternalStore } from "react";
import { Characters } from "./screens/Characters.jsx";
import { Build } from "./screens/Build.jsx";
import { Character } from "./screens/Character.jsx";
import { Library, Shelf } from "./screens/Library.jsx";
import { useUpdates } from "./notices.jsx";

/** Screens are named in the address: #characters, #build-<id>-<step>, #character-<id>, #library, #library-<shelf>. */
const route = () => {
  const [, screen, rest = ""] = /^#([a-z]+)(?:-(.+))?$/.exec(location.hash) ?? [null, "characters"];
  const [, id, step = ""] = (screen === "build" && /^(\w{16})(?:-([a-z]+))?$/.exec(rest)) || [null, rest];
  return { screen, id, step };
};
export const go = (hash, { replace = false } = {}) => { if ( replace ) location.replace(`#${hash}`); else location.hash = hash; };

class Guard extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    return this.state.error ? <main className="page"><h1 className="plain">This screen hit a problem</h1><p>Your saved characters are safe.</p>
      <p className="soft">{String(this.state.error.message)}</p><a className="btn" href="#characters" onClick={() => this.setState({ error: null })}>Back to characters</a></main> : this.props.children;
  }
}

export function App({ store, updates }) {
  const [at, setAt] = useState(route);
  useEffect(() => { const on = () => { setAt(route()); scrollTo(0, 0); }; addEventListener("hashchange", on); return () => removeEventListener("hashchange", on); }, []);
  const { version } = useUpdates(updates);
  const { characters, problems } = useSyncExternalStore(store.subscribe, store.get);
  const rec = characters.find(c => c.id === at.id);
  let screen;
  if ( at.screen === "library" ) screen = at.id ? <Shelf key={`${at.id} ${version}`} name={at.id} /> : <Library key={version} updates={updates} />;
  else if ( at.screen === "build" && rec?.build ) screen = <Build key={rec.id} store={store} rec={rec} step={at.step} />;
  else if ( ["build", "character"].includes(at.screen) && rec ) screen = <Character key={rec.id} store={store} rec={rec} />;
  else screen = <Characters store={store} updates={updates} characters={characters} problems={problems} />;
  return <Guard key={`${at.screen}-${at.id}`}>{screen}</Guard>;
}
