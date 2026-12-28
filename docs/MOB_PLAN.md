# Mobile app plan

| Batch | Content | Status |
| --- | --- | --- |
| MOB1 | Screen designs | Approved (King 2026-12-28) |
| MOB2 | App shell, content import, saved characters | Approved (King 2026-12-28) |
| MOB3 | Character creation, level 1 | Built 0.2.1; King moved on to MOB3b 2026-12-28 |
| MOB3b | Content updates from the System without a new app install | App side built 0.3.0; runs on King's phone 2026-12-28. System side on branch `claude/mobile-content`, not merged |
| MOB4 | Tabbed character sheet and Test Rolls | Built 0.4.0, awaiting King's test |
| MOB5 | Level up and level down | Not started |
| MOB6 | Searchable library with full rules text | Not started |
| MOB7 | Backup, sharing, Foundry file export and import | Character files and backups built early, in 0.4.0. Foundry files not started |

A batch starts only after King approves the one before it.

## King's decisions
- For his community, hosted on Discord. App Store name, if it ever goes there: "N5e Character Builder All".
- Build and manage only. Dice rolls are for testing averages with all bonuses.
- Shinobi Dossier look, titled "N5e Character Builder", one font across the banner.
- The home screen gives the number of saved characters; an unfinished one shows its status on its card.
- No Bukijutsu row (Taijutsu covers it). Gear says "Equipment Slots (Bulk)".

- A choice with more than 3 options is a dropdown (one per pick). Saves, Skills and Toolkits show as tiles, six to a row, with only the rows needed.

## MOB2, as built
- `npm run sync` copies the System's rules code unchanged and packs its compendiums. It fails if any link between items is broken.
- Characters: create, rename, portrait, duplicate, delete, reopen. Each save replaces the whole record; a cut-off or failed save keeps the old one.
- Android stores one file per character in the app's private storage. The web version uses the browser's database.
- Library: 13 categories with counts and search by name.
- Not checked: the Android build on a real phone, and iPhone Safari.

## MOB4, as built
- Tabs: Overview, Skills, Jutsu, Features, Gear. Skill, save and toolkit tiles open Test Rolls.
- The active stance and equipped weapons and armor are set on the sheet, saved in `choices` (`stance`, `worn`), and kept when the character is rebuilt.
- Test Rolls (`src/rolls/`): exact odds, not samples. `plan.js` follows the System's own code: `weaponAttackSpec` (the sync copies it word for word), `rollSpec`, rule elements, cast options, and the per-rank activities in the jutsu data. Damage is before the target's DR and resistances, and never below 0.
- Tested: all 1,063 jutsu (clan jutsu included) at every rank and part.
- Not covered: options that need a state such as Crash or Flow, optional damage the player ticks in Foundry, and jutsu effects already active.

## Character files (from MOB7), as built
- One character: `<name>.n5e.json`, the saved record. Backup: every record in one file.
- Every file is checked before anything is saved. A character already here is never overwritten: a different version comes in as a copy marked "(imported)".

## MOB3b, as built
- King (Q-M7): tell players an update is available. Nothing downloads until they tap **Update now**.
- The System publishes its newest release's content to its `mobile-content` branch (its `docs/MOBILE_CONTENT.md`). The app checks when it opens, at most every 6 hours, and from **Library > Check for updates**.
- Only changed compendiums are downloaded. Hashes, links and every changed item are checked before a single swap; any failure keeps the old content.
- Content the app can't read asks for a newer app version. An app version that ships newer content than the download uses its own.
- A finished character made with older content lists what changed and updates when the player agrees, keeping its choices. If a required choice is gone, it reopens at Review.
- Characters without saved choices (the sample) aren't refreshed.
- Rules code is not updated this way: run `npm run sync` and release a new app version.

## MOB3, as built
- Steps: Scores (point buy, standard array, own scores), Class and its choices, Clan, Background, Review. Jutsu and Gear open from Review.
- The whole character is rebuilt from `choices` after every tap (`src/build/level1.js`), using the System's planners: `stepsForLevel`, `clanSetupPlan`, `backgroundSkillSlots`, `jutsuSlots`. Items carry the System's stamps and links, and rebuilding keeps their ids.
- Finishing needs every choice except open jutsu slots and the background's free feat. A finished level 1 character can have its choices changed from the menu.
- Active Effects on items count toward the numbers (`src/engine/effects.js`).
- Jutsu follow the System's learning rules. An ability score requirement blocks; other broken rules can be allowed with a checkbox.
- Starting money is 500 Ryo or 5d6 x 30. Gear is limited to D-Rank at level 1.
- Tested: every class with every clan, across all 16 backgrounds, can be finished with no duplicate items.
