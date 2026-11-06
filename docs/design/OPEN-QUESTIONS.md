# HORDEN — Open questions

**Status:** live. **Owner of this file:** the coordinator (the file); the **answers** belong to the
owners named per entry.
**Discharges:** `DESIGN-CHARTER.md` §1's *"Planned but not yet written"* block and §3's
*"**`OPEN-QUESTIONS.md` does not exist yet (§1);** until it does, the inline `[DEFAULT — …]` marker
still carries the rule, and the open question is raised to the coordinator rather than filed in a
file that is not there."* Both markers are discharged by this file's existence; the charter's two
"does not exist yet" sentences are corrected in the same change (§ "Charter discharge" at the end).

**Companion document:** `DECISIONS-REGISTER.md`. The distinction between the two files is the whole
point, and it is worth stating plainly:

> **A decision was made.** It exists, it binds until reversed, and it can be reversed. It is
> recorded in **`DECISIONS-REGISTER.md`** as a `D-n`, because the owner needs to review it.
>
> **An open question has *no* decision yet.** Nothing is settled. A `[DEFAULT — see
> OPEN-QUESTIONS Q-n]` is **in force as a placeholder** so that work can continue. It is recorded
> **here** as a `Q-n`, because the owner (or a named document's owner) still has to answer it.

**The `[DEFAULT — …]` marker is therefore evidence that a question is open** — it is what an author
writes when `DESIGN-CHARTER.md` §3's rule applies: *"Anything not yet decided: write it in
`OPEN-QUESTIONS.md` and use the minimal option inline, marked `[DEFAULT — see OPEN-QUESTIONS
Q-n]`."* A default is **not** a decision. When one is ratified or replaced, the answer becomes a
`D-n` in the register and the `Q-n` here is tombstoned as answered (§ "Answering a question").

---

## 1. Purpose and rules

`DESIGN-CHARTER.md` §3 named this file as the destination for anything not yet decided, and
`AGENTS.md` §8 gives the reason it must exist: *"**Workers cannot reach the owner.** A worker that
hits either case stops and returns it as an open question; the coordinator escalates. If the owner
does not answer before the task's next dependency, **the coordinator takes the minimal option and
records it as the owner's call in the report**."* This file is where "records it" lands, so the
minimal option is visible as a **placeholder** rather than mistaken for a settled choice.

**Rules this file states about itself:**

1. **IDs `Q-n` are permanent and never reused, and this file is append-only.** A question that is
   answered is **not** deleted and its number is **not** recycled. It receives a tombstone recording
   who answered it and where the answer now lives (`AGENTS.md` §1's ID discipline). A reader who
   finds `Q-4` cited anywhere must always be able to resolve it to something. An entry is **never
   edited to say something different** — the tombstone is added **without altering the original
   text**, so a reader can always see what was open, when, and why it mattered.
2. **An open question is not a decision.** Nothing here may be cited as authority. It records an
   **absence**.
3. **The `[DEFAULT — …]` is a placeholder, not a preference.** It is what is in force **only**
   because no one has answered yet. Where a default is being followed, the entry says where the
   marker appears, so a reader can find the text that is currently binding.
4. **Every entry names a trigger.** A question with no trigger to force an answer will be answered
   by accident, late, or not at all. The trigger is the event that makes the question blocking.
5. **`UNVERIFIABLE` is recorded as such.** Where a claim could not be checked by reading — a
   measurement, or a document outside the audited scope — this file says so rather than asserting
   (`07-ARCHITECTURE-REVIEW.md` §3a: *"a claim about a measurement that was never taken cannot be
   confirmed by reading."*).
6. **No new `R-*` IDs are proposed here.** Several questions below concern the rulebook's
   vocabulary; all of them cite `01` as the owner and **none** proposes an ID (`AGENTS.md` §1 —
   `01` owns its IDs).

**Each entry carries:** ID · the question, as a question · **who owns the answer** · what is
**blocked** while it is open · the **`[DEFAULT — …]` currently in force and where that marker
appears** · the **date raised** · the **trigger** that forces an answer.

---

## 2. The questions

### Q-1 — RESOLVED 2026-10-31: `inferno_maelstrom` is authored in `04` §9.5.1; M3's exit gate is reachable

| Field | Value |
|---|---|
| **ID** | `Q-1` |
| **Who owns the answer** | **`04`/`11`** jointly for the record; the **owner** if the shape of the fix is contested |
| **What is blocked** | **M3's exit gate.** `04:715` states it directly: *"the MVP is **not authorable as written**: M3's registry load would fail `Must resolve` (`11` §5.5) with no `AbilityDef` to resolve to."* `OWNER-REQUIREMENTS.md` §9.1 records the same: **"M3's exit gate is unreachable"**. |
| **`[DEFAULT — …]` in force** | **None.** This is not a case of a default being used — the design **escalates rather than defaults**. `04:715` says the document *"does not presume the owner's choice"*, and `11:635` says *"this document does not invent the record."* So nothing is in force and the MVP simply does not load. |
| **Where the marker appears** | **Nowhere** — and that absence is the finding. Compare `15`/`08`, which do carry inline defaults for their open items. |
| **Date raised** | 2026-10-30 (G1 per `11:2261`; `04` §9.6) |
| **Trigger** | **The M3 milestone dispatch.** Any worker starting M3 hits the unresolvable `outputAbilityDefId` on the first registry load. |
| **Evidence** | `04:676` `id: "evo_inferno_maelstrom"`; `04:680` `outputAbilityDefId: "inferno_maelstrom"`. Re-measured this session: `grep -rn 'inferno_maelstrom' docs/design/` returns **26 hits**, and every one is a **reference**, never an `AbilityDef` definition — `04:676/680`, `04:1026/1049/1059/1167/1172`, `11:105/426/551/555/576/592/604/608/612/624/635`, `10:307`, plus the escalation text itself (`04:715`, `04:1526`, `11:2261`, `OWNER-REQUIREMENTS.md:225`, `REVIEW-FINDINGS.md:542`). `11:635`: *"**no document defines it as an `AbilityDef` record** — every occurrence is a reference … the single required MVP evolution does not currently load."* |
| **Options already stated (not chosen)** | **(a)** author `inferno_maelstrom` as a real evolution-exclusive `AbilityDef` in `content/abilities/` — **`04` §9.6 marks this preferred**, because `overrides` is only a *delta* over a base def and an absent base leaves `areaDurationS`/`areaTickIntervalS`/`targetStrategy` with no definition site. **(b)** let the evolution output be a synthetic instance built from the ingredient's base def plus `overrides` alone — which then requires §9.3 step 3 to say so and a stated default for every omitted field. |
| **Status** | **CLOSED 2026-10-31.** Option **(a)** was taken: `04` §9.5.1 authors `inferno_maelstrom` as an evolution-exclusive `AbilityDef`, so `recipe.outputAbilityDefId` resolves (`11` §5.5 `Must resolve`) and the one required MVP evolution (init brief §20.1, `R-10.12`) loads. **Verified:** `grep -rnE 'id:\s*"?inferno_maelstrom' docs/` → `04-abilities-upgrades.md:721`. **Not a scope addition** — `10` §3.1 already declares `content/abilities/` holds these records, and §9.5 already named this one as the output; the record existed on paper and had never been written. Every field derives from one of three sources (the ingredient `cinder_bolt`'s inherited value, one of §9.5's five overrides, or a schema default), with the source stated per field. **`11`'s retained evidence is now historical and should be re-read that way** — `11`'s own open-question blockquote still asserts the gap, and that is `11`'s file to correct. **Residual, not a blocker:** three Phase-3 evolutions (`evo_cinderstorm`, `evo_deep_current`, `evo_rootnetwork`) have designs but no records, which `04` §14 defers and `R-10.15` excludes from the MVP counts. **One rulebook gap remains open from this finding:** no `R-*` owns an evolution-*exclusive* output's damage, so `04` authored `baseDamagePerTick` as content and said so; that is `01`'s call, not a value to inline here. |

---

### Q-2 — Can `R-10.13`'s tag vocabulary express three distinct elemental identities, and what is `R-6.5`'s relation to it?

| Field | Value |
|---|---|
| **ID** | `Q-2` |
| **Who owns the answer** | **`01`** — the rulebook owns tag vocabulary and damage-element vocabulary. (`04` owns no rule ID: `04:7` reads *"Rule IDs owned: none"*.) |
| **What is blocked** | **Nothing for the MVP** — `04` proceeds on option (a), which needs no decision. What is blocked is **multi-creature element identity expressed in tags**, and the **root cause** of the crossed-vocabulary problem: `01` nowhere states the relation between `R-6.5`'s six damage elements and `R-10.13`'s eight tags. |
| **`[DEFAULT — …]` in force** | Option **(a) do nothing** — *"express creature identity with the eight **mechanic** tags, and accept that only `Fire` has a tag"*. `04` marks it **Taken**, with the note *"Legal today, no rulebook change, fully reversible."* |
| **Where the marker appears** | `04` §11E.4 **E5**'s options table (`04:1489` region), row **(a)** — *"**Taken.** §10.4.1/§10.4.2, §11B; three distinct identities verified in §11C.3"*. Note this table uses *"Taken"* rather than the charter §3 literal `[DEFAULT — see OPEN-QUESTIONS Q-n]` string; the effect is the same and the charter's literal marker is not present, which is itself a small charter-conformance gap worth `01`'s attention. |
| **Date raised** | 2026-10-30 (G3 per `04` §11E.4) |
| **Trigger** | **Any request for a creature whose build identity is elemental**, or the first time a validator rejects a creature record carrying `element:water`/`element:earth`. `04` §11E.4's *"The measured failure"* records that this already happened once: `element:water` (Aquafin) and `element:earth` (Thornback) were authored in an earlier revision and `11:199` *"would have rejected the records at load."* |
| **Evidence** | **The one-tag fact.** `01:477` (`R-10.13`) defines exactly eight tags, verbatim: `element:fire`, `crit`, `summon`, `sustain`, `mobility`, `area`, `dot`, `multiElement`. `element:` occurs **once** in the whole rulebook (`04:1485`: *"`element:` occurs **once** in the whole rulebook, and it is `element:fire`"*). **The six-element fact.** `01:286` (`R-6.5`) declares six damage elements — Physical, Fire, Water, Lightning, Earth, Shadow. **The gate.** `01:458` (`R-10.6` body): *"it is `characterCompatible` with the current creature (`compatibleTags` intersects the creature's tags or is `["any"]`)"* — so a creature declaring an element tag outside the eight matches **zero** records. **The rulebook gap.** `staleness-01-core.md`'s evidence table: **"`01` states the `R-6.5` ↔ `R-10.13` relation? — CONFIRMED GAP — absent from `01`."** *"Neither rule references the other, and `01` nowhere states that `R-6.5`'s six damage elements are a different, larger set from `R-10.13`'s eight tags. `04:731-737` states the distinction correctly, but it is `04` explaining the rulebook to itself — the mapping is not the rulebook's."* |
| **Options already stated (not chosen)** | **(a)** do nothing — **taken as the default**. **(b)** widen `R-10.13` with one tag per `R-6.5` damage element — *"Makes multi-creature element identity expressible"*, and needs a decision on whether `element:*` mirrors `R-6.5` exactly **including `Physical`** (which `04` §10.1 treats as the untyped default carrying **no** tag). **(c)** split the vocabularies — a per-creature identity namespace distinct from the eight archetype tags; *"Resolves §11A.4's crossed-arrays problem at the root (`R-10.13`'s membership is closed, so this is a rulebook change). Larger change surface: touches `11` §5.1/§5.4/§5.5 validators."* |
| **Status** | **OPEN, non-blocking.** `04`: *"**(a) is already implemented and the MVP loads under it**, so this escalation is **not** a blocker and `04` does not wait on it."* |

---

### Q-3 — Should `01` mint real clause IDs for `R-1.11`'s (a)/(b)/(c)?

| Field | Value |
|---|---|
| **ID** | `Q-3` |
| **Who owns the answer** | **`01`** |
| **What is blocked** | Nothing today — the **repair** has been made consumer-side (`DECISIONS-REGISTER.md` `D-2`). What is blocked is any **machine-resolvable** reference to a run-end condition. |
| **`[DEFAULT — …]` in force** | The default is the **consumer-side prose form** already applied: citing documents name the clause in words — e.g. `` `R-1.11`'s abandonment clause (c) ``. `staleness-01-core.md` §S-2's suggested fix states it: *"cite **`R-1.11(a)` / `R-1.11(c)`** — or better, name the clause in prose ('`R-1.11` clause (a)')."* |
| **Where the marker appears** | In the repaired consumer sites (`05`, `08`, `12`, `07-world-stages`) — the prose form, not the literal `[DEFAULT — see OPEN-QUESTIONS Q-n]` marker. |
| **Date raised** | 2026-10-30, from `D-2` (`staleness-01-core.md` §S-2: *"whether `01` should promote `(a)/(b)/(c)` to real IDs is a rulebook decision for the owner, not a staleness fix."*) |
| **Trigger** | **A test table, validator, or registry keyed by rule ID that must distinguish victory from failure from abandonment.** At that point prose clause-naming is insufficient and the IDs are needed. |
| **Evidence** | `01:44` — **R-1.11 — Classic run end conditions.** A Classic run ends (state `RUN_RESULTS`) when any of: — followed by `(a)` the final boss dies → victory; `(b)` the player dies → failure; `(c)` the player confirms "Exit run" from the pause menu → abandoned. Re-measured this session: `grep -cE '^\*\*R-[0-9]+\.[0-9]+[a-z]' docs/design/01-core-rules.md` → **`0`** — `01` defines **zero** lettered IDs, so there is nothing to tombstone (see `D-2`'s reasoning). |
| **Status** | **OPEN.** Deliberately **escalated rather than decided** in `D-2`. |

---

### Q-4 — Who owns skin selection, and does `12` need a skin field?

| Field | Value |
|---|---|
| **ID** | `Q-4` |
| **Who owns the answer** | **`12`** (the save owner) — or the **owner**, if `12` declines the field |
| **What is blocked** | `11` **Deferred item 30**, and **`11` §5.20's ship decision**: *"if `12` adds none, `11` §5.20 should not ship."* `11:2227` states the position it is holding: *"This document does **not** decide that an appearance selection persists, **does not** add a domain to `12-save.md` §2's closed set (D1–D8 as `12` §2 declares it …), and **does** not define the `ProfileDoc` field that would hold a selection (**Deferred items 28, 30**)."* |
| **`[DEFAULT — …]` in force** | **No persistence** — the appearance selection is not durable. `11:2227` is the statement of the default, and `11` §5.20 ships the **record shape** only. |
| **Where the marker appears** | `11:2227` (the "Deferred items 28, 30" sentence) — the shape-without-lifetime position. |
| **Date raised** | 2026-10-30 |
| **Trigger** | **The M8 dispatch** (persistence and meta), or the first attempt to make a skin selection survive a reload. |
| **Evidence** | `11:2227`, quoted above, re-measured this session. `12` §2 declares its domain set and **no skin field is among them**; `11:2235` heads the section **"Deferred (needs a decision)"**. The related item `11:2276` (**Deferred item 31**) is the same shape from the other side: *"`paletteId` has no machine-readable vocabulary to validate against … `09` §10.3's palette is **prose** — there is no list a validator can read … **Owner: `09`/`11` joint** … **Still open.**"* |
| **Note on `12`'s D8 precedent** | `staleness-subsystems.md` §S-1/§S-2 measured that `12` §2's table carries **eight** domains, D1–D8, D8 (`characters`) added by an owner instruction of 2026-10-30 — so **`12` has already demonstrated the precedent for adding a domain by owner instruction**. That is the path this question asks about; the earlier *"closed seven (D1–D7)"* premise was fixed in flight (`12:58` now reads *"Eight domains"*, and `11`'s echo was corrected). |
| **Status** | **OPEN.** |

---

### Q-5 — Is an equipment/skin record stat-bearing or cosmetic-only?

| Field | Value |
|---|---|
| **ID** | `Q-5` |
| **Who owns the answer** | **The owner** — `11` §5.20 implemented a choice as a literal type and the owner has not confirmed it |
| **What is blocked** | `11`'s skin record's final shape, and therefore whether the `content/skins/` and `content/equipment/` directories carry anything capability-bearing. |
| **`[DEFAULT — …]` in force** | **Cosmetic-only**, implemented as a **literal type** — `11:1748`: *"**A capability-bearing appearance is a load error.** `EquipmentAppearanceDef` has **no stat, ability, status, trigger or modifier field**, and `status`/`notes`/`skinId`/`defaultOwned` are its only non-reference fields. The validator **rejects unknown keys** (§8.1), so a record that tries to carry `statModifiers` or `effects` fails load rather than silently doing nothing."* |
| **Where the marker appears** | `11:1781` (**§5.20 Skin (`skins/`)**) and the §5.19/§5.20 record shapes; the enforcement is `11:1748`'s load-error rule. |
| **Date raised** | 2026-10-30 |
| **Trigger** | **The first content record that needs an appearance to change a stat** — or the owner's review of `11` §5.20. |
| **Evidence** | `11:1748`, quoted above. `OWNER-REQUIREMENTS.md` §9.3 records it as an outstanding owner decision: *"**Skin stats: cosmetic-only, or stat-bearing?** … Blocks `11`'s skin record … **Owner decision requested**."* `11:1667` records the owner's own words as the trigger for the whole §5.20 design — *"a skin system … change their skin or dresses"* — and `11:1680` adjudicates the related equipment question: *"an `EquipmentDef` would be a reskinned `UpgradeDef`, and this document designs none … it is that the *mechanism* the owner is describing **is** the upgrade system, and adding a parallel record would create the duplicate-definition defect `AGENTS.md` §1 forbids."* |
| **Status** | **OPEN — owner decision requested.** |

---

### Q-6 — Is artifact-existence a machine-checkable precondition of done?

| Field | Value |
|---|---|
| **ID** | `Q-6` |
| **Who owns the answer** | **The owner** |
| **What is blocked** | The **exit-gate semantics** for milestones whose evidence is capture-only — `M2–M5` under `14` §15.5's row, and by extension the `AGENTS.md` §7.1.3 push-eligibility test that reads `14` §15.5/§15.6. |
| **`[DEFAULT — …]` in force** | **Not a machine gate.** `14` §15.5's `M2–M5` row: *"**Not a machine gate, and deliberately so.** The artifact must exist and be non-empty, and `15` §11.5's named failure must not have occurred: **PASS** is the owner's recorded verdict."* |
| **Where the marker appears** | `14` §15.5's `M2–M5` row (Gate condition cell) and §15.6 (*"The milestone with no browser evidence, and why that is not a gap"*, now scoped to **M1 only**). |
| **Date raised** | 2026-10-30, from `D-5` |
| **Trigger** | **Any milestone whose evidence is a capture rather than an assertion** — i.e. every M2–M5 gate, starting at M2. |
| **Evidence** | `14` §15.5's M2–M5 row claims *"the artifact must exist and be non-empty"* as a requirement while also stating *"**Not a machine gate, and deliberately so.**"* Those two sentences are in tension: **existence is checkable by a machine** even when the artifact's *content* is not. `15` §11.3.5 forbids the obvious machine gate on the harness — *"A Playwright spec that asserts the harness booted is a fake gate in the exact sense §15.6 warns about — it would pass while the thing being judged was unreadable"* — but a file-existence assertion is a **different** check from a booted-harness assertion and is not what §11.3.5 forbids. This question is whether that narrower check should be a gate. |
| **Why it is escalated, not decided** | It **changes an exit gate**, which is scope/sequencing, not a repair. `D-5`'s split was a documentation repair; deciding that existence is a precondition of done would change what a milestone must satisfy. |
| **Status** | **OPEN.** |

---

### Q-7 — Is the `15` §8 4-worker-cap override ratified, or does the cap hold?

| Field | Value |
|---|---|
| **ID** | `Q-7` |
| **Who owns the answer** | **The owner** |
| **What is blocked** | Nothing mechanically — the behaviour for future sessions is already fixed at **4 in flight, the rest queued**. What is unblocked-by-answer is whether `AGENTS.md` §2's cap is amended or excepted. |
| **`[DEFAULT — …]` in force** | **The cap holds at 4.** `15` §8: *"**The behaviour expected of future sessions is the cap: 4 in flight, the rest queued.**"* |
| **Where the marker appears** | `15-roadmap.md` §8 (*"Concurrency and write scope"*), the paragraph beginning *"**Recorded as an override, for owner ratification:**"*. |
| **Date raised** | 2026-10-30 |
| **Trigger** | **The next dispatch that would benefit from more than four concurrent workers** — i.e. any large parallel wave. |
| **Evidence** | `15` §8, re-measured this session: *"**That was an unauthorized override.** `AGENTS.md` supplies exactly one mechanism for a session below the cap — 'If the harness allows fewer, the harness wins — report the reduction rather than exceeding it' — and none at all for exceeding it … **Recorded as an override, for owner ratification:** the review session that produced `REVIEW-FINDINGS.md` ran **7 concurrent reviewers** against a cap of 4. **This overrode `AGENTS.md` §2.** … the reason does not make it authorized, and the owner should either ratify it or require the cap to hold."* Recorded as `D-8` in the register, which declined to ratify it. |
| **Status** | **OPEN — awaiting the owner.** |

---

### Q-8 — What is the threshold at which a finding stops being "high"?

| Field | Value |
|---|---|
| **ID** | `Q-8` |
| **Who owns the answer** | **`07`** (the coordinator owns that file) — `18` §10 E3 names `07` as *"the natural home"*, with the coordinator as fallback *"if `07` declines it"* |
| **What is blocked** | **`AGENTS.md` §9's closure rule** — *"A review round ends when a round produces no blocker and no high finding"* — and hence `AGENTS.md` §7.1.4's push-eligibility condition 4, which restates it. If "high" is undefined, the closure rule is defined in terms of a severity nobody can assign consistently. |
| **`[DEFAULT — …]` in force** | **Reviewer-assigned, coordinator-verified at adjudication.** `18` §10 E3's interim position: *"severity is assigned by the reviewer and **verified by the coordinator at adjudication**, on the same two-halves basis as the finding itself; a severity the coordinator cannot settle by inspection **does not close the round**, because §5.3's exit condition is defined in terms of it."* |
| **Where the marker appears** | `18-milestone-review.md` §10 **E3** (*"No rule defines the threshold at which a finding stops being 'high'"*). |
| **Date raised** | 2026-10-30 |
| **Trigger** | **The first review round in which a finding's severity is contested** — specifically, the first time a round is claimed closed over a finding one party calls high and another calls medium. |
| **Evidence** | `18` §10 E3, re-measured this session: *"`AGENTS.md` §9's closure rule is *'A review round ends when a round produces no blocker and no high finding.'* `07` §4 requires each lens finding to carry a **severity** — blocker / high / medium / low — and `07` §4's table is the only place that enumeration appears. **Nothing in the rulebook or the design set defines what makes a finding high rather than medium.** … two reviewers can assign the same finding to either side of the line with equal confidence."* `18:405` notes the downstream risk: a milestone could *"independently … produce a milestone with two green half-rounds and one open high finding."* |
| **Explicitly not a rulebook gap** | `18` §10 E3: *"This is a **process** gap, not a rulebook gap: it is not a number, so `AGENTS.md` §1's 'cite the ID' discipline does not apply, and it is **not** a new `R-*` request."* |
| **Status** | **OPEN.** `18:757`: *"**Needs a decision by `07`'s owner** (the natural home) or the coordinator if `07` declines it; the interim position is in E3."* |

---

### Q-9 — RESOLVED 2026-11-05: guest conversion becomes save trigger **T6** in `12` §8.1; the rank lane persists unconverted; the discard is accepted against `12` §9.4

| Field | Value |
|---|---|
| **ID** | `Q-9` |
| **Who owns the answer** | **`12`** (the save owner, for the §8 amendment and `SaveBoundary`) and **`08`** (the UI owner, for the copy) |
| **What is blocked** | The guest mode the owner chose — now scoped precisely by `08` §2.5.5's **H1–H3**: **H1** a `12-save.md` **§8 amendment** suppressing the settle trigger for a guest session; **H2** a **`SaveBoundary`** change (`10-modules.md` §11, `12` §12.1); **H3** the **discard policy** (may Essence, unlocks and statistics be discarded at exit, against `12` §9.4's explicit unacceptable-loss line?). **`08`'s half is DONE** — §2.5.2 carries (b), §2.5.5 states the interface consequences, and `08`'s statements that depend on `12` name each other so both can be corrected in one pass. **What remains is `12`'s: not yet dispatched.** |
| **`[DEFAULT — …]` in force** | **Decision (b) — Play is session-only; a guest run saves nothing.** `[CORRECTED 2026-10-30 — this field previously read "Decision (a)", the superseded default.]` The owner's instruction, verbatim: *"Actually (b): guest saves nothing — design the session-only mode."* `08` §2.5.2 now carries **(b)** as the decision, quotes that instruction, and preserves the superseded (a) text as its audit trail; §2.5.5 states what (b) requires of the UI. **The default in force for `12`'s implementer is therefore (b), not (a).** Superseded text, quoted so the reversal stays auditable: *"**Decision: (a).** Play is the existing local profile, persisted…"* — and its withdrawn helper string `No account needed — progress is saved on this device`, which `08` §2.5.5 now **withdraws as false under (b)**. |
| **Where the marker appears** | `08-ui-ux.md` §2.5.2 — heading now reads *"…resolved — decision **(b)**, revised 2026-10-30"* — and `08` **§2.5.5** plus `## Deferred` item **13**. `[CORRECTED 2026-10-30: this field previously reported the §2.5.2 heading as stale against the owner's answer, and named `08:1170` as a bare line number. **The heading is fixed**; the bare number is replaced by a section citation, per `07` §3a.]` |
| **Date raised** | 2026-10-30 — the owner changed the answer to **(b) guest saves nothing**, which needs the `12` amendment + `SaveBoundary` change + a discard policy, and **has not been dispatched.** |
| **Trigger** | **The next `12` or `08` dispatch**, or the first player-visible claim that guest play saves nothing. |
| **Evidence** | `08:159` heading; `08:161`: *"The owner's phrase **'guest play (no saved)'** implies that guest play saves nothing. **In this MVP that is not what Play does and not what it can do**, and this document states the discrepancy rather than papering over it."* `08:165` cites `12` §12.3 (*"No accounts, no authentication, no session, no profile ids, no user table."*) to establish there is no second identity. **The question the owner must answer first is named at `08:177`:** *"**may a guest session's unlocks and Essence be discarded at exit**, and is that acceptable to a player who just beat the Guardian? `12` §9.4 draws an explicit acceptable-versus-unacceptable-loss line, and 'the whole run's progress' sits on the unacceptable side of it."* |
| **Status** | **CLOSED 2026-11-05** — owner decision **O-2** (coordinator-clarified, owner-ratified). The owner's words, verbatim: *"guest data are only keep when it converts to an account after it ends the session"* and *"the rank can be keep, the rank board"*. **"Account" is the one local profile (`12` §3.2's `"local"` key)** — no real accounts, no server, no sign-in: `12` §12.3 and init brief §20 stand untouched. The answer now lives in **`12-save.md` §8.1** (trigger table: **T6** added; T1 carries the guest suppression), **§8.1.2** (guest settle writes the D8 rank lane only — §8.1.1's T5-alone case — and T6 folds the account half in at the results step, idempotent via §11/R-15.4), and **§9.4** (fourth acceptable-loss bullet — the discard the owner accepted against the loss line). `08` §2.5.2's (b) stands in essence; its interface conformance and the closing of its §2.5.5 **H1–H3** are `08`'s one-pass edit, pointed at by `12`'s hand-off **H-12.d**; the `SaveBoundary` method's name/signature remain `10` §11's to declare (`12` §12.1's ownership rule). Per this file's §3, the answer must also become a `D-n` in `DECISIONS-REGISTER.md` — that mapping is the coordinator's edit, not this tombstone's, and no `D-n` is invented here. **The `[DEFAULT — …]` recorded above is no longer in force.** **Residual, not blockers:** `12` **E-12.7** (two `12` §5.4 repair rules collide with guest-unconverted D8 entries — an owner-level repair call) and `12` **E-12.8** (`05` still cites the old four/five-trigger counts; `05`'s own clauses make the trigger list `12`'s, so it is stale, not conflicting). Prior status, kept verbatim per this file's rule 1: *"**OPEN — owner's answer (b) received and `08`'s half landed; `12`'s half (H1–H3) not yet dispatched.**"* |

---

### Q-10 — Who owns the i18n layer, and what is dispatched?

| Field | Value |
|---|---|
| **ID** | `Q-10` |
| **Who owns the answer** | **Unassigned.** The owner chose *"Design the i18n layer as a new capability"* and no document owns it. |
| **What is blocked** | A day-1 requirement with **no owner and no dispatch**. Every user-facing string in `08` (screens, HUD, level-up UI, settings) and `09` (audio cues, presentation text) is authored as literal English today. **Not yet dispatched.** |
| **`[DEFAULT — …]` in force** | **Literal English strings, no string-table indirection.** The nearest thing to a stated position is `19-client-security.md` §Deferred item 4: *"**Localisation or a string-table mechanism**, if any entry can be supplied outside the build"* — a **security** consideration, not an i18n design. `07-world-stages.md` §Deferred item 9 defers the display-string half: *"The display strings … are placeholders for a naming pass. Deferred to a content/localisation decision."* |
| **Where the marker appears** | `07-world-stages.md` §Deferred item 9 (*"Deferred to a content/localisation decision"*) and `19-client-security.md` §Deferred item 4 (the security item). **There is no `[DEFAULT — see OPEN-QUESTIONS Q-n]` marker anywhere**, because no author has been asked to write an inline default for i18n. |
| **Date raised** | 2026-10-30 — owner's choice: *"Design the i18n layer as a new capability."* |
| **Trigger** | **The next `08` or `09` dispatch**, or the first attempt to add a second locale — at which point every literal string is a migration cost. |
| **Evidence** | Re-measured this session: `grep -rni 'i18n\|繁體\|localis\|localiz' docs/design/*.md` returns **no i18n design** — the hits are `07:735` (region-name display strings deferred), `09:635` (clip renaming, *"a localised name"* as a source-clip concern), `14:535/674` and `15:239/627` (**"localises"** in the sense of *hash-diff view localises a corrupted tick* — an unrelated use of the word), `18:329` (the same), and `19:635` (the security item). **No document designs an i18n layer, names a string-table format, or assigns an owner.** The string inventory is large: `08` is 1173 lines of user-facing surface design. |
| **Note on scope** | Per `AGENTS.md` §5 the owner's word makes this **in scope**, and the owner explicitly asked for it — so it is **not** scope creep. It is an **un-owned, un-dispatched** requirement, which is why it is a `Q-n` rather than a `D-n`: no decision exists about *how*. |
| **Status** | **OPEN — owner's answer received, owner unassigned, not yet dispatched.** |

---

### Q-11 — `17` E8/E9/E10/E11: shutdown semantics, hosting, registry, and domain/TLS

| Field | Value |
|---|---|
| **ID** | `Q-11` |
| **Who owns the answer** | **The owner** — for **E9, E10, E11 they are live-system questions** and `AGENTS.md` §7 reserves them. **E8 has a split owner:** the owner (product) *"with `01`'s owner for the run-duration bound"*. |
| **What is blocked** | The **server phase** — `17-backend-and-services.md` is *"POST-MVP backend topology. **NOT BUILT, not scheduled, not authorised**"* (charter §1). Nothing in the MVP is blocked. |
| **`[DEFAULT — …]` in force** | **For E8, the default is explicitly a defect, not a default:** `17` §13.4 — *"an abrupt `SIGTERM` with rooms live is a defect, not a default"*, and §4.4 — *"a room dies with its host, and the players are told."* **For E9–E11 there is no default** — the sections state the deciding factors and select none. |
| **Where the marker appears** | `17-backend-and-services.md` §13.11's escalation table, rows **E8**–**E11** (`17:1306`–`1309`). |
| **Date raised** | 2026-10-30 |
| **Trigger** | **The server phase's first dispatch**, or **any deployment action** — E9–E11 are the questions that must be answered *before* anything lands on a live system. |
| **Evidence** | Re-measured this session, `17` §13.11: **E8** — *"**What happens to a room when its container is told to stop?** §13.4 item 4 states the options and the deciding factor and **selects none** … Until it is answered, the default behaviour is an abrupt `SIGTERM` with rooms live."* Four options are stated and none selected. **E9** — *"**What is the target hosting environment, and does the client get hosted statically?** … **is a live-system question** … **Owner** — live system, `AGENTS.md` §7."* **E10** — *"**Where do the container images live, and does any test run inside a container?** A registry is a shared system with its own credentials and retention … **Owner** — live system."* **E11** — *"**Is a domain name, and TLS, in scope for the first deploy?** … **both are live-system artifacts** — they exist on infrastructure the owner does not own."* `17:82` records the set: *"owner's explicit approval; §13.11's E9–E11 are that question, and they are open."* |
| **Escalation basis** | `AGENTS.md` §7, quoted in every row: *"Anything landing on a live system needs the coordinator to get the owner's explicit approval first — installs, cron, config changes, a first production run, deploying."* |
| **Status** | **OPEN — owner-gated (E9–E11 are live-system; E8 is product + `01`).** |

---

### Q-12 — `14` M7's PNG count vs `15` §11.5: which document is right, and when does the reload scenario run?

| Field | Value |
|---|---|
| **ID** | `Q-12` |
| **Who owns the answer** | **`15`** — the contradiction is now `15`-side only; `14` has been corrected |
| **What is blocked** | The **M7 and M8 gate text**, and the `AGENTS.md` §7.1.1 condition that a gate's evidence be *"produced by the exact command in the milestone table"*. While two documents state different counts, a worker cannot satisfy both. |
| **`[DEFAULT — …]` in force** | **Six scenarios / six PNGs at M7** — `14`'s corrected figure, re-derived from §8's row count. `14:940`: *"Both figures are now **6**, re-derived from §8's row count rather than from the prose."* |
| **Where the marker appears** | `14-testing.md` §15.5's M7 row, and its correction note at `14:940`. The **stale half** is at `15-roadmap.md` §11.5: `15:1005` (*"five §8 scenarios, five PNGs, a trace"*) and `15:1624` (M7 row: *"the five §8 scenarios, five PNGs, a trace"* and *"`14` §15.5's five `artifacts/browser/M7-<scenario>.png`"*). |
| **Date raised** | 2026-10-30 — `staleness-subsystems.md` §S-5 raised it against `14`; the fix landed in `14` and the hand-off to `15` was recorded in `14` §Deferred item 15. |
| **Trigger** | **The M7 dispatch.** A worker implementing the M7 gate literally *"cannot satisfy both halves"* (`staleness-subsystems.md` §S-5). |
| **Evidence** | **`14` side, corrected:** `14:933` — `artifacts/browser/M7-<scenario>.png` per scenario (**6 named PNGs, one per §8 row**) … **PASS** iff every §8 scenario's assertions hold **and** all six PNGs exist. `14:940` records the correction and names the owner of the other half: *"`15` §11.5's M7 row quotes the other half of this cell and still says 'five' — that is a **hand-off to `15`'s owner**, recorded in §Deferred item 15, because `15` owns its own text and this document does not edit it (`AGENTS.md` §1)."* **`15` side, still stale:** re-measured this session, `15:1005` and `15:1624` both still read **"five"**. **And the contradiction the question names:** the M7 instruction cell in `14` enumerates five scenarios — correctly excluding the sixth, `reload and verify persistence`, which the **M8** row owns — so *"the count of 5 is right and the justification 'one per §8 row' is wrong"* was the original finding, **now resolved in `14` to 6**. **What remains genuinely open is the second half:** whether the reload scenario runs at **M7** or **M8**, which the two documents still answer differently. |
| **Status** | **OPEN — partially resolved.** `14` is internally consistent; `15` §11.5 is not yet re-aimed. |

---

### Q-13 — `AGENTS.md` §4 bans transcendentals for gameplay; `R-16.6` permits exactly four

| Field | Value |
|---|---|
| **ID** | `Q-13` |
| **Who owns the answer** | **`01`** — plus an `AGENTS.md` §4 amendment. `staleness-01-core.md` §S-3 gives *"`01` + `AGENTS.md`"*. |
| **What is blocked** | Nothing mechanically — the sim cannot be built until M0/M1 regardless — but **the determinism rule cannot be enforced as written**, because two binding documents say different things. |
| **`[DEFAULT — …]` in force** | **`R-16.6` governs** — the four transcendentals are permitted. `OWNER-REQUIREMENTS.md` §9.6 records the recommendation: *"`R-16.6` governs, reword §4"*, with status **OPEN**. |
| **Where the marker appears** | `02-simulation.md` §"Deferred (needs a decision)" **item 0** — *"**A rulebook rule for the `Array.sort` ban, and the `01`/`AGENTS.md` transcendental-wording conflict.** §7.6 states the ban for sim code, but no `R-*` rule owns it and `01` R-16.6's allowlist reads against `AGENTS.md` §4's unqualified ban. `[ESCALATED — needs `01`/`AGENTS.md` owner]` sim follows §7.6 as written; the wording itself is not `02`'s to change."* |
| **Date raised** | Before 2026-10-30 (already open when the audits ran) |
| **Trigger** | **The M1 determinism-lint dispatch** — the first time a lint rule or test must decide which transcendentals are legal in sim code. |
| **Evidence** | **§4's text:** `AGENTS.md` §4 — *"…and no reliance on transcendentals or `Array.sort` for gameplay-affecting results."* **`R-16.6`'s text:** `01:788-789` — *"**R-16.6 — Float policy.** Only IEEE-754 basic operations (`+ - * / sqrt`) and the **specified transcendentals** are used in sim; … The permitted transcendental set is exactly: `sin`, `cos`, `atan2`, `sqrt`. Nothing else."* **The already-filed escalation:** `02:884-889` — *"`AGENTS.md` §4 bans transcendentals 'for gameplay-affecting results' with no allowlist, while R-16.6 permits exactly four and blesses them in R-14.7's aim derivation — a gameplay-affecting result. The two statements cannot both be read literally."* `staleness-01-core.md` §S-3 **verifies this is not a new finding**: *"it is a pre-existing, correctly-recorded open escalation … Reporting it again as a fresh defect would be a false finding."* **The staleness residue:** *"`AGENTS.md` §4 has since been amended — the file gained **§7.1** … so the document has demonstrably had a revision pass since the escalation was filed, and the escalation is still open. That is a disposition gap, not a text defect."* |
| **Status** | **OPEN — already escalated in `02`.** |

---

### Q-14 — `Array.sort` is banned by `AGENTS.md` §4 but has no `R-*` ID

| Field | Value |
|---|---|
| **ID** | `Q-14` |
| **Who owns the answer** | **`01`** — the rulebook; `OWNER-REQUIREMENTS.md` §9.7 names *"`01` §16 … New rule appended"* |
| **What is blocked** | The **determinism lint's rule set**: a ban with no rule ID cannot be cited by a validator, so it is enforceable only by review. `AGENTS.md` §3: *"**A rule with no check is a rule that will be dropped silently.**"* |
| **`[DEFAULT — …]` in force** | **The ban is binding on sim code pending a rulebook rule of its own** — stated at `02` §Deferred item 0: *"§7.6 states the ban for sim code, but no `R-*` rule owns it … `[ESCALATED — needs `01`/`AGENTS.md` owner]` sim follows §7.6 as written."* |
| **Where the marker appears** | `02-simulation.md` §"Deferred (needs a decision)" **item 0** (the same entry as `Q-13` — the two defects share one item). |
| **Date raised** | 2026-10-30 |
| **Trigger** | **The M1 determinism-lint dispatch**, or the first sim system that would naturally use `Array.sort`. |
| **Evidence** | **Measured:** `R-16.6` does not mention `Array.sort` anywhere; `grep -n 'sort' docs/design/01-core-rules.md` finds no `Array.sort`, the only sort reference being `R-16.4`'s *"spatial-hash candidate lists are sorted by index before use"*. **This is a GAP, not a CONFLICT — and the staleness audit corrected an earlier framing to say so.** `staleness-01-core.md` §S-3: *"**`AGENTS.md` §4 and `R-16.6` do *not* conflict about `Array.sort`.** §4 bans `Array.sort`; `R-16.6` says nothing about it. There is no contradiction — there is a **gap**: the ban has no rulebook rule behind it."* |
| **Why it is a separate question from `Q-13`** | They are two different defects in **one sentence of `AGENTS.md` §4**. `Q-13` is a **conflict** (two documents, opposite claims about transcendentals). `Q-14` is a **gap** (one document bans a thing the rulebook never mentions). `02:884-889` escalates the conflict and states the gap separately, and `staleness-01-core.md` §S-3 keeps them apart deliberately: *"Both halves of the dispatch's hypothesis need correcting, and I am recording the correction rather than the hypothesis."* Conflating them would produce a fix that addresses neither. |
| **Status** | **OPEN.** |

---

### Q-15 — `staleness-subsystems.md`'s `UNVERIFIABLE` list, and the claims this file declines to relay as fact

| Field | Value |
|---|---|
| **ID** | `Q-15` |
| **Who owns the answer** | **The coordinator**, for each item; **the owner** where an item is a scope or live-system matter |
| **What is blocked** | Nothing directly — these are **unverified claims**, not blockers. They are recorded so they are not silently treated as verified. |
| **`[DEFAULT — …]` in force** | **None.** These are stated as `UNVERIFIABLE` rather than defaulted, per `07` §3a: *"**`UNVERIFIABLE` is a legitimate verdict** and must be used honestly — a claim about a measurement that was never taken cannot be confirmed by reading."* |
| **Where the marker appears** | `staleness-subsystems.md` §"UNVERIFIABLE, stated honestly" and the second pass's §Verdict `UNVERIFIABLE` note; `staleness-01-core.md` §UNVERIFIABLE. |
| **Date raised** | 2026-10-30 |
| **Trigger** | **Any dispatch that would rely on one of these claims** — at which point the claim must be measured rather than assumed. |
| **The items, extracted** | From `staleness-subsystems.md` §"UNVERIFIABLE, stated honestly": **(i)** `14` §15.2's *"Observed here: Playwright **1.64.1**; browser build `chromium-headless-shell 1248`"*, `browser.version()` = `156.0.8078.4`, and the SwiftShader renderer string — *"A **measurement**, not a statement about the design set … A `.pw-browsers/` directory exists, which is consistent, but I did not launch a browser and do not claim the numbers."* **(ii)** `14` §15.7's *"the exact commands in §15.2's Command columns … have **not** been run"* — *"`AGENTS.md` §10 confirms no runnable script exists … which is **consistent** — but 'not run' is not independently falsifiable here."* **(iii)** `13`'s frame-budget figures — *"**Arithmetic verified** (sums checked above); the numbers themselves are **targets**, and `13` says so."* **(iv)** `init brief §18/§20/§20.1/§21/§22/§23` references — *"The brief was **not opened** (outside scope) … both **UNVERIFIED**."* **(v)** `05`'s and `04`'s in-scope status generally — *"Both grew … and appear in S-8/S-11/S-44 only as **targets**. Neither was audited as a document — another worker owns them."* From the second pass's §Verdict: **(vi)** *"`11:1643`'s citations into `15`/`REVIEW-FINDINGS.md`/`16` — outside the nine"*; **(vii)** *"`07`'s findings, if any, are against its **18:41:53** text and the concurrent repair worker had not yet written when this pass read it, so anything found there may be moot"*; **(viii)** *"the underlying 51 sites were **not** independently re-counted across all seven documents, because four of those documents are outside the nine."* From `staleness-01-core.md` §UNVERIFIABLE: two claims deliberately not made — the `05:1187` quote's **fidelity** to `12` (*"Whether `05`'s paraphrase is *permissible* is a correctness question, not a staleness one"*), and whether `R-10.6`'s per-creature row was *"a typo or a rulebook gap"* — **the second of which has since been decided as `D-4`**, on the inspection the audit declined to make. |
| **The `07` item, specifically** | This is the one `UNVERIFIABLE` that is load-bearing for a **live document**: `staleness-subsystems.md` §"Post-pass live status" states *"**`07` is UNVERIFIABLE by this pass** and belongs to whoever audits the repair worker's output."* `07` is the file that defines the review method every other review runs under. **No audit has covered `07` itself.** |
| **Status** | **OPEN — recorded as unverified. None is a blocker.** |

---

### Q-16 — The inline `[DEFAULT — OPEN-QUESTIONS]` markers outnumber this file's entries

| Field | Value |
|---|---|
| **ID** | `Q-16` |
| **Who owns the answer** | **The coordinator** — this is a bookkeeping question about this file, not a design question. |
| **What is blocked** | **This file's completeness claim.** `Q-1`–`Q-15` were seeded from the owner's list and the two staleness reports. They are **not** the full set of open questions, and this entry exists so that no reader assumes they are. |
| **`[DEFAULT — …]` in force** | The **77 inline markers themselves** — each is the placeholder carrying its question today. They are the de-facto open-question list, distributed across ten documents; 9 cite a `Q-n` and 68 do not. |
| **Where the marker appears** | **Re-measured 2026-10-31, per bracketed marker rather than per matching line, because a line can carry more than one and a line-grep overcounts:** **77 markers across 10 design documents** — `02-simulation.md` (9), `05-progression-meta.md` (1), `06-enemies-bosses.md` (1), `07-world-stages.md` (12), `08-ui-ux.md` (1), `09-presentation.md` (10), `13-performance.md` (7), `14-testing.md` (15), `15-roadmap.md` (7), `16-object-specs.md` (5). **Of those 77, only 9 carry a `Q-n`; 68 are bare.** `02` alone has §Deferred items 0–8+; `08:7` declares *"Where it must fix a value the rulebook leaves open (default key bindings, UI scale bounds, minimum viewport), that value is marked `[DEFAULT — see OPEN-QUESTIONS]` and recorded in the trailing `## Deferred` section."* `[CORRECTED 2026-10-31: the first measurement reported "83 occurrences across 10 documents" from a line-grep. The re-measurement above counts bracketed markers and is the figure to use; the *finding* is unchanged, and the `9`/`68` split is new.]` |
| **Date raised** | 2026-10-30, discovered while resolving a cite in `Q-10`. |
| **Trigger** | **The next authoring pass on any of the ten documents**, or the M0 dispatch — whichever comes first. Each marker is a question the document is currently answering by placeholder. |
| **Two observations worth the owner's attention** | **(i) The charter's marker convention is only partly followed, and the split is informative.** `DESIGN-CHARTER.md` §3 specifies *`[DEFAULT — see OPEN-QUESTIONS Q-n]`* — with a **`Q-n`**. Measured: **9 markers carry a `Q-n` and 68 do not.** So the convention **is** satisfiable and is already in use — the earlier claim that it *"cannot be satisfied as written"* was too strong and is withdrawn. The accurate statement is that **most markers predate this file**, so they could not cite an ID that did not exist yet: the 9 that carry one are the ones written or revisited after `OPEN-QUESTIONS.md` was created. That is a **backlog, not a broken convention** — and it changes the disposition from "the charter is wrong" to "68 markers need wiring." The bare form is also not equivalent to the cited form: a reader who finds `[DEFAULT — OPEN-QUESTIONS]` learns a question exists but cannot find its entry, which is the whole point of the marker. **This file's completeness claim is therefore qualified, not false.** **(ii) `02` §Deferred item 0 is the marker for both `Q-13` and `Q-14`** — one item carries two distinct defects (a *conflict* and a *gap*), which is why `staleness-01-core.md` §S-3 insists they be kept apart. It also uses a third form, *`[ESCALATED — needs <owner>]`*, which is a fourth spelling the charter does not define. |
| **What closing this looks like** | Either (a) the 68 bare markers gain their `Q-n` reference and this file gains matching entries for any that are not already `Q-1`–`Q-16`, or (b) the charter's convention is amended to match the practice actually in use (`[DEFAULT — OPEN-QUESTIONS]` with no ID, the trailing `## Deferred` section being the record). **(b) would be a charter edit and is the owner's call** — it trades away the ability to cite an open question by ID, which is the property `AGENTS.md` §1's ID discipline exists to provide. **(a) is the coordinator's recommendation** and is mostly mechanical: 9 are already wired, and the remaining 68 resolve to a small number of distinct questions, since several documents raise the same one. |
| **Status** | **OPEN — and it qualifies every completeness claim in this file.** `Q-1`–`Q-16` are the questions **the owner raised and the audits verified**; they are the priority set, not the whole set. The 68 bare markers are the remainder, and each is a question some document is currently answering by placeholder. |

---

### Q-17 — Does a shipped build carry any dev surface, and does the team want a separate `dev` entry point?

| Field | Value |
|---|---|
| **ID** | `Q-17` |
| **Who owns the answer** | **The owner** — `15` Deferred 8(b) states a panel in a *shipped* build is *"a product decision, not mine"*; the build-config side (8(c)) is M0's, which owns `15` §9's build config. |
| **What is blocked** | **Nothing in this ladder, and specifically nothing at M1.** `15` §3.2's **FIX 8** settles that M1's write scope and exit gate are **identical under all three mechanisms**, so M1 is *"not gated on Deferred 8"*. What is blocked is the **first build that ships to a non-developer**: until the owner rules, a released artifact's dev surface is a placeholder, not a settled choice. |
| **`[DEFAULT — …]` in force** | **The `[DEFAULT — see OPEN-QUESTIONS Q-17]` recorded in `15` §3.2's gating row.** The mechanism is a **build-time flag for the heavy instrumentation, plus a narrow read-only overlay behind a URL parameter**, with **no separate `dev` entry point** — `vite.config.ts` declares one Vite input and `package.json`'s `dev` script is plain `vite` (measured this session). |
| **Where the marker appears** | `15-roadmap.md` §3.2, the **Gating mechanism** row — re-wired this session from the bare `[DEFAULT — OPEN-QUESTIONS]` to `[DEFAULT — see OPEN-QUESTIONS Q-17]` (`DESIGN-CHARTER.md` §3's cited form). Its former bare wording is also in `15` Deferred item 8(b)/(c) (`15:1818-1822`). |
| **Date raised** | 2026-10-30, in `15` Deferred item 8, narrowed to (b)/(c) by FIX 8. |
| **Trigger** | **The first build that ships to a non-developer** — per `09` §14 item 8's precedent that `15` §3.2 cites. `15` §3.2 is explicit: a decision is needed *"at M0's pinning step at the earliest, and never before M1 starts."* |
| **Evidence** | `15:1818-1822` (the two open choices, verbatim); `15:1820` — *"a visible dev panel in a shipped build is still a product decision, not mine"*; `15:1831-1835` — *(b) and (c) only … change no M1 deliverable … deferred to the first milestone that ships a build to a non-developer."* Re-measured this session: `vite.config.ts` has a single `defineConfig` with no `build.rollupOptions.input`, and `package.json`'s `"dev": "vite"` — i.e. **one entry, no second `dev` input**. |
| **Note on the split — `D-11` decides (c), this file holds (b)** | `DECISIONS-REGISTER.md` **`D-11`** records the **build-config** answer for M0's config: **(c) no separate `dev` entry point**, which the shipped config already embodies. **(b)** is *not* decided — it is a product call the coordinator cannot make — and so it stays a **question** here, per this file's rule 2 (*"an open question is not a decision"*). Describing (b) as settled would be the exact conflation this file exists to prevent. |
| **Status** | **OPEN — owner decision requested.** (c) is answered *for M0's config* by `D-11`; (b) is open. |

---

### Q-18 — `15` §5 M1 writes `src/ui/debug/**` and `src/app/dev/**`, but neither subtree exists in `10` §3.1, the authoritative path source

| Field | Value |
|---|---|
| **ID** | `Q-18` |
| **Who owns the answer** | **`10-modules.md`'s owner** — `10` §3.1 is the directory tree every milestone's `Write scope` is derived from (`15` §4.1: *"All ten scopes are re-derived below, and the derivation is the table, not the claim."*). `15` owns its own scope wording; the two must be reconciled by whichever document the project rules as canonical for paths, which is `10`. |
| **What is blocked** | **M1's write scope is not verifiable against the module map**, and M1 is a serialization point: it holds `src/ui/debug/**` and `src/app/dev/**` (`15` §5 M1, §6). A worker dispatched to build the dev overlay cannot perform this plan's own mandated check — *"a worker must verify each one against `10` §3.1 before creating it. An invented path prefix is a defect: it makes a real overlap invisible"* (`15` §6) — because the prefix is absent from `10` §3.1. **The work itself is not blocked:** `15` §3.2 designs the dev mode and FIX 8 makes M1's gate mechanism-independent. What is blocked is the *verification*, which is the check that exists to catch an invented path. |
| **The measured gap** | `grep -n "ui/debug\|app/dev" docs/design/10-modules.md` → **no matches** (exit 1). `10` §3.1's `ui/` subtree lists `start/`, `hub/`, `hud/`, `overlays/`, `components/`, `store/`, `sim-bridge/`, `theme/` — **no `debug/`**. Its `app/` subtree lists `main.tsx`, `App.tsx`, `routes/`, `run/` — **no `dev/`**. By contrast `15` §5 M1 names both, and `15` §3.2's milestone table row assigns the overlay to *"**`ui` (L5)**, the fixture loader … **`app/dev` (L6)**"* with a `*[revised]*` note. |
| **`[DEFAULT — …]` in force** | **The paths as `15` names them**, because `15` is authoritative for sequencing and M1's scope, and because the alternative — dropping them — would remove a deliverable `15` §3.2 designs in detail and whose absence `15` §5 M1's exit gate would then fail (`"the dev overlay works and is absent from the production build"`). **This is the smallest reversible option** (`AGENTS.md` §8): M1 creates the two subtrees as ordinary children of existing L5 `ui/` and L6 `app/` paths, which changes no layer and no boundary rule. |
| **Where the marker appears** | No `[DEFAULT — OPEN-QUESTIONS]` marker is in force for this question; it is raised by the M1 session's pre-dispatch path check, not inherited from a marker. The affected sites are `15` §5 M1's `Write scope`, `15` §3.2's Layer row, `15` §6's `src/app` partition table, and `docs/plans/M1-tasks.md` T9. |
| **Date raised** | 2026-10-31, by the M1 session, while drafting `docs/plans/M1-tasks.md` and checking each declared path against `10` §3.1 as `15` §6 requires. |
| **Trigger** | **Before M1's Task 9 (the dev overlay) is dispatched.** Tasks 1–8 do not touch either path, so this does not block M1's start. |
| **Evidence** | `10:90-285` (§3.1's tree, read in full this session); `grep -n "debug\|dev/" docs/design/10-modules.md` → no matches; `15:538-539` (M1's `Write scope`); `15:238` (the dev mode's Layer row); `15:1173` (§6's `src/app` partition assigning `src/app/dev/**` to M1); `15:50` (§4.1's re-derivation table, which **FIXED** three invented paths at M2/M3/M5 and **AMENDED** M1 for `services/clock` — but did not check M1's `ui/debug` or `app/dev`, so this is a fourth instance of the class §4.1 was written to close). |
| **Note on the class of defect** | `15` §4.1 states the failure precisely: *"The earlier verifier checked that the **cited sections existed** and demanded a `Write scope` field — then never validated that field against the module map it claimed to derive from. That is how an invented path survives a review: each half is checked alone, and the relation between them is not."* M1's two paths are checked against `15` (they exist there) and were never checked against `10` (they do not exist there). The relation is what was missed. |
| **Status** | **OPEN — `10`'s owner decision requested.** M1 proceeds on the default above and records the divergence in `docs/plans/M1-tasks.md` T9, so the choice is visible rather than silent (`AGENTS.md` §8). |

---

### Q-19 — `10` §11 declares `ContentReader` at L0, but its parameter types are L1 records; `10` §3.2 and `02` §2.1 name a different seam, `ContentRegistry`

| Field | Value |
|---|---|
| **ID** | `Q-19` |
| **Who owns the answer** | **`10-modules.md`'s owner** — the conflict is `10` §11 against `10` §3.2, inside one document, and `10` §11 supplies the rule that settles it (§11 "Hard rules for these types", rule 1). `02` §2.1 is the owner of `createSim`'s signature and already names the answer, so `02` needs no change. |
| **What is blocked** | **M1 Task 3 (`createSim(deps)`), which must name the exact type of `deps.content`.** Not blocked before then: M0 Task 5's module compiles, is unused by M0's own code, and is a strict subset of either eventual shape. |
| **The measured gap** | `10:1429` declares `export interface ContentReader { ability(id: AbilityDefId): Readonly<AbilityDef>; enemy(...); upgrade(...); region(...); readonly version: string }` and `10:289` lists it as an **L0 `core/contracts`** export. Its four methods take `Readonly<AbilityDef>` / `EnemyDef` / `UpgradeDef` / `RegionDef` — **L1 `content` record types**. Measured in the committed tree: `grep -rn "AbilityDefId\|AbilityDef\b" src/core/` → the `*Id` **brands** exist (`src/core/ids/index.ts:15`) but the **record types do not exist at all**. Meanwhile `10:243` declares `content/registry` at **L1** exporting `ContentRegistry`, `buildContentRegistry`, `CONTENT_VERSION`, and `02:67` — the owner of `createSim` — states `content: ContentRegistry;   // frozen content, versioned (R-16.8)`, naming `ContentRegistry` four times (`02:67`, `02:98`, `02:720`, `02:746`). |
| **`[DEFAULT — …]` in force** | **`ContentRegistry` is the seam.** `createSim(deps).content: ContentRegistry`, exactly as `02` §2.1 states; `ContentReader` is retired from `core/contracts` with a tombstone, or hoisted to L1 as a narrow read-only view over `ContentRegistry` by the milestone that first has record types. **This is the smallest reversible option** (`AGENTS.md` §8) and it is also what `10` §11's own rule 1 requires — rule 1: *"If an interface here needs a concrete type that lives in a higher layer, the design is wrong — hoist the *type* down to `core` or split the interface."* `ContentReader` as written is that case, and `ContentRegistry` is the split. **`CONTENT_VERSION` is not authored at M0** (no content set exists; a constant would be fake functionality, `AGENTS.md` §5) — the registry carries `version` per instance. |
| **Where the marker appears** | No `[DEFAULT — OPEN-QUESTIONS]` marker is in force for this question; it is raised by M0 Task 5's implementer report (concern 1) and independently adjudicated by the M1 session. The affected sites are `10` §11 (`ContentReader`'s declaration and its sketch on the `World` seam, `10:1374`), `10` §3.2's `content/registry` export column (`CONTENT_VERSION`), and `10` §11's rule-1 application to itself. |
| **Date raised** | 2026-10-31, by M0 Task 5's implementer, in its `DONE_WITH_CONCERNS` report; adjudicated the same day by the M1 session against the design set (`docs/plans/ADJUDICATION-contentreader-vs-contentregistry.md`). |
| **Trigger** | **Before M1 Task 3 is dispatched.** M0 proceeds unchanged: no rework is asked of Task 5, whose generic keyed lookup is a strict subset of both eventual shapes. |
| **Evidence** | `10:289` (the `core/contracts` export row listing `ContentReader`), `10:1429-1435` (the interface body), `10:1374` and `10:1473` (`content: ContentReader` on the `World`/`createSim` seam), `10:243` (the `content/registry` row), `10:1451` (*"A test fakes `ContentReader`…"*), `10:1530` (the `R-16.6` row naming `content/registry` as its module); `02:67`, `02:98`, `02:720`, `02:746` (`content: ContentRegistry`, four sites); `grep -rn "AbilityDefId" src/core/` (brands present, records absent). |
| **Note on the class of defect** | This is `10` contradicting itself rather than contradicting another document, so `AGENTS.md` §1's owner-wins rule resolves it in one pass through `10`. **The tell is the same class `15` §4.1 records:** each half was checked alone and the relation between them was not — `ContentReader` is checked as a *contract* (it is declared, it is listed) and `ContentRegistry` as a *module* (it is in the tree, `02` names it), and nobody asked whether they are the same seam. `10` §11 rule 1 is exactly the check that would have caught it. |
| **Status** | **OPEN — `10`'s owner decision requested.** M1 proceeds on the default above; `D-13` is reserved for the answer if taken before M1 Task 3. M0 Task 5's concern is **upheld**, and its implementation is **accepted unchanged**. |

---

## 3. Answering a question

When a question is answered, **the entry is not deleted and its `Q-n` is not reused.** It receives a
tombstone, and the answer becomes a `D-n` in `DECISIONS-REGISTER.md`:

> **`Q-n` — [ANSWERED YYYY-MM-DD by <who>]** *Answered by `D-m` in `DECISIONS-REGISTER.md`.* The
> original text above is unaltered; the `[DEFAULT — …]` recorded in it is **no longer in force**.

This mirrors `AGENTS.md` §1's ID discipline and `DECISIONS-REGISTER.md` §3.1: a reader who finds
`Q-4` cited in an old document must always be able to resolve it to something.

**Tombstones carried: two — Q-1 (closed 2026-10-31) and Q-9 (closed 2026-11-05); the other
seventeen are open.** *(Revision note, 2026-11-05: this line read "**No tombstones yet** — all
nineteen questions are open." — stale from the moment Q-1 was closed, and corrected here when Q-9
was tombstoned; the count is measured, not estimated. No other entry's text was touched.)*

---

## 4. Cross-references

| Reference | Relation |
|---|---|
| `DECISIONS-REGISTER.md` | The companion file. `D-2` → `Q-3`; `D-5` → `Q-6`; `D-8` → `Q-7`. |
| `DESIGN-CHARTER.md` §1, §3 | The markers this file discharges; §3 is the rule that names this file as the destination for anything undecided, with the inline `[DEFAULT — see OPEN-QUESTIONS Q-n]` convention. |
| `AGENTS.md` §1 | ID permanence; no new `R-*` IDs (`Q-2`, `Q-3`, `Q-13`, `Q-14`). |
| `AGENTS.md` §5 | The scope ceiling — the reason `Q-10` is a question about *how*, not *whether*. |
| `AGENTS.md` §7 | Live-system escalation — the basis for `Q-11`. |
| `AGENTS.md` §8 | *"Workers cannot reach the owner … the coordinator takes the minimal option and records it as the owner's call."* This file is where that record lands. |
| `AGENTS.md` §9 | The closure rule whose dependence on an undefined "high" is `Q-8`. |
| `07-ARCHITECTURE-REVIEW.md` §3a | The `UNVERIFIABLE` verdict discipline cited in `Q-15`. |
| `staleness-01-core.md`, `staleness-subsystems.md` | The audit inputs. `staleness-01-core.md` §S-2→`Q-3`, §S-3→`Q-13`/`Q-14`; `staleness-subsystems.md` §S-5's residue→`Q-12`; the `UNVERIFIABLE` lists→`Q-15`. Read-only records; **not** authorities. |
| `OWNER-REQUIREMENTS.md` §9 | Where several of these questions were first recorded. Retained for owner-request traceability; this file is the canonical open-question list. |

---

## 5. Charter discharge

`DESIGN-CHARTER.md` stated this file did not exist. Both markers are now stale and were corrected
in the same change, quoting the old text:

- **Charter §1's planned block** — old text listed this file among documents *"kept here,
  explicitly marked as not-yet-written"*. New text records that `OPEN-QUESTIONS.md` and
  `DECISIONS-REGISTER.md` **now exist** and that `00-overview.md` and `RISKS.md` remain
  outstanding.
- **Charter §3's inline-default sentence** — old text: *"**`OPEN-QUESTIONS.md` does not exist
  yet (§1);** until it does, the inline `[DEFAULT — …]` marker still carries the rule, and the open
  question is raised to the coordinator rather than filed in a file that is not there."* New text:
  the file exists and is the destination.

**Nothing else in the charter was changed** — two sentences, one section reference each.

---

**This file is a list of absences.** New questions append below `Q-15` with the next unused `Q-n`.
Existing entries are never rewritten; an answer gets a tombstone and a `D-n` in the register.