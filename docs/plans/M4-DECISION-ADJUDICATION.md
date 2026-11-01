# M4 — adjudication of the three open design decisions

**By:** the M4 seat. **Date:** 2026-11-01.
**Inputs:** a read-only scout brief (scout session, `dev` @ `2f9ac20`). **Every load-bearing claim below
was re-verified by this seat against the files** — a scout's report is a self-report (`AGENTS.md` §6).

> **Provenance — read this before citing the document as evidence.** This file is a **reconstruction by
> the coordinator seat**, not a **primary artifact** of the scout session. The scout wrote **no** file:
> its entire output was one `send_message` brief and it was read-only throughout (`read`, `grep`, `glob`,
> and `git log`/`git show`/`sed`/`wc` only). **The scout's own findings are the three it was asked: D-9,
> O-1 `essence`, and `15` §10.1 **E1**'s elites **path** — a directory/ownership question.** Everything
> else here — framing, section shape, the verdict table, and any claim not in that brief — is **this
> seat's**, verified against the files at the lines cited.
>
> **Why the distinction is load-bearing.** A primary artifact can be re-verified against its source; a
> reconstruction can only be checked against the transcript that produced it. **A reader cannot tell from
> the prose which parts are the scout's measurement and which are the coordinator's framing** — and one
> such drift has already been caught: **A-3 was described in a dispatch as "the elite-placement
> adjudication", which is this seat's coinage.** `T9`/`src/sim/spawn/placement.ts` (ring geometry, anchor
> fallback) is a **different** subsystem, was never in the scout's read set, and this document makes **no**
> placement claim. **Cite A-3 as the elites *path* decision, not as a placement decision.**
**Authority:** `AGENTS.md` §8 — *"When the design is silent: choose the smallest reversible option,
implement it behind the existing registry or interface, and amend the design doc in the same change."*
**Owner escalation:** all three are open and are named here as **the owner's call**, taken in the interim
per `M4-HANDOFF-from-coordinator.md` §6 (*"if no answer arrives before your next dependency, take the
minimal reversible option and record it as the owner's call"*). **Workers cannot reach the owner** (§8);
this seat records the interim and proceeds, so M4 is not blocked on an answer.

---

## A-1 — D-9: the dev overlay's debug channel (`15` Deferred item 9)

**The question, quoted** (`15-roadmap.md:1877-1884`):
> **9. What the dev overlay is allowed to show of enemy and spawn internals.** `02` §9.2 owns the
> projection and publishes a deliberately narrow field set… Either `02` publishes a **second, dev-only
> projection**, or the overlay reads a separate debug channel that is not part of the shipping
> view-model. Minimal default: a dev-only projection owned by `02`… **Needs a decision** at M4, when the
> spawn director first needs it.

**Verified.** `grep -n 'Deferred item 9|Deferred 9' docs/design/DECISIONS-REGISTER.md` → **no match**.
`docs/design/DECISIONS-REGISTER.md` is at `docs/design/`, not `docs/` (the handoff's path is wrong;
minor). The register's D-11 answers Deferred item 8(b)/(c), a different question.

**The decisive implementation fact the design does not state.** Option (a) — the stated default — puts
the *producer* in **L2 `sim/snapshot/**`**, and `15` §5 M4's write scope does **not** include
`src/sim/snapshot/**`. Adopting (a) literally would require a **scope amendment to M4** or a separate
dispatch against `02`'s module. Option (b) keeps T12 inside `src/ui/debug/**`, which is **M1's scope,
already built**, and which `15:274-275` expressly says each later milestone *extends*.

**INTERIM DECISION (this seat's, recorded as the owner's call).**
1. **M4 takes option (b)'s shape**: whatever the overlay shows, it reads through **M1's existing dev
   surface at L5 `ui/debug/**`**, and M4 does **not** add a third projection type to L2. Adding one is
   a design-doc amendment owned by `02`, not an M4 implementation choice (§5: the doc amendment belongs
   to the change that caused it, and this is `02`'s change to make).
2. **The binding constraints hold either way** (`15` §3.2, `15:259-263`): the overlay must **not** be a
   back door into `sim`, and must **not** feed state back into the sim.
3. **If the L2 dev-only projection does not exist when T12 is built, T12 ships the cap view visibly
   disabled and labelled "not in this phase"** — `AGENTS.md` §5's legal partial state. **A control that
   renders but does nothing is fake functionality; a visibly disabled and labelled control is not.**
   That is the honest fallback and it is preferred to inventing a projection `02` owns.
4. Raised as a **`02` amendment**, one line, owned by `02`.

**Effect on M4:** T12 is **not** blocked. It is scoped to `src/ui/debug/**` and honours §3 above.

---

## A-2 — O-1: `essence` is NOT M4's dependency (overrides the handoff)

**The handoff says** (`M4-HANDOFF-from-coordinator.md:165-174`): *"One line unblocks three rules:
`R-9.11` tier 3, `fallback_essence`, and the `R-9.6`/`R-9.7` cap-conversion path."* **This seat
adjudicates that claim as true in general but FALSE for M4**, and the handoff itself hedged it — §6's
heading is *"Open owner decision you **may** need"*.

**Verified, each half:**
| Claim | Verified finding |
|---|---|
| The undefined member is an `UpgradeEffect` | `11:504-511`'s union has 7 members and no `essence`; the only `kind: "essence"` hit is `11:1214`, inside a **`DropEntry`** — a *different* union (R-9.3's drops). |
| The consumer is M3's, already landed | `src/sim/upgrades/offer-generator.ts:23-29` documents verbatim: *"tier (3) `fallback_essence` is **blocked** — `11` §5.4 records its `essence` effect member as `[NEW — see Deferred]`… `{@link OfferResult.unfilled}` reports the slots tier (3) would have filled, rather than faking them."* |
| The cap-conversion path is not blocked by it | `run-progression.ts:166-173` converts at the cap by mutating `run.essenceEarned` directly. It **never routes through `UpgradeEffect`.** |
| M4's drops duty is the banked path | `R-9.3` (`01:440`): Essence *"is banked directly rather than dropped as an entity."* M4 writes a `RewardTag.essenceValue`, not a union member. |
| M4's plan has no `essence` dependency | `grep -c 'essence' docs/plans/M4-enemies-and-spawning.md` → **0** across all 302 lines / 17 tasks. |

**INTERIM DECISION.** **O-1 is NOT dispatched to M4 and does NOT block M4.** It is raised as a
**one-line `04` §7.3 amendment** (add `{ kind: "essence"; amount: number }` to the union at
`04:478-486`, with the `11:504-511` mirror), owned by **`04`**, which unblocks **M3's existing,
already-landed gap** rather than anything in M4. Recorded as the owner's call.

**Honesty note.** The handoff's *"unblocks three rules"* is correct about the rulebook and **wrong about
M4's exposure to it**. This seat does not silently drop it: it is re-routed to its real owner (`04`) and
reported upward, so M3's gap stays visible.

---

## A-3 — E1: elites path — M4 proceeds on `10` §7.3's path, and the citations are stale

**Verified, all four locations inside `10`:**
| Line | Says | For |
|---|---|---|
| `10:70` (L1 tree comment) | `content/elites/` | flat path |
| `10:116` (the actual tree node) | `enemies/  # EnemyDef + EliteDef records, roster, types` | **§7.3's path** |
| `10:314` (§3.2 module table) | `content/enemies` exports `ENEMY_DEFS`, `ELITE_DEFS`, `EliteDef` | **§7.3's path** |
| `10:1113-1114` (§7.3 worked example) | `src/content/enemies/elites/<modifier-id>.ts` + `index.ts` | **§7.3's path** |

**Weight of evidence inside `10` is 4-to-1 for `src/content/enemies/elites/`; `:70` is the lone outlier.**
`grep -n 'content/elites' docs/design/10-modules.md` → **one hit (line 70)**, unchanged since E1 was written.

**NEW FINDING — `15` §10.1 E1's cited line numbers are stale, and this is a dispatch hazard.**
`15:1326` cites `10`:986-987 and `10`:1129. **Re-verified this seat:**
- `10:986-987` is **test code**: `it("IR-7/IA-2: nobody imports an internal/ subtree", () => {`
- `10:1129` is §7.4a's tail: `**Not touched:** sim/upgrades/offer-generator.ts, …`
The real locations are **`10:1113-1114`** and (for the R11 traceability row) **`10:1276`**. **A worker
dispatched against E1's citations reads the wrong text.** This is recorded so no M4 worker does.

**INTERIM DECISION.** M4's T11 keeps **`src/content/enemies/elites/**`** — the interim position `15`
§10.1 E1 already records, and now the majority position inside `10` itself. **M4 does not wait for
`10`'s owner.** The doc corrections (`10:70`; `15:1326`'s two stale citations; `11:212`/`11:2278` as a
second consumer) are raised as an amendment owned by **`10`**, not written by M4 workers.

---

## Summary table

| # | Question | Owner | Blocks M4? | Interim decision |
|---|---|---|---|---|
| **A-1** | D-9 dev overlay channel | `02` | **No** (T12 scoped to `ui/debug/**`) | Option (b)'s shape; disabled+labelled if the projection is absent; `02` amendment |
| **A-2** | O-1 `essence` | `04` | **No** | Re-routed off M4 to `04`; unblocks M3's landed gap, not M4 |
| **A-3** | E1 elites path | `10` | **No** | Proceed on `10` §7.3; correction raised for `10`; **E1's citations are stale** |

**Every one is recorded as the owner's call, per `AGENTS.md` §8 and the handoff §6.** None is silent:
each is reported upward. M4 proceeds unblocked on all three.