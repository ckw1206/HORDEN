# M5 review round — adjudication (job 2, slice B first)

**By:** the M6 seat, 2026-11-01.
**Frozen revision reviewed:** `6fcfcd2` (M5's artifacts) with the amendment read at `4d0d602`/`972d9af`.
**Reviewers:** `m6-r1` (correctness, slice A), `m6-r2` (architecture P/I/S, slice A),
`m6-r3` (gate amendment + closure decision, slice B), `m6-r4` (adversarial, six-instance claim class).

**`AGENTS.md` §2: findings are adjudicated against the artifact, never relayed.** Every finding below
is verified by the M6 seat with its own command before disposition. A finding whose claim is wrong is
**rejected in writing** with the quoted line and the counter-argument.

---

## 1. Slice B — the coordinator's gate amendment (`m6-r3`)

`m6-r3` returned **0 blocker, 3 high, 2 medium, 1 low** and the verdict
**"merge the direction — don't-merge-as-is."** Its diagnosis reproduces independently and its three
HIGH findings are all verified below.

### D1 — HIGH — CONFIRMED — FIXED in this change

**Claim:** `15-roadmap.md:934` says the amended gate *"is green"*; it is red.

**Verified by the M6 seat:**
```
$ pnpm run test -- headless
 Test Files  2 failed | 157 passed (159)
      Tests  2 failed | 1667 passed (1669)
```
**Byte-identical to the figure `M5-CLOSURE-DECISION.md:23-25` records for the *unamended* gate.** The
command discriminates its two hypotheses: H1 "green" exits 0 with no failures; H2 "red" exits non-zero
with `2 failed`. The observed exit is non-zero.

**Accepted — this is a real defect and it is the coordinator's.** Line 934 asserts a status the
command contradicts. **Disposition: FIXED** by amending `15` §M5's gate text to state the red in its
own words, with the measured counters.

### D2 — HIGH — CONFIRMED — FIXED in this change

**Claim:** `15:939-941` says the two fixtures *"ship as explicit expected-failure markers"*; no marker
exists.

**Verified by the M6 seat:**
```
$ grep -rn "it\.fails\|\.fails(\|test\.fails\|\.todo\|\.skip" tests/headless/
(exit 1 — no matches)
$ pnpm exec vitest --version
vitest/4.1.12 darwin-arm64
```
**The construct is absent and the mechanism was available.** `m6-r3`'s method note is the right one
and worth keeping: it grepped for the **construct**, not the suite count, because an unmarked failure
and a correctly-marked `it.fails` both look red — the count alone would not have discriminated. That is
the "verification commands must distinguish their two hypotheses" rule applied correctly.

**Accepted.** **Disposition: FIXED** — the gate text now describes what actually ships (two plain
failing fixtures with a readable measured message), because the *mechanism* claimed does not exist and
inventing it to satisfy the sentence would be backwards.

### D3 — HIGH — CONFIRMED — FIXED in this change

**Claim:** `15:943` says *"M6's gate gains (i)–(iii) as its first deliverable"*; `15` §M6's Exit gate
was never edited.

**Verified by the M6 seat:**
```
$ git diff 6fcfcd2 HEAD -- docs/design/15-roadmap.md
@@ -913,6 +913,41 @@     ← ONE hunk, entirely inside M5's section
$ awk '/^### M6 — Render and presentation/,/^### M7/' docs/design/15-roadmap.md | grep -n "player position\|boss-encounter\|Survival termination\|(i)\|first deliverable\|first work"
(exit 1 — no matches)
```
**The claim's antecedent does not exist in the document that `15` §4.1 calls the gate of record.** This
is M5's own named defect class — *a claim about a shared artifact, written at a site that does not own
it, with nothing checking it* — committed by the coordinator, in the amendment that exists to record the
carry. **Disposition: FIXED** — `15` §M6's Exit gate now carries the three blockers as its first
deliverable, which is also what makes this milestone's own dispatch honest.

### D4 — MEDIUM — CONFIRMED — FIXED in this change

**Claim:** two other M5 gate statements were left unamended, still assigning the terminal-run
requirement to M5. Verified: `15:166` (*"A Classic run advances region 1→2→3 and a Survival run reaches
its first boss, headlessly"*) and `15:1415`. **Disposition: FIXED** — both now point at the split.

### D5 — MEDIUM — CONFIRMED — RECORDED, with a reason

**Claim:** the closure decision never mentions the two `15` §11.5 M5 playtest rows, and neither named
artifact exists. Verified: `ls artifacts/playtest/ | grep -i M5` → nothing. **Disposition: RECORDED as
a named gap in the M6 handoff's inherited-items list**, so it is not closed by silence. M5 itself
disclosed it (`M5-handoff.md:239,245`), so this is an omission in the ruling, not a concealment — but
per §9 a finding is not disposed by being true.

### D6 — LOW — CONFIRMED on the evidence, REJECTED as to B1 — see §2 below

### What `m6-r3` found sound, recorded because the record must be two-sided

- `M5-CLOSURE-DECISION.md` §6's claim that the coordinator's own verification did **not** substitute for
  an independent review is **true and could not be falsified** — the ruling says so out loud and marks
  M5 not push-eligible under §7.1(4). `m6-r3` calls it "the most creditable feature of the ruling."
- All three count corrections check out (F4 = 7, T11 = 11, F1 register = 21 declared / 3 built / 18
  owed, `BOSS_ROW_FIELDS` 14 − 4 = 10).
- **M5's honest red was rewarded, not punished.**

**The diagnosis in §2.1 stands.** The finding is that the *remedy* did not hold the bar it claimed —
"an incomplete correction, not a concealed one."

---

## 2. Slice A and the adversarial slice

(Completed below as `m6-r1`, `m6-r2` and `m6-r4` report. Each finding is verified against the artifact
by the M6 seat before disposition.)

---

## 3. Round status, stated honestly

`AGENTS.md` §9: **"A review round ends when a round produces no blocker and no high finding."**

**This round produced three HIGH findings. The round has NOT closed.** `m6-r3` states the consequence
plainly and the M6 seat agrees with it:

- neither M5 nor M6 is **push-eligible** on this round's account until the three HIGH findings are
  dispositioned;
- the findings concern the **amendment text** — one document, one section, each a one-edit fix — and
  are **not** a recommendation to reopen M5's `BLOCKED-AND-DOCUMENTED` disposition, which is sound.

**The fixes land in this change**, per §5 (*"the doc amendment belongs to the change that caused it"*),
and a **fresh re-review round against the corrected amendment** follows before M6's own closing round.