import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import "@fontsource/gelasio/latin-400.css";
import "@fontsource/gelasio/latin-700.css";
import "./styles.css";
import { App } from "./App.jsx";
import { setInstalled } from "./content/index.js";
import { installedContent } from "./content/installed.js";
import { createUpdates } from "./content/updates.js";
import { createStore } from "./store/characters.js";
import { keepStorage, openDisk } from "./store/disk.js";

const root = createRoot(document.getElementById("app"));
try {
  const store = createStore(await openDisk());
  await store.load();
  setInstalled(installedContent());
  const updates = createUpdates();
  await updates.load();
  root.render(<App store={store} updates={updates} />);
  updates.check();
  document.addEventListener("visibilitychange", () => { if ( !document.hidden ) updates.check(); });
  if ( store.get().characters.length ) keepStorage();
} catch ( err ) {
  console.error(err);
  root.render(<main className="page"><h1 className="plain">Your characters couldn't be opened</h1>
    <p>This browser may be blocking saved data, as private windows often do. Nothing was deleted.</p><p className="soft">{String(err?.message ?? err)}</p>
    <button className="btn" onClick={() => location.reload()}>Try again</button></main>);
}

// Offline copy for the web version. The installed app already has every file.
if ( import.meta.env.PROD && !Capacitor.isNativePlatform() && window.top === window && "serviceWorker" in navigator ) navigator.serviceWorker.register("./sw.js").catch(() => {});
if ( Capacitor.isNativePlatform() ) import("@capacitor/app").then(({ App: native }) => native.addListener("backButton", ({ canGoBack }) => {
  const open = document.querySelector("dialog[open]");
  if ( open ) open.close(); else if ( canGoBack ) history.back(); else native.minimizeApp();
}));
