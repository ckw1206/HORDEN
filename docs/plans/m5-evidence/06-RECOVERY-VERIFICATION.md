# M5 — recovery verification, and the finding the restore exposed

**Written by:** the coordinator, 2026-11-01 07:57.
**Predecessor:** `05-WORKTREE-LOSS-INCIDENT.md`.

---

## 1. Restores performed, and their integrity checks

| File | Source | Integrity check | Result |
|---|---|---|---|
| `docs/design/11-content-schemas.md` | `/tmp/m5probe/docs/design/` | `git hash-object` | **`c2ea2465…` — exact match to the T11 worker's reported final blob** |
| `src/sim/boss/boss-store.ts` | `/tmp/m5probe/boss-store.ts.bak` | read in-session pre-loss | matches |
| `src/sim/boss/boss-system.ts` | `/tmp/m5probe/src/sim/boss/` | typecheck | clean |
| `src/sim/boss/index.ts` | `/tmp/m5probe/src/sim/boss/` | typecheck | clean |
| `src/sim/hash/state-hash.ts` | `/tmp/m5probe/src/sim/hash/` | typecheck | clean |
| `src/sim/combat/component-stores.ts` | `/tmp/m5probe/src/sim/combat/` | typecheck | clean |
| `src/app/dev/fight-lab.ts` | `/tmp/m5probe/src/app/dev/` | typecheck | clean |
| `tests/unit/sim/hash/boss-state-hash.test.ts` | `/tmp/m5probe/` | typecheck | **3 errors — mid-edit snapshot** |
| `tests/unit/spawn/boss-summons.test.ts` | `/tmp/m5probe/` | typecheck | clean |
| `src/content/hazards/*.ts` (6 files) | `/tmp/m5probe/hazards/` | typecheck | **11 errors — unused re-exports, mid-task** |
| `src/content/maps/verdant_wilds/types.ts` | `/tmp/m5probe/maps/verdant_wilds/` | present, 431 lines | **incomplete — no records, no `MAP_DEF`** |

`06-enemies-bosses.md` re-checked after restore: **`719e5c77…` — still byte-identical**, unchanged.

## 2. The restores are NOT yet verified working — and the test suite proves it

**A restore is not a verification.** Running the determinism suite against the restored tree:

```
$ pnpm run test:determinism
 Test Files  8 failed | 1 passed (9)
      Tests  36 failed | 17 passed (53)
```

The failures are **not random breakage**. They are all one error, and it is **Half 2 of F1
working exactly as designed**:

```
TypeError: stateHash: store "Transform" is declared =hashed in HASHED_FIELDS (02 §7.4.1)
and named in HASH_STORE_ORDER, but the world has no such store — the fold would silently
skip it ("Transform" is not in world.stores.byName). Build it in createM2ComponentStores,
or classify it with an empty field list if it genuinely must not be folded.
```

## 3. THE FINDING THE RESTORE EXPOSED — F1 was much larger than "the Boss store"

`M5-KICKOFF.md` §6A described F1 as *"the `Boss` store is declared `hashed` and never built."*
**That was the visible instance. The real defect is structural:**

```
HASH_STORE_ORDER names:    21 stores
createM2ComponentStores builds:  5  (Health, Projectile, StatusEffects, Summon, Boss)
```

| # | Declared in `HASH_STORE_ORDER` | Built before M5 | Built after the restore |
|---|---|---|---|
| 1 | `Transform` | ✗ | ✗ |
| 2 | `Velocity` | ✗ | ✗ |
| 3 | `Health` | ✓ | ✓ |
| 4 | `Player` | ✗ | ✗ |
| 5 | `Enemy` | ✗ | ✗ |
| 6 | `Boss` | ✗ | **✓ (added)** |
| 7 | `Target` | ✗ | ✗ |
| 8 | `Movement` | ✗ | ✗ |
| 9 | `AbilityInstance` | ✗ | ✗ |
| 10 | `Projectile` | ✓ | ✓ |
| 11 | `Lifetime` | ✗ | ✗ |
| 12 | `ExperiencePickup` | ✗ | ✗ |
| 13 | `StatusEffects` | ✓ | ✓ |
| 14 | `RenderReference` | ✗ | ✗ |
| 15 | `SpawnAnchorRef` | ✗ | ✗ |
| 16 | `HazardVolume` | ✗ | ✗ |
| 17 | `Portal` | ✗ | ✗ |
| 18 | `Summon` | ✓ | ✓ |
| 19 | `Invulnerability` | ✗ | ✗ |
| 20 | `KnockbackState` | ✗ | ✗ |
| 21 | `RewardTag` | ✗ | ✗ |

**19 of 21 stores are declared `=hashed` by `02` §7.4.1 and the world built 4** — so 15 hashed
stores have never been folded. *[corrected 2026-11-01 08:20: an earlier revision of this file said
"16 of 21 declared-hashed"; that counted the two explicit **No** decisions
(`RenderReference`, `SpawnAnchorRef`) as hashed. The coordinator's figure — 19 against 4 — is the
correct one, and it is the one M5-handoff.md carries.]*

M4's `M1` work built the manifest and
the store machinery, then built only the stores the M1–M4 systems happened to need, and the silent
`continue` in `state-hash.ts:284` **concealed the entire remainder**. F1 was not one missing store —
it was a fold that had been silently covering ~24 % of its declared domain for four milestones.

**This is a far stronger finding than the kickoff's.** It is also precisely what
`M5-KICKOFF.md` §6A predicted would happen: *"A fix that only adds the store leaves the next
declared-hashed store silently skipped."* The worker's two-halves approach was correct, and Half 2
is what turned a one-store fix into a structurally visible gap.

## 4. Why this is a decision point, not a bug to patch

The loud throw is **correct behaviour** — it is Half 2 working. But it cannot simply be switched on,
because 16 stores are legitimately absent right now: **the systems that would populate them
(`Transform`, `Enemy`, `Player`, `Movement`, …) do not exist yet.** M5 is building `world`/`stage`/
`session`; the ECS stores for entities are M5-and-later work, and several belong to milestones M5
itself is only now beginning.

So there are exactly three defensible shapes, and the choice is a **design decision that must be
recorded** (`AGENTS.md` §8 — the design is silent on how a not-yet-existing store is classified):

- **(a) Classify each unbuilt store explicitly as `[]` (the "No" decision) in `HASHED_FIELDS`**, with
  a comment naming the milestone that will build it. The throw then fires only for a store that is
  *declared hashed with fields* and missing — which is the real defect class. This preserves Half 2
  and makes the 16 absences **explicit and deliberate** rather than silent. `02` §7.4.1's own
  documented meaning of an empty list supports this: *"An empty array is a [No decision]"*.
- **(b) Build all 16 stores now.** Rejected: that is M5 building later milestones' ECS
  (`§5`: do not implement later phases early), and most have no system to write them.
- **(c) Weaken the throw back to a warning.** Rejected outright: it re-opens the exact silent-skip
  defect F1 is about, and would make Half 2's falsification test vacuous.

**Recommendation: (a).** It is the smallest reversible option, it keeps the guard loud where it
matters, and it converts 16 silent absences into 16 declared ones. **It requires a design-doc
amendment in the same change** (`AGENTS.md` §5/§8), since `02` §7.4.1 governs the classification.

## 5. Current honest state of the milestone

| Item | State |
|---|---|
| `src/sim/world/**` + tests | **built, survived the loss** (572 lines + a 20 KB test); not yet re-verified post-restore |
| F1 Half 1 — `BossStore` + fold | **restored; type-clean; not yet passing** (blocked on §4 decision) |
| F1 Half 2 — loud throw | **restored; working; fires correctly** on the 16 unclassified stores |
| F1 falsification test | **restored mid-edit** — 3 type errors, needs completion |
| F4 (`11` §5.7) | **restored; verified by blob hash** |
| T11 (`11` §5.8) | **restored; verified by blob hash** |
| T12 (`11` §5.8a) | **not started** |
| `content/hazards/**` | **restored; 11 unused-export errors** (mid-task) |
| `content/maps/verdant_wilds/**` | **only `types.ts`** — records, `MAP_DEF`, colliders all lost |
| `sim/stage`, `sim/session`, `sim/systems` wiring | **not started** |
| `tests/headless/**` (the gate) | **not started** |
| Baseline suite | **RED** — determinism 36/53 failing on the restored Half 2 throw |

**The baseline is currently red and will stay red until §4 is decided.** That is the honest state,
and it is stated in those words rather than papered over.