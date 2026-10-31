# The architecture review role

**Status:** standing review role, defined here, invoked per document.
**Owner of this file:** the coordinator. This file defines a *role and its method*, not a design.
**Scope:** cross-cutting review of every design document through three lenses — **performance**,
**isolation**, **security**.

---

## 1. Why this role exists

`AGENTS.md` §2 defines **independence** for reviewers: a fresh session, exactly three inputs (the
document, the rule IDs it must hold to, the acceptance criteria), a verdict per criterion and at least
one finding. That model produced real results — it caught a false frame-budget claim, a nonexistent
charging path, and an unsatisfiable elite count.

**What it does not cover is cross-cutting quality.** Existing reviewers are *correctness* reviewers:
they check whether a document is internally right and whether its citations resolve. They are not
asked whether the design is **fast**, **isolated**, or **safe** — and those three properties do not
belong to any single subsystem document.

**Measured gap (2026-10-30):**

| Lens | Owner today | State |
|---|---|---|
| Performance | `13-performance.md` | **Owned well.** Budgets, caps, `§15a` multiplayer analysis. |
| Isolation | `10-modules.md` (§3 layer rules) | **Architectural only** — compile-time import direction. Nothing on runtime isolation: origins, workers, process/container boundaries, capability limits. |
| Security | `17-backend-and-services.md` §9 | **Server-side only, and post-MVP.** No client threat model. `grep -ril security docs/design/` returns `17` alone. `CSP` and `sandbox` return **zero hits across all 22 documents.** |

So: a browser game that ships third-party code (Three.js, Rapier, `idb`) and loads content, with **no
written threat model for the client at all**.

---

## 2. What this role is NOT

- **Not a second correctness reviewer.** It does not re-check citations, numbering, ownership or
  arithmetic; those are the existing reviewers' job, and duplicating them wastes the independence
  budget.
- **Not an author.** It produces findings, not edits. A finding it raises is fixed by the owning
  document's worker, exactly like any other.
- **Not a gate.** It does not block a milestone by itself. It produces findings; the coordinator
  adjudicates them per `AGENTS.md` §2 (findings are verified against the text, and a false finding is
  **rejected in writing**).
- **Not a licence to add scope.** A finding of the form "this design lacks X" does not authorise
  building X. `AGENTS.md` §5 governs; the coordinator decides what is in scope.

---

## 3. The three lenses, defined concretely

Each lens must produce **checkable** observations. A lens that returns adjectives has failed.

### Lens P — Performance

Owner: `13-performance.md`. The reviewer's job is to find where a document **contradicts or
under-specifies** `13`'s budgets.

- Does the document add per-frame or per-tick work without naming which budget line pays for it?
- Does it allocate on a hot path? (`AGENTS.md` §4: no allocation in the fixed-timestep update or the
  render loop.)
- Does it assume a cap, pool or capacity that `13` sets — and if so, does it **cite** it rather than
  restate it?
- Does it scale in an entity count, a content-record count, or a viewport count? Which? Bounded by what?
- **`13` §2.1's real numbers:** sim line 5.45 ms of a 16.67 ms frame; **total headroom 1.42 ms.**
  Anything adding cost must say where it comes from.

### Lens I — Isolation

Owner: `10-modules.md` for layer direction; **no owner for runtime isolation**.

- **Compile-time:** does the document respect downward-only imports (`core → content → sim →
  services → render → ui → app`)? Is a shared type declared at or below the lowest producer?
- **Runtime:** does it assume a shared global, a singleton, or readable mutable state across a
  boundary that should be isolated?
- **Failure isolation:** if this subsystem fails, what else fails? Is a content-validation failure
  contained, or does it take down the boot? (`08`'s `N-1 Start` screen is a *good* example — it reads
  no content, so a content failure cannot block it.)
- **Determinism as isolation:** does anything reach outside the sim for a value — wall clock, DOM,
  `Math.random`, iteration order? (`AGENTS.md` §4.)
- **Process/container boundaries** (post-MVP): does a service hold state that dies with its container?

### Lens S — Security

Owner: **`19-client-security.md`** for the client; `17-backend-and-services.md` §9 for the server
(post-MVP). *(Corrected: this line read "Owner: **none for the client.** This is the largest gap."
That was true when this review role was written — the first wave's measured result was that **every**
`CSP` and `sandbox` hit in the repo sat in this very file, i.e. no design document held a position.
`19` was written in response and now owns the client surface.)*

**This changes what the lens does, not whether it runs.** The lens still asks these questions of every
document — a document may contradict `19`'s policy, or assume a trust boundary `19` did not grant.
What changes is the **disposition**: a Lens S finding now goes to `19`'s owner for a policy ruling, or
to the document that diverges from it. `19` owns the *policy*; this lens finds the *divergences*.
**Do not restate `19`'s policy in a finding** — cite it.

- **Trust boundaries.** Where does untrusted data enter? Named classes: content records, save data,
  network input, the URL, third-party code.
- **Injection.** A game renders text (damage numbers, upgrade names, unlock requirement text, player
  names later). Is any of it rendered as markup? Is there a stated escaping rule?
- **Integrity.** Save data is checksummed but **not signed** (`12:250` — *"the checksum is not a
  signature … a tampered save harms only its owner"*). That reasoning **expires** the moment a rank,
  leaderboard or second player exists. Is that transition recorded?
- **Supply chain.** Third-party runtime dependencies (Three.js, Rapier, `idb`) are in the trust base.
  Is there a stated pinning/lockfile policy? `14` pins an **exact** Playwright version with no `^` —
  is the same discipline applied to runtime dependencies?
- **Browser policy.** CSP, `Subresource Integrity`, `Cross-Origin-*` headers, `sandbox` — **zero
  documents mention CSP or sandbox.** A browser game needs at least a position on this.
- **Secrets.** Nothing client-side may hold a credential or signing key. Does any doc imply otherwise?
- **Death/DoS:** unbounded loops, unbounded content, a save that grows without limit, a replay tape
  that grows without limit.

---

## 3a. Lens T — Staleness (owner rule, added 2026-10-30)

**Owner's instruction, verbatim:** *"one rule to the reviewer team, review all the docs and see if
they're up to date, find any stale/wrong/out-of-date content."*

**This is a fourth lens, and it is not the same as correctness.** A correctness reviewer asks *"is this
right?"* Lens T asks *"was this right, and is it still?"* — the failure mode where a statement was true
when written and quietly stopped being true as other documents changed around it. That class survives
every correctness review, because **nothing in the document is wrong on its own terms.**

### What Lens T checks

| # | Class | How to find it | Why it rots |
|---|---|---|---|
| **T-a** | **Line-number citations** | `grep -n` every `file.md:NNN` reference and check the target line still holds the quoted text | Any insert earlier in the target file shifts every line below it. **This session moved `12:250` to `12:375`, breaking 9 documents at once.** |
| **T-b** | **Counts and totals** | Re-derive every stated count: rules, documents, lines, D-ids, items, rows | Counts are true at authoring time and stale the moment anything is appended |
| **T-c** | **"N of M" claims** | Recompute the fraction from the table it cites | Tables are edited; the summary sentence is not |
| **T-d** | **Cross-reference targets** | Resolve every `§X.Y` to a real heading; resolve every `R-*` to a definition | Sections get appended, renamed, renumbered |
| **T-e** | **Voided/superseded statements** | Search for claims a later document reversed, without a tombstone | The reversal lands in `A`; `B`'s now-false statement is never revisited |
| **T-f** | **Stale enumerations** | Compare "the complete list of X" against the actual set of X in the repo | New members are added; the "complete" list is not updated |
| **T-g** | **Dangling references to files** | `ls` every path a document names | Files are renamed, moved, or never created |
| **T-h** | **Counts of things that moved** | Any "measured N lines/bytes" claim | Measurements are snapshots; they decay immediately |

### The rule that makes T-a worth checking

**Cite by section or rule ID, never by bare line number.** `12 §4.2` cannot go stale; `12-save.md:250`
goes stale on any edit above it. A line-number citation is **legal only** when the point is *the
position itself* (e.g. "the file ends here"), and should carry the quoted text so a reader can detect
the drift.

### Lens T output

Same contract as §4: verdict (`CURRENT` / `STALE` / `UNVERIFIABLE`), what was checked (the commands),
findings with the quoted line **and** the consequence, severity, suggested owner.

**`UNVERIFIABLE` is a legitimate verdict** and must be used honestly — a claim about a measurement that
was never taken cannot be confirmed by reading. Saying so beats guessing.

### Scope

Lens T runs against **the whole document set**, not one document — because rot is *inter-document*:
`A`'s statement is invalidated by `B`'s edit. A single-document Lens T run can only find T-b/T-h
(self-contained counts) and T-a (line cites). **T-c/T-e/T-f require the set.**

---

## 4. Method — how a review run works

**Independence.** Per `AGENTS.md` §2 the reviewer is a **fresh** session that has not seen the
author's rationale. It receives **three inputs and nothing else**:

1. the document under review (a path — it reads the file itself),
2. **this file `07-ARCHITECTURE-REVIEW.md`** (the lenses and the method), and
3. the acceptance criteria for that document, if it has them.

It does **not** receive the author's report, the coordinator's opinion of the document, or the
findings of any other reviewer.

**Output contract.** For each of the three lenses, the reviewer returns:

| Field | Content |
|---|---|
| **Verdict** | `PASS` / `CONCERN` / `FAIL` / `NOT APPLICABLE` — and `NOT APPLICABLE` must say why the lens does not touch this document. |
| **What I checked** | The commands run and the lines read. A lens with no "what I checked" has not been reviewed. |
| **Findings** | Each with **the quoted line** and **the consequence claimed** — the two halves `AGENTS.md` §2 requires. |
| **Severity** | blocker / high / medium / low. |
| **Suggested owner** | Which document should fix it. |

**Minimum output.** At least one finding across all three lenses, or an explicit
"no findings because I checked X, Y, Z — here is the command and output for each."

**Findings are not facts.** The coordinator verifies each against the text and either fixes it,
routes it, or **rejects it in writing with the quoted line and the counter-argument.**

---

## 5. Coverage plan

Run against every design document, in this order (highest-value first, because the core documents
constrain everything else):

| Wave | Documents | Rationale |
|---|---|---|
| **1** | `01-core-rules.md`, `02-simulation.md`, `10-modules.md`, `13-performance.md` | The core — everything else is built on these, and both isolation and performance are defined here. |
| **2** | `12-save.md`, `17-backend-and-services.md`, `16-object-specs.md` | Persistence, the future server, and the asset pipeline — where **security** actually lives. |
| **3** | `08-ui-ux.md`, `11-content-schemas.md`, `14-testing.md` | The client surface, the content trust boundary, and the verification model itself. |
| **4** | `03`, `04`, `05`, `06`, `07`, `09`, `15` | Subsystems. |

**Progress is tracked in §6 below.**

---

## 6. Run log

| # | Document | Date | P | I | S | Findings | Disposition |
|---|---|---|---|---|---|---|---|
| — | *(no runs yet)* | — | — | — | — | — | — |

---

## 7. Known limitations of this role

Stated up front, per `AGENTS.md` §6:

- **It reads design documents, not code.** There is no code. A security finding here is "this is
  unspecified or unsound on paper", never "this is exploitable."
- **A design document cannot be penetration-tested.** Lens S will produce *specification* findings —
  missing policies, unnamed trust boundaries — not vulnerabilities.
- **Performance findings are analytical.** `13` §2.1's budgets are *targets*; the real numbers arrive
  at M1/M2 measurement. A finding that depends on an unmeasured number must say so.
- **It cannot verify claims about third-party technology.** If a lens depends on browser behaviour
  (CSP mechanics, `Subresource Integrity` semantics), the reviewer should state what it is confident
  of and flag the rest rather than asserting.
- **Independence has a cost.** A fresh session per document per wave is expensive in context. The
  executor decides how many to run concurrently; the coordinator's cap is `AGENTS.md` §2's, or the
  harness's, whichever is lower.