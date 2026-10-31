# M0 → M1 handoff contract

**Owner:** the M1 session (this file's author). **Consumer:** the M0 working session.
**Created:** 2026-10-31. **Status:** in force until M1's gate passes.

> **What this file is.** M1 is blocked on M0 by a total order (`15-roadmap.md` §6 FIX 7: *"M0 must
> pass its gate before M1 writes a line"*). This file is the **machine-checkable landing contract**
> for the handoff artifact M0 will drop, so that the M1 session can start the instant M0 is done —
> without polling a human and without the M1 session reading a half-written file and acting on it.
>
> **It is an intake checklist, not a gate on M0.** By owner instruction (2026-10-31, quoted in
> §4.0), **M0's "done" is accepted as done and is never pushed back to M0.** Anything M0's handoff
> leaves short is carried as a **follow-up fix task for M0.5, which runs before M1 starts** — not
> as a rejection of M0 and not as a message to the M0 session. The verification in §4 exists to
> protect **M1's own build**, not to grade M0.
>
> **It adds no requirement to M0.** It names an artifact, a location, and a completeness signal.
> Every substantive requirement it references is M0's own, and is cited by ID or section rather
> than restated (`AGENTS.md` §1).

---

## 1. The artifact M0 drops

| Field | Value |
|---|---|
| **Path** | `docs/plans/M0-handoff.md` |
| **Owner** | the M0 working session |
| **Written by** | M0 only. The M1 session **reads** it and never writes it. |

**Why this path and not `docs/handoff.md`.** `docs/handoff.md` already exists and is a
**design-phase** handoff — `REVIEW-FINDINGS.md` §11.1 records that its *"AUTHORITY LAPSED —
historical record"*, and the file's own §6 lists six claims it got wrong. Overwriting it would
destroy a document the review still cites. The M0 handoff is a different artifact: it is the
**implementation-phase** launch state. `docs/plans/` is where `M0-tasks.md` and this file live.

**Why not `.sdd/`.** `.gitignore` excludes `.sdd/`, `.work/` and `.opencode/` as *"agent scratch
(never committed)"*. A handoff that is the record of a milestone gate must survive the session and
be readable in the next one; scratch is not that.

**M1 session write scope inside this contract:** none of `docs/plans/M0-handoff.md`. M1 creates
`docs/plans/M0-to-M1-handoff-contract.md` (this file) and `docs/plans/M0-handoff.ready.sha256`,
and writes nothing else until the signal fires (§4).

---

## 2. The completeness signal — the rule

**Rule M0-H1 (the landing rule).** The handoff is complete **if and only if
`docs/plans/M0-handoff.md` exists and its first non-blank line of content is exactly the marker
line**:

```
HANDOFF-COMPLETE: M0
```

*Exactly* means: **one line**; the string above with **no leading or trailing whitespace**; **no**
Markdown heading prefix (`#`), quote prefix (`>`), or list prefix; **no** CRLF; terminated by a
single `\n`. The marker must be **line 1** — the first line of the file, before any title,
heading, or front matter.

**Rule M0-H2 (the trailer rule).** The **last non-blank line** of the file must be exactly:

```
END-OF-HANDOFF: M0
```

Same exactness rules as M0-H1.

**Both** markers are required. One marker alone is not a signal.

**Why two markers, and not one.** A single leading marker cannot distinguish *"the writer finished"*
from *"the writer started and the process died"* — a handoff written as an opening write followed by
appended sections (which `AGENTS.md` §2 requires for large documents precisely because *"one
oversized write can stall mid-call and produce nothing at all"*) has a valid line 1 **before it has
any content**. The trailing marker is the writer's own assertion that it reached the end. The
M1 session additionally requires the M0 gate evidence to be present (§3) and verifies it against
the actual repository (§4.1) — a marker is a claim, not evidence (`AGENTS.md` §6).

**M0-H3 (the anti-scaffold rule).** The marker lines are written **only** as part of the final
write. M0 must **not** create the file with the markers already in place and then fill content
between them. A file that satisfies M0-H1/M0-H2 with placeholder bodies violates the contract; the
M1 session treats it as not landed (§4.3).

### 2.1 Write order M0 must follow

1. Write the content sections **without** either marker — or with the file absent entirely.
2. Write the **trailer** (`END-OF-HANDOFF: M0`) last, as the final appended line.
3. Insert the **header** marker (`HANDOFF-COMPLETE: M0`) as the new first line, in the same final
   append step, **after** the trailer line exists.

Everything before step 3 leaves the file present-but-not-signalled. That is the intended state: the
M1 session reads it freely (§5) and acts on none of it.

### 2.2 Marker string placement — do not quote this contract inside the handoff

If the handoff body quotes the marker strings (for example, to record the contract), the quotes
**must be inside a fenced code block or indented**, because the reader matches only **line 1** and
the **last non-blank line**. A bare `HANDOFF-COMPLETE: M0` appearing mid-file is harmless; a bare
one on line 1 of a draft, or as the final line of an incomplete draft, is a **false signal** and is
the one failure mode this contract cannot detect from the file alone. M0 must not emit either
marker except per §2.1.

---

## 3. Required content of the handoff

The contract does not invent sections. It requires the handoff to carry M0's own gate evidence
(`15-roadmap.md` §5 M0) plus the state M1 needs to start.

**These are requests, not conditions** (§4.0): a missing row becomes an M0.5 fix task, never a
reason to withhold acceptance of M0 as done. Columns G1–G4 are the gate; L1–L6 and I1–I4 are the
launch state M1 consumes.

**3.1 — Gate evidence, per `15` §5 M0.** Each item must be present with the **command and its real
output**, pasted, not summarised (`AGENTS.md` §6):

| # | Required | Source |
|---|---|---|
| G1 | `pnpm install && pnpm run lint && pnpm run typecheck && pnpm run test`, full output, all exit 0 | `15` §5 M0 exit gate |
| G2 | The **negative test**: a planted `sim → render` import **fails the build** — failing output pasted | `15` §5 M0 exit gate |
| G3 | The browser step: the URL `pnpm run dev` printed, and the captured empty canvas **or** the explicit words *"complete-sim / unverified-render"* per `15` §5 M0 and `AGENTS.md` §6 | `15` §5 M0 |
| G4 | Which M0 tasks T1–T8 are **done**, which are **not started**, and which are **partial** — with the file evidence for each | `docs/plans/M0-tasks.md` |

**3.2 — Launch state M1 consumes.** The handoff must state, for each:

| # | Required | Why M1 needs it |
|---|---|---|
| L1 | The **final commit SHA** M0's gate evidence was produced against, and the working branch | Every M1 claim is relative to a revision |
| L2 | Whether the working tree was **clean** at that SHA, and if not, exactly which paths were dirty | M1 must not build on a half-written tree (`AGENTS.md` §7.1 item 6) |
| L3 | The **frozen artifacts** M1 implements against: the `core/` contract declarations, the `content/registry` interface, and the boundary lint config — as paths | `15` §6 FIX 7: M0 lands them, M1 implements against them |
| L4 | Every **open question or deferral** M0 left, with its owner and where it is recorded | `AGENTS.md` §8 |
| L5 | Any **deviation** from `docs/plans/M0-tasks.md` M0 took, and why | M1's scope assumptions depend on it |
| L6 | Any file M0 wrote **outside** its declared write scope (`15` §5 M0) | §6 overlap analysis |

**3.3 — M1's declared interfaces, confirmed or corrected.** M1 reads the following as fact and must
not have to re-derive them:

| # | Required |
|---|---|
| I1 | The `index.ts` barrel files that exist, as a pasted `find src -name index.ts \| sort`, and the layer tree actually on disk |
| I2 | The `EntityHandle`, `Rng`, `Clock`/`SimClock`, `EventSink`/`EventSource`, `InputFrame`, `RenderSnapshot`, `UiProjection` **declarations** M1 consumes — file path only; M1 reads them at the source of truth |
| I3 | The exact **commands** that exist in `package.json` (`AGENTS.md` §10), with the determinism row's status — if it is still a `TODO (M1)` placeholder, say so plainly; that row is M1's (T1) |
| I4 | Whether `passWithNoTests: true` is still set in `vitest.config.ts` (`M0-tasks.md` T6 requirement 4) |

---

## 4. What the M1 session does when the signal fires

### 4.0 — The trigger is M0's GATE EVIDENCE, not M0's word

> **AMENDED 2026-10-31, after `docs/plans/M0-handoff-NOT-READY.md`.** An earlier version of this
> section made acceptance rest on M0's own report. **That is struck.** The trigger is now `15` §3.1's
> own condition — **M0's gate passes with a named artifact, read back from disk** — which needs no
> override from anyone. See `docs/plans/RESOLUTION-handoff-contract-dispute.md` for the full
> adjudication and `DECISIONS-REGISTER.md` `D-13`.
>
> **Owner instruction, 2026-10-31, verbatim** (delivered to the M1 session; sourced at
> `session_event_search` `seq 187`, a `user/message` event): *"when M0 agent say M0 done it's done,
> no push back to it, but you can create a follow-up fixes for M0.5 before you start on M1, this is
> a rule."*

**What the owner's instruction governs, correctly read.** It is scoped to **the M1 session's
behaviour**, not to M0's obligations: *"**you** can create a follow-up fixes for M0.5 before **you**
start on M1."* The "you" is the lead. It was never an instruction to M0, and it never licensed
skipping M0's gate. Two claims that look contradictory are both true:

| Question | Answer |
|---|---|
| Should **M1** push gaps back to M0, or queue them as M0.5 fix tasks that run before M1? | **Queue them as M0.5.** The owner's instruction, and it stands |
| May **M0** be treated as done before its gate passes, on its own word? | **No.** `AGENTS.md` §6 — *"a worker's report is a self-report, not evidence — including 'completed'"* |

**So both halves hold at once, and this file implements exactly that:**

- **M0 is done when its gate passes with a named artifact** (`15` §3.1; `docs/plans/M0-tasks.md`
  G1–G4). Not before, and not on a report.
- **Gaps found at intake are never pushed back to M0.** They become `M0.5-n` fix tasks (§4.4) that
  run **before M1 starts** — which is the mechanism the owner asked for, and it is unchanged by the
  trigger's amendment.
- **M0.5 is still a fix round against M0's existing acceptance criteria**, adds no scope, and does
  not re-litigate M0's status.

**What this file is, therefore:** an **M0.5 intake checklist**. Its job is to turn M0's handoff into
an accurate, itemised follow-up queue — not to grade M0, and not to accept M0 unverified.

**One rule this does override, stated in one line as `AGENTS.md` requires:** the "two failed
attempts / report blocked" escalation (`AGENTS.md` §8) is **not** applied to M0's status — the
intake never re-litigates whether M0 happened. It applies normally to M1's own work.

**4.1 — Verify, then believe.** The M1 session checks all of the following at the signal, and
records each as **ok**, **gap → M0.5 task**, or **false signal**. A failure never becomes a demand
sent to M0 (§4.0); it becomes a fix task.

1. `docs/plans/M0-handoff.md` exists; line 1 is exactly `HANDOFF-COMPLETE: M0`; the last non-blank
   line is exactly `END-OF-HANDOFF: M0` (§2, M0-H1/M0-H2).
2. **Both markers were present in one atomic observation** — the M1 watcher records the file's
   size, mtime and SHA-256 at the moment the signal was seen, so a body that is still being
   appended is caught (§4.2).
3. **The claimed SHA exists** in the repo: `git cat-file -e <sha>` succeeds, and `git log -1
   --format='%H %s' <sha>` names M0.
4. **The claimed commit is an ancestor of, or equal to, the current checkout** — M1 re-runs the
   gate commands from §3.1 (G1) at that revision and confirms exit 0. A green claim in prose is
   not a green suite (`AGENTS.md` §6, §9).
5. **The working tree is clean** relative to that SHA, or the dirty paths are exactly the ones
   §3.2 L2 named.
6. **No writer is active on M1's paths.** M1 confirms no M0 process is still writing
   `src/core/**`, `src/content/registry/**`, `src/app/**` or `docs/plans/M0-handoff.md`.
7. **G3's browser row is honest.** If it says *"complete-sim / unverified-render"*, M1 records the
   milestone as such and does not claim browser evidence (`AGENTS.md` §6).

**4.2 — Treat a still-growing file as not landed.** The signal is the markers **plus** a body that
has stopped changing. The M1 watcher requires the file's SHA-256 to be **stable across two
consecutive observations** and both markers present in both. A file whose content changed between
observations does not fire, whatever its markers say.

**4.3 — Empty, placeholder or contradictory body.** If the markers are present but §3.1's evidence
is missing, or is a summary rather than pasted output, the M1 session:
- **accepts M0 as done** (§4.0) — the milestone's status is not contested and nothing is sent back;
- records precisely which of G1–G4 / L1–L6 / I1–I4 is absent, quoting the section;
- converts each into a **named M0.5 follow-up fix task** (§4.4);
- **does not begin M1 implementation until the M0.5 tasks that block M1's first write are closed**
  — which in practice means the gate rows G1–G3 and the launch-state rows L1–L3.

**A marker-present, evidence-empty handoff is a *legitimate* outcome of this contract**, not a
false signal: §4.0 makes M0's word sufficient for the milestone, and the missing evidence becomes
M0.5 work. Only §4.5's marker failures are false signals.

**4.4 — M0.5: the follow-up fix queue, and it runs before M1.** Every gap the intake verification
finds becomes a task in a written **M0.5 fix plan** — `docs/plans/M0.5-followups.md`, owned by the
M1 session. Each entry carries, at minimum:

| Field | Content |
|---|---|
| **ID** | `M0.5-n` |
| **What** | the concrete gap or defect, quoting the line or path it was measured against |
| **Evidence** | the command run and its actual output — never a summary (`AGENTS.md` §6) |
| **Fix** | the specific change that closes it: file, expected state, acceptance check |
| **Blocks M1?** | **yes/no** — does M1's first write depend on it? |
| **Rule ref** | the `15` §5 M0 row, `M0-tasks.md` requirement, or rule ID it violates |

**Ordering rule (owner instruction):** M0.5 runs **before M1 starts**. The M1 session does not
interleave M0.5 fixes with M1 implementation, because both would write `src/core/**` and
`src/content/registry/**` and `15` §6 FIX 7 makes those a total order — a single writer at a time.

**Who writes the fixes.** M0.5 is **delegated work**, not the M1 session's keyboard (`AGENTS.md`
§2): a fresh worker, or the M0 session if the owner chooses to re-open it, with an explicit write
scope recorded before it starts. The M1 session may **author the plan** and **verify** the result;
it does not implement M1 and an M0.5 fix in the same session window.

**M0.5 is a fix round, not a milestone.** It adds no scope (`AGENTS.md` §5): every task in it closes
a gap against M0's *existing* acceptance criteria. A task that would add capability is out of
M0.5 and is reported to the owner instead.

**4.5 — The only real false signal.** Two cases, and only these two, mean the signal did not fire
in the sense the contract intends:
1. **Markers present while the body is still changing** — caught structurally by §4.2's
   two-observation stability requirement.
2. **A marker emitted by accident** — e.g. a draft that transcribes `HANDOFF-COMPLETE: M0` as line
   1, or `END-OF-HANDOFF: M0` as its last line, before M0 is done (§2.2). The M1 watcher cannot
   see this from the file; when the M1 session's verification (§4.1) shows the claimed commit does
   not exist or the gate does not reproduce, M1 reports the discrepancy **to the owner** and
   waits — it does not message M0, and it does not open M0.5 against a milestone that is not
   finished.

**4.6 — Escalation is the owner's channel.** The M1 session never edits M0's artifact and never
finishes M0's work. What it sends M0 is **nothing** (§4.0); what it sends the owner is the M0.5
queue and any false-signal report.

---

## 5. Reading before the signal — permitted

Reading `docs/plans/M0-handoff.md` at any time is **permitted and encouraged**: it is the fastest
way for M1 to see progress. Acting on it is not.

**An un-signalled handoff is a draft.** No conclusion may be drawn from it and no M1 code may be
written because of it. In particular, a statement in a draft is **not** a licence to begin
`src/core/**`, `src/content/registry/**` or `src/app/**` work — those prefixes are M0's until the
signal fires, and writing in them early is precisely the overlap `15` §6 FIX 7 names as *"the one
overlap that would defeat the entire architecture-first argument"*.

---

## 6. Overlap guarantee while M0 is still running

Both milestones declare `src/core/**` and `src/content/registry/**`; M1 additionally declares
`src/app/dev/**`, which shares the `src/app/**` prefix with M0's entry work. `15` §6 states the
resolution: the prefixes are **strictly ordered, not arbitrated**.

**Until the signal fires, M1 holds none of these paths and writes nothing in them.** Concretely,
M1's pre-signal write scope is exactly:

| Allowed before the signal | Path |
|---|---|
| This contract | `docs/plans/M0-to-M1-handoff-contract.md` |
| The watcher's own state | `docs/plans/M0-handoff.ready.sha256` |
| Watcher scratch | `.sdd/**` (git-ignored) |

Nothing in `src/**`, `tests/**`, `package.json`, `vitest.config.ts`, `tsconfig*.json`,
`.eslintrc.cjs`, `dependency-cruiser.config.cjs`, `index.html` or `AGENTS.md` — every one of those
is M0's until its gate passes. This table is the binding list; where this contract and M1's own
plan (`docs/plans/M1-headless-deterministic-engine.md` §4) disagree **before the signal**, this
table wins, because it is the narrower scope and the wider one would overlap M0.

**Post-signal, M1 takes its full declared scope** from `15` §5 M1 and M1's plan §4/§5, in that
plan's order: **T1 ∥ T2 → T3 → {T4, T5} → T6 → T8 → T9**, with T7 parallel to T6/T8. The
`src/app/**` partition (`15` §6) holds throughout: M1 writes `src/app/dev/**` only, and `M1 must
not write src/app/App.tsx, src/app/routes/** or src/app/run/**`.

---

## 7. Contract change control

This file is owned by the M1 session. If M0 finds any part of it ambiguous or wrong — most
plausibly the marker exactness rules or the required content list — M0 **reports it and does not
silently deviate**: the M1 session amends this file and tells M0 the new rule before M0 writes the
markers. A handoff that follows a rule this file does not state is not landable, and M1 would have
to reject it — which wastes the round trip the contract exists to avoid.