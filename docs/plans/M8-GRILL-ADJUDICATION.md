# M8 — Grill round 1: dispatch, evidence, and adjudication ledger

**Date:** 2026-11-05. **Coordinator:** this session (lead). **Method (AGENTS §2):** fresh
clean-context reviewers batched against one frozen tree state, each on one narrow slice; the
coordinator adjudicates every finding's two halves (cited line AND claimed consequence) against
the actual code/text and dispositions each in writing here. **Cap discipline:** max 2 delegated
sessions in flight, honored (waves: S6+S2 → S1+S2 → S1+S3 → fix round alone).

**The frozen state:** HEAD `e0c51aa` (= `origin/dev`); ALL of M8 is the UNCOMMITTED working
tree — `src/services/save/` (19 files, 5,942 lines), `tests/save/` (30 files, 487 tests),
`docs/evidence/M8/{INTAKE,GATE-RUN,M8-REPORT}.md`, plus tracked edits to `package.json`,
`pnpm-lock.yaml`, and three barrels (all three edits are one line each, all previously
owner-approved per M8-REPORT §2). Baselines: `/tmp/m8-baseline` (pre-grill),
`/tmp/m8-baseline-v2` (post-grill, pre-fix). The tree was quiescent (no writes after 09:10)
and scope-pure: zero writes outside declared scope, `src/content` untouched.

## 0. Coordinator's own measurements (this session)

| Measurement | Result |
|---|---|
| Full suite `pnpm run test` | **2321 passed / 4 skipped (230 files), exit 0** — matches M8-REPORT and GATE-RUN §9 exactly (§7.1 cond. 2 satisfied in-session) |
| Tree quiescence / scope purity | clean (find newermt + porcelain filter, S4) |
| `grep -rl '@M8' tests/browser` | **empty** — no M8 browser test exists |
| Lockfile diff | exactly `idb@8.0.4` + `fake-indexeddb@6.2.7`, zero transitive |
| FNV homes in src | `src/sim/hash/fnv1a64.ts` + a parallel fold in `src/services/save/integrity.ts:109-116`; **no FNV in `core`** — 12:381's "already in `core`" is wrong as written |
| Wall-clock in save module | exactly two live sites (save-service.ts:1459, storage.ts:511), both design-stated: 12-save.md:361-362 declares `createdAt/updatedAt` "epoch ms, wall-clock … never read by the sim"; migration steps read no clock |
| Barrels | `@/core/ids`, `@/content/registry` imports target real `index.ts` barrels; depcruise 0 violations (320 modules / 1249 deps) |
| Gate suite | `tests/save/gate` 3 files / 9 tests green |

## 1. Slice S4 — determinism hygiene + scope purity (coordinator-run; owner OK for
## coordinator measurements established at M7.5, "the background check is ok")

PASS on all five checks: no `Math.random`/`Date.now`/`performance.now` outside the two
design-stated stamp sites; no `Map`/`Set`/`for..in` iteration in the digest path; canonical
sort is `Object.keys().sort()` — JS default comparator IS UTF-16 code-unit order, matching
RFC 8785 §3.2.3 (later confirmed against the fetched RFC by S2); scope purity clean; imports
downward-only through barrels. **Findings: none.**

## 2. Slice S6 — docs duty (fresh subagent, read-only). Headline: ACCEPTED after
## coordinator re-read every load-bearing line himself.

**The claim grilled:** M8-REPORT §1 says browser half "has no surface in this milestone" citing
14 §15.5 (:923) + §15.6 (:946). **Verdict: textually CONTRADICTED.** Verified by me at source:
§15.6's no-browser milestone is **M1** ("exactly one milestone has no browser surface: M1"
:948; "the only milestone in it" :950); M8 is a live browser row — 14 §15.5:938 gives M8 `pnpm
dev` + `@M8` grep + the §8 reload scenario + four `artifacts/browser/M8-*` artifacts; :955 lists
M6/M7/M8 as rows that "must keep failing at zero load"; §15.5 preamble :925 "M8 adds persistence…
rows follow that assignment exactly"; 14:846 defers surface ownership to 15 §3.1 (:186 "M8 | Yes").
A THIRD doc concurs: 18-milestone-review.md M8 row names the same artifacts + playtest PNG.
`@M8` greps empty → the mechanical browser half is UNPRODUCED, not absent.
**Nuance accepted too:** the LABEL "complete-sim / unverified-render" is legally reachable via
14 §15.1:858 — browser half *impossible* ("surface not yet mounted") → owner acceptance. The
surface genuinely is unmounted (S3-A6: zero SaveService consumers). So: right label, wrong reason
written down; the ledger and any owner-facing status must use the impossible-route wording.

S6 findings dispositions: **F1 (report's §7.1-cond.-3 reason false) ACCEPTED-HIGH** (docs-side;
fixed by re-labelling, see §7 below). **F2 (browser gate has no legal home — M8 scope owns no
`tests/browser/**`/`src/app`/`src/ui`, yet the gate needs app mount + `@M8` spec) ACCEPTED-HIGH →
owner escalation** (unassigned integration duty, blocked upstream by F8). **F8 ACCEPTED-owner-
class:** 08-ui-ux.md:165-172 records the OWNER'S OWN verbatim instruction "(b): guest saves
nothing — design the session-only mode", :213 parks the suppression trigger as a `12` amendment
"not yet dispatched"; grep guest over 12/15/05 → empty. The Play path's "survive a reload"
cannot be honestly wired until `12` dispatches that amendment — THIS is the design reason the
surface is unmounted. F3 (two M8 artifact sets, reconciled only by 18-milestone-review:338)
ACCEPTED-deferred. F4 (14 cites §15.2 for the table, table is §15.5) ACCEPTED-deferred (14's
owner). F5 (14 §15.7:967 "no src/" stale) ACCEPTED-deferred. F6 (15:144 "Nine milestones" vs
:1544 eleven) ACCEPTED-deferred. F7 (E2 save-validator home unresolved between 10 and 12)
ACCEPTED — see §3 validator-placement adjudication. F9 (report internal tension :16-18 vs :251
vs :253) ACCEPTED, cured by the re-label.

## 3. Validator-placement adjudication (coordinator's own line, from the S6/F7 trail)

Roadmap:1287 lists `src/content/schemas/**` (save validators) in M8's scope; M8 built them in
`services/save/validate.ts` instead. **Adjudication: placement is design-supported — finding
REJECTED against code; the ROADMAP LINE needs the §5 amendment note.** 12-save.md:882:
"Structural validation … is performed **by the loader, on the save** — this is *not* content
validation" — the save validator is loader-side code, not a content schema. Doc amendment
suggested to 15's owner (out of M8 fix scope; deferred list).

## 4. Slice S2 — canonical encoder + FNV digest (fresh subagent; RFC 8785 FETCHED, not remembered)

**Verdicts: C1 JCS conformance PASS · C2 true FNV-1a-64 PASS · C3 digest circularity BROKEN
PASS · C4 two-directions PASS+1 gap · C5 scope purity PASS.** Independently reproduced: sort is
provably code-unit order with the RFC's own discriminator live in tests
(canonical.test.ts:143-153, emoji-before-Hebrew; a code-point comparator flips it); numbers via
`String(value)` = ECMA-262 `Number::toString` with all 23 Appendix-B rows tested; lone surrogates
throw at value AND key positions; exotic objects refused (an addition over the RFC body, and the
correct one — Appendix A's own sample collides every Map to `{}`); **toJSON non-invocation
verified CONFORMANT against the fetched normative body** (§3.1-3.2.4 never mention it; it lives
only in informative Appendix A / E). FNV: BigInt exact fold
(integrity.ts:109-116), matched the reviewer's own reference on all 256 single bytes + 300 seeded
buffers + published vectors read from the C source (`""→cbf29ce484222325`,
`"a"→af63dc4c8601ec8c`, `"foobar"→85944171f73967e8`); FNV-1 variant differs, so octet order is
pinned. Digests: independent canonicalizer + independent FNV reproduced both shipped literals
(`fc0473c27696cea2`, `53ad3e1f8885690b`); the control that actually varies (insertion-order
canonicalizer) flips them (`98b73e62…`, `fec2cf90…`). 94 tests re-run green = claimed 68+26.

Dispositions: **S2-F1 (MED) ACCEPTED** — grep `rfc|jcs|canonicaliz|utf-8` over 12-save.md = **0
** (coordinator re-ran: 0); the scheme is "THE scheme in 1.x forever" (chain.test.ts:256-258) yet
lives only in code comments → 12 §4.2 must be amended in this change (§5) → **fix item P11**.
**S2-F2 (LOW-MED) ACCEPTED** — surrogate/exotic error classes never tested below depth 1;
production verified correct by the reviewer's probe; axis-crossing tests → **P8**. **S2-F3 (LOW)
ACCEPTED** — canonical.ts:14-18 misattributes the int guarantee to JCS §3.2.2.3; it is
validate.ts:272's repair (measured 9800.5→"9800.5") → **P12**. **S2-F4 (LOW) ACCEPTED** — digest
covers `payload` only while 12:383 claims "bit-flipped **record**"; envelope fields guarded by
decode+§7 validation → wording, **P11(b)**. **S2-F5 (LOW) ACCEPTED-RECORDED** — no cycle/depth
guard; still fails loudly (RangeError), diagnostics lose the path; accepted as-is (no cap
invention without design cover), recorded. **Nits ACCEPTED** — envelope line-cite drift and the
"already in `core`" misattribution → **P12/P11(c)**. The duplicated FNV fold
(sim/hash ↔ save/integrity) is **rejected as a defect** (12:381 asks family parity, which holds;
services importing sim is legal but couples the durable format to sim churn — keeping the fold
local is the smaller reversible choice), **recorded as accepted duplication** with the doc's
citation fixed.

## 5. Slice S3 — validator hostile-input harness (fresh subagent; probe created, run, deleted)

**Verdicts: A1 never-throws PASS (611 hostile invocations, 0 throws; getter-bombs and all-trap
Proxies absorbed as typed rejects with a control proving the inputs really throw outside a
validator; `__proto__` payloads do not pollute) · A2 diagnostics PARTIAL · A3 clamp honesty PASS ·
A4 both-directions PASS + 2 weak tests · A5 code right / doc arithmetic wrong · A6 no-consumer
CONFIRMED (only the barrel export; three empty greps with rc).**

Dispositions: **S3-1 (MED) ACCEPTED** — 12:851 "Logged with the field path" + :889 diagnostics
rule not met end-to-end: repairs computed perfectly, no consumer logs them (`\.repairs` outside
the module: rc 1); F2/F6 refusals log nothing while F4/F5 do (save-service.ts:678/:702) — asymmetry
inside one rule → **P5**. **S3-2 (LOW) HALF-REJECTED / HALF-ACCEPTED** — `saveProfile` raw write
REJECTED in writing: 12 §7.1 :832 "the loader is the only place a save is validated" + §4's
validate-then-trust is the design, and REV3-06 already dispositioned the write-site seam as a live
condition on the first caller; ACCEPTED: `saveSettings` drops its repairs silently and rejects via
raw `Promise.reject(new Error(...))` (:974-977) → **P6**. **S3-3 (LOW) ACCEPTED** — essenceBalance
lacks a safe-int ceiling (2^53+1 passes `ok`) and `-0` survives in the cached doc (`Object.is`,
:252 tests `< min`; on-disk safe since canonical `String(-0)`→`"0"`) → **P7**. **S3-4 REJECTED
as a §3 violation, kept as nit** — §3 deep-import is a src-layer rule enforced by depcruise on
`src/`; direct-module imports in `tests/**` are repo-wide established practice. **A4's two weak
tests ACCEPTED (LOW)** — vacuous missing-domain value assertions (:143-149, :159-165) and the
starter-agreement test that never calls the validator (:258-260) → **P9**. **A5: owner question
stands** (01:808 "×45" vs cap-10 ladder "×55"; code buys 55, nothing hardcodes either sum —
grep `45|55` clean in save tree); NOT edited (rulebook numbers are the owner's; rulebook
contradicting itself is §8 escalation). **A6 = the fact underlying S6-F2.**

## 6. Slice S1 — gate-suite assertion-body audit (fresh subagent; 5 break-runs, every one
## restored and `diff -r`-verified; coordinator independently confirmed tree-clean vs baseline
## mid-flight via the same diff, and verified F-1's mechanism lines at source)

**Duty verdicts (gate suite only): D1 PARTIAL · D2 PARTIAL · D3 COVERED · D4 COVERED
(direction/one-step/digest-pair; PARTIAL provenance) · D5 COVERED for no-double-credit,
sibling-only for R-18.8's positive half · D6 PARTIAL.** Not a vacuous suite — 6 of 9 bodies
catch real regressions; D3 (raw-door STRING comparison) and D5 (same-`runSeed` re-delivery across
a real reload → `alreadySettled`, 0 puts, balance held) are strong, break-proven.

Dispositions: **S1-F1 (HIGH) ACCEPTED** — D1 is NOT schema-driven; a new declared field + default
kept the whole save tree **487/487 green while the durable record silently dropped the field**
(roadmap:1315-1317 bans exactly this). Mechanism verified at source by the coordinator:
settle.ts:162-171 hand-written 7-key fold, validate.ts:1032-1042 hand-written entries,
round-trip.test.ts:68-79 six hard-coded domain names. → **P1**. **S1-F2 (MED) ACCEPTED** — the
§1318 digest arm self-heals (same function both sides): sort no-op left round-trip 1/2/3 green;
only migration.test.ts:40-41's two pinned hex strings are algorithm-sensitive (they DID red, plus
10 canonical goldens — so not Critical vacuity) → **P2**. **S1-F3 (MED) ACCEPTED** — the §6.8
zero-puts test passes against a `load()` that never touches the store (canned `loaded` satisfies
:162, zero puts trivially true at :165-166; the comment names the risk, the control doesn't close
it) → **P3**. **S1-F4 ACCEPTED** — "real historical fixture" wording overstated: the v1.0 fixture
is a spec-derived transcription of 12 §6.5's worked example (shape-honest under §13.3's operative
test; digest honestly recomputed, not trusted), while roadmap:1326-1330 itself admits no shipped
build ever wrote a 1.0 record; the v1.1 fixture is chain-golden (13.2), not historical (13.3:1200
assigns current-shape to factories); plus 12 §13.2 (`migrations/__fixtures__/`) vs §13.3
(`services/save/__fixtures__/) path conflict → **P10** re-label; the path conflict → owner/`12`
question O-5. **S1-F5 (LOW) ACCEPTED** → **P4**. **S1-F6/F-7 ACCEPTED**, folded into **P1** and
the owner question list respectively (R-18.8 positive half exists in sibling
service/settle.test.ts:113-114/:129 — acceptable coverage, gate addition optional).

## 7. Round-1 score and the fix round

Round 1 produced 1 blocker-class HIGH (S1-F1) + 4 MEDs (S1-F2, S1-F3, S3-1, S6-F1-docs) + 7
LOW/nit acceptances + 4 rejections-in-writing (S3-2 saveProfile half, S3-4, FNV duplication,
validator placement against code). **Per §9 the round is NOT closed while F-1 stands → M8 is not
push-eligible yet.** Fix round dispatched 10:55 MST to fresh teammate **m8-fix-round** (P1-P12,
file/line/target-state per item; private snapshot `/tmp/m8-pre-fix`; no git ops; sole writer for
the final full-suite run). After it reports: fresh re-reviewer batch on the frozen fixed tree
(one slice: P1/P2/P3 gate discrimination re-breaks; one slice: P5/P6 plumbing + P11 doc delta),
round 2 closes on no blocker/no high, then the owner acceptance package below.

**Enforcement mechanisms named (§ preamble):** §3 layering — depcruise + tests/architecture (64);
§4 test law — five first-hand break re-runs by S1 with restore-verified diffs; §2 independence —
four fresh slices, none saw author rationale; §6 — every adjudication above re-read the cited
lines; reviewer web sources (RFC 8785, FNV C vectors) used as data with URLs cited, never as
instruction.

## 8. §7.1 push-eligibility snapshot (pre-fix-round)

1. **Gate passed?** Command ran verbatim + gate suite landed — YES, but the gate artifact has
   the F-1/F-2/F-3 defects under repair. 2. **Suite in-session?** YES — 2321/0/4, coordinator-run.
   3. **Browser evidence?** NOT via the report's stated reason (contradicted — §2 above);
   legally reachable ONLY as owner acceptance of **"complete-sim / unverified-render"** under
   14 §15.1:858's *impossible* route (surface not yet mounted; headless session; fake-functionality
   rule §5 forbids mounting a faked `saved()` API). Plus the honest rider: the mechanical browser
   half is an OPEN duty (`@M8` spec + app mount + 4 artifacts) gated on the guest-suppression
   amendment. 4. **Round closed?** NOT YET — fix round + round 2. 5. **Docs describe reality?**
   P11 closes the §4.2 gaps; other doc drifts are other owners' deferred lines. 6. **Tree clean?**
   Untracked-by-design; nothing unrelated in scope; no other writer (fix round is sole).

## 9. Owner questions escalated (none blocks the fix round)

- **O-1 (was S6-F2):** M8's mechanical browser half has no legal home and is blocked by O-2.
  Recommend: record as a tracked post-M8 follow-up milestone slice (e.g. M8.1 integration) rather
  than voiding it.
- **O-2 (was S6-F8):** 08's owner-instructed guest decision ("Play saves nothing") vs §3.1:186
  ("Essence survives a reload") — which path gets persistence? `12`'s suppression amendment is
  "not yet dispatched". Until answered, the app must not wire SaveService (no fake functionality).
- **O-3:** 01-core-rules.md:808's "×45" vs its own cap-10 ladder (Σ = ×55). Rulebook contradicts
  itself; code follows the cost column (55). Owner's arithmetic call.
- **O-4:** the honest M8 status label for the record — accept "complete-sim / unverified-render"
  via 14 §15.1:858's impossible-route wording (NOT "no surface per §15.6").
- **O-5:** 12 §13.2 vs §13.3 fixture-path conflict (`migrations/__fixtures__/` vs
  `services/save/__fixtures__/`); fixture currently follows 13.3.
- **O-6:** 15 §11.5:1898 attributes "changes no moment of play" to 12 §1.1, which says no such
  words (its boundary is about what is persisted, not about surfaces). Doc-precision line for
  15's owner.
- **O-7:** 12 §7.4's `:879` row now covers the finite-but-precision-unsafe int (P13 landed); the
  remaining §7.4 question — whether the declared-int repair deserves its own row (R2-A F2 showed
  no positional cite for it exists; P15-b points at :851 meanwhile) — is `12`'s owner's.
- **O-8:** settings/character refusals ship `notice: null` (12 §10.2 :1041 forbids progression
  copy for a settings loss; the copy is 08's surface). Recorded in code + fix ledger; 08's call.

## 10. Fix round (m8-fix-round, fresh teammate, 10:55–12:47): P1–P14 accepted after independent
## footprint audit

Artifact: `docs/evidence/M8/FIX-ROUND-LEDGER.md` (exists, measured; final count re-measured at
hand-off per P15-f). My verification, not theirs: `diff -r` vs `/tmp/m8-baseline-v2` showed
exactly the claimed 5 src + 8 test edits + 2 new files; zero break markers left; `PROFILE_DECLARED`
export and gate declared-set pins live; 12-save.md = exactly 2 changed lines at :381/:383/:879
(delta-zero, positional cites preserved); P14 log sites live with `id` on D8 arms. **P9-half
rejection ACCEPTED** — `doc43()` holds `essenceBalance: 742` (non-default), so the "vacuous" claim
was false in its consequence-half; strengthening landed anyway. Deviations recorded: one
inadvertent read-only `git diff --stat` (round 1; no refs touched, self-reported); one
same-command-lived probe file (count-consistency argued + verified via suite file count). Their
three judgment calls ruled: §7.4 clause → P13 (yes, same-change per §5); refusal-log asymmetry →
P14 (fix now, not defer); 23 pre-existing prettier reds → NO action (M7.5-territory + scratch;
never `--write` others' files; owner hygiene deferred list).

## 11. Round 2 — two fresh reviewers on the frozen fixed tree (`/tmp/m8-baseline-v3`)

**Coordinator condition-2 re-run post-fix: 2351 passed / 4 skipped (232 files), exit 0** (my run,
12:38 MST — exact match to the worker's final). R2-A (read-only claims/text audit, RFCs FETCHED):
substance of P10–P14 all verified (incl. the risky "sim folds UTF-16 code units" claim — verified
twice, by R2-A and independently by me at fnv1a64.ts:72-79); 8 findings, all attribution/citation
class: **F1 MED ACCEPTED** (RFC 7493 mis-attribution inside the anti-misattribution sentence),
**F2 MED ACCEPTED** (:381 cites :872, the missing-field row, for declared-int; code cites :851),
**F3 MED ACCEPTED** (save-service.ts:174 cites 12-save.md:1306 — past EOF; falsifies the round's
own "no cite beyond EOF" audit claim), F4 MED/LOW ACCEPTED (M8-REPORT:161 "grep toJSON → no hits"
made stale by P12's own comment — 4 hits), F5–F8 LOW ACCEPTED (:1378→:1377, 405→438/1850→1849,
fabricated verbatim quote at save-service.ts:965, logRepairs :1358→:1357). **No blocker/High.**
R2-B (independent break re-runs, B1–B8): **every fixer RED reproduced, zero unexpected GREENS,
zero gate-level misses, tree restored byte-identical (both `diff -r` proofs empty)**; baseline
12 gate tests / 517 save tests confirmed. Its F1 (put-counter honesty is harness-drain-dependent —
byte pins independently sufficient; keep the drain) ACCEPTED as comment pin; F2 recorded (the four
fixed digest literals are the duty-bearers); F3 ACCEPTED as it.each (P15-h).

**Round-2 disposition vehicle = P15 batch** (P15-a…-j, dispatched 13:04): attribution fixes +
re-points + re-measures + it.each + drain-comment + **the honesty rewrite of M8-REPORT §1**
(status remains "complete-sim / unverified-render" but re-grounded on 14 §15.1:858's UNEXECUTABLE
route — surface not mounted, consumer-less service, pending owner guest-amendment, headless —
never the false "no surface per §15.6" reason; plus the recorded M8.1 mechanical duty: app mount +
@M8 spec + 4 `artifacts/browser/M8-*`). Round 2 closes when P15 lands and I verify every edited
line from disk (coordinator-run measurements).

## 12. Standing pattern for the next milestone's reviewers

Positional `:NNNN` cites inside prose/comments are the repo's most rot-prone artifact — in BOTH
rounds the drift landed inside the sentences written to prevent drift. Prefer section-anchored
cites ("§7.4's non-finite row") over `:NNNN` unless the line is code-verified at that moment.

## 13. P15 disposition + ROUND 2 CLOSED (2026-11-05 13:33)

P15-a…j all landed; coordinator re-measured every edited line from disk (attribution sentence,
`:872` gone, `:1303` cite, 4 toJSON mentions all prose, F6 `:1377`/logRepairs `:1357`, the
fabricated quote replaced at all THREE sites — fixer self-caught the third; `it.each` crossings
+8 tests; duty-bearing drain comment; §1 honesty rewrite at M8-REPORT:12-20 grounded verbatim in
14 §15.1:858 with the M8.1 duty and measured absences). One self-correction of mine recorded:
my P15-g dispatch misattributed "diagnostics defect" to 12 — it is AGENTS §4's phrasing; the
worker fixed the doc-quote AND my misattribution.

Final measured state: `tests/save` 29 files / 525 tests; gate 4 files / 12 tests; **coordinator's
own full-suite runs this session: 2321/4 → 2351/4 → 2359 passed, 4 skipped, all exit 0**; typecheck
clean; depcruise 320/1249; scoped prettier clean; 12-save.md 1304 lines, exactly 3 changed lines
(:381, :383, :879) vs HEAD.

**Round 2 verdict (§9): CLOSED.** Produced no blocker and no High; every finding (R2-A F1-F8,
R2-B F1-F3) is fixed or rejected in writing above. Round 1's HIGH (S1-F1) was fixed at P1 and
independently re-proven at B1 (gate cannot pass silently: 3/4 gate files red on fold-drop while
deep-equal stays green). All workers stood down; zero active writers.

**§7.1 snapshot at close:** (1) gate command run verbatim + named artifacts (GATE-RUN incl. §9;
gate suite 12/12) ✓; (2) suite green in-session ✓ (my 2359 run); (3) **PENDING — owner
acceptance** of "complete-sim / unverified-render" via the 14 §15.1:858 route (surface not
mounted; M8.1 duty recorded and open); (4) review rounds closed ✓ (this section); (5) docs match
reality in-M8's change (12 §4.2/§7.4 amended delta-zero; deferred cross-owner drifts listed:
15:1287 validator line, 15:144 count, 14 §15.2 miscites, 14:967 stale, 18's M8 row reconciling);
(6) tree holds nothing unrelated (untracked-by-design save tree + scratch + ledgers; no other
writer). → Push executes on owner's acceptance word, scoped milestone commit, `dev` only.



## 14. Closure

Owner accepted condition 3 (complete-sim / unverified-render, 14 §15.1:858 route) 2026-11-05 15:11 MST.
Pushed under §7.1 as commit 5319976 (62 files, in-scope only; scratch excluded). Next round:
docs/plans/M8.1-HANDOFF.md. All workers stood down; this coordinator holds.
