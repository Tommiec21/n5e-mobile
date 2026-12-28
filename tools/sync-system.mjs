/**
 * Pull the rules code and content from an n5e-system release.
 *
 *   npm run sync                       latest v* tag on GitHub
 *   npm run sync -- v0.117.1-alpha.1   a given tag
 *   npm run sync -- ../n5e-system      a local checkout
 *
 * Writes src/system/ (rules code, unchanged) and public/content/ (one JSON file per compendium, plus
 * manifest.json). Both are generated: change the System, then sync. Never edit them here.
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const REPO = "https://github.com/Tommiec21/n5e-system";
const CODE_OUT = path.join(ROOT, "src/system");
const CONTENT_OUT = path.join(ROOT, "public/content");
/** Code the app uses. Everything these import (inside module/) comes along. */
const ENTRIES = ["rules-settings.mjs", "config/index.mjs", "data/actor/character.mjs", "data/item/jutsu.mjs", "data/item/equipment.mjs",
  "data/item/character-options.mjs", "data/item/condition-card.mjs", "data/item/amp-card.mjs", "data/effect/effects.mjs",
  "advancement/steps.mjs", "advancement/eligibility.mjs", "advancement/clan.mjs"];

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

/** v0.9.2-alpha.1 < v0.117.1-alpha.1, and an alpha sorts before its final release. */
export function compareTags(a, b) {
  const parse = t => { const m = /^v(\d+)\.(\d+)\.(\d+)(?:-\w+\.(\d+))?$/.exec(t); return m ? [m[1], m[2], m[3], m[4] ?? Infinity].map(Number) : null; };
  const x = parse(a), y = parse(b);
  for ( let i = 0; i < 4; i++ ) if ( x[i] !== y[i] ) return x[i] < y[i] ? -1 : 1;
  return 0;
}

function source(arg) {
  if ( arg && fs.existsSync(path.join(arg, "system.json")) ) return path.resolve(arg);
  const tag = arg ?? git("ls-remote", "--tags", "--refs", REPO).split("\n").map(l => l.split("refs/tags/")[1]).filter(t => /^v\d+\.\d+\.\d+(-\w+\.\d+)?$/.test(t ?? "")).sort(compareTags).at(-1);
  if ( !/^v[\w.-]+$/.test(tag ?? "") ) throw new Error(`Not a System folder or release tag: ${arg}`);
  const dir = path.join(ROOT, ".cache", tag);
  if ( !fs.existsSync(path.join(dir, "system.json")) ) {
    fs.rmSync(dir, { recursive: true, force: true });
    git("clone", "-q", "--depth", "1", "--branch", tag, REPO, dir);
  }
  return dir;
}

function copyCode(src) {
  const base = path.join(src, "module"), done = new Set(), queue = ENTRIES.map(e => path.join(base, e));
  const rules = path.join(base, "rules");
  for ( const f of fs.readdirSync(rules) ) if ( f.endsWith(".mjs") ) queue.push(path.join(rules, f));
  fs.rmSync(CODE_OUT, { recursive: true, force: true });
  while ( queue.length ) {
    const file = queue.pop();
    if ( done.has(file) ) continue;
    done.add(file);
    const text = fs.readFileSync(file, "utf8");
    for ( const m of text.matchAll(/(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|import\(?\s*["']([^"']+)["']/g) ) {
      const target = path.resolve(path.dirname(file), m[1] ?? m[2]);
      if ( !target.startsWith(base + path.sep) ) throw new Error(`${path.relative(src, file)} imports ${m[1] ?? m[2]}, outside module/`);
      queue.push(target);
    }
    const out = path.join(CODE_OUT, path.relative(base, file));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, text);
  }
  return done.size;
}

function buildContent(src, version) {
  const base = path.join(src, "packs/_source"), packs = [], uuids = new Set(), refs = new Map();
  fs.rmSync(CONTENT_OUT, { recursive: true, force: true });
  fs.mkdirSync(CONTENT_OUT, { recursive: true });
  for ( const pack of fs.readdirSync(base).sort() ) {
    const docs = [];
    for ( const f of fs.readdirSync(path.join(base, pack), { recursive: true }).sort() ) {
      if ( !f.endsWith(".json") ) continue;
      const { _key, folder, sort, ownership, ...doc } = JSON.parse(fs.readFileSync(path.join(base, pack, f), "utf8"));
      if ( String(_key).startsWith("!folders!") ) continue;
      docs.push(doc);
      uuids.add(`${pack}.${doc._id}`);
      for ( const m of JSON.stringify(doc).matchAll(/Compendium\.n5e\.([\w-]+)\.(?:Item|Actor)\.(\w{16})/g) ) refs.set(`${m[1]}.${m[2]}`, doc.name);
    }
    docs.sort((a, b) => a.name.localeCompare(b.name, "en") || (a._id < b._id ? -1 : 1));
    const json = JSON.stringify(docs);
    fs.writeFileSync(path.join(CONTENT_OUT, `${pack}.json`), json);
    const types = {};
    for ( const d of docs ) types[d.type] = (types[d.type] ?? 0) + 1;
    packs.push({ name: pack, count: docs.length, types, hash: crypto.createHash("sha256").update(json).digest("hex").slice(0, 12) });
  }
  const missing = [...refs].filter(([id]) => !uuids.has(id));
  if ( missing.length ) throw new Error(`Content links to missing items: ${missing.slice(0, 5).map(([id, from]) => `${id} (from ${from})`).join(", ")}`);
  fs.writeFileSync(path.join(CONTENT_OUT, "manifest.json"), JSON.stringify({ system: "n5e", version, packs }, null, 1) + "\n");
  return packs;
}

if ( process.argv[1] === import.meta.filename ) {
  const src = source(process.argv[2]);
  const { version } = JSON.parse(fs.readFileSync(path.join(src, "system.json"), "utf8"));
  const files = copyCode(src), packs = buildContent(src, version);
  console.log(`N5e System ${version}: ${files} code files, ${packs.reduce((n, p) => n + p.count, 0)} items in ${packs.length} compendiums. All links resolve.`);
}
