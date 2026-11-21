# Licence note for the model assets

Everything under `public/assets/models/` is derived from CC0 1.0 (public-domain) packs by
Quaternius. CC0 needs no attribution; the sources are recorded anyway.

- Characters: `characters/SOURCES.md` and the three licence files in `characters/licenses/`.
- Weapons (the Warrior's sword and shield, the Archer's bow and arrows) and the loot meshes in
  `loot/` (shipped and tested, but no drop draws them: a gear drop draws its rarity's container,
  `DECISIONS.md` D-566): the **Medieval Weapons** pack, https://quaternius.com/packs/medievalweapons.html,
  whose page states the licence CC0 ("Free to use in personal, educational and commercial
  projects"). The pack as downloaded (a Drive export of its `FBX/` folder, 24 files) carries no
  licence file of its own, so the pack page is the licence record. Downloaded by the repository
  owner, November 2026. Changes: repainted to palette slots, decimated, rescaled, attached to a
  bone; see `tools/models/common.py` (`import_weapon`) and `tools/models/loot.py`.
- Enemies (the horde models in `enemies/`): the **Ultimate Monsters** pack,
  https://quaternius.com/packs/ultimatemonsters.html, whose page states the licence CC0 and links
  the CC0 1.0 deed. The three downloads (Big, Blob, Flying) carry no licence file, so the pack page is
  the record, copied into `enemies/licenses/UltimateMonsters-LICENSE.txt`. Downloaded by the
  repository owner, November 2026. Only the Big folder is used. See `enemies/SOURCES.md`.
