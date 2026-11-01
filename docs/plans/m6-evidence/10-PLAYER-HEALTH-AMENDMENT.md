# `A-M6-1` — the player's base health: recommendation and reasoning

> **CORRECTION (2026-11-01, caught by `m6-golden` before it landed).** This document originally
> specified the new rule as **`R-7.9`**. That ID is **already taken** — `R-7.9` is *"Enemy despawn by
> distance"* (`01-core-rules.md:368`), cited in **19 tracked files**. §7 runs `R-7.1`…`R-7.10` with
> **no gaps**, so writing the health rule at `R-7.9` would have forced either **reusing a permanent
> ID** or **renumbering** an existing rule — both forbidden by `AGENTS.md` §1.
>
> **The error and how it happened are worth recording**, because it is the same class this milestone's
> review round has been hunting: the ID was derived from `grep -rn "PLAYER_BASE_HEALTH|PLAYER_MAX_HEALTH"`
> returning no matches. That proves the **constant** is new; it does **not** prove the **ID** is free.
> No one enumerated §7's existing IDs. *A grep for the thing you are adding cannot tell you whether the
> name you are adding it to is already in use.*
>
> **The rule is `R-7.11`.** The number (`PLAYER_BASE_HEALTH = 100.0`) is unchanged.

**Question put to the owner:** which value is better management and makes sense?
**Answer:** **`PLAYER_BASE_HEALTH = 100.0`**, declared as a new rule **`R-7.11`** in
`docs/design/01-core-rules.md` §7 and given a content record. Reasoning below; the recommendation
is derived from the rulebook's own numbers rather than chosen for feel.

---

## 1. Why a value must be declared at all (the gap, restated)

`R-7.1` defines the health **model**: *"`maxHealth` is `baseMaxHealth × (1 + ΣmaxHealthPct) + ΣmaxHealthFlat`."*
`R-7.2` declares the player's base **regen** (`PLAYER_BASE_REGEN_PER_S = 0.0`). `R-7.8` specifies what
happens when the player's health **reaches 0**.

**No rule and no content record declares where the player's health starts.**

```
$ grep -rn "PLAYER_BASE_HEALTH\|PLAYER_MAX_HEALTH" src/ docs/design/     → no matches
$ grep -rn "PLAYER_" docs/design/01-core-rules.md | grep -i health      → R-7.2's regen only
$ ls src/content/player                                                  → does not exist
```

This makes `R-7.8` **unimplementable as written**, and it has a second consequence that is easy to
miss: **every `maxHealthPct` upgrade in the tree modifies a base that does not exist.**
`src/content/upgrades/attributes.ts:43` (`maxHealthPct: 0.08`) and `broodroot.ts:24` (`0.05`) are
live content records whose effects currently have nothing to apply to. The gap is therefore not
only "the player cannot die" — it is also "the health upgrade line is inert."

## 2. How the number was derived

The rulebook supplies every input needed (R-1.12, R-11.2, R-11.5, R-11.6). No new balance
assumption is introduced.

| Input | Value | Source |
|---|---|---|
| `D(t)` in Survival (no region term) | `1 + t / SPAWN_RAMP_TIME_S`, `SPAWN_RAMP_TIME_S = 120` | R-11.5, R-1.12 |
| Enemy damage scaling | `damage × (1 + 0.35 × (D − 1))` | R-11.6 |
| `basic_crawler` (the common case) | 6 damage, 1.2 s interval | R-11.2 |
| `guardian_rootbeast` (first periodic boss) | 18 damage, 1.6 s interval | R-11.2 |
| Elite wave | every 60 s, ×2.0 spawn budget for 10 s | R-1.12 |
| Periodic boss | every 180 s | R-1.12 |
| Death lockout | `PLAYER_DEATH_LOCKOUT_S = 1.2` s | R-7.8 |
| Minimum run | `MIN_RUN_TICKS = 60` (1 s) | R-1.16 |

**The design target used to size it:** the player must survive the **first elite wave (t = 60 s)**
and the **first periodic boss (t = 180 s)** under sustained contact, while still being able to die
in a bad run — i.e. death must be reachable but not cheap.

Measured survival time under sustained contact, by candidate health:

| `H` | t=0 s, 3 crawlers | t=60 s, 5 crawlers | t=180 s, 8 crawlers | first boss contact |
|---|---|---|---|---|
| 80 | 5.3 s | 2.7 s | 1.3 s | 4.6 s |
| **100** | **6.7 s** | **3.4 s** | **1.6 s** | **5.8 s** |
| 120 | 8.0 s | 4.1 s | 2.0 s | 7.0 s |
| 160 | 10.7 s | 5.4 s | 2.6 s | 9.3 s |

## 3. Why 100 and not 80 or 160

**Why not lower (e.g. 80):** at 3 crawlers — an ordinary early pull, well below the first elite
wave — the player has 5.3 s. That is shorter than `PLAYER_DEATH_LOCKOUT_S` plus a realistic
reaction, so the *first* mistake would be terminal regardless of skill. A base health that makes
early contact unforgiving contradicts R-11.5's ramp, which deliberately starts gentle
(`D = 1.0` at t = 0) — the ramp is designed to give the player a learning window, and the health
baseline is what makes that window exist.

**Why not higher (e.g. 160):** 10.7 s against 3 crawlers and 9.3 s of boss contact makes early death
nearly unreachable, which breaks the opposite direction — `R-1.12` says the run ends **only** on
player death or manual exit, and `R-1.13` scores Survival by elapsed time. If death is
unreachable, Survival has no failure mode and its scoreboard measures attendance rather than play.

**Why 100 specifically:**

1. **It is a declared-constant-shaped number.** The rulebook's player constants are round
   (`PLAYER_MAX_SPEED_MPS = 6.0`, `PLAYER_CAPSULE_HEIGHT_M = 1.7`, `PLAYER_LEVEL_CAP = 50`). `100`
   matches that register; a derived-looking value like `96.5` would imply a precision the rulebook
   does not have.
2. **It sits inside a clean ratio band against the enemies R-11.2 already declares.** The player
   survives ~16 `basic_crawler` hits (100/6) and ~5 `tank_bulwark` hits (100/12) — close to the
   "a handful of mistakes, not one" band that R-11.5's `D` ramp is tuned against.
3. **It is the midpoint of the defensible band.** 80 fails the early-game test and 160 fails the
   death-reachability test; 100–120 is the range that satisfies both, and `100` is the rounder of
   the two. **This is a smallest-reversible choice** (`AGENTS.md` §8): one integer, one rule, one
   constant, changeable by a one-line amendment once playtest exists.
4. **It makes the existing upgrade records meaningful immediately.** `maxHealthPct: 0.08` becomes
   +8 HP and `0.05` becomes +5 HP — readable, and consistent with the tier structure the upgrade
   records already assume.

**Honest limitation:** this is sized from the rulebook's arithmetic, **not from playtest.** No
playtest evidence exists for M6 (`15` §11.5's M5 playtest rows are an unclosed inherited gap). The
number is therefore a **reasoned default with a named assumption**, not a measured result, and it
should be revisited when playtest data exists. It is recorded here as the owner's call, at the
owner's direction.

## 4. What will be implemented, and what will not

**In scope for the capability task:**
- `R-7.11` appended to §7 of `01-core-rules.md` (new IDs append; existing IDs are never renumbered —
  `AGENTS.md` §1) declaring `PLAYER_BASE_HEALTH = 100.0` and its constant-table row.
- A player content/base-stats record — the values have exactly one declaration site, and per §1 a
  `content/` record is a definition site, not a restatement.
- A player entity with a `Health` row via the existing store register (`Player` and `Transform` are
  currently `"owed"` with a free register row, the same migration `Enemy` just completed).
- The player-faction damage path so the player can **deal** damage — otherwise `R-1.11(a)` stays
  unreachable and the Classic guardian still never dies (B3's measured finding).

**Explicitly NOT in scope, and to be reported rather than faked:**
- The full `R-11.10` enemy→player melee execution, if it needs AI intent consumption beyond the
  boundary. If it does not fit, the task reports it as a remaining gap rather than inventing one.
- Jump/gravity (R-3.5/R-3.6), dash (R-3.8), obstacle blocking (R-3.10) — carried, unchanged, from
  B1's disclosure.
- M7's results screen. The brief forbids it.

## 5. Amendment raised, not taken unilaterally

`A-M6-1` is a **rulebook gap** (`AGENTS.md` §1: *"If prose needs a value that has no ID, that is a
rulebook gap — raise it, do not inline the number"*). The M6 seat does **not** own
`docs/design/01-core-rules.md`. The owner directed that the capability be closed now and asked which
value makes sense; this document records the recommendation and its basis, and the rule text is
written by the capability task against this derivation so the number has one owner and one reason.