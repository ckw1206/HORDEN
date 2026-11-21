# HORDEN status

Overwritten each session (`AGENTS.md` §2.1). Written 2026-11-21. Ships go to `dev` by fast-forward, only from a SHA whose CI and Browser runs both passed on the self-hosted Deck runner (GPU rendering on). Earlier ships are in `DECISIONS.md` (D-480 to D-563) and git history.

## Shipped this session

| Wave | `dev` SHA | Items | Decisions |
|---|---|---|---|
| 0 | `1411b278` | CI hardening for the slow host (run-clock budgets, verdict reuse for GPU runs); pause Settings no longer clips; strafe, left stick, right stick and mouse look turn the way they are pushed; the Mage cannot crit; gear drops are parcel, satchel, banded chest and ornate chest | D-564, D-446, D-570, D-565, D-566 |
| 1 | `9b100125` | Thinner arrow projectile; per-class attack range (Archer 18, Mage 16, Warrior 14 m) shown in camp and on level-up cards; HUD fit (icon class collision fixed app-wide, CJK labels on one line, boss row below the top windows on narrow screens, UI scale capped by window height) | D-571, D-573, D-572 |
| 2a | (this batch) | Blink passes through solids; base dash 5.5 m / 2.5 s, with swift_stride adding up to 8 m; Dash / Blink / Leap wording; attack sounds by attack type and element (synthesised); larger ultimates and area effects scaled to their real radius | D-567, D-580, D-579 |

## Verification

- Every ship had a green CI and Browser pair on one SHA, with all six browser shards passing, on the Deck (linux/amd64, GPU).
- Each change was reviewed by a fresh reviewer (at most 2 rounds), and every High or Blocker was fixed with a test shown to fail on the old code.
- Golden/rich replays: re-recorded on linux/amd64 for the strafe sign fix (D-570) and the dash change (D-567, golden only).
- Not verified: nobody has listened to the new attack sounds; real-hardware gamepad behaviour; GPU frame cost of the new ultimate shaders.

## In progress (not on `dev`)

- `feat/skill-replace` (D-568): replace a skill when slots are full. Fix round open: a false Skip keycap; Enter on a focused Skip replaced a skill; the fragile Classic gate is being rebuilt as fixed seeds 1–8, plus a check that the boss hits a player standing still.
- `fix/loot-flicker` (D-574): the Ultimate pulse goes to 1.2 Hz ±8% and the heap sparkle to 1.2 Hz. Fix round open to strengthen the flicker measurement.
- `feat/tree-depth` (D-575): passive ranks to 4, 50-point cap, rank gates. Fix round open on pacing: the measure was mislabelled; `TREE_COST_STEP` is being retuned to about 28 full clears.
- `feat/remove-lab` (D-576): Lab removed, no refund, by owner ruling.
- Not started: upgrade risk to +10 with break and repair (D-577); Lodestone and Mending Sigil drops (D-578); the difficulty model and challenges (wave 4); the Warrior rebuild and upgrade glow (wave 5). Wave 5 needs three Quaternius packs on this laptop (Universal Base Characters, `UAL1_Standard.glb`, Medieval Weapons).

## Owner to confirm (coordinator rulings, each in its D-entry)

- D-565: Pyre Focus becomes Fire damage; the Mage hat's implicit becomes area damage; the Lab label shows for every class.
- D-566: the container per rarity; weapon `.glb` drops retired.
- D-567: blink shortens along its line when the landing is blocked; the hub tile label is "Movement" / 位移.
- D-570 / D-446: the camera-right convention; `fix/mouse-view`'s enemy-AI commits are still unmerged and need their own decision.
- D-572: UI scale capped by window height (×1.25 needs 520 px, ×1.5 needs 680 px); the boss bar moves below the top windows when the HUD is under 1208 px; the top-right window is capped at 28% while a boss is up.
- D-573: attack range at today's longest base ranges; the stress pin re-recorded.
- D-574: heap sparkle at 1.2 Hz.
- D-575: `TREE_COST_STEP` retuned, so the first 30 points cost more than before (the owner wants all skills harder to learn; the band was unreachable otherwise). Respec stays free.
- D-579: an impact recycles only impacts (R-25.4 amendment); pyre waves bounded at 1.2 s.
- D-580: the heavy slam replaces the hit cue only on Physical hits; a crit layers a ping.

## Open items and Lows

- The Deck now runs ONE runner: runner-2 was stopped 2026-11-21, because two runners starved each other. Dispatch Browser only after CI on the same SHA.
- 08 §13's refusal to start a run below 960×540 is documented but not built.
- Several non-ultimate area effects keep large, long glows (Inferno Maelstrom 7 m for 4 s, Glacial Bloom 5.4 m for 2 s). Audit them against `13` §7.3.
- A blink shorter than 3 m plays the roll animation and the dash sound (R-27.13); a blink cannot go up a ramp.
- The four elemental arrows are about 35% longer than the basic arrow.
- The level-up beat's lower bound catches a missing beat only on a fast host.
- Switching CI back to GitHub-hosted runners: dry-run `runner=ubuntu-latest`, then delete all four `CI_*` repository variables.
