# Mobile app plan

| Batch | Content | Status |
| --- | --- | --- |
| MOB1 | Screen designs | Approved (King 2026-12-28) |
| MOB2 | App shell, content import, saved characters | Approved (King 2026-12-28) |
| MOB3 | Character creation, level 1 | Built 0.2.0, awaiting King's test |
| MOB3b | Content updates from the System without a new app install | Proposed |
| MOB4 | Tabbed character sheet and Test Rolls | Not started |
| MOB5 | Level up and level down | Not started |
| MOB6 | Searchable library with full rules text | Not started |
| MOB7 | Backup, sharing, Foundry file export and import | Not started |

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

## MOB3, as built
- Steps: Scores (point buy, standard array, own scores), Class and its choices, Clan, Background, Review. Jutsu and Gear open from Review.
- The whole character is rebuilt from `choices` after every tap (`src/build/level1.js`), using the System's planners: `stepsForLevel`, `clanSetupPlan`, `backgroundSkillSlots`, `jutsuSlots`. Items carry the System's stamps and links, and rebuilding keeps their ids.
- Finishing needs every choice except open jutsu slots and the background's free feat. A finished level 1 character can have its choices changed from the menu.
- Active Effects on items count toward the numbers (`src/engine/effects.js`).
- Jutsu follow the System's learning rules. An ability score requirement blocks; other broken rules can be allowed with a checkbox.
- Starting money is 500 Ryo or 5d6 x 30. Gear is limited to D-Rank at level 1.
- Tested: every class with every clan, across all 16 backgrounds, can be finished with no duplicate items.
