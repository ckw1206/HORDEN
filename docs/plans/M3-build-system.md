# M3 — Build system — implementation plan

**Derives from:** `15-roadmap.md` §5 M3 (Goal / Read / Deliverables / Exit gate / Non-goals /
Blocks), §3.1.
**Status:** not started. **Owner doc(s):** `04-abilities-upgrades.md` (abilities, upgrades,
evolutions), `11-content-schemas.md` (§2–§8, the record schemas and the loader/validator),
`01-core-rules.md` R-9/R-10 (values, cited by ID only).

> **How to read this plan.** `15` §5 M3 says *what* the milestone is and *when* it lands. This
> document says **how**: the work breakdown, the order, the interfaces it freezes, its tests, and
> the traps. **Where this plan would otherwise repeat `15`, it cites `15` by section instead.**
> Every rule number is cited as an `R-*` ID and is never restated here (`AGENTS.md` §1).

## 1. What this milestone is (citing `15`)

M3 turns the combat core into a **build system**: an ability is a data record plus a behaviour
registry entry, a level-up offer is drawn from a seeded stream, applying the offer mutates the run,
and the whole run replays to the same hash (`15` §5 M3). It is the milestone where
"content-as-data" stops being a claim and becomes loadable (`charter` §2.4; `15` §2.3). It remains
**headless and deterministic** — the only rendered surface is the feel-check harness it extends,
not creates (`15` §11.3.1).

## 2. Milestone visibility

| Website accessible after this milestone? | Playable? | Dev-mode affordance added |
|---|---|---|
| **Yes — the feel-check harness** (`15` §3.1's M2–M5 row). The harness is **dev-gated**, so a visitor is not shown it; `15` §3.1 is explicit that the harness "is a lab, not a game". M0's shell still opens and still shows the empty canvas to an ordinary visitor. | **No — a lab, not a game** (`15` §3.1, M2–M5 row). No menu, no HUD, no results screen, no win condition. | M3 **extends** M1's dev overlay and M2's harness — it does not create either: the harness gains the **real level-up offer** from the real pool (`15` §11.3.1, §11.3.4), and the overlay gains the offer-set view the `(runSeed, drawsSoFar)` gate pastes. The gating mechanism is unchanged from M1's `[DEFAULT — OPEN-QUESTIONS]` default (`15` §3.2). |

**The honest sentence, in `15` §3.1's own terms:** M3 changes nothing for a stakeholder — the site
still shows an empty canvas to them — and gives a designer the first honest answer to *"is this
choice understandable?"*.

## 3. Exit gate — exactly how it is checked

`15` §5 M3's gate states no command and no pass condition in its first sentence; the *[revised]*
paragraph supplies both. The gate is therefore two halves, and **both are headless**:

```
<pm> run test -- build          # the command `15` §5 M3 names; see the §10 note below
```

| Half | Pass condition | Where it comes from |
|---|---|---|
| **Offer reproducibility** | The same `(runSeed, drawsSoFar)` pair drawn twice returns a **deep-equal offer set** and an **identical `streamAfter`**. | `15` §5 M3 (*[revised]*) |
| **Schema-invalid record** | A fixture record with one bad field fails load, and the error message contains the **file path**, the **field name** *and* the **`R-*` ID**; the test **fails** if any of the three is missing. | `15` §5 M3; `AGENTS.md` §4's load-validation posture |
| **Determinism re-run** | Same seed, same tape, identical `stateHash` across two runs (`R-16.5`). | `15` §5 M3; `15` §11.4 |

**Playwright does NOT apply to M3.** `14` §15.5's **M2–M5** row is **capture-only and
owner-accepted**, carries **no Playwright command**, and says so deliberately: *"the thing being
judged is not machine-assertable (`15` §11.6); a spec asserting only that it booted would be a fake
gate"*. **Shipping a Playwright assertion here would be a fake gate** and is forbidden by `15`
§11.3.5's hand-off and by `AGENTS.md` §5. M1 is the only milestone with no browser surface at all
(`14` §15.6).

**The §11.5 playtest row is a separate, non-machine gate.** `pnpm feel --lab choice` produces
`artifacts/playtest/M3-choice.png` **and** `artifacts/playtest/M3-choice.json`; it is
**owner-accepted, not machine-verified** (`15` §11.5). Per `15` §11.5 rule 2, a failed row **blocks
the milestone** and does not "carry a note"; per `15` §11.7 point 3 it cannot make the headless gate
pass. See §8 below.

### 3.1 ⚠️ This gate is currently UNREACHABLE — defect `Q-1`, a blocker

**`15` §5 M3's gate cannot be satisfied as written, and the blocker is not M3's code.** The MVP's
single required evolution names an output ability that **no document defines**:

- **The reference:** `docs/design/04-abilities-upgrades.md:680` — `outputAbilityDefId: "inferno_maelstrom"` (inside the `evo_inferno_maelstrom` recipe at `04-abilities-upgrades.md:676`).
- **The missing definition:** there is **no** `AbilityDef` record whose `id` is `inferno_maelstrom` anywhere in `docs/`. Re-measured this session: `grep -rn 'inferno_maelstrom' docs/` returns **26 hits, every one a reference** — `04:676/680`, `04:1026/1049/1059/1167/1172`, `11:105/426/551/555/576/592/604/608/612/624/635`, `10-modules.md:308`, plus the escalation text itself.
- **The consequence, in the owner doc's own words:** `04-abilities-upgrades.md:715` — *"the MVP is **not authorable as written**: M3's registry load would fail `Must resolve` (`11` §5.5) with no `AbilityDef` to resolve to."*

**It blocks M3, not M5.** Verified by grep, not by recall: the reference is `04`'s evolution recipe
and the resolution rule is `11` §5.5's `Must resolve`; `06` and `07` contain no occurrence. This
matches `OWNER-REQUIREMENTS.md` §9.1, which records it as ***"M3's exit gate is unreachable"***, and
`OPEN-QUESTIONS.md` **`Q-1`**, whose `Trigger` field reads *"the M3 milestone dispatch. Any worker
starting M3 hits the unresolvable `outputAbilityDefId` on the first registry load."*

**`Q-1` is OPEN, and it is not M3's to decide.** Per `AGENTS.md` §8 and `Q-1`'s own text, both
documents *"escalate rather than default"* — there is **no `[DEFAULT]` in force**. `Q-1`'s two stated
options are (a) author `inferno_maelstrom` as a real evolution-exclusive `AbilityDef` in
`content/abilities/` (**`04` §9.6 marks this preferred**, because `overrides` is only a delta over a
base def, so an absent base leaves `areaDurationS`/`areaTickIntervalS`/`targetStrategy` with no
definition site) or (b) declare the output a synthetic instance built from the ingredient's base def
plus `overrides` alone, which then requires a stated default for every omitted field.

**M3's first task is therefore a stop, not a start.** See task **T1** in §4 and the ordering
argument in §5. **This plan does not choose between (a) and (b)**, because `AGENTS.md` §1 gives the
call to `04`/`11` and §8 says a worker who finds the design incomplete returns the question.

## 4. Work breakdown — ordered tasks

Every row is independently dispatchable by a **fresh** worker with no extra context, per `AGENTS.md`
§2 and `15` §7. **Write scope is a real path prefix**; the scopes below are `15` §5 M3's scope
re-derived against `10-modules.md` §3.1, and `15` §4.1's note that `sim/build/**` and
`sim/choices/**` were **invented** paths that do not exist in `10` is already folded in.

| # | Task | Module(s) / write scope | Depends on | Acceptance check | Est. |
|---|---|---|---|---|---|
| **T1** | **Resolve `Q-1` before any code.** Either (a) author the `inferno_maelstrom` `AbilityDef`, or (b) amend `04` §9.3 step 3 to define the synthetic-output case and every default it needs. | `docs/design/04-abilities-upgrades.md`, `docs/design/11-content-schemas.md` — **documents only**; or, under (a), `src/content/abilities/**` **once M3 has started** | `Q-1`'s owner (`04`/`11` jointly, or the owner if the fix shape is contested) | The chosen option is recorded in `OPEN-QUESTIONS.md` `Q-1` (status changes from **OPEN**), and `grep -rn 'inferno_maelstrom' docs/design/` shows a **definition site**, not only references | S |
| **T2** | **Freeze the offer-generator signature** — settle `G3`: `05`'s `generateChoices` vs `04`'s `generateOffers`, and how `streamAfter` is returned to the caller. | the signature is agreed in `04` §9 / `05` §7 **before** the file is written; the file itself is `src/sim/upgrades/offer-generator.ts` | T1 | One declared signature, and `streamAfter` is a **return value**, not a mutated parameter — otherwise `15` §5 M3's reproducibility assertion is unimplementable | S |
| **T3** | **Content keys.** Append M3's behaviour/effect key unions to the shared key tables. | `src/content/keys/**` | T2 | Keys **appended, never restructured** (`AGENTS.md` §1; `15` §6 serializes `content/keys` as M2 → M3 → M4) | S |
| **T4** | **Ability records as data.** The MVP ability set authored as `AbilityDef` records; no code branch per ability. | `src/content/abilities/**` | T2 | Registry loads; `MVP_STANDARD_ABILITY_COUNT` (`R-10.15`, cited not restated) bounds the set as a scope **ceiling**; **no `switch` on a content kind outside its registry** (`AGENTS.md` §3) | M |
| **T5** | **Ability behaviour registry + runtime instance.** Behaviour factories keyed by a content key; the per-run `AbilityInstance` with slot assignment and cooldown anchors. | `src/sim/abilities/**` (`behaviors/` + `registry.ts`, `instance-factory.ts`, `cooldowns.ts`, `fire-order.ts`, `emission.ts`) | T3, T4 | Behaviour selection is a **registry lookup**, not a `switch`; `R-5.5`'s slot/def-id firing order has a test that **names `R-5.5`** | M |
| **T6** | **Upgrade records + the offer generator.** Eligibility predicates, the rarity walk, the draw function. | `src/content/upgrades/**`; `src/sim/upgrades/**` (`offer-generator.ts`, `eligibility.ts`, `rarity.ts`, `slot-manager.ts`, `level-cap.ts`) | T2, T3 | The offer draw is a **pure function of `(runSeed, drawsSoFar)`**; drawing twice returns deep-equal offers and an identical `streamAfter` | L |
| **T7** | **Upgrade application.** Category-wise application, slot accounting, level caps, the effect-handler registry. | `src/sim/upgrades/**` (`apply.ts`, `effect-handlers.ts`) | T6 | Every applied upgrade moves the state hash; a handler is reached by **registry key**, never a kind `switch` | M |
| **T8** | **The choice wrapper.** The level-up path's trigger + fallback ladder around the offer generator. | `src/sim/progression/**` — **the level-up/choice path only** (`choice-gen.ts`, `level-up.ts`) | T7 | `15` §5 M3 narrows this prefix deliberately: `run-result.ts` and `essence-ledger.ts` in the same directory belong to **M5/M8** and are **out of scope here** | S |
| **T9** | **Evolution resolution.** Recipe arming + application, per the `Q-1` resolution. | `src/sim/upgrades/evolution-resolver.ts`; `src/content/evolutions/**` | T7, T1 | The **single** MVP evolution example resolves end-to-end, or fails load naming file, field and `R-10.12` | M |
| **T10** | **Content loader + validator + registry assembly.** Load, validate against `11` §2–§8's schemas, assemble the registry, fold the content version into the hash seed. | `src/content/registry/**`; the validators for M3's record types under `src/content/schemas/**` *(see the note below)* | T4, T6, T9 | An invalid fixture fails load with **file, field and `R-*` ID** (`AGENTS.md` §4); `R-16.8`'s version fold is present, so a content change invalidates old hashes deliberately | M |
| **T11** | **Extend the harness with the real offer.** The M2 harness renders a real level-up offer from the real pool. | `src/render/harness/**` (**M2's scope**, extended — `15` §11.3.1: *"extended, not re-owned, by M3, M4 and M5"*) | T6, T8 | The offer on screen is drawn from the **real** `content/` pool through the registry; **no tuning value appears only in the harness** (`15` §11.3.2 point 3 — that would be a second definition site) | S |
| **T12** | **Dev overlay: the offer view.** Show the `(runSeed, drawsSoFar)` triple and the drawn offer set. | `src/ui/debug/**` (**M1's scope**, extended) | T6 | The view reads the **L5 view-model**, never sim internals (`15` §3.2's hard constraint; `AGENTS.md` §3) | S |
| **T13** | **Capture the §11.5 playtest row.** Run `pnpm feel --lab choice` and record the verdict. | `artifacts/playtest/**` (build output — `14` Deferred item 14 / `15` Deferred item 10) | T11, T12 | `M3-choice.png` **and** `M3-choice.json` exist and are non-empty; the JSON's offer set **cross-checks** the T6 gate's pasted set | S |

**Est.** is relative size only (S/M/L) — this plan does not invent a time unit, and `15` §3 is
explicit that a milestone is *"a mergeable, testable state of the repo, not a time box"*.

> **A scope note this plan must flag rather than resolve.** T10 needs M3's validators to live
> somewhere under `content/schemas/`, but `15` §5 M3's write scope does **not** name
> `src/content/schemas/**` — it names `src/content/registry/**`. `10` §3.1's tree gives
> `content/schemas/` to L1 with a flat *"validator per record type"* directory and no per-milestone
> subtree. **The design is silent on which milestone owns the ability/upgrade/evolution validators**,
> and `15` §10.1's escalations E1/E2 cover only `content/elites` and save schemas, not this.
> **The dispatch must narrow this explicitly** — either `content/schemas/**` is added to M3's scope,
> or M3's validators live inside `content/registry/**`. This is a **gap, reported, not invented**.

## 5. Order and dependencies (why this order)

```
Q-1 resolution (T1) ──► G3 signature (T2) ──► keys (T3) ──► records (T4) ──► abilities (T5)
                                        └──► upgrades (T6) ──► apply (T7) ──┬──► choice (T8)
                                                                           └──► evolution (T9)
                                                              loader/registry (T10) ◄──┘
                                                                      │
                                                        harness offer (T11) ──► overlay (T12) ──► capture (T13)
```

Three ordering claims, each with its reason:

1. **T1 precedes everything, and it is not a formality.** The MVP evolution cannot load until `Q-1`
   is answered (`04:715`, `Q-1`), and `15` §5 M3's gate is a registry load. Starting T4 first means
   authoring records against an output id that resolves to nothing. **`15` §3: no milestone starts
   until its predecessor's gate has been run and evidenced** — and M3 cannot evidence its own gate
   while `Q-1` is open.
2. **T2 precedes T6, and T6 precedes everything that consumes a draw.** `G3` is a *blocker* in
   `15` §5 M3's own defect list: without an agreed signature there is **no way for the caller to
   write `streamAfter` back**, so the reproducibility guarantee *"is unimplementable until the
   signature is agreed"*. T2 is therefore a gate on T6, not a parallel nicety.
3. **T11–T13 come last and depend on T6/T8, not on each other's internals.** The harness is M2's
   artifact *extended*, and `15` §11.3.1 requires each extension to be *that milestone's own
   evidence* under §11.3's three-part test.

**What M3 blocks.** `15` §5 M3: **M4 and M7.** M4 needs M3's `content/registry` — `15` §6
serializes **M3 ∥ M4 as NOT SAFE**, because both write `src/content/registry/**` and
`src/content/keys/**` and both claim the `EliteDef` schema. M7 needs the build system to present a
level-up overlay.

**Concurrency.** Per `AGENTS.md` §2 the cap is **4 workers in flight**, counting every delegation
mechanism. `15` §6's table makes M3 ∥ M4 and M2 ∥ M3 **not safe pairs**, so M3 runs serialized
against both. Within M3, T3/T4 ∥ T6 is the widest safe fan-out (different prefixes); T11–T12 are
disjoint from T4–T10 by layer.

## 6. Interfaces this milestone freezes or consumes

**Freezes (new).**

- The **offer-generator signature** (T2) — the `G3` resolution. This is the milestone's one genuinely
  new public contract, and `15` §5 M3 makes it *"the G3 signature question must be settled for this
  to be expressible at all"*.
- The **ability behaviour registry** and the **effect-handler registry** — `10` §8's registry tables
  own their shape; M3 owns `content/keys`' additions to them.

**Consumes (does not own).**

- `R-9.*` (XP, level-up, threshold loop) and `R-10.*` (upgrades, rarity, eligibility, slots, caps,
  evolutions) — cited by ID, **never restated** (`AGENTS.md` §1).
- `R-16.1`'s five named streams, `R-16.5`'s state hash, `R-16.6`'s float policy (the XP curve's
  precomputed integer table), `R-16.8`'s content-version fold — all **M1's**, consumed here.
- `R-5.5`'s firing order and `R-5.10`'s emission — **M2's**, consumed by T5.
- `11` §2–§8's record schemas — **`11` owns**; M3 conforms and validates. `15` §5 M3's defect **G1**
  (the evolution record contradicts `04` §9.5 on six fields and drops `requiredPassives`) is
  resolved by the standing rule *"`04` owns, `11` conforms"* — **fix the consumer, never both**
  (`AGENTS.md` §1).
- `02` §9.1's `RenderSnapshot` — **M1's**; T11 reads it and never writes it.

**Multiplayer seam.** `10` §16 owns the seam; M3 must not break it. Concretely: T4's records add
**no player-indexed lane** (S1), T5's instances keep owner references as `EntityHandle` (**S5**, a
`cheap-now` seam — `10` §16.2: *"keep owner references as `EntityHandle` in existing components"*),
and T6's draws keep the **one-consumer-class** stream discipline (S4). Per `10` §16.4, a change that
would make S1–S8 false must say so in the same change; **M3 intends none**. Do **not** add a player
dimension to the snapshot or projection to make the harness easier (S6).

## 7. Tests this milestone adds (mapped to `14` §2's taxonomy)

| Kind (`14` §2) | What M3 adds | Home |
|---|---|---|
| **1 — Unit** | Offer-draw determinism; eligibility predicates; slot accounting; level caps; rarity weights. **Each test names the `R-*` it asserts** — `15` §5 M2's operational rule, applied here: a test that cites no rule ID is not a rule test. | `tests/unit/build/**` |
| **2 — Property-based** | Invariants across an input space: an offer set is always within the slot cap; a draw never returns a duplicate within one offer; an ineligible upgrade never appears. | `tests/unit/build/property/**` |
| **3 — Integration** | The real `ContentRegistry` loaded from `content/`, driving **XP → level-up → apply → hash change** (`14` §2's row 3 names exactly this flow). | `tests/integration/**` |
| **4 — Determinism / replay** | Same seed, same tape, identical `stateHash` across two runs, and a mutated draw producing a **different** hash (the non-vacuity check M1 established). | `tests/determinism/**` |
| **7 — Architecture** | No `switch` on a content kind outside its registry; no upward import from `sim/abilities` or `sim/upgrades`. **M0's lint is the mechanism; M3 must keep it passing.** | `tests/architecture/**` (M0's) |

**Kinds M3 must NOT add.** Kind **5 (Browser e2e / Playwright)** — see §3's fake-gate finding. Kind
**6 (perf)** — M3 adds no rendering cost; `13` §7 is measured at M6.

## 8. The feel criterion (what the player should feel, how it is checked)

**The owner's acceptance criterion for this milestone is not "it replays"; it is whether the choice
reads.** `15` §11.3.4 fixes the question M3 *can* answer and the one it cannot, and this plan adopts
that division rather than inventing one.

**What a human should feel at M3.** Standing at the real level-up offer: *"I understand what each of
these three does, and they are three genuinely different futures."* The failure is not "the numbers
are wrong" — it is *"I have to open a design doc to know what this card does"*, or *"options two and
three are the same choice in different words."*

**How it is checked — the `15` §11.5 M3 row, quoted by its own criterion:**

| Field | Value |
|---|---|
| Command | `pnpm dev` then `pnpm feel --lab choice` |
| Must be observed | **Choice comprehension**, against brief §1.3 pillar 3: the offered upgrade's *effect* is understandable **without reading the docs**, and the three options are meaningfully different from each other. |
| The specific **failure** | The observer must open a design doc to know what an option does, **or** two of the three options are the same choice in different words. |
| Artifacts | `artifacts/playtest/M3-choice.png` + `artifacts/playtest/M3-choice.json` (the `(runSeed, drawsSoFar)` triple and the drawn offer set) |
| Acceptance | **Owner-accepted**; the offer set is mechanical and **cross-checks M3's exit gate** |

**What this cannot tell us, stated so nobody over-reads it** (`15` §11.3.4): M3 *cannot* answer
whether a build is fun to play toward. That question needs M4's fight and M5's run, and it is gated
there. **The residual risk is real and named** — a card can read clearly in the lab and still be
unfun to play toward (`15` §11.6's residual-risk note).

**This is the thinnest part of the design and this plan says so.** `15` §11.5 writes the M3 row as
one failable observation; it does not define a *measure* of "meaningfully different". `15` §11.8
**P1** raises exactly this class of gap for M4/M5 (no defined density or liveness measure) and
resolves it by leaving both as playtest judgements. **M3's row inherits that resolution and no rule
ID is proposed here** (`AGENTS.md` §1).

## 9. Scalability property that must not break

**The module is `sim/upgrades` + `sim/abilities` + `content/`; the property is that the offer path
stays O(pool) per level-up and O(1) per ability instance per tick.**

- **Content scaling is the whole point and it is already the mechanism.** Adding the 9th ability is
  **a new file plus a registry entry** — never an edit to an existing system (`charter` §2.4;
  `15` §2.3). **The check that keeps this true:** the registry is the **only** place a content kind
  is dispatched, and `AGENTS.md` §3's no-`switch` rule is lint-enforced. If T5 or T7 needs a
  `switch` outside a registry, the boundary is wrong — **fix the boundary, not the call sites**.
- **The caps are not M3's to raise.** `R-10.15`'s counts bound the MVP set as a **scope ceiling**;
  slot and level caps are `R-10.8`/`R-10.9`. `AGENTS.md` §4: if a cap genuinely breaks the game,
  that is a **rulebook change** with the rule's ID cited and a measured reason — never a silent
  raise in code.
- **The hot path allocates nothing.** The offer path runs on level-up, not per tick; the ability
  instance path **is** per tick, so it obeys `13` §6.1 and draws from M1's `PoolRegistry` (`13`
  §5.2's reset-on-acquire). A per-tick allocation here would be caught by `14` §2's kind-6
  hot-path-allocations metric.
- **The multiplayer seam is a scalability axis too.** `10` §16.2 S5 is `cheap-now` precisely because
  owner references stay `EntityHandle`; a design that made ability ownership a per-player array
  would convert a cheap seam into an expensive one (S6).

**Where this bites hardest later:** M4's spawn director and M6's renderer, not M3. But M3 chooses
the *shape* the later milestones extend, so a `content/keys` restructuring here would break M2 and
M4 (`15` §6 serializes M2 → M3 → M4 on that prefix).

## 10. Traps and known risks

**The three blockers `15` §5 M3 names — close them, do not rediscover them:**

| ID | The trap, in `15`'s words | Disposition |
|---|---|---|
| **G3** | `05` calls `generateChoices`, `04` defines `generateOffers`; **the caller has no way to write `streamAfter` back**, so the reproducibility guarantee is unimplementable until the signature is agreed. | **Hard blocker on T6.** Settle at T2. |
| **G1** | `11` §5.5's evolution record **contradicts `04` §9.5 on six fields** and drops `requiredPassives`, so `flame_core` is not required by the landed schema. | **`04` owns, `11` conforms** (`AGENTS.md` §1: fix the consumer). |
| **G2** | **No `EliteDef` schema exists**, so the second elite cannot be authored. | **Close here or at M4, whichever lands first** (`15` §5 M3). M4's scope claims it too — do not let both workers write it (`15` §6: M3 ∥ M4 are serialized). |

**Trap: the `content/keys` shared prefix.** M2, M3 and M4 all append to `src/content/keys/**`, and
`15` §6 serializes them **M2 → M3 → M4**. A worker who *restructures* the key union rather than
**appending** to it breaks M2's and M4's landed work silently. `AGENTS.md` §1: keys are appended,
never restructured.

**Trap: `content/registry` is a shared artifact with one owner.** `15` §6 makes M3 ∥ M4 **not safe**
because both write `src/content/registry/**`. Per `AGENTS.md` §1, when two documents disagree about
a shared artifact **the owner wins and the consumer conforms** — and per `15` §2.1's rule the
scopes are partitioned rather than arbitrated.

**Trap: the dev overlay is the most tempting place in the codebase to break the architecture**
(`15` §3.2's hard constraint). T12 reads the **L5 view-model**, never sim internals; it **never
feeds state back into the sim**; **every affordance is manufactured input or observation, never a
gameplay shortcut**; and an unfinished affordance ships **visibly disabled and labelled** or does
not ship (`AGENTS.md` §5). If the overlay imports sim internals it becomes the exact upward import
LAY-1 was, and the architecture test would be enforcing a rule the dev mode ignores.

**Trap: the harness is not a second renderer, not a gameplay input path, not a place to put a
number, and not a gate** — `15` §11.3.2's four failure modes, stated there so a reviewer can check
each in the diff. In particular, T11's offer **reads values through the registry**; a tuning value
appearing only in the harness is a **second definition site** and a defect.

**Trap: `R-16.6`'s curve exactness.** The XP curve is precomputed as an integer table at content
load and `Math.pow` is forbidden in a per-tick path. A worker who computes the curve inline
introduces a cross-engine divergence that will not reproduce on the pinned CI engine alone.

**Trap: the design is silent on the validator's home** — see §4's scope note. **Flagged, not
invented** (`AGENTS.md` §8: silence is a design-doc amendment, not a licence).

**Trap: `Q-1`'s missing default.** Unlike `15`/`08`, which carry inline `[DEFAULT]` markers, `Q-1`
records *"**None.** … the design escalates rather than defaults"*. A worker who picks option (a) or
(b) on their own has silently resolved an owner question.

## 11. Out of scope for this milestone

- **No evolution content beyond the single MVP example** (`15` §5 M3 non-goals). The other three
  recipes stay Phase-3 content.
- **No synergy tags beyond what `R-10` requires** (`15` §5 M3 non-goals).
- **No enemies and no spawn director** — those are M4's. The harness shows the **choice lab**, not a
  fight; `15` §11.3.3 is explicit that this is *"not a licence to pull M4's spawn director forward"*.
- **No menus, no HUD, no level-up overlay, no results screen** — `08`'s, and they land at M7
  (`15` §3.1, §11.3.1).
- **No Playwright spec for M3** — it would be a **fake gate** (`14` §15.5's M2–M5 row;
  `15` §11.3.5). M3's browser evidence is a **capture + verdict**, owner-accepted.
- **No build/config work, no new commands invented for `AGENTS.md` §10.** That table is a declared
  TODO; `<pm> run test -- build` is quoted from `15` §5 M3, and the concrete package manager is
  pinned at M0 (`15` §9). **Until M0 lands, no command in this plan is runnable** — that is a known,
  dated gap (`AGENTS.md` §10), not an omission.
- **Do not raise a cap to make a feature work** (`AGENTS.md` §4).