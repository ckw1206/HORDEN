# 25 — Weapon upgrades: awakening, seals, glyphs and mastery

Status: all four slices built: awakening (D-695), seals (D-696), glyphs (D-699) and mastery (D-703). Rules: R-23.35–R-23.44. Save: `1.7 → 1.8` through `1.10 → 1.11` (`12-save.md` §16.2).

## Why

An item reaches +10 in about 30 Normal Classic victories (R-23.21) and then nothing is left to chase. This plan adds a long track after +10 and a reason to replay harder content for materials. The mechanics follow a familiar action-RPG shape (raise a cap with materials, slot trait modules, farm a harder tier for exclusive drops); every name, picture and line of text is HORDEN's own, in the inked storybook style.

Three things hold for every slice:

- **Camp-side only.** Nothing reads a gameplay stream or the run; an item's stats stay R-23.4's at its level, so the sim, the run hash and the golden tapes do not move.
- **Balance bands stay.** R-22.22's mid build uses Rare items at +5, and +0 → +10 keeps its price and odds, so R-23.21's runs-to-max band and the class win-rate bands are unchanged.
- **One save step per slice** that adds a field, with a migration and its tests.

## Slice 1 — Awakening (突破), built

An item holds ★0 to ★3. Each star raises its level cap: +10, +14, +18, +22 (`GEAR_AWAKEN_CAPS`). At its cap an unbroken item can awaken for shards, cores and gold (`GEAR_AWAKEN_COST`, gold × the rarity multiplier). Awakening always succeeds and keeps the level, the attempts and the rolls.

Above +10 the R-23.6 price formula continues and R-23.24's outcomes use twelve more odds rows (success falling from 34% to 24%, reset and break 10% each). A reset returns the item to its *reset floor*, the cap of its previous star (+10 at ★1), so a bad roll never undoes an awakening. The stat multiplier keeps climbing by 0.05 a level to 2.70 at +22.

Pacing (expected gold, one Ultimate, `tests/harness/upgrade-gold.ts`): +0 → +10 about 27.7k (unchanged); ★1 ladder 65.7k; ★2 133k; ★3 255k; awakening gold 61.5k. Maxing ★3 costs about 19.6 times +0 → +10, so ★1 is a medium goal (about 3.6×) and ★3 the long one. These are the first knobs to turn if playtests feel too slow.

Armory: the card shows the stars (★☆☆) beside the level, an Awaken button with its cost and the next cap when the item is at its cap, and the reset line names the floor ("Back to +10").

## Slice 2 — Seals and the Proving Grounds (試煉場), built (R-23.37–R-23.39, D-696)

- Two seal counts on the inventory, beside the Mending Sigils, not in the shard-and-core materials. A *Warden Seal* (守衛印) comes from Normal and Hard victories: one, plus one per boss killed. A *Hardened Seal* (墨鐵印) comes from Hard victories (one), the Gauntlet (one more) and the Proving Grounds (three more).
- ★1→★2 also costs 8 Warden Seals and ★2→★3 costs 5 Hardened Seals, so the top of the ladder asks for harder clears, not only more gold. Salvage refunds no seals.
- Seals are paid camp-side at the settle from the run's setup, so the sim and every existing run hash are unchanged.
- The Proving Grounds: a challenge preset appended to the list (Brutal and Shy Gems, Essence and gold ×1.5), always played on Hard. Its seal fields and forced difficulty sit outside the challenge's hashed vector, so only its own runs carry a new vector.
- Save: a `1.8 → 1.9` step adds both counts at 0. The Armory shows both counts beside the gold and names a seal shortfall on the Awaken button; the results screen lists the seals a run paid once it is banked.

## Slice 3 — Glyphs (印記, shown as Marks), built (R-23.40–R-23.42, D-699)

- Weapons only. A weapon has 1 + awakening glyph sockets.
- A glyph is a small trait module: one main trait at level 1..5 and one random sub-trait. Each boss beaten on Normal or Hard drops one at the settle; glyphs are fused (two of one trait and level make the next level) or rerolled (the sub-trait) with ink (卷宗, shown as Folios), which salvage returns and which loose glyphs past 40 dissolve into.
- Each trait is capped per weapon at 9 BP, and every line still passes R-22.8's permanent-build clamp, so glyphs cannot break the class balance bands.
- Rolls use a pure uid-and-count seed like R-23.25's, so a reload never changes a roll.
- Save: a `1.9 → 1.10` step adds the glyph list, its next uid and ink. The weapon card in the Armory lists its sockets, their lines and the loose glyphs; ink sits in the materials bar; the results screen lists the glyphs a run paid.

## Slice 4 — Weapon mastery (精通), built (R-23.43, R-23.44, D-703)

- Each weapon base counts the Normal and Hard victories won with it equipped. At 5, 15, 30, 50 and 80 it reaches ranks 1 to 5.
- Each rank pays one glyph of the base's signature trait at the rank's level. A signature trait gives its points to two stats of that class and fits only that base: Daybreak Cleave (破曉斬), Ember Bloom (燼火綻放), Rooted Guard (根盾不移) and Gale Volley (疾風連射).
- Signature glyphs fuse and reroll like the others and are never dissolved.
- Save: a `1.10 → 1.11` step adds the mastery counts. The weapon's glyph panel shows its rank and next reward; the results screen lists the mastery count and any rank reached.

## Order and size

Awakening, then seals, then glyphs, then mastery: each slice is one PR on its own `feat/` branch from `main`, with English and Traditional Chinese strings. Names in Traditional Chinese use characters already in the Noto Sans TC subset where possible (`tools/fonts/noto-sans-tc-chars.txt`); any new character needs `tools/fonts/subset-fonts.py` rerun.
