# Mobile app plan

| Batch | Content | Status |
| --- | --- | --- |
| MOB1 | Screen designs | Approved (King 2026-12-28) |
| MOB2 | App shell, content import, saved characters | Built 0.1.0, awaiting King's test |
| MOB3 | Character creation | Not started |
| MOB4 | Character sheet and Test Rolls; Active Effects | Not started |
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

## MOB2, as built
- `npm run sync` copies the System's rules code unchanged and packs its compendiums. It fails if any link between items is broken.
- Characters: create, rename, portrait, duplicate, delete, reopen. Each save replaces the whole record; a cut-off or failed save keeps the old one.
- Android stores one file per character in the app's private storage. The web version uses the browser's database.
- Library: 13 categories with counts and search by name.
- Not checked: the Android build on a real phone, and iPhone Safari.
