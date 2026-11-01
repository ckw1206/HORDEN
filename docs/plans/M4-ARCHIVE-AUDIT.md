# M4 — audit of the archived partial work (`/tmp/m4-partial/`)

**By:** a fresh reviewer session (`fix-partial-green`), dispatched 2026-11-01. **Read-only — no files written.**
**Audited against:** `docs/design/01-core-rules.md`, `06-enemies-bosses.md`, `10-modules.md`,
`11-content-schemas.md`, `13-performance.md`.
**Why it exists:** `M4-INHERITED-STATE.md` §2 preserved an earlier draft of M4 work out-of-tree and said
the one thing worth checking was whether its citations were correct *before anything is built on it*.
This is that check. **Re-verified by the coordinator for every load-bearing claim below** (`AGENTS.md` §6:
a report is a self-report, not evidence).

---

## 1. Verdict summary

**The archive is a far better starting point than "unreviewed" implied.** All **58/58** cited `R-*` IDs
resolve, and **every rulebook-owned numeric literal matches `01`**. No phantom ID and no silent numeric
divergence was found. **This is a real result, not a formality** — the `AGENTS.md` §1 citation discipline
was honoured throughout.

**Its defects cluster in one file**, and two of them are `AGENTS.md` §1 single-owner violations:

| File | Verdict |
|---|---|
| `spawn/difficulty.ts` | **TRUSTWORTHY AS A STARTING POINT.** Every number and citation checks out; `R-13.3`'s no-third-multiplier constraint honoured. |
| `spawn/constants.ts` | **TRUSTWORTHY.** Every `R-11`/`R-1`/`R-2`/`R-7`/`R-13` literal matches `01`'s appendix; the one non-rulebook number is correctly tagged `[13-*]` with its owner. |
| `spawn/archetype-table.ts` | **NEEDS CORRECTION.** Spawn weights are hard-coded in `sim`, but `10` §8's R12 row makes `content/balance/spawn-weights.ts` their owner. Values correct; **declaration site wrong.** |
| `enemies/types.ts` | **TRUSTWORTHY**, one cosmetic citation fix. Faithful `06` §2.1 transcription. |
| `enemies/archetype-stats.ts` | **TRUSTWORTHY.** All 5 rows × 8 fields match `R-11.2`. |
| `keys-index.ts` | **NEEDS CORRECTION — DO NOT ADOPT WHOLE.** 425-line whole-file replacement of a committed 306-line file; re-declares existing unions and duplicates `EnemyTier`. |

---

## 2. The two defects that changed M4's dispatch

### C-1 — `EnemyTier` was to be re-declared, but it is already committed at L0

- The archive declares `EnemyTier` in `content/keys`.
- **Re-verified by the coordinator:** `src/core/content-enums/index.ts:23` already declares it
  (`export type EnemyTier =`), and `src/core/events/index.ts` imports it from there.
- `11` §11.4.5 (`11:121`) is the **owner** of the placement rule, and says verbatim: *"The sets that recur
  across types are declared in `core/content-enums` (L0) and imported, **never re-declared**: …
  `EnemyTier` (`R-9.1`: `basic|fast|tank|ranged|explosive|elite|miniboss|guardian|finalboss`)…"*
- **Both halves hold**: the cited line says "never re-declared"; the archive re-declares it.

**Action taken.** `task-2`'s spec **told the worker to declare `EnemyTier` in `content/keys`** — i.e. the
coordinator's own dispatch would have caused this defect. **`task-2` was amended (rev 1 → rev 2) before any
worker picked it up**: `EnemyTier` must be imported from `@/core/content-enums`, and a test must assert the
single declaration site so a future duplicate fails a test rather than a review.

### C-2 — Spawn weights do not belong in `sim`

- The archive hard-codes `SPAWN_WEIGHTS` inside `sim/spawn/archetype-table.ts` and comments that the table
  is *"the rulebook's, transcribed once."*
- **Re-verified by the coordinator:** `10:1277` (the §8 R12 registry row) reads:
  `| R12 | **Spawn weights** | src/content/balance/spawn-weights.ts | EnemyDefId | { weight, ring, unlockGate } | sim/spawn/archetype-table.ts | Add one row. (§7.2) |`
  — the **owner is `content/balance/spawn-weights.ts`**; `sim/spawn/archetype-table.ts` is named there as the
  **consumer**. `10:395` agrees: `sim/spawn/archetype-table | Weighted archetype selection | pickArchetype | imports content/enemies, core/rng`.
- `src/content/balance/` **does not yet exist** — so adopting the archive as-is would create the declaring
  site in the wrong layer and make `10` §7.2 step 3 *("modify 1 line, `src/content/balance/spawn-weights.ts`")*
  a lie.

**Action taken.** `task-2` and `task-3` both carry the constraint: weights are **content**, owned by
`content/balance/spawn-weights.ts`; `sim/spawn/` **consumes** them. This is `AGENTS.md` §3's layer rule, and
the archive would have violated it silently because the *values* were right.

---

## 3. Divergence found at HEAD, independent of the archive

**`R-10.13` names eight synergy tags; committed code declares thirteen.** `R-10.13` (`01:521`) lists
`element:fire`, `crit`, `summon`, `sustain`, `mobility`, `area`, `dot`, `multiElement` — **eight**.
`src/content/keys/index.ts` (committed at HEAD) declares **thirteen**, adding `element:water|lightning|earth|shadow|physical`.
`04` §10.1 is the owner that expanded the set.

**This is a live doc/code divergence at HEAD and is NOT M4's to fix** (`04`/`01` own it). Recorded here so it
is not lost, and raised as a separate finding. **Not adopted, not worked around.**

---

## 4. Items left for the coordinator to rule on

1. **The surface-cost contract** (`06` §7.2 step 1): the archive draws over all unlocked archetypes and lets
   the director refuse the spend, rather than gating the draw on affordability. Defensible on the text and
   **documented by its author as an assumption** — the correct behaviour. Needs a ruling + §8 doc amendment
   if adopted. **Ruling: `task-3` implements `06` §7.2 step 1 as written** (gate the draw on affordability);
   if the worker finds the text genuinely ambiguous, it stops and reports rather than choosing silently.
2. **`R-10.13`'s eight-vs-thirteen** — §3 above, re-routed to `04`/`01`.

---

## 5. What this audit does NOT claim

- It did **not** test any archived code — the archive has never been compiled, linted or run. "Trustworthy as
  a starting point" means **its citations and numbers check out**, not that it works.
- It is a **review of an artifact**, not an implementation. Its findings were dispositioned by the coordinator
  into dispatch specs; the archive itself **was not adopted into the repo**, and M4's workers author fresh
  code against the corrected specs.