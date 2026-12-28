/**
 * Character files. One character is its saved record as it is; a backup is
 *   { format: "n5e-backup", v: 1, made, characters: [record, ...] }
 * Files come from other people, so everything read is checked before any of it is saved.
 */
import { Capacitor } from "@capacitor/core";
import { prepareCharacter } from "../engine/index.js";
import { STEPS, summary, upgrade } from "./characters.js";

const BACKUP = "n5e-backup", LIMIT = 50e6;
/** Letters of any language, digits, spaces and . _ - */
const fileName = s => s.replace(/[^\p{L}\p{N} ._-]+/gu, "").replace(/\s+/g, " ").trim().slice(0, 60) || "Character";

export const characterFile = rec => ({ name: `${fileName(summary(rec).name)}.n5e.json`, text: JSON.stringify(rec) });
export const backupFile = (recs, now = new Date()) => ({ name: `N5e backup ${now.toISOString().slice(0, 10)}.n5e.json`, text: JSON.stringify({ format: BACKUP, v: 1, made: now.getTime(), characters: recs }) });

/** One record from a file, with only the fields the app knows. Throws when it can't be used. */
function clean(raw) {
  const rec = upgrade(raw), { format, v, id, content, build = null, choices = null, actor } = rec;
  if ( build && !STEPS.some(([k]) => k === build.step) ) throw new Error("Its unfinished step isn't one this app has");
  if ( choices && typeof choices !== "object" ) throw new Error("Its choices are damaged");
  actor._id = id; actor.name = String(actor.name ?? "").slice(0, 80);
  if ( actor.items.some(i => !/^\w+$/.test(i?._id ?? "") || typeof i.name !== "string" || !i.system) ) throw new Error("One of its items is damaged");
  prepareCharacter(actor);
  const portrait = /^data:image\/(png|jpeg|webp|gif);base64,[\w+/=]+$/.test(rec.portrait ?? "") ? rec.portrait : null;
  const time = n => (Number.isFinite(n) && n > 0 && n <= Date.now() ? n : Date.now());
  return { format, v, id, created: time(rec.created), updated: time(rec.updated), content: String(content ?? ""), build: build && { step: build.step }, portrait, choices, notes: String(rec.notes ?? "").slice(0, 20000), actor };
}

/** @returns {{records: object[], problems: {name: string, reason: string}[]}} */
export function readFile(text) {
  if ( text.length > LIMIT ) throw new Error("That file is too large to be a character file.");
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("That isn't an N5e character file."); }
  const list = data?.format === BACKUP ? data.characters : data?.format === "n5e-character" ? [data] : null;
  if ( !Array.isArray(list) ) throw new Error("That isn't an N5e character file.");
  if ( data.format === BACKUP && data.v > 1 ) throw new Error("That backup was made by a newer version of the app.");
  const records = [], problems = [];
  for ( const raw of list ) {
    try { records.push(clean(raw)); } catch ( err ) { problems.push({ name: String(raw?.actor?.name || "Unnamed character"), reason: err.message }); }
  }
  return { records, problems };
}

/** Hand a file to the player: the phone's share menu, or a download in a browser. */
export async function shareFile({ name, text }) {
  if ( Capacitor.isNativePlatform() ) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    return Share.share({ title: name, files: [uri] }).catch(err => { if ( !/cancel/i.test(err?.message ?? "") ) throw err; });
  }
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" })), a = document.createElement("a");
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
