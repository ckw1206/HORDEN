# Instruction-doc improvement proposal — 2026-11-13

Owner asked: what in `AGENTS.md` and the other instruction docs could better fit this project now
that it has gone well past where the docs were written?

**Status: PROPOSAL ONLY — nothing here is applied.** `AGENTS.md` currently lives on
`fix/ci-gate-honesty`, a branch another session is working on; the lane change is on
`docs/lane-cap-neutral`. Each item below needs its own branch + review + owner approval
(`docs/MAINTAINING-AGENTS.md` §7.5: "The owner approves every rule change").

Every item is grounded in a failure this campaign actually hit, not in taste. Items marked
**[rule]** change behaviour; **[wording]** keeps every rule's meaning
(`MAINTAINING-AGENTS.md` §7.5 treats these differently in the report).

---

## P1. A red baseline is measured per platform and never inherited  **[rule]**

**Evidence.** The campaign handoff had to tell me *by hand*: "FIRST re-derive the base red set
once at dev tip 34c8b48 — expect the same families but confirm names, don't trust this list
blindly." That instruction exists **nowhere in `AGENTS.md`**. `grep -niE "red set|baseline"` over
AGENTS.md returns **zero hits**. The §6 checklist checks commands exit 0 but never says what a
non-zero exit means on a tree that was already red.

**Why it matters.** Done right, this is what caught the arm64/x64 divergence. Done wrong, a session
reads a green suite that was never green, or reports inherited reds as its own regressions.

**Proposed text (new bullets in §6):**

- A red test is not yours until you have measured it against the branch point. Before reporting any
  failure, run the suite at the base revision and record that red set by name. A finding is a red
  the base did not have; a red the base already had is the base's, and is reported as inherited.
- Compare red sets by **name**, not by count. Equal counts can hide a swap.

---

## P2. An architecture-dependent claim is checked on the pinned CI engine  **[rule]**

**Evidence.** I asserted, twice, that 7 tape-fixture determinism reds were an arm64-only artifact,
citing local measurement plus R-16.6 / `14-testing.md` §6. **It was false.** Real x64 CI
(PR #16, run 43470187449) fails the same fixtures, including the byte-identity assertion.
I corrected it only because a CI run happened to be available.

**Why it matters.** `14-testing.md` §6 says cross-engine bit-equality is *deliberately never
asserted*, so a red tape on a non-pinned engine carries **no information** about the pinned one.
Local measurement alone cannot settle an architecture question.

**Proposed text (new bullet in §10, which already governs claims that need research):**

- A claim about architecture, engine or platform behaviour is verified on the pinned CI engine, or
  it is reported as unverified. A local run on another architecture cannot confirm or refute it.

---

## P3. Never park a scratch tree inside the tree under test  **[rule]**

**Evidence.** A delegated agent left a **14 MB copy of the repo at `.base/` inside the worktree**
to compare against. Vitest scanned it and reported **7 phantom failures** plus 14 determinism reds
instead of 7. It was untracked, so only reading the red list revealed it.

**Why it matters.** It silently corrupts every measurement taken while it exists, and a session that
trusts the count reports regressions that do not exist.

**Proposed text (new bullet in §6, beside the "read back what you wrote" bullet):**

- Put a baseline copy in a sibling directory or a second worktree, never inside the tree under test.
  A test runner will collect it as real tests. If you find one, delete it before measuring.

---

## P4. Comment-lint's ban list does not cover instruction docs  **[rule]**

**Evidence.** §5 bans history narration, task ids, dates and `file.ts:123` in **code comments**, and
`tools/eslint-plugin-horden` enforces it. Nothing enforces the same on the design docs. Today
`DECISIONS.md` gained two entries that legitimately carry dates (D-450, D-449) — correct there,
since a decision records *when*. But `15-roadmap.md` carried stale "At most three run at once"
prose for a rule that no longer said that, and no check caught it; `MAINTAINING-AGENTS.md` §6's
greps are run only when someone remembers.

**Why it matters.** The repo already knows docs drift. `MAINTAINING-AGENTS.md` §6 prescribes
citation greps as a *manual* step. The drift it targets is mechanical and could be a test.

**Proposed change:** a test in `tests/architecture/` that runs `MAINTAINING-AGENTS.md` §6's two
grep patterns and fails on a citation whose section no longer exists or has moved. `[DEFAULT]`
scope: existence and section-presence, not meaning — meaning stays a review duty, because a test
cannot read intent.

---

## P5. `AGENTS.md` is at its own line ceiling  **[wording]**

**Evidence.** `wc -l AGENTS.md` = **443**. `MAINTAINING-AGENTS.md` §5: "Keep `AGENTS.md` under ~450
lines. Split detail out rather than grow." The lane change above moved it by +6 lines.

**Why it matters.** P1–P4 add rules. They cannot all land without displacing something, so the next
change must decide what leaves. §5 names the mechanism: "move detail that only one role needs into
that role's card."

**Proposed candidates to move out (smallest first, each needs the owner's ruling):**

| Section | Lines | Where it could go |
|---|---|---|
| §11 "For the coordinator only" | ~22 | A coordinator role card; §5 says role-only detail belongs there |
| The worked `// DO` / `// DON'T` code blocks in §3–§4 | ~30 | The charter §6 already owns layer names and project specifics |

Not proposed at this time: splitting §1's pointer table (it is the map that keeps the file short).

---

## P6. Sequencing constraint  **[process]**

All of P1–P5 edit `AGENTS.md`, which sits on `fix/ci-gate-honesty` — **the CI session's active
branch**. `AGENTS.md` §2.2: one file, one writer at a time. These changes must therefore land on
their own branch off `dev`, after the CI branch merges or is abandoned, or they will collide.

---

## What is deliberately NOT proposed

- **A standing team/roster.** The roles in §2.1 already match the request (Coordinator, Planner,
  Implementer, Tester/Verifier, Reviewer, Researcher). The failures this campaign hit were
  *mechanical* — a stray tree, an unmeasured baseline, an unchecked platform claim — not staffing.
  A standing team would not have caught any of them; a fresh narrow reviewer did catch one.
- **Renumbering any section.** §1 and `MAINTAINING-AGENTS.md` §6 forbid it; citations are permanent.
- **Relaxing the golden-hash policy.** See the correction below — this was my own error.

## Correction this proposal depends on

I twice described the 7 tape reds as work for a "closing x64 re-record batch." That framing
contradicts `14-testing.md` §6, which states a rule change is the **only** legitimate cause of a
golden-hash change, and that a behaviour-preserving refactor must **not** move one. `14` §6 step 4
also says: "**Never** 'update the expected hash' to make a red test green without answering that
question."

So the open question is the owner's, and it is prior to any doc work:

> Was the enemy-movement outcome change at `34c8b48` deliberate?

- **Yes** → the tapes are re-recorded as part of that rule change, with the rule citation and a
  fresh reviewer (§6.4). P1–P3 still apply.
- **No** → it is a regression, the fixtures stay as they are, and the fix is in the code.

A "campaign closing duty" that re-records fixtures to reach green would launder that question away.