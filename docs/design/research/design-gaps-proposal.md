# Design-gap proposals: shield, Frost Shard L4, player stun, Maw taunt, line of sight

Role: Researcher plus Planner (`AGENTS.md` §2.1). Proposal only: no code, rulebook or
`DECISIONS.md` line changes until the owner approves values (§1, §8). Every number below is
a **proposed** rulebook row, not a rule. Checked against `dev`-based branch
`wip/design-gaps-proposal-0ead97` (read-only; nothing run or built).

## 0. Read this first: four of the five gaps are not what `STATUS.md` says

`docs/STATUS.md` ("Older items … that still stand") is stale on four lines. Each was checked in
the code on this branch.

| # | STATUS line | What the code and decisions say | Real gap left |
|---|---|---|---|
| 3 | `bulwark_tide` grants no shield | True, **and** the ability is in no class pool (R-21.1, D-469) and no creature record, so no run can cast it. A shield engine exists: `grantShield` in `src/sim/combat/health.ts:266`, the drain in `src/sim/systems/health-system.ts:95`, driven today only by `broodroot`. | The amount, duration, stacking and cap. Also: keep or retire (D-469 left that open). |
| 4 | Frost Shard has no L4 | **Built.** `src/content/abilities/frost-shard.ts` has a level-4 entry (`projectileCountAdd: 1`), D-456, `04` §3.1 #5. | Owner confirmation of D-456; whether a second shard is the right L4 (§2). |
| 5 | No player stun source | **Built for bosses.** Every boss move hit stuns the player (`src/sim/boss/boss-move-behaviours.ts`, `stunPlayer`; `06` §11.1; D-457). | No immunity window (stun-lock risk), light moves stun too, **no presentation at all** (no stun reference in `src/render`, `src/ui`, snapshot). Enemies never stun the player (by design). |
| 6 | No Verdant Maw taunt | **Built** as D-453 (`src/sim/ai/taunt.ts`, `src/sim/ai/enemy-movement-system.ts`). "Verdant Maw" is a retired Thornback ultimate that summons a guardian, **not a boss**; `06` has no boss taunt. | Taunt is movement-only and invisible; ability is in no pool. |
| 7 | `hasLineOfSight: () => true` stub | **Not a stub any more** in targeting: `src/sim/systems/targeting-system.ts:150` calls `segmentBlocked` (commit `437482b`). `07` §5.4 still calls it a stub (stale). | The query is flag-blind and platform-blocking, no ability sets `requireLineOfSight: true`, and the enemy path is a literal `true` (§5). |

Consequence: items 4–6 are mostly "confirm and refine"; only 3 and 7 need real design.
Fixing the stale STATUS/`07` §5.4 lines is a doc edit for the Coordinator (not in this scope).

**Scope ceiling.** The init brief (`docs/horden_spec_and_development_plan_init.md`) bans
accounts, telemetry, monetisation and extra content (`AGENTS.md` §5). Every item below is a
rules or presentation change to content that already ships, so none adds content. Where a
proposal would add something the brief did not ask for, it says so and is marked optional.

**Rule-ID convention.** New rows append at the end of their section (`AGENTS.md` §1). Last IDs
today: R-3.17, R-5.17, R-7.11, R-8.11, R-12.15, R-30.7. Proposed IDs below are provisional.

---

## 1. Item 3: `bulwark_tide` shield

### 1(a) Current state

- Record: `src/content/abilities/bulwark-tide.ts` (Water, `aura`, `manual`, `isUltimate`,
  `areaDurationS: 4`, Slow 0.3 at chance 1.0, `radiusM: 5`, `upgradeTrack: []`,
  cooldown `ULTIMATE_COOLDOWN_S = 30.0`, R-5.15). Header: the shield "is not built".
- Design: `04-abilities-upgrades.md:274` (§3.2) names a shield with no value; D-150 (2), D-454 (3)
  chose "not built, inventing a value would be a rulebook value with no rule ID".
- Reachability: R-21.1 and `01-core-rules.md:1489` retire it from every class pool;
  `tests/unit/content/classes/class-constants.test.ts:155` asserts no creature holds it; only
  `tests/unit/abilities/ultimates.test.ts:160` and `tests/headless/abilities-long-run.test.ts:108`
  cast it. D-469 left "retire or keep" to the owner (`DECISIONS.md:1310`, recommended: retire).
- Shield mechanics that exist:
  - R-7.1 `{health, maxHealth, shield, shieldMax}`; R-7.3 absorb `min(shield, finalDamage)`,
    no carry-over, no regen unless a modifier states a rate, **DoT bypasses shields**, hazard
    ticks do not; R-6.9 overkill counts only post-absorb damage.
  - Pipeline order is fixed: step 4 DR → 5f floor → 5c boss cap → 5b amplifier → **step 6
    absorb** (R-6.13, `src/sim/combat/damage-pipeline.ts:162`). R-7.4: DR applies **before** the
    shield, so they do not multiply.
  - `grantShield(record, amount)` clamps to `shieldMax`. The only producer is `broodroot`
    (`src/content/upgrades/broodroot.ts:31`: 4 HP per on-damaged proc, 3 s). The damage system
    resets `shieldMax` to `grantedShieldCap` (the sum of granted amounts) on every proc
    (`src/sim/systems/damage-system.ts:270-275`), and `health-system.ts` drains
    `Σ amount ÷ durationS` per second. D-454 noted this coupling and left it open.
  - HP of the three classes: `PLAYER_BASE_HEALTH` 100 × class mult 1.00 / 0.80 / 1.30 (R-7.11,
    R-20.2); class DR 0.05 / 0.00 / 0.12; `DR_CAP` 0.80 (R-6.4).

### 1(b) Options

| Option | What | Pros | Cons |
|---|---|---|---|
| A. Retire | Delete the record, its tests and the doc rows (resolves D-469 "open for owner"). | Zero rulebook values; removes dead code and a registry exemption (`tests/render/vfx/registry.test.ts:19`). | Loses a slow-aura ultimate nobody can reach anyway. |
| B. Timed shield on cast | Cast grants a shield worth a fraction of `maxHealth` that drains over the aura duration, refresh not stack, one global ceiling. | Uses the shield engine that exists; proportional to class HP; the ceiling also fixes the `shieldMax` reset coupling with `broodroot`. | Dead until a class pool lists the ability; needs an owner decision on a host class. |
| C. Flat shield | Fixed HP value, no scaling. | Simplest to read. | A flat 30 is 38% of a Mage's HP and 23% of a Warrior's; breaks class balance (R-20.x ordering). |

### 1(c) Recommendation

**Owner chooses keep-or-retire first (Question 1).** If kept, build **B**. If retired, build A
and none of the rows below. My lean is A, because the ability is unreachable and the shield
engine is already proven by `broodroot`; B's rows are ready if the owner re-pools it.

Proposed rows (`01` §7, appended after R-7.11):

| Constant | Value | Unit | Proposed rule |
|---|---|---|---|
| `BULWARK_SHIELD_FRAC_MAXHP` | 0.30 | × `maxHealth` at cast | R-7.12 |
| `BULWARK_SHIELD_DURATION_S` | 4.0 | s (equals the record's `areaDurationS`) | R-7.12 |
| `SHIELD_CAP_FRAC_MAXHP` | 0.50 | × `maxHealth`, ceiling for all shield sources together | R-7.13 |

Rule text to write:

- **R-7.12.** Casting `bulwark_tide` calls `grantShield(maxHealth × BULWARK_SHIELD_FRAC_MAXHP)`
  and the unspent part drains linearly to zero over `BULWARK_SHIELD_DURATION_S`.
  *Stacking:* a recast refreshes the shield to full and restarts the drain; it never adds. The
  aura's Slow is unchanged.
- **R-7.13.** `shieldMax = min(SHIELD_CAP_FRAC_MAXHP × maxHealth, Σ source ceilings)`. This
  replaces "reset `shieldMax` to the `broodroot` sum": a `broodroot` proc can no longer shrink
  an active ultimate shield, and no mix of sources exceeds half of `maxHealth`.
- **DR interaction (no new row):** unchanged R-7.4 order. The shield absorbs post-DR damage, so
  its worth in raw incoming damage is `shield ÷ (1 − DR)`. Worked: Mage maxHP 80 → 24 shield
  (24 raw at DR 0); Archer 100 → 30 (31.6 at DR 0.05); Warrior 130 → 39 (44.3 at DR 0.12). At
  the clamp `DR_CAP` 0.80 it would be ×5, which I accept because a build at the clamp has
  already spent its slots on defence. DoT (Burn, Poison) bypasses it by R-7.3; the boss
  per-hit cap (`5c`) applies before absorb.
- **Why 0.30 / 4 s / 0.50.** 0.30 × 80 = 24 is about one `SLAM_ZONE_DAMAGE` (22, R-12.8) for the
  lowest-HP class, so the ultimate buys one mistake, not immunity. 4 s equals the aura, giving
  a 13% uptime on the 30 s cooldown (R-5.15). The 0.50 cap keeps the ceiling under half of
  `maxHealth` even if `broodroot` stacks; it is a judgement, unverified by play.
- *Research (informs shape only).* Public ARPG references describe barriers sized as a
  percentage of maximum life with a short duration and a refresh-not-stack rule; examples cited
  sit at 15–56% of max life for 3–6 s ([Game8 barrier skills](https://game8.co/games/Diablo-4/archives/415196),
  [Icy Veins barrier](https://icy-veins.com/d4/guides/barrier-status-effect)). I used the shape
  (percent of max HP, seconds, refresh), not any value. These are third-party guides; patch
  values change, so treat as unverified.

### 1(d) Tests that would prove it

Each protects R-7.12/R-7.13/R-7.3 and fails if the body is deleted:

1. Cast at maxHP 80 → `shield` equals 24 (exact), not 0 (kills a no-op).
2. After `BULWARK_SHIELD_DURATION_S` ticks the shield is 0; at half the time it is 12 (linear).
3. A recast at half time returns to 24 and a **new** 4 s; never 36 (refresh, not add).
4. With 24 shield and one hit of finalDamage 40 → absorbed 24, healthDamage 16 (R-6.9 overkill
   uses 16); the same hit as Burn ticks → absorbed 0 (bypass).
5. Order test: DR 0.5, raw 40 → D4 20 → absorbed 20, not 40 − 24 (R-7.4).
6. Ceiling: `broodroot` proc during an active shield leaves `shield` unchanged and never
   exceeds `0.5 × maxHealth` (the old reset would have shrunk it).
7. Boss `5c` cap still applies before absorb.

### 1(e) Determinism and goldens

- Option B adds a drain that depends on an end tick. Preferred place: the existing drain term
  in `health-system.ts` (a per-second rate, no new column) plus a run-progression end tick; the
  implementer must confirm that field is inside the R-16.5 fold (not verified here). If it
  needs a new hashed column, every hash fixture moves (`golden.bin`, rich, M2 labs) and must be
  re-recorded on linux/amd64 (D-526, D-529 precedent).
- Because no run can cast the ability today, a re-pooling is the point where gameplay hashes
  move (bot seeds, if a class lists it). Without re-pooling, only the domain change matters.
- Arithmetic is `+ − × ÷` only (R-16.6). The `broodroot` ceiling change moves any fixture where
  `broodroot` procs, so re-record those.
- Option A moves nothing except tests that name the record.

### 1(f) Build size

A: 5 files (record, index, two tests, registry exemption) plus doc rows; under 1 h.
B: about 6 files (record, `grantShield` call site, `health-system`, `damage-system` ceiling,
`01`/`04` rows, 7 tests) plus a re-pool decision and a golden re-record; about 0.5–1 day.

---

## 2. Item 4: Frost Shard level 4

### 2(a) Current state

`src/content/abilities/frost-shard.ts` (Water, projectile, interval 1.6 s, homing, base 15,
Freeze chance 0.20): the track is L2 damage ×1.2, L3 Freeze chance +0.10, **L4
`projectileCountAdd: 1`**, L5 damage ×1.35. D-456 chose L4 by copying `cinder_bolt`'s L4
because `04`'s earlier "homing turn rate +1.0" would change the global R-5.8 turn rate (the
runtime never reads the per-record rate). `04` §3.1 #5 records it, "owner to confirm".
Track entries carry no BP: BP prices only tree stat nodes (R-22.5, R-22.15); a tree *tuning*
carries no stat budget (R-22.15). The tree touches Frost Shard once: `21-skill-tree.md:150`
node A2 Shatterglass, `statusChanceAdd +0.15` per rank (2 ranks).

Sibling tracks (L2 / L3 / L4 / L5):

| Ability | L2 | L3 | L4 | L5 |
|---|---|---|---|---|
| `cinder_bolt` | dmg ×1.2 | Burn +0.15 | **+1 projectile** | dmg ×1.35 |
| `frost_shard` | dmg ×1.2 | Freeze +0.10 | **+1 projectile** | dmg ×1.35 |
| `tide_lance` | dmg ×1.2 | pierce +1 | Slow +0.15 | dmg ×1.35 |
| `umbral_darts` | dmg ×1.15 | +1 projectile | crit +0.05 | dmg ×1.35 |
| `voltaic_arc` | dmg ×1.2 | chain +1 | chain range +1.5 m | dmg ×1.35 |
| `glacial_bloom` | dmg ×1.2 | radius +1 | Freeze +0.10 | dmg ×1.35 |
| `creeping_blight` | dmg ×1.2 | +1 spore | interval ×0.85 | dmg ×1.35 |

Pattern: L2 and L5 are damage, L3 and L4 are two different utility steps. Only `cinder_bolt`
and `frost_shard` spend L4 on a second projectile, which doubles raw throughput at one step
(everyone else's L4 is worth about +15% or less). Total damage multiple at L5: Frost Shard
1.2 × 1.35 × 2 = 3.24 against Tide Lance 1.62. Two shards fan 8° apart (R-5.10) and both home on
the nearest target, so single-target damage really doubles. The Freeze roll also doubles
(two chances per volley), but R-8.6 grants 3.0 s immunity after a Freeze, which caps the
control gain, so the power gain is mostly damage.

### 2(b) Options

| Option | L4 entry | Effect | Trade-off |
|---|---|---|---|
| A. Keep D-456 | `projectileCountAdd: 1` | ×2 volley | Already built, tested, text localised; matches `cinder_bolt`; Frost Shard becomes the strongest single-target Mage skill. |
| B. Tempo | `attackIntervalMult: 0.85` | +17.6% fire rate, same as `creeping_blight` | Smaller jump; fits a control tool; no Freeze-chance double-dip. |
| C. Reach | `rangeAdd` +2 m (15 → 17) | range only | Weak; does not help control. |

### 2(c) Recommendation

**A, confirm D-456 as is; no new numbers and no rulebook row.** The two-shard step is the
nearest authored precedent and is shipped. If the owner wants parity with Tide Lance, switch
the single field to B (`attackIntervalMult: 0.85`, no code change: `attackIntervalMult` exists
on `creeping_blight`, `src/content/abilities/creeping-blight.ts`). Do **not** add a Freeze
chance step: with L3 (+0.10) and Shatterglass (+0.30 at 2 ranks) the chance already reaches
0.60 against a 3.0 s immunity (R-8.6).

| Constant | Value | Unit | Proposed rule |
|---|---|---|---|
| none (track data in `04` §3.1 #5 owns it) | | | |

### 2(d) Tests

Existing: `tests/unit/abilities/levels.test.ts`, `tests/unit/build/ability-firing.test.ts`. Add
one that fails if L4 is deleted: at level 4 the ability emits two projectiles per fire and at
level 3 one (R-5.10 fan). If B is chosen, assert cadence ticks drop to ×0.85 at L4.

### 2(e) Determinism and goldens

A: none (already in the tree). B: the cadence of any run holding `frost_shard` at L4 changes;
bot seeds that reach it move; re-record on amd64.

### 2(f) Build size

A: zero code, one decision line. B: one field edit plus its text strings (en and zh-Hant) and
one test; under 1 h.

---

## 3. Item 5: player stun source

### 3(a) Current state

- R-8.9: "`Stun` is applied by knockback abilities and boss attacks. A stunned entity cannot
  move, dash, or fire abilities; its cooldowns continue to tick. `STUN_BASE_DURATION_S = 0.6`,
  scaled by `(1 − statusResist)` for the player only. Not a stacking status: a new application
  takes the max remaining duration." R-3.11: `playerStatusResist ∈ [0, 0.9]`. R-3.14: stun
  gating is step 2 of the player's tick. R-5.15: an ultimate is blocked while STUNNED.
- **Built source:** `resolveBossMove` calls `stunPlayer` on every boss move hit
  (`src/sim/boss/boss-move-behaviours.ts`, near the end of the function). It uses
  `playerStunTicks(resist)` (`src/sim/combat/status.ts:59`) and `PlayerStore.applyStun`
  (`src/sim/combat/player-store.ts:144`, max-of semantics). A player inside an i-frame window
  (R-7.5, dash) takes neither damage nor stun. `src/sim/systems/movement-system.ts:152` sets the
  controller's stunned flag and counts the stun down. `06` §11.1 records it. D-457: a
  `slamZone` eruption is a hazard and does **not** stun (owner to confirm).
- **Enemy stun** (`StatusContainer.applyStun`, `status.ts:208`) exists for enemies hit by
  `sundering_arc` and `bramble_sweep`; bosses are immune (R-12.10). No non-boss enemy stuns the
  player.
- Gaps (all verified by reading the code):
  1. **Every** boss move stuns, including the light swipe/cleave (`damageFrac` 0.10). `06`
     §5.2/§10.4 enforce the telegraph only for `heavy` moves, so a stun can come from a move
     that is not guaranteed a full-length telegraph.
  2. **No immunity.** The player's `stunTicksLeft` only counts down; nothing prevents the next
     hit re-stunning on the tick control returns. Rootbeast swipe cooldown is 2.0 s
     (`src/content/bosses/guardian-rootbeast.ts:71`), phase attack-speed multiplier 1.5
     (R-12.4) and enrage interval ×0.75 (R-12.7) shorten it. The stun-lock risk is unmeasured.
  3. **No presentation.** A grep of `src/render`, `src/ui`, `src/sim/snapshot`, `src/core` for
     "stun" finds nothing relevant. The player is silently frozen. R-30.7's `STATUS_LOOKS`
     covers the R-8.3 statuses and does not include stun.
  4. A stunned player cannot dash (R-3.9), which removes the only dodge, so a lock is lethal.

### 3(b) Options

| Option | Sources and duration | Pros | Cons |
|---|---|---|---|
| A. Keep, add presentation only | All boss move hits, 0.6 s | No sim change; hashes unmoved. | Lock risk and unfair light-move stuns remain. |
| B. Heavy moves only + post-stun immunity | `heavy` moves only, 0.6 s, then a flat immunity window | Stun is paired with the always-telegraphed moves; one number; mirrors R-8.6 and R-3.12. | Moves hashes; light moves lose a stun (boss feels slightly softer). |
| C. Diminishing returns | Duration ×1 / ×0.5 / ×0.25 / immune, reset after a long window | Handles bursts of any size. | Two to four numbers plus per-player state; harder to read in play. Public references (below) use this pattern in PvP but with 15–20 s reset windows that suit a 3 s boss fight poorly. |

### 3(c) Recommendation: **B**, plus the presentation rows

Proposed rows (`01` §8 after R-8.11; look rows in §30 after R-30.7):

| Constant | Value | Unit | Proposed rule |
|---|---|---|---|
| `STUN_BASE_DURATION_S` | 0.6 (unchanged) | s | R-8.9 |
| `STUN_FROM_LIGHT_MOVES` | false | flag: a boss move with `heavy: false` never stuns | R-8.12 |
| `STUN_IMMUNITY_S` | 1.5 | s after a stun ends, player only | R-8.12 |
| `STUN_TINT_MULT` | (0.60, 0.60, 1.00) | × colour while stunned | R-30.8 |
| `STUN_ICON_SIZE_M` | 0.70 | m, sprite above the head | R-30.8 |
| `STUN_PULSE_PERIOD_TICKS` | 20 | ticks; 0 (steady) under `reduceMotion` | R-30.8 |

- **R-8.12 text.** A boss move with `heavy: true` that hits the player and is not covered by an
  i-frame window stuns for `STUN_BASE_DURATION_S × (1 − playerStatusResist)`, max-of with any
  running stun. When a stun ends the player is immune to stun for `STUN_IMMUNITY_S`
  (the `Freeze Immunity` pattern of R-8.6). Knockback is unchanged. A `slamZone` eruption and
  every non-boss enemy never stun the player (confirms D-457).
- **Why 1.5 s.** After a heavy stun (0.6 s) plus 1.5 s the player has 2.1 s between stuns; the
  Rootbeast's heavy moves have cooldowns of 8.0–12.0 s and Rootheart's heavy moves are heavy
  windups of 1.40 s (R-12.6), so the window covers a chained heavy pair at enrage speed
  (1.40 × 0.80 = 1.12 s windup, R-12.7) with margin. It is a judgement; the test in 3(d)
  measures the bound rather than assuming it.
- **Telegraph (R-30).** Stun only from `heavy` moves keeps it behind the R-12.6 1.40 s windup
  and the `heavy` severity decal (R-30.4, `TELEGRAPH_COLOUR_HEAVY`), so every stun was
  announced for the whole windup. Light moves keep their normal (0.8 s default) telegraph and
  deal damage only. No new attack row is needed; the existing row already exists per heavy
  move (R-30.1).
- **Presentation.** Add a stun entry to `STATUS_LOOKS` (R-30.7): player tint
  `STUN_TINT_MULT`, a small original sprite orbiting the head, an audio cue through the
  existing mixer (R-31), and a HUD cue on the dock while stunned (a drain bar over the dash
  icon; it carries no new meaning beyond "cannot act"). It reads from a render-snapshot field,
  not from live core state, and adds no state-hash change (as R-30.1 attack rows did).
- **Reduce-motion.** `reduceMotion` already disables shake (R-4.5, R-28). Under it the stun
  look is a **steady** tint and a static icon (`STUN_PULSE_PERIOD_TICKS` 0), no orbit and no
  screen effects. The stun itself is unchanged (R-14.11: `reduceMotion` is render and UI only).
  A colour-blind player still gets the icon and the HUD drain bar, not tint alone.
- *Research (informs shape only).* Crowd-control diminishing returns in a large online game use
  full / half / quarter / immune with an 18 s window (cited, with later patch changes to 16 s and
  20 s, on [Warcraft Wiki](https://warcraft.wiki.gg/wiki/Diminishing_returns) and
  [Maxroll](https://maxroll.gg/wow/resources/crowd-control-diminishing-returns)); that is a
  PvP rule for human targets. I used only the idea "an immunity window after a hard stun".
  Values are my own and unverified against play. Fetched summaries are third-party and may lag
  current patches.

### 3(d) Tests

Each protects R-8.9/R-8.12 and fails with the body removed:

1. Light move hit (`rootbeast_swipe`): `stunTicksLeft` stays 0 (kills the current all-moves code).
2. Heavy move hit (`rootbeast_rootquake`): `stunTicksLeft` = `playerStunTicks(0)` = 36 ticks;
   with resist 0.5 = 18.
3. Immunity: a second heavy hit on the tick after the stun ends leaves `stunTicksLeft` 0;
   after `STUN_IMMUNITY_S` it stuns again. Control: with the window removed the second stun lands.
4. i-frame: a dash covering the hit tick takes neither damage nor stun (existing behaviour kept).
5. Lock bound (probe, headless, scripted standing player vs a Rootbeast through all three
   phases and enrage): the longest run of consecutive stunned ticks is ≤ 36 and the stunned
   fraction of the fight is reported. Acceptance proposed by this doc: ≤ 0.30. It is a measured
   bound for the owner to set, not a rule.
6. Render: a snapshot with the stunned flag draws the tint and icon, none otherwise; under
   `reduceMotion` the pulse is 0 (browser spec; tint pixel check).

### 3(e) Determinism and goldens

The immunity window needs a new field on the `Player` row (`hashed-fields.ts:100` lists its
fields), so **every** hash fixture moves; so does any boss run where a light move used to
stun (boss-fsm, boss-moves, boss-run, bot seeds). Re-record on amd64, as D-526/D-529 did.
Presentation adds no hash change. All arithmetic is integer ticks.

### 3(f) Build size

About 7 files: `boss-move-behaviours` (heavy gate), `player-store` plus `movement-system`
(immunity column and count-down), `hashed-fields`, snapshot field, one render look,
HUD cue, `01`/`06` rows; plus 6 tests and a golden re-record. About 1–1.5 days. The
presentation half (A) can ship alone first in about 0.5 day with no hash change.

---

## 4. Item 6: the Verdant Maw taunt

### 4(a) Current state

- "Taunt" in the design is **a mechanic**, not a voice line or animation: `04` §3.2 (`:275`)
  says the `verdant_maw` guardian "taunts and cleaves for its lifetime". The boss design
  (`06`) contains no taunt: the bosses are Rootbeast and Rootheart (§11), and a grep of `06`
  for "taunt" finds nothing. So the item name misleads: Verdant Maw is Thornback's retired
  ultimate (`src/content/abilities/verdant-maw.ts`: Earth, `summon`, one guardian for 12 s,
  cleave 18 every 0.8 s within `radiusM` 2.6 m, R-5.16 `SUMMON_MAX_ACTIVE` 6).
- **Built (D-453):** `src/sim/ai/taunt.ts` collects live taunting summons each tick; an enemy
  within the guardian's cleave radius moves toward it instead of the player; the nearest wins,
  ties by ascending entity index (R-2.11). Attacks still target the player alone, and enemies
  cannot damage the guardian (no HP value exists). Tests: `tests/unit/ai/taunt.test.ts`,
  `tests/unit/ai/taunt-movement.test.ts`.
- The ability is in no class pool (R-21.1, D-469); the guardian has no presentation of the
  taunt (no ring, no enemy cue).

### 4(b) Options

| Option | What | Pros | Cons |
|---|---|---|---|
| A. Keep D-453, confirm | Movement-only taunt stays. | Built and tested; adds no HP value. | Invisible to the player; unreachable until re-pooled. |
| B. Add a presentation | A ground ring at the taunt radius for the guardian's life, plus a tint on taunted enemies. | The mechanic becomes readable; no sim change. | Presentation work for an unreachable ability. |
| C. Full aggro (attacks redirect) | Enemies attack the guardian. | Closer to a classic tank taunt. | Needs a guardian HP (a new rulebook value), damage rules for the summon, death rewards; moves hashes. Not recommended. |
| D. A boss taunt | A Rootbeast/Rootheart "roar" on a phase change that pulls adds. | Would give the title meaning. | Adds a boss move the brief did not ask for (scope, §5); no design source asks for it. Not recommended. |

### 4(c) Recommendation: **A, and B only if the ability is re-pooled**

Confirm D-453. If the owner re-pools `verdant_maw` (same decision as item 3's Question 1),
add the ring; the rows are proposed here so they need no second approval:

| Constant | Value | Unit | Proposed rule |
|---|---|---|---|
| `TAUNT_RING_COLOUR` | `#5fd0c8` | sRGB, player-aligned (not an enemy attack colour) | R-30.9 |
| `TAUNT_RING_ALPHA` | 0.35 | opacity | R-30.9 |
| `TAUNT_RING_PULSE_PERIOD_TICKS` | 30 | ticks; 0 (steady) under `reduceMotion` | R-30.9 |

- **Trigger and frequency:** the ring exists exactly while the summon lives (12 s per cast,
  `summon.lifetimeS`); a cast is manual on the 30 s ultimate cooldown (R-5.15), so one ring
  at a time per summon, never more than R-5.16's cap.
- **Effect:** unchanged (movement only, reach = the cleave radius, nearest wins).
- **Presentation:** a ring decal using the R-30 `ring` shape and pool (R-30.3, R-30.5), tinted
  with `TAUNT_RING_COLOUR`, drawn under actors; taunted enemies get no extra marker (the ring
  is enough, and a 250-enemy horde makes per-enemy markers noise).
- **Reduce-motion:** the ring pulse is 0 (steady); it never shakes the camera.
- *Research:* none needed; the taunt is already specified and built. No external value used.

### 4(d) Tests

Existing taunt tests stay. New (only if B): a snapshot with a live taunting summon yields one
ring row of radius `radiusM` and none after expiry; under `reduceMotion` the pulse period is 0.

### 4(e) Determinism and goldens

A: none. B: render-side only, no state-hash change.

### 4(f) Build size

A: one decision line. B: about 3 files (a registry entry, a snapshot row, a test); about 0.5 day.

---

## 5. Item 7: real line of sight

### 5(a) Current state: every caller

| # | Caller (file) | Needs | Status |
|---|---|---|---|
| 1 | Player ability targeting, `src/sim/combat/targeting.ts:149-155` (`buildCandidates`) via the adapter `src/sim/systems/targeting-system.ts:150` | Ray from the caster's capsule centre to each candidate when the ability sets `requireLineOfSight` (R-5.7), evaluated at fire time only | Wired to `segmentBlocked` (`src/sim/world/slide.ts:135`). **No ability record sets it true** (`grep requireLineOfSight` finds only `false`), so the path never runs in play. |
| 2 | Enemy think input, `src/sim/ai/enemy-movement-system.ts:345` (`input.hasLineOfSight = true`) and `enemy-ai-scratch.ts:81` | R-11.7: "Detection ignores line of sight in the MVP" | Correct by rule; no behaviour reads the field (`behaviour.ts:109`). |
| 3 | Enemy attacks (`src/sim/ai/enemy-attack-system.ts`) | Range test only (`06` §5.1 step 1) | Melee through a wall is limited by melee range against 2 m+ blockers (`docs/handoff/collision-review.md:48` says "not probed"); a ranged shot is stopped by the projectile sweep (R-5.11, D-526). |
| 4 | Projectile world hit, `src/sim/systems/projectile-system.ts:159` (`segmentHitsProjectileBlocker`, grid + slab test) | Sphere sweep per tick against `blocksProjectiles` volumes | Real and cheap; not a LoS service. |
| 5 | XP-orb magnet, `src/sim/progression/xp-orb.ts:207` | Segment test with a 2·orb radius band | Real, uses `segmentBlocked`. |
| 6 | Camera occlusion, `src/render/scene/camera-rig.ts:173` (its own `segmentBlocked`) and call at `:508` | Render-only | Not sim; out of scope. |
| 7 | Boss and AoE shapes (`boss-move-behaviours.ts`, R-5.13) | None: AoE "ignores obstacles as blockers", an owner-approved rule (`07` §5.5) | By design. |

There is **no auto-aim** in the codebase (searched `src` and `01`–`04`); "nearest" targeting
(R-5.6) is the only aim assist, so item 1 is its only LoS consumer today.

Defects in `segmentBlocked` as a LoS service (read in `slide.ts:135-195`):

1. It scans **every** box in the `SolidSet` (linear), not the static grid.
2. It is blind to `blocksLineOfSight` (`ObstacleDef` flag, `src/content/maps/verdant_wilds/types.ts:147`)
   and it counts **platform** slabs as blockers (`solidsFor` lists platforms first), the opposite of
   `07` §5.4 ("`platform` obstacles do not block LoS"). Ramps are skipped.
3. The ray is level at the caster's capsule-centre height. Enemies have no height in the sim
   yet (`STATUS.md`, D-529), so only the player's own `y` varies, and a level ray is right for now.
4. `07` §5.4 and `STATUS.md` still describe the targeting adapter as a stub.

### 5(b) Options

| Option | What | Pros | Cons |
|---|---|---|---|
| A. Docs only | Correct `07` §5.4 and STATUS: LoS in targeting is real. | Free. | Defects 1–2 remain; the path is dormant. |
| B. Flag-aware grid query | Add `segmentBlocksLineOfSight(StaticSet, …)` beside `segmentHitsProjectileBlocker` (reuse the `blocksLineOfSight` filter already in `queryStatic`, `static.ts:267`), swap it into the targeting adapter. No content change. | Matches `07` §5.4; platforms see through; grid cost; **moves no hash** because no ability sets the flag. | The path stays dormant until content uses it. |
| C. B plus use it | B, then set `requireLineOfSight: true` on projectile/chain abilities, add an LoS gate to the ranged enemy (hold fire, close in when blocked). | Targets stop choosing enemies behind walls (shots would die on the wall anyway, R-5.11); ranged enemies stop shooting walls. | Changes feel and balance; moves goldens and bot seeds; needs the owner's call. |

### 5(c) Recommendation: **B now; C as a separate owner-approved change**

Proposed rows (`01` §5 after R-5.17):

| Constant | Value | Unit | Proposed rule |
|---|---|---|---|
| LoS ray height | caster `y` + `PLAYER_CAPSULE_HEIGHT_M ÷ 2` (0.85) | m, derived, no new constant (R-2.7) | R-5.18 |
| `LOS_BLOCKING_FLAG` | `blocksLineOfSight` of obstacles and generated solid props | flag (R-5.18) | R-5.18 |
| `LOS_PLATFORM_BLOCKS` | false (platforms and ramps see through) | flag | R-5.18 |
| `LOS_QUERY_BUDGET_MS` | 0.10 | ms per tick at the R-11.14 stress scene, **reported not gated** | R-5.18 |

- **R-5.18 text.** `hasLineOfSight(from, to)` is true when the horizontal segment at the ray
  height crosses no obstacle volume whose `blocksLineOfSight` is true and whose vertical
  extent overlaps that height. Touching a face only grazes (clear), as today. Platforms,
  ramps and step obstacles never block. The query is a grid broad phase over the segment's
  box (`queryStatic`, ascending index, R-2.11) and a slab test per candidate; arithmetic is
  `+ − × ÷` and comparisons only (R-16.6); it allocates nothing (§4). Evaluated at fire time or
  at an enemy's think tick only, never per frame, and never re-validated for a projectile in
  flight (R-5.7 unchanged).
- **Which solids block.** Obstacles (14 blocking, 8 step in `region-verdant-outer`,
  `07` §5.6): blocking ones yes (the validator forces `blocksLineOfSight` true on them,
  `verdant_wilds/validate.ts:346`), step ones no. Solid props: yes (`props.ts:342` sets it).
  Platforms/ramps: no. Arena walls: yes (they bound the region). Heights: a box blocks only if
  `box.minY < rayY < box.maxY`, so a 0.4 m step never blocks and a tall rock does.
- **Cost at the horde cap.** Order of magnitude (unmeasured): per segment, a 20 m query
  touches at most 6 × 6 = 36 cells of `SPATIAL_HASH_CELL_M` 4.0 and a handful of candidate
  boxes. Player targeting: at most `MAX_ENEMIES_ALIVE` 250 candidates per query times the 4
  active ability slots on their intervals (R-5.1 `SLOTS_ACTIVE_MAX`). Enemy ranged gate (option C only): the AI think
  is staggered over `AI_THINK_INTERVAL_TICKS` 6 (R-11.7), so at most 250 ÷ 6 ≈ 42 checks per
  tick, and only ranged enemies need one. At about 1 µs each this is well under 0.1 ms against
  the 5.45 ms sim budget (`13`, `PERF_SIM_BUDGET_MS`); the row `LOS_QUERY_BUDGET_MS` is a
  reported counter in the profiler, to be measured, not a new gate (`13` §12 explains why).
- **Caching.** None. The solids are static and a query is a few boxes; a cache would need an
  invalidation story for no measured gain. If a measurement exceeds 0.10 ms, the cheapest step
  is to evaluate each ranged enemy's LoS at its own think tick (already staggered) and reuse
  it until the next think; that needs no spatial cache.
- *Research.* The grid-march method (Amanatides and Woo, "A Fast Voxel Traversal Algorithm for
  Ray Tracing", 1987: two comparisons and one addition per cell step,
  [paper PDF](https://www.eecs.yorku.ca/~amana/research/grid.pdf),
  [Eurographics record](https://diglib.eg.org/items/60c72224-00f3-416d-9952-ee41e8c408da)) is the
  standard way to walk a ray through a grid. The repo's existing broad-phase-by-segment-box plus
  slab test (`segmentHitsProjectileBlocker`) is simpler and already deterministic, and the
  region sets are small, so I do not propose a cell march. The paper is a primary source for the
  method; the choice not to use it is mine.

### 5(d) Tests

Each protects R-5.7/R-5.18 and fails when the body is deleted:

1. A blocking obstacle between two points → false; the same points over a step obstacle → true;
   a platform between them → true (the current `segmentBlocked` would say false; this is the red
   test that proves the flag fix; `tests/unit/combat/targeting-line-of-sight.test.ts` has the
   obstacle case already).
2. A ray along a box face grazes: true. A diagonal through a corner: false.
3. Ray height: a rock with `maxY` below 0.85 → true; above → false.
4. Parity: over 1,000 seeded segment pairs per region, the grid query equals a brute-force scan
   of the flagged boxes (ascending order; no allocation, `AGENTS.md` §4).
5. `requireLineOfSight: true` makes `buildCandidates` skip a blocked candidate; `false` keeps
   it (existing contract in `tests/unit/combat/targeting.test.ts:333`).
6. Option C only: a ranged enemy behind a blocking prop starts no attack; after it moves clear,
   it attacks. A control: with the gate removed the shot is fired (and dies on the wall).
7. Stress-scene counter: mean and p95 LoS ms per tick reported; compared with 0.10.

### 5(e) Determinism and goldens

B: no hash moves (no caller sets the flag; the swap changes only a query that never returns
for a `true` request in current content). Verify by running the determinism suite unchanged.
C: setting the flag on abilities changes target choice, and the enemy gate changes spitter
behaviour, so goldens, rich and M2 labs, and bot seeds move; re-record on amd64.

### 5(f) Build size

B: 3 files (`src/sim/world/static.ts` query, `targeting-system.ts` swap, one test file) plus
`07` §5.4 and `STATUS.md` text; about 0.5 day. C adds about 20 content records, the enemy
attack gate and the behaviour input, plus re-recording; about 2 days.

---

## 6. Summary

| Item | Recommendation | Key numbers | Risk |
|---|---|---|---|
| 3 `bulwark_tide` shield | Owner picks keep or retire; if kept, B: percent-of-max-HP shield, refresh not stack, one ceiling. My lean: retire. | 0.30 × maxHP, 4.0 s, ceiling 0.50 × maxHP (R-7.12, R-7.13) | Dead until re-pooled; a new hashed end tick moves goldens; the ceiling change also moves `broodroot` fixtures. |
| 4 Frost Shard L4 | Confirm D-456 (+1 shard); option B (interval ×0.85) if parity with Tide Lance is wanted. | none new; alt `attackIntervalMult` 0.85 | Strongest single-target Mage skill (×2 volley); alt changes bot-seed cadence. |
| 5 player stun | B: heavy moves only plus a post-stun immunity window; presentation rows. | 0.6 s (unchanged), immunity 1.5 s, tint (0.60, 0.60, 1.00), icon 0.70 m, pulse 20 ticks / 0 under reduce-motion (R-8.12, R-30.8) | New `Player` column moves every hash; the 1.5 s and the 0.30 stunned-fraction bound are judgements to measure. |
| 6 Maw taunt | A: confirm D-453 (movement only); B (ring) only if re-pooled. | ring `#5fd0c8`, alpha 0.35, pulse 30 ticks / 0 (R-30.9) | Presentation for an unreachable ability; C/D rejected (need a guardian HP / a new boss move). |
| 7 line of sight | B now: flag-aware grid query, platforms see through, no content flips; C (flip `requireLineOfSight`, enemy gate) later. | ray height 0.85 m (derived), LoS cost budget 0.10 ms/tick (reported, not gated) (R-5.18) | B moves no hash; C changes feel and moves goldens; cost is an estimate until measured. |

Hash impact in one line: items 4A, 6A, 7B move nothing; 3B and 5B move hashes and need an amd64
re-record (D-526, D-529).

## 7. Questions the owner must answer to approve

1. **Item 3.** Keep `bulwark_tide` (give it a host class, then approve 0.30 / 4.0 s / 0.50),
   or retire it (resolves D-469's open note)?
2. **Item 3.** If kept, which class pool hosts it? R-21.1 lists none today.
3. **Item 4.** Confirm D-456 (L4 = one more shard), or switch to `attackIntervalMult` 0.85?
4. **Item 5.** Approve "heavy boss moves only stun" (light swipe and cleave stop stunning)?
5. **Item 5.** Approve `STUN_IMMUNITY_S` = 1.5, and the ≤ 0.30 stunned-fraction acceptance
   bound for the lock probe?
6. **Item 5.** Confirm D-457 (a `slamZone` eruption does not stun), and that no non-boss enemy
   ever stuns the player?
7. **Item 5.** Approve the presentation rows (tint, icon, steady under reduce-motion, HUD drain
   bar) as part of the same change, or ship presentation first (no hash change)?
8. **Item 6.** Confirm D-453 (taunt moves enemies only, enemies never hurt the guardian)? Reject
   options C (guardian HP) and D (a boss taunt)?
9. **Item 6.** If `verdant_maw` is re-pooled, approve the taunt ring rows?
10. **Item 7.** Approve B (flag-aware grid LoS query, platforms see through) now, with the
    LoS cost reported against 0.10 ms but not gated?
11. **Item 7.** Is C (set `requireLineOfSight` on projectile and chain abilities, and a
    line-of-sight gate for ranged enemies) wanted at all, and if so as which later change?
12. **Housekeeping.** Authorise the Coordinator to correct the four stale `STATUS.md` lines and
    `07` §5.4's "stub" sentence (outside this proposal's write scope).

## 8. Sources and what is unverified

| Claim | Source | Status |
|---|---|---|
| Stun diminishing returns pattern (full, half, quarter, immune; about 18 s) | [Warcraft Wiki](https://warcraft.wiki.gg/wiki/Diminishing_returns), [Maxroll](https://maxroll.gg/wow/resources/crowd-control-diminishing-returns) | Read through a search summary only, not the pages; used only for the shape of an immunity window; no value copied. |
| Barrier as percent of max life, a few seconds, no stacking | [Game8](https://game8.co/games/Diablo-4/archives/415196), [Icy Veins](https://icy-veins.com/d4/guides/barrier-status-effect) | Search summary only; third-party guides; shape only. |
| Grid ray traversal | [Amanatides and Woo 1987](https://www.eecs.yorku.ca/~amana/research/grid.pdf), [Eurographics record](https://diglib.eg.org/items/60c72224-00f3-416d-9952-ee41e8c408da) | Abstract read via search; the method is not adopted. |
| Cost per LoS query, stun-lock odds, 0.30 and 1.5 s | this doc | **Unmeasured / from reasoning.** Each needs the probe named in its (d) section. |

Not done: no test, typecheck or determinism command was run (this is a documentation-only
change), no code was read beyond the cited lines, and the player's `Player`-row and run-progression
hash coverage claims in 1(e) and 3(e) are from `hashed-fields.ts` headings, not a run. All names
and values here are original to this project.
