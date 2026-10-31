# 17 — Backend and services (POST-MVP, NOT BUILT)

**Status:** **POST-MVP / NOT BUILT.** A future-phase design. No part of this document is
implemented, scheduled, promised, or authorised. It is not a work order.

**Owner layer(s):** none yet. This document sits *above* the current layer model — it describes a
topology in which an L2 `sim` runs somewhere other than the player's tab. It owns no layer, no
module, no type, and no rule.

**Depends on:** `DESIGN-CHARTER.md` §2.3 (layer model), §2.6 (determinism seams), §3 (house style);
`01-core-rules.md` (all `R-*` cited, never restated); `10-modules.md` §16 (the multiplayer seam
invariants and their audit — this document's structural foundation, cited and **not** duplicated);
`13-performance.md` §15a (the performance consequences, cited and **not** re-derived);
`12-save.md` §4.2, §12.2, §12.3 (persistence scope and the `SaveBoundary` seam);
`08-ui-ux.md` §2.4, §2.5 (the start screen's shipped entries).

**Referenced by:** nothing. By design, no other document depends on this one.

**Rule IDs owned:** **none, and this document mints none.** It cites `R-*` IDs; it introduces no
new ID and restates no number. Everything that would need a new rule is recorded as a **rulebook
gap** in §12 for `01`'s owner to decide, per `AGENTS.md` §1 (*"If prose needs a value that has no
ID, that is a rulebook gap — raise it, do not inline the number"*) and `10` §16.4
(*"No new `R-*` ID may be minted to carry a seam… minting one is `01`'s owner's call, raised as a
rulebook gap"*).

---

## 1. Scope: what this is, and what it is not

### 1.1 The scope statement

> **This document designs a future phase. Nothing here is built, scheduled, or promised. It exists
> so that *when* the co-op decision comes, the cost and the options are known — not so that the
> work starts.**

Read that sentence as the document's entire contract. Everything below is **POST-MVP / NOT BUILT**,
and every section repeats that marking because a reader who skims one section and misses the
marking would be reading a build order that this document is forbidden to be.

**If a reader can mistake any part of this for a work order, this document is wrong.** It contains
no module path, no file path, no directory, no type declaration, no interface, no schema, and no
`src/` string that is not a quotation of an existing document's seam. That absence is deliberate
and is the main way this document honours `AGENTS.md` §5: *"Do not create placeholder modules for
the future. Build files when a phase needs them."*

### 1.2 What triggers this phase

This document is written now, but it is *read* only when one of these is true. Until then it is
inert.

| # | Trigger | Why it is the trigger |
|---|---|---|
| T1 | The owner decides co-op **is** shipping, and names it a milestone. | The whole document is downstream of one product decision that has not been made. `01` R-1.3 declares co-op out of MVP; nothing here changes that. |
| T2 | §11's four measurements exist for the **single-player** sim. | The four netcode decisions of §5.4 are unfalsifiable without them (`10` §16.5). |
| T3 | A leaderboard, a shared score, or any second participant is wanted. | This is the trigger that makes §7's tamper argument change from "acceptable" to "not acceptable" (`12-save.md:250`). |

Note what is **not** a trigger: the existence of this document. Writing it does not schedule
anything, does not start a phase, and does not move any roadmap line.

### 1.3 What this document is not

- **Not an ADR.** Per the charter §1, decisions live in `adr/NNNN-*.md`. This document records
  options and leans; where a decision is genuinely made, it is made by an ADR that supersedes the
  relevant section here.
- **Not a rulebook.** No `R-*` ID is created. §12 lists the gaps.
- **Not a refactor plan for MVP.** Nothing in §11's measurement list requires changing MVP code to
  obtain. That is the point of §11.
- **Not evidential.** There is no server. Per `AGENTS.md` §6 (*"Evidence over claims. Run it."*) and
  §5 (*"No fake functionality"*), **this document contains no test, no gate, and no benchmark**,
  because there is nothing to test, gate, or benchmark. Where a reader might expect one, §10 says
  so explicitly at that point.
- **Not a commitment to any technology named.** §6 and §8 name WebSocket, WebRTC, WebTransport,
  Redis and Postgres. Each is named as an *option with a stated condition*, never as a selected
  dependency. No dependency is added to the project by this document. §13 names Docker, containers,
  and a static file server under the same rule: it designs a **container contract** and the
  **artifact set** a future server phase would build, and it produces neither. §13.2's three-way
  distinction exists for exactly this reason — so that a contract is never mistaken for a shipped
  Dockerfile, and an artifact specification is never mistaken for a file.
- **Not an authorisation to containerize or host anything.** §13 answers a second owner instruction
  (*"this game server should support running in docker mode in day-1"*) by recording its honest
  reading rather than executing it. Per `AGENTS.md` §7, nothing reaches a live system without the
  owner's explicit approval; §13.11's E9–E11 are that question, and they are open.

### 1.4 Why this belongs in `17`, and not in `10` or `13`

`10` §16 owns the **seam**: which structural invariants must stay true. `13` §15a owns the
**performance consequence**: what the existing budgets assume and what crossing the seam costs.
Neither owns the *shape of a service topology*, because there is no service. This document owns
that shape, and only that shape. Where it needs a seam fact it cites `10` §16; where it needs a
cost it cites `13` §15a. **It duplicates neither.**

---

## 2. Service topology

**POST-MVP / NOT BUILT.** No process in this section exists. No repository directory is proposed
here — the topology is drawn as *roles*, deliberately, so that a future phase chooses its own
placement.

### 2.1 The shape

Four roles. The arrows are "who talks to whom", not "what is deployed where".

```
   ┌───────────────┐   ┌───────────────┐         ┌───────────────┐
   │  Client A     │   │  Client B     │   ...   │  Client N     │
   │  (browser)    │   │  (browser)    │         │  (browser)    │
   │               │   │               │         │               │
   │  render + ui  │   │  render + ui  │         │  render + ui  │
   │  L2 sim       │   │  L2 sim       │         │  L2 sim       │
   │  (the SAME    │   │  (the SAME    │         │  (the SAME    │
   │   stepSim)    │   │   stepSim)    │         │   stepSim)    │
   └───────┬───────┘   └───────┬───────┘         └───────┬───────┘
           │  InputFrame uplink      stateHash downlink  │
           └───────────────┬─────────────────────────────┘
                           │
                  ┌────────▼─────────┐
                  │  SIM HOST        │   one authoritative stepSim per room,
                  │  (authority)     │   ticking the room's runSeed
                  │  room state      │
                  └───┬──────────┬───┘
                      │          │
        ┌─────────────▼──┐   ┌───▼──────────────────┐
        │  SESSION/ROOM  │   │  AUTH                │
        │  MANAGER       │   │  identity, tokens    │
        │  who is in     │   │  credentials live    │
        │  which room    │   │  ONLY here           │
        └────────┬───────┘   └───┬──────────────────┘
                 │               │
                 └───────┬───────┘
                         │
                ┌────────▼─────────┐
                │  PERSISTENCE     │  durable, account-scoped data
                │  (server DB)     │  behind a SaveBoundary impl
                └──────────────────┘
```

**Not drawn here: any container, image, or orchestrator.** §13 requires nothing in this diagram to
change — it is a *contract on the shape this diagram already describes* (one process per role, one
listener, no durable state in the authoritative process). What containers change is packaging and
lifecycle, not topology, and §6.2's reason for choosing WebSocket is a large part of why that stays
true.

### 2.2 Which roles must be separate processes, and which need not be

The question is not "how many services is this" but "which of these have a reason to fail, scale,
or be trusted independently".

| Role | Must it be a separate process? | The reason |
|---|---|---|
| **Client** | Yes, trivially — it is the browser tab. | It is untrusted. It runs on hardware nobody here controls. |
| **Sim host (authority)** | **No, not for a first cut.** One process can host many rooms. | A room is an in-memory simulation. Two rooms in one process do not interfere as long as they share no mutable module-global state — and the sim's determinism rules already forbid that class of state (`01` R-16.3's forbidden sources, and `02` §2.3's injected clock: *"a global `performance.now` is forbidden in sim"*). Isolation is a property of the code, not of the process. |
| **Session/room manager** | **No.** It is a table plus a policy. | It is a map from room id to (players, seed, tick, host process). Co-locating it with the sim host makes "which process owns room R" a local variable rather than a network call. Splitting it early buys a hop and a failure mode. |
| **Auth** | **Only when there is more than one process that must agree on identity.** | With one process, "auth" is a function call. It becomes a service when a second process — another sim host, an HTTP edge, a matchmaker — needs to validate a token without holding the signing key or the user table. |
| **Persistence** | **Separate as a storage engine, not necessarily as a service.** | The database is a separate thing because durability is a separate concern from simulation (see §7). Whether it is reached directly, or through a second process, is a deployment choice with no design consequence at first-cut scale. |

### 2.3 The first-cut argument: one process, rooms in memory

**For a first cut, one Node process hosting rooms in memory is likely sufficient, and should be the
default until a measurement says otherwise.** The argument is not "it is simpler" — it is that
every alternative adds a *distributed-systems failure mode* in exchange for a scaling property
that a first cut cannot yet demonstrate a need for.

Concretely, one process gets:

- **One `runSeed` per room, trivially.** `01` R-1.2 gives each run exactly one deterministic
  `runSeed`. In one process, allocating it is a counter; across processes it is a coordination
  problem (see §8).
- **No cross-node state sharing**, so no consistency question about room ownership.
- **No serialisation of room state** for transfer, because rooms do not move.
- **The authority question answered locally**: the process holding the room is the authority. This
  is exactly the decision §5.4 defers, and one process is the option that *keeps* it deferrable.

The failure mode it accepts, stated honestly: **the process is a single point of failure.** Every
room it hosts dies with it. For a first cut with friends in a room, that is a restart; for a
product, it is §9's availability question, and it is a real cost — not a hidden one.

### 2.4 The measurement that proves one process is not enough

Per `AGENTS.md` §8, this document states the deciding measurement rather than picking silently.
**One process stops being sufficient when any one of these is observed**, and the observation is
the trigger to revisit §2.3 — not a guess that it might happen:

| # | Measurement | Threshold that would force a second process |
|---|---|---|
| M-topo-1 | **Per-process resident memory vs concurrent rooms**, over a soak. Rooms are live simulations, so each holds the full entity/component state of a run; memory is expected to dominate before CPU does. | Memory approaching the process limit at the room count the product needs. The *shape* (MB per room, and whether it is flat or grows over a run's duration) matters more than the number. |
| M-topo-2 | **Event-loop lag (p95) on a live process, at production room count.** A sim host is a real-time loop; event-loop lag is the honest proxy for "can this process still tick rooms on time". | Lag spikes that reach the tick period — the point where a room's tick is late because another room's work ran. |
| M-topo-3 | **Per-room tick cost (CPU-time per `stepSim`) × rooms vs core count.** This is `13` §2.1's sim line with a multiplier. | Sustained CPU saturation with rooms queued. Note `13` §15a: there is one sim budget line (R-11.14's caps bound it), so N rooms is N × that line — the multiplicity is genuine, unlike the N-players-in-one-room case. |
| M-topo-4 | **Geographic round-trip distribution** (§11's M4). | If the tail RTT makes the netcode model in §5 unplayable for a region, the answer is a second process *nearer the players*, which is a topology change, not a tuning change. |

**No number is given here.** A threshold invented now would violate `AGENTS.md` §8 and §6 alike, and
`13` §15a already establishes the pattern this section follows: the honest move is to name the
measurement and refuse to invent its value.
---

## 3. Auth flow

**POST-MVP / NOT BUILT.** No account exists, no token exists, no login screen exists. `08` §2.5
ships **Play** live and two account entries **disabled and labelled** — `Sign in — not in this
phase` and `Create account — not in this phase` (`08-ui-ux.md:112–113`) — and this section does
**not** change that. It describes what those two inert entries would become on the day T1 fires.

### 3.1 The three entry paths

| Path | What it establishes | What it does *not* establish |
|---|---|---|
| **Guest** | A session with no durable server-side identity. The client keeps doing what it does today — one local profile under `12` §3.2's fixed key. | Nothing durable on the server. |
| **Create account** | A durable identity plus credentials. | Not a run, not a room, not a character. Auth is orthogonal to gameplay. |
| **Sign in** | The same identity, re-established. | — |

**Guest is the interesting one**, and §3.3 is about it. The other two are standard.

### 3.2 Tokens and where credentials live

The design constraint, stated as a rule this document *proposes* and does not mint:

> **Credentials never exist in the client.** Not in memory in a usable form, not in IndexedDB, not
> in a service worker cache, not in a cookie readable by application JavaScript. The client holds a
> *bearer artifact* — a token or a session cookie — and nothing that can be used to derive a
> password, mint a token for another identity, or read another account's data.

The flow, in roles and not in endpoints (no endpoint is specified here; naming one would be a build
order):

1. **Presentation.** The client sends the credential over a channel where the server's identity is
   established. The details of that are the auth provider's, not this document's.
2. **Verification.** The auth role verifies against a **stored password-derived value** — never a
   stored password. Which KDF, and at what cost parameter, is a decision for the ADR that
   implements this; it is deliberately not chosen here, and it is the single most important thing
   not to guess (a cost parameter chosen before there is hardware to measure against is a guess
   with a security consequence).
3. **Issuance.** The auth role issues a short-lived token; the client stores only that.
4. **Refresh.** A longer-lived, separately-stored refresh artifact obtains new short-lived tokens.
   The refresh artifact is revocable server-side; the short-lived token need not be.
5. **Logout.** The refresh artifact is revoked server-side. A logout that only deletes client state
   is a lie, and per `AGENTS.md` §5 (*"No fake functionality"*) it must not ship as one.

### 3.3 What the guest path becomes — the migration that actually matters

This is the only genuinely hard thing in §3, and it is hard for a reason that has nothing to do with
cryptography.

**Today, a guest is not a distinct identity.** `08` §2.5.2 records the resolved position exactly:
*"Play is the existing local profile, persisted, and the owner's 'guest play' is satisfied in the
sense of 'no account needed' — not in the sense of 'nothing is saved'"*, and *"'Guest' therefore
means 'unauthenticated', and the UI must not claim otherwise"* (`08-ui-ux.md:167,170`).

So the migration is:

> **The moment a guest creates an account, the server must adopt the local profile as the seed of
> the new account's server-side record — or explicitly refuse to, and say which.**

There are exactly three shapes, and they differ in what the player loses:

| Shape | What happens | What it costs |
|---|---|---|
| **Adopt** | Local profile is uploaded and becomes the account's initial server record. | Requires the server to accept a client-authored document — which is a tamper surface (§9) and must be bounded (e.g. accept progression, reject anything claiming a record). |
| **Fork** | Server record starts empty; the local profile stays local and is offered as a separate "import". | The player re-earns everything; the local profile becomes a second, divergent copy, and `12` §12.2's *"no conflict resolution"* line becomes false the moment both are written. |
| **Refuse** | Guest progress is discarded on account creation, and the UI says so **before** the player commits. | Honest and simple; the only shape that does not create a merge problem. It is only defensible if the player is told first. |

**Recommended lean: Adopt, with the upload treated as untrusted input.** It is the only shape that
does not surprise the player, and the tamper surface is the *same* surface §9 already has to bound
for any client-submitted value. This is a lean, not a decision: it needs the ADR, and it needs §9's
bounded-trust design settled first.

**What this does not decide.** It does not decide whether guest progress is server-backed at all
(if it is not, there is nothing to "adopt" and shape three is forced). That question is
`12`'s, not this document's.

---

## 4. Session and room model

**POST-MVP / NOT BUILT.** No room exists, no lobby exists, no matchmaker exists.

### 4.1 What a room is

A **room** is the unit of authority. It owns exactly one live simulation:

- **One `runSeed`.** `01` R-1.2: *"A run owns exactly one deterministic `runSeed` (uint32) generated
  from the session RNG at run start."* The room allocates it; it does not come from a client. See
  §12's escalation E3 for why this matters under co-op.
- **One `stepSim` instance, advanced once per tick.** The same deterministic, headless step the
  client runs (`AGENTS.md` §4; `10` §2.1's L2 row).
- **A member set** — the players whose `InputFrame`s are consumed for the room's ticks.
- **A lifecycle**: created, populated, running, ended, discarded.

The run-to-room mapping is **one run, one room**, and the reason is R-1.2 plus R-14.8: the
determinism contract is stated over *a* sequence of inputs and *a* seed, so a room that hosted two
runs sequentially would be two rooms wearing one name. A room may *return* to a lobby and host
another run later — that is a new run with a new seed, not a resumption.

### 4.2 What the sim needs that `10` §16 already told us it does not have

This is where the design is genuinely blocked, and saying so is the useful part.

`10` §16.3's audit establishes — with quoted lines — that:

- **S1 is CLAIM FALSE**: `World` (`02-simulation.md:76–90`) holds *neither* a player set *nor* a
  player handle. The player is one row in a `Player` component store.
- **S2 HOLDS and is load-bearing**: `InputFrame` has no owner/player/peer field, and R-14.6
  produces *"exactly one `InputFrame`"* per render frame.

So a room holding N players requires, at minimum, a **per-player input latch and a player set** —
changes `10` §16.2 classes as **expensive-later** (S1) and **cheap-now** (S2). This document does
not design those changes; it records that they are the room model's hard dependency, and cites
`10` §16.4's disposition rule as the process that governs them (*"Any change that would make one of
the §16.2 invariants false — S1 through S8 — must, in the same change … say so explicitly"*).

### 4.3 Disconnect

`01` R-1.14's session FSM has states including a single `PAUSED` and a single `LEVEL_UP`, and
`10` §16.3 A6 records the consequence: *"One FSM means one pause: the level-up overlay … is a
*global* stop, and co-op would have to decide whether one player's level-up halts the other."*

A disconnect is the same class of question with a worse answer, and there are three options:

| Option | Behaviour | Honest cost |
|---|---|---|
| **Hold** | The run pauses for everyone until the disconnected player returns or a timeout expires. | Reuses the existing single `PAUSED` state (`R-1.14`), which is why it is the smallest change. But one flaky connection stalls every other player, and R-1.14's pause is *global* by construction. |
| **Continue** | The sim keeps ticking; the disconnected player's entity stands still or is removed. | No stall, but their entity is in the world with no input, and the run's difficulty scaling (`01` R-11.5's spawn scaling, per `R-1.15`'s time basis) did not shrink. Needs a rule for what their entity does. |
| **End** | The run ends for everyone. | Simplest to reason about; the worst product outcome, and it makes a single disconnect equal a wipe. |

**Recommended lean: Hold, with a bounded timeout that falls through to Continue.** It is the only
option whose first half is already expressible in R-1.14's FSM, and it matches the local behaviour
the game already has (`01` R-14.5's `visibilitychange → PAUSED`). The timeout value is
**not chosen here** — it needs §11's RTT distribution (M4) to be set honestly.

### 4.4 Host migration — and why this document recommends *not* having it

If §2.3's first cut is one process hosting rooms in memory, and the authoritative sim runs on that
host, then the host is a single point of failure (§2.3 said so). Host migration is the obvious
answer, and this document recommends **not building it for a first cut**, for a specific reason:

**Migration requires the sim state to be transferred or rebuilt deterministically, and rebuilding
is only possible if the client can replay the run's input history from the seed.** That capability
is a *replay* capability — and `10` §15 D1 records that the replay recorder/player is deferred
(*"the *recorder/player* module does not"* exist; only the hash exists). So migration is downstream
of a deferred feature, which makes it a phase-after-next concern, not a first-cut concern.

**The cheaper answer for a first cut is: a room dies with its host, and the players are told.** Per
`AGENTS.md` §5's legal partial state, an honest "this run ended because the host was lost" beats a
migration path that half-works. The measurement that would overturn this is **host-loss frequency
in a realistic soak** — if rooms die often enough that players notice, migration (or a
multi-process topology from §2.4) stops being optional.

### 4.5 Lobby vs direct join

| | Lobby | Direct join |
|---|---|---|
| Player experience | Matchmade with strangers; requires population. | Joins a specific run by invitation/code; works at any population. |
| What it needs | A queue, a pool of waiting players, and a policy for matching them. | A room identifier and a way to share it. |
| What it costs | The queue is the thing that makes Redis tempting (§8). | Almost nothing beyond room creation. |

**Recommended lean: direct join for a first cut.** The owner's instruction is co-op — playing with
people you know — and a lobby solves a problem (finding strangers) that co-op-with-friends does not
have. It also avoids the single largest source of speculative infrastructure in §8. The condition
that would change it: **the product wants matchmaking with strangers**, which is a product decision,
not a technical one.

---

## 5. Netcode model (the core section)

**POST-MVP / NOT BUILT.** There is no netcode. `10` §16.1 is explicit about the same boundary for
the seam: *"There is no netcode here, no server, no transport, no authority model, no rollback, no
reconciliation, no desync recovery."* This section designs an option set; it implements none of it
and it selects nothing as binding.

### 5.1 The three candidate models

| Model | Who runs the sim | What the network carries | What it costs |
|---|---|---|---|
| **Lockstep** | Every peer runs the identical sim. | Inputs only, and a hash to confirm agreement. | Every peer must have every input *before* the tick runs — so latency directly becomes input delay. Cheapest bandwidth. Zero divergence by construction, if inputs agree. |
| **Rollback (predictive lockstep)** | Every peer runs the sim, but predicts missing remote inputs and re-simulates when the truth arrives. | Inputs, plus corrections. | Re-simulation cost: you spend N extra ticks of sim CPU per correction. This is the model that most directly attacks the budget problem in §5.5. |
| **Server-authoritative with client prediction** | Only the server runs the authoritative sim. Clients run a predicted copy and reconcile. | Input uplink, state/snapshot downlink. | Highest bandwidth (state, not inputs), and it requires serialising world state — which §5.5 identifies as a cost with **no budget line at all**. But it is the only model where a modified client cannot change the outcome. |

### 5.2 The recommendation: start from lockstep, and say why — the determinism contract already exists

**Recommended: build the first cut on the lockstep family, because the contract it requires is
already written down and already enforced in `01`.**

This is not a preference. It is the smallest-change argument, and it rests on four facts that
already exist in the rulebook, each cited and none restated:

1. **`01` R-14.8** is literally a lockstep contract: *"Given the same `InputFrame` sequence and
   `runSeed`, the simulation produces the same state hash (R-16.5)."* A lockstep design needs
   exactly this and nothing more. It is the *only* one of the three models whose precondition is
   already stated as a rule.
2. **`01` R-14.6** defines the payload: `InputFrame` is a small POD — in `10` §16.3 A2's words,
   *"`move`, `aimYaw`, `aimPitch`, `buttons`, `pressed`, `seq`. There is **no owner, player, peer or
   source field**"*. Lockstep's uplink is *this*, and `13` §15a.1's A2 row already prices it: *"this
   one is nearly free. `InputFrame` is a small POD latched once per frame; N of them is N latches,
   not N of anything expensive. The cost is in *transport*, not in the sim."*
3. **`01` R-16.5** gives desync detection as a **hash comparison**, not a deep diff. Lockstep needs
   a way to know peers agree; the design already has one, and `10` §16.3 A3 records that its
   ordering discipline is *"the precondition for rolling back any subset of it later."*
4. **`01` R-1.2** makes the seed per-run and deterministic, so *"same seed"* is a well-defined
   server-side fact rather than a convention.

**The contrast is the argument.** Server-authoritative-with-prediction requires serialising and
replicating *world state*, which the current design deliberately does not do: `02` publishes a
`RenderSnapshot` and a `UiState` for local consumption, and `10` §16.2 S6/S3 record that both are
singular and not partitioned for replication. Lockstep requires replicating *inputs*, which are
already a POD with a declared shape and a declared determinism contract. **One of these requires
inventing a replication format; the other requires transporting a type that already exists.** The
smallest change is the second.

**The honest limit of the recommendation.** Lockstep is the smallest *starting* change; it is not
the smallest *ending* one. Lockstep turns latency directly into input delay (every peer waits for
the slowest), and at real-world RTT that is often unplayable — which is why the practical
destination is usually rollback (§5.3). The recommendation is therefore: **start from the lockstep
family so the first working version is a determinism test with a socket in front of it, and treat
rollback as the upgrade you make when §11's M4 says you must.** Starting from server-authoritative
prediction instead means inventing the state-replication format before you have ever seen two peers
agree on a hash — the wrong order.

### 5.3 The one thing that makes rollback expensive here, stated plainly

Rollback's cost is `correction_depth × per_tick_sim_cost`. Both terms are constrained by documents
that own them:

- **Per-tick sim cost** is bounded by `PERF_SIM_BUDGET_MS` (`13` §2.1).
- **Headroom** is `PERF_HEADROOM_MS` (`13` §2.1), and `13` §15a.2 states what that means: *"Any
  co-op work that costs per-tick CPU spends from that 1.42 ms"*, and *"the sim line is the binding
  constraint, and it is shared."*

`13` §15a.2 also records the multiplier this section must not ignore: *"N players do not get N sim
budgets; they get one 5.45 ms line between them."* Under rollback, a re-simulation of `d` ticks
costs `d ×` the sim line — **and it is the same line**. This document does not re-derive that
arithmetic (`13` §15a owns it) and does not add a budget line for it (`13` §15a.3 requires a *new
measured table*, not an amendment). What it records is the consequence for the model choice:

> **A rollback window is a lottery ticket on `13` §2.1's headroom, and the ticket's price is not
> known until §11's M2 (real tick p95) exists.**

That is why §5.4's rollback-window entry gives a *default* and a *deciding measurement* rather than
a number.

### 5.4 The four decisions `10` §16.5 says cannot be made well yet

`10` §16.5 names them — *"They are the A8 list — authority, rollback window, input delay, desync
recovery — and each one is a *binding* choice: it constrains every system built on top of it."*
`10` §16.3 A8 (item list) states why each is blocked. Per `AGENTS.md` §8 (*"state the options and
the deciding measurement, do not silently pick"*), each gets a recommended default **and** the
measurement that would overturn it. **These are leans for an ADR, not decisions this document has
authority to make.**

| # | Decision | Recommended default | The measurement that would overturn it |
|---|---|---|---|
| **N1** | **Authority** — who decides the outcome of tick *t*. | **One authoritative sim host per room** (§2.1), with every client running the identical `stepSim`. Not "the clients agree": a designated authority is what makes desync recovery (§5.4 N4) have an answer at all. | If §11's M4 shows a tail RTT where a single distant authority is unplayable for a region, the answer is topology (a nearer host, §2.4 M-topo-4), not a weaker authority model. |
| **N2** | **Rollback window** — how far back a correction may reach. | **Start at zero — i.e. pure lockstep, no prediction** — and add depth only when measured. The default is chosen because a nonzero window cannot be priced before M2. | **M2 (real per-tick p95, headroom consumed) × M4 (RTT distribution).** The window is affordable exactly when `depth × p95_tick` fits the measured headroom. Until both exist, any depth is a guess. |
| **N3** | **Input delay** — what `R-14.2`'s "discarded, never carried" rule means when the discarded thing is a remote player's input. | **Delay the tick, do not discard the input.** `10` §16.3 A8 quotes the rule's own justification — *"Discarding rather than banking is what prevents the spiral of death: the sim falls behind real time on a hitch and drops the debt instead of compounding it"* — and notes *"That reasoning is about a local hitch and does not transfer to a peer's late packet unchanged."* Discarding a remote input silently changes that player's run, which is a correctness failure, not a debt policy. | **M4**, because the correct delay is a function of the RTT distribution, not of a target. If the tail is tight, the delay can be small; a heavy tail forces a choice between large delay and rollback. |
| **N4** | **Desync recovery** — what happens when `R-16.5`'s hash disagrees. | **Detect, stop, resynchronise from the authority; never "pick the majority".** R-16.5 already makes detection a hash comparison (`10` §16.3 A3). A majority vote on a hash is not recovery — it silently accepts a divergent peer's run. | **The desync *rate*, measured.** If desyncs are near-zero in soak, recovery can stay a coarse "reload from authority". A nonzero rate means the cause is a determinism defect (`AGENTS.md` §4: *"any value that differs between two runs of the same seed is a defect"*) and must be fixed **before** recovery is designed — recovery would otherwise be hiding a bug. |

**A note on N4 that is worth its own line.** R-16.5's hash is global and flat (`10` §16.3 A3: *"It
is **one partition**, not per-player"*). Under co-op that is a *strength* for detection — one
comparison says whether the room agrees — and a *weakness* for recovery, because it says nothing
about *which* partition diverged. Per §12's E2, whether the hash should be partitioned is a
rulebook question (`01` owns R-16.5) and is not decided here.

### 5.5 The actual budget problem, named

This is the section's most concrete finding, and it is a citation, not a derivation:

**`13` §15a.2 already states it: *"Network transport is not in this budget at all."*** The
serialisation, delta-compression, send and receive paths are real per-frame CPU costs, and `13`
§2.1's decomposition has **no line for them**. `13` §15a.2 continues: *"They would have to come from
the 1.42 ms headroom or force a re-derivation of §2.1 — and a re-derivation means changing every
number downstream of it, including gate A5."*

Three consequences this document draws, all of which are about *sequencing* rather than numbers:

1. **The transport cost is not a co-op feature cost; it is a re-budgeting event.** `13` §15a.3
   requires *"A co-op performance budget is a new §2.1, not an amendment to it"*, and `13` §15a.3
   item 4 says the single-player gates must keep passing. So a co-op change is not "add netcode"; it
   is "add a measured second budget table **and** keep the first one green".
2. **`InputFrame` transport is cheap; state transport is not.** `13` §15a.1 A2 says the input side
   is nearly free. That is an additional, independent argument for §5.2's lockstep lean: **the model
   that transports only `InputFrame`s is the model whose transport cost is already priced as
   small**, and the models that transport state are the ones that hit the unpriced line.
3. **Send rate is not a free variable.** `01` R-14.6 produces exactly one `InputFrame` per render
   frame, and `13` §15a.1 A2 notes N players means N latches. On the wire, a naive per-frame send is
   60 messages per second per client. Whether to batch or coalesce inputs across frames is a real
   design question — but note it interacts with R-18.2's edge consumption (`pressed` bits are
   consumed by exactly one tick, and `01-core-rules.md:1034` adds *"no press survives a session-state
   change"*), so coalescing two frames' inputs into one message must not silently drop a rising edge.
   **That is a correctness constraint on any batching scheme, and it is the kind of thing that is
   obvious in hindsight and missed in a first draft.**

---

## 6. Transport

**POST-MVP / NOT BUILT.** No socket is opened by anything in this repo. The candidates below are
named as *options*; naming one adds no dependency, and §6.4 states the condition under which the
recommendation changes.

### 6.1 The comparison

Kept deliberately general. Where a claim is a browser-support or protocol fact rather than a HORDEN
fact, it is marked, and anything this document is not confident about is flagged rather than
asserted.

| Dimension | **WebSocket** | **WebRTC data channel** | **WebTransport** |
|---|---|---|---|
| **Browser support** | Universal, and long-established. The safe default. | Broadly available in current desktop browsers. Needs an SDP/ICE handshake; a data channel is not an HTTP endpoint. | **Flagged as uncertain — verify before relying on it.** Availability is narrower than WebSocket's and has been evolving; treat "supported everywhere we care about" as an open question (§12 E5), not a fact. |
| **Latency / head-of-line blocking** | Ordered, reliable, over a single TCP connection — **head-of-line blocking applies**: a lost segment delays everything behind it, which is the worst case for a 60 Hz input stream. | Data channels can be configured **unordered and unreliable** (with or without retransmits), which sidesteps head-of-line blocking. This is the property that matters for input streams. | Streams are independent, so one stream's loss does not block another; supports unreliable delivery. Same support caveat as above. |
| **Unreliable / unordered available?** | No. TCP semantics only. | **Yes** — an explicit configuration choice. | **Yes** — datagram-style. |
| **NAT traversal / connection setup** | None needed. It is an HTTP upgrade to a server you already reach. | **This is the real cost.** ICE/STUN, and TURN relaying when a direct path fails — which means running (or paying for) relay infrastructure, and the relay carries the traffic when it is used. | Connects to a server, like WebSocket — no peer-to-peer ICE problem. |
| **Server complexity** | Lowest. One listener; the same process can serve HTTP and reuse the port. | Highest. Signalling, ICE, and a TURN fallback path all exist before the first input arrives. | Moderate; needs an HTTP/3-capable front end. |

### 6.2 The recommendation: WebSocket for the first cut

**Recommended: WebSocket, for the first cut, because it is the only one of the three whose cost is
entirely on the side of this project that is already hard, and none of whose cost is new
infrastructure.**

The justification, in order of weight:

1. **The connection model matches §2.1's topology.** Clients talk to *a server* (§2.1), not to each
   other. WebRTC's peer-to-peer strength — the thing it exists for — is buying a property this
   design does not use, and charging for it in ICE/TURN complexity.
2. **It adds no new class of infrastructure.** §2.3's one-process first cut is a Node process. A
   WebSocket listener is compatible with it; TURN is not a thing you can skip when WebRTC's direct
   path fails, and per `AGENTS.md` §7, standing that up on a live host needs the owner's explicit
   approval. **A design that requires relay infrastructure before it can be tested once is a design
   that is expensive to falsify.**
   **This is also why day-1 containerization is cheap, and §13.6–§13.7 depend on it.** One listener,
   no relay, no second service, no shared cache (§8) means the first-cut stack is a small artifact
   set with few moving parts; had this section chosen WebRTC, the container work would have had to
   carry a TURN story and would not have been cheap at all (§13.6 item 4). **The cheapness is
   inherited from this decision, not created by §13.**
3. **Lockstep's traffic profile is unusually forgiving of TCP.** §5.2's lean transports
   `InputFrame`s — small, input-rate, and *order-significant*. Input tails must be ordered and must
   not be dropped, so unreliable-unordered delivery buys less here than it does for state
   replication. `13` §15a.1 A2 prices the payload as small. **Where head-of-line blocking actually
   hurts is a lossy path under a latency-sensitive correction scheme — i.e. rollback, which §5.2
   deliberately defers.**
4. **It keeps the phase roughly honest in size.** The first cut's goal is two clients agreeing on a
   hash (§5.2). WebSocket lets that be reached with the least machinery that is not the sim itself.

**The recommendation is a sequencing choice, not a claim that TCP is better for games** — it is not,
and §6.4 says so.

### 6.3 What R-14.6 means for send rate

`01` R-14.6: *"Each render frame the input service produces exactly one `InputFrame`"*. At 60 Hz
that is a 60 Hz uplink per client, per player. Three things follow, and the third is the one that
matters:

1. **The rate is already fixed by an existing rule**; §6 does not get to choose it.
2. **The payload is small and fixed-shape** (`10` §16.3 A2), so bandwidth is not the constraint —
   per-message overhead might be. A 60 Hz message rate is not unusual.
3. **Batching is a *correctness* question before it is an efficiency one.** `01` R-18.2: a `pressed`
   bit *"is consumed by exactly one tick"*, and `01-core-rules.md:1034` adds that no press survives a
   session-state change. Any scheme that coalesces frames must therefore preserve rising edges and
   ordering exactly. **An input stream with a dropped or reordered `pressed` edge is not a bandwidth
   problem; it is a different game.** This is an argument for the ordered channel, and it is why §6.2
   is not embarrassed about TCP.

### 6.4 The condition that would change the recommendation

Stated so the recommendation is falsifiable rather than a preference:

> **If §5.4's N2 lands on a nonzero rollback window — i.e. corrections are being sent and replayed —
> and §11's M4 shows a lossy path where head-of-line blocking makes corrections arrive late enough
> to be useless, then an unreliable-unordered channel is required and WebRTC's data channel (or
> WebTransport, if E5 resolves in its favour) becomes the answer.**

Note the *both*: a nonzero rollback window **and** a measured lossy path. A rollback window alone
does not force it, and "games use UDP" is not a measurement.

---

## 7. Persistence split

**POST-MVP / NOT BUILT.** Nothing in this section is stored anywhere but the player's own IndexedDB,
exactly as `12` specifies today.

### 7.1 The split

| Data | Where it lives | Why |
|---|---|---|
| **Local profile** (settings, meta-upgrade levels, unlocks, `R-15.1`'s statistics) | **Client, IndexedDB**, exactly as `12` §3.2 specifies today. | It is the player's own device and, today, their own business. `12` §3.2: one fixed `"local"` key per store. |
| **Account identity, credentials** | **Server (§3).** | Never client-side (§3.2). |
| **Durable account record** (the account's progression, when accounts exist) | **Server DB.** | It must survive the device. That is the entire reason it is on the server. |
| **Run-in-progress room state** | **The sim host's memory (§2.3), not a database.** | It is live simulation state, not durable data. Writing it per tick to durable storage would be a cost with no line in `13` §2.1. |
| **A run's result** (what a run earned) | **Written once, at the run's end, to wherever the profile lives.** | `01` R-14.10 already freezes the sim at `RUN_RESULTS` and computes statistics from a final snapshot — the natural single write point already exists. |

### 7.2 Where `SaveBoundary` is re-implemented

`10` §11 declares `SaveBoundary` as an interface-first contract in `core/contracts`. `12-save.md:754`
states the seam and is worth quoting exactly, because it is the whole of this subsection:

> *"A future server-backed profile would be a **new implementation of the same interface**, selected
> at the L6 composition root; `ui`, `app` and every consumer stay unchanged. This is the seam doing
> its job (10-modules §11, §15 D7)."*

So the answer is precise and short: **a server-backed profile is a new `SaveBoundary` implementation,
chosen where the composition root already chooses implementations.** No consumer changes. `12`
§12.2 adds that the *storage adapter behind the envelope* is likewise the only storage code
(*"a remote adapter would fetch/put the same envelope"*), and that the envelope, versioning and
migration chain are storage-agnostic.

**This document adds nothing to that, and deliberately does not name the new implementation.** Naming
it would be a module path, which `AGENTS.md` §5 forbids for a phase that does not exist.

### 7.3 Tamper: the fact that changes the moment there is a second participant

`12-save.md:250` states the current position, quoted here because this section exists to say it
stops being true:

> *"**Authenticity or tamper-resistance.** A local single-player save can be edited by the player;
> the checksum is not a signature and there is no secret key. MVP has no accounts, no leaderboards,
> no PvP (brief §20), so a tampered save harms only its owner. **This is acceptable and stated
> deliberately** (charter §6 honesty)."*

**That reasoning is correct today and becomes false the moment T3 fires.** The load-bearing phrase is
*"a tampered save harms only its owner"*. Two changes break it:

1. **A leaderboard or shared score.** Then a tampered save does not harm only its owner — it takes a
   place that another player would have had. The harm is now *distributed across strangers*, which
   is a different thing.
2. **A second player in the run.** Then a tampered profile can change *another participant's*
   experience — their drop rates, their difficulty, their run outcome.

**What must change when that happens.** Stated as requirements, not as an implementation:

- **Any value that is compared between players, or that affects another player, must be authored or
  validated server-side.** A checksum that is not a signature cannot be the basis for it; `12` §4.2
  already says so (*"the checksum is not a signature and there is no secret key"*).
- **Client-submitted progression becomes untrusted input**, which collides directly with §3.3's
  *Adopt* shape. The two must be designed together: adopting a local profile **is** accepting a
  client-authored document.
- **The integrity check keeps its real job and gains no new one.** `12` §4.2 lists what it *does*
  buy (detection of truncation/bit-flip, as the trigger for the recovery path) and what it must not
  be described as buying. Adding accounts does not upgrade an FNV-1a checksum into a signature; it
  means the **server-side** copy becomes the authority for anything that matters.

**What does not change:** local-only data — settings, a personal best only that player sees — stays
exactly as `12` describes it. The tamper argument's scope is *comparisons and shared effects*, not
"all persistence moves to the server".

### 7.4 Schema and versioning consequences

`12` owns the durable schema and its migration chain, and this document does not touch either. Two
consequences worth recording, both of which are `12`'s to decide:

- **`12` §12.2's "no conflict resolution" line stops being free.** It says conflict resolution *"is
  explicitly **not designed here**"* and *"designing it now would create a placeholder the MVP does
  not need"*. That stays true for MVP. But the moment §3.3's *Fork* shape is on the table — a server
  record and a local record both being written — conflict resolution is the hard part, and `12`
  §12.2 already named it as such.
- **`ContentVersion` handling.** `01` R-16.8 folds the content registry version into the hash seed,
  *"so a content change invalidates old replay hashes deliberately rather than silently."* A server
  holding multiple accounts' records across a content change inherits that question at a larger
  scale. It is `12`'s and `01`'s, not this document's.

---

## 8. Is Redis needed?

**POST-MVP / NOT BUILT. The direct answer, first: for a first cut, no.** This document does not
recommend adding Redis, and per `AGENTS.md` §5 (*"Do not add capabilities nobody asked for"*)
recommending it speculatively would be a defect.

### 8.1 Why not, in one paragraph

§2.3's first cut is **one process hosting rooms in memory**. In that topology every capability Redis
is usually reached for is already a local operation: a room is an object in the process, room
membership is a field on it, the room registry is a map, and "shared state" does not exist because
nothing is shared — one process holds all of it. Adding Redis there would mean sending every
room-registry read across a network to a store whose whole purpose is to be reachable by *multiple*
processes, when there is only one. **That is not a simplification; it is a distributed system
installed to solve a problem the first cut does not have.**

### 8.2 The trigger conditions — when Redis would earn its place

These are specific, and each is tied to a topology change from §2.4 rather than to a feeling:

| # | Trigger | Why Redis (or something like it) becomes relevant |
|---|---|---|
| **R1** | **Rooms span multiple processes.** | §2.4's M-topo-1/2/3 force a second sim host. Now "which process owns room R" is a question asked from a process that does not own R, and R-1.2's one-seed-per-run must be allocated somewhere both processes agree on. A shared key-value store with atomic operations is one answer. |
| **R2** | **A shared matchmaking queue.** | `10` §15 D6's note and §4.5's lobby option: a queue is by definition shared mutable state with concurrent writers. §4.5 leans *away* from a lobby for a first cut, which is exactly why R2 is a trigger rather than a given. |
| **R3** | **Cross-node notification (pub/sub).** | When process A must tell process B something happened — a player joined a room hosted on B, a room ended. This is a genuine change of shape; in one process it is a function call. |
| **R4** | **A session store shared by more than one service.** | When §3's auth becomes a separate process that sim hosts must validate against, session lookup is shared and latency-sensitive. Note the honest alternative: **a signed, stateless token needs no session store at all**, and is often the better answer to R4 — a store is only needed if sessions must be *revocable* immediately. That tradeoff is an ADR's, not this document's. |

**The measurement that makes it necessary.** Per `AGENTS.md` §8, the deciding measurements are
§2.4's M-topo-1 through M-topo-3: **concurrent rooms, instance count, and per-process memory/CPU**.
If one process serves the needed rooms with headroom, R1 is not true; if it does not, the *first*
answer is a second process (§2.4), and Redis becomes relevant only once those processes must agree
on something — which is R1/R3, not "we added a process".

### 8.3 What Redis is *not* good for here

**Durable profile storage.** This is the mistake worth naming explicitly, because Redis's speed makes
it tempting as "the database":

- **It is not the right place for the account record or the run history.** Those are the data a
  player would be upset to lose, and the requirements are durability and queryability, not
  sub-millisecond reads. A profile is read at login and written at a run's end (§7.1) — a rate at
  which speed is irrelevant and durability is everything.
- **`12`'s envelope carries `createdAt`/`updatedAt` and a migration chain** (`12` §12.3), i.e. a
  *versioned document with a history* — closer to a relational/document store's job than a cache's.

**The alternative for durable data: a real database — Postgres, or SQLite if the deployment is
genuinely single-node.** This document does not choose between them, and the choice is driven by
deployment shape, not by the game. What it does assert is the *split of concerns*: a cache/store for
ephemeral shared state (if R1–R4 ever fire) and a durable database for account records (the moment
accounts exist) are **two different tools**, and using one for both is how "we lost the profiles"
happens.

### 8.4 The honest summary

| Question | Answer |
|---|---|
| Needed for a first cut? | **No.** One process, rooms in memory, nothing shared. |
| Needed at all, ever? | **Possibly** — only if R1–R4 fire. Not before, and not "because multiplayer". |
| Needed for durable data? | **No, and it would be the wrong choice.** Use a durable database. |
| What would make it necessary? | Multi-process rooms, a shared queue, cross-node pub/sub, or a shared session store — each a *measured* topology change (§2.4), not a guess. |

---

## 9. Failure, security, and anti-cheat

**POST-MVP / NOT BUILT.** There is no server to secure, no input to validate, no rate to limit. This
section states the posture a first cut should adopt, and — just as importantly — what is
*acceptably* out of scope.

### 9.1 The trust boundary

**The server must not trust the client beyond the `InputFrame`.** Concretely, the only client-origin
value the authoritative sim consumes is the POD that `01` R-14.6 defines: `move`, `aimYaw`,
`aimPitch`, `buttons`, `pressed`, `seq`.

This is a strong position and it is worth stating why it is strong: **everything else is derived.**
Given the seed and the input sequence, the sim computes positions, damage, spawns and loot. A client
cannot "tell" the server it dealt damage; it can only say which buttons it pressed, and the server
runs the same deterministic `stepSim` to find out what that meant. R-14.8's contract is doing security
work here, not just determinism work.

**Where it is weaker than it looks, honestly:**

- **`aimYaw`/`aimPitch` are client-authored floats**, and aim is a gameplay input. A modified client
  can supply aim values a human could not produce (instant, superhuman precision). The server cannot
  distinguish that from a very good player *using only this model*. Whether to validate aim against
  plausibility (rate limits, angular velocity bounds) is a design question, not a decided one.
- **`seq` is client-authored.** `02` §2.2 stores *"the latched frame for this frame's ticks"* and
  `02-simulation.md:167` describes `seq` as *"u32 monotonic frame sequence, for replay"*. If the
  server accepts a client's `seq` as its ordering, a modified client can claim a sequence that
  reorders or repeats inputs. **The first cut should order by the server's own receipt/tick, and
  treat `seq` as diagnostic.** This is a concrete, checkable design choice and it is the one this
  section most wants on record.
- **Input backlog.** A client that sends inputs far ahead of or behind the tick is not merely
  cheating, it is a correctness hazard against R-18.2's edge-consumption rule. Bounds belong on the
  server, whatever the model.

### 9.2 What a modified client can do, by model

| Model (§5.1) | What a modified client can change |
|---|---|
| **Lockstep** | It can send **different inputs than the human produced** — aimbots, macros, impossible input rates. It cannot change its *own* stats or another player's outcome, because the outcome is computed from inputs by the same sim on every peer. |
| **Rollback** | Same as lockstep, plus it can exploit prediction: a client that reports its own earlier inputs as "corrected" can, in some schemes, rewrite history. Whether that is possible depends on who is authoritative for a correction — which is §5.4's N1, undecided. |
| **Server-authoritative + prediction** | The **smallest** attack surface, because the client only proposes inputs and the server decides. It is also the most expensive (§5.2), which is the honest tradeoff. **Note that even here the aim/`seq` issues above remain** — server authority does not make client *input* trustworthy, it makes client *outcomes* non-authoritative. |

### 9.3 Rate limiting, replay and tamper

- **Rate limiting** is required on both directions: input messages (a client sending far above the
  R-14.6 rate is either buggy or hostile) and connection attempts at the auth surface (§3).
- **Replay** — `01` R-16.5's hash makes a run's agreement *checkable*, and R-16.8 folds the content
  version into the hash seed. `10` §15 D1 records that the *recorder/player* is deferred; so a first
  cut can detect disagreement but cannot yet reconstruct a run from a log. That is a real limit on
  any anti-cheat that depends on replaying a suspicious run — and per §4.4, it is the same gap that
  makes host migration expensive.
- **Tamper** — see §7.3. The rule is: **client-submitted data is a claim, not a fact, and never the
  basis for anything compared between players.**

### 9.4 What is acceptably out of scope

Stated plainly so the first cut is not judged against a bar it never claimed:

- **DDoS mitigation, WAF, and network-edge hardening** — infrastructure, not game design.
- **Account takeover defence beyond §3.2** (device fingerprinting, anomaly detection, breach
  monitoring) — real security work, and out of scope for a first cut.
- **A general cheat-detection system** (heuristics, shadow banning, statistical anomaly detection).
- **Anonymous-abuse moderation** — chat, voice, reporting. Co-op with voice chat is a moderation
  product, and nothing in this document designs one.
- **Client obfuscation / anti-debugging.** It does not work against a determined attacker and it
  costs every honest player.

**The honest framing for all of the above:** with §5.2's lockstep lean and §9.1's input-only trust
boundary, the first cut's anti-cheat posture is *"a modified client can play better than a human, and
cannot change anyone else's outcome"*. That is a defensible first-cut position, and it should be
stated rather than assumed — `AGENTS.md` §6 (*"Known limitations stated up front beat discovered
later"*).

---

## 10. What must be measured before any of this is designed further

**POST-MVP / NOT BUILT — and this section is the exception that proves the document's rule.** It
contains **no test, no gate, and no benchmark**, because none of these measurements can be taken from
a server that does not exist. What it does is convert *"design the backend"* into *"measure these
four things first"* — which is the most useful output this document can produce, and the only one
that is actionable before the phase starts.

### 10.1 The four measurements

| # | Measurement | Why it decides something, and what |
|---|---|---|
| **M1** | **Real entity counts under co-op load.** The live population distribution (enemies, projectiles, orbs, effects) across a run — not the caps, the actuals. | `13` §2.1's sim line is *"Yes — strongly"* entity-scaling, and `13` §15a.1's A3 row says the marginal per-player cost is small but **not zero**, spent from a shared line. Without the real distribution, every per-player cost estimate is against a guess. |
| **M2** | **Real per-tick p95 for the sim phase — and how much of `PERF_HEADROOM_MS` is actually free.** | This is §5.4 N2's deciding number: the rollback window is affordable exactly when `depth × p95_tick` fits measured headroom. `13` §15a.2 warns headroom is *"derived, not additive capacity"*, so this must be measured as a residual, not assumed. |
| **M3** | **Serialisation cost for the actual wire payload.** Time the encode/decode of an `InputFrame` (and a batch of them) per frame. | `13` §15a.2: *"Network transport is not in this budget at all… They would have to come from the 1.42 ms headroom or force a re-derivation of §2.1."* This measurement is what decides whether §15a.3's *new* budget table is needed and how big it is. **It is the only one of the four that measures something the current budget has no line for.** |
| **M4** | **The actual network round-trip distribution** — p50/p95/p99 and the *tail*, across the real player geography and connection types. | It decides §5.4 N3 (input delay) directly, and it decides whether the lockstep lean of §5.2 is playable at all or whether §6.4's transport change is triggered. **A mean is not enough**: the tail is what makes a lockstep design unplayable, and it is what a rollback window exists to hide. |

### 10.2 Why these four, and why in this order

They are ordered by *how much they de-risk for how little they cost*:

1. **M1 and M2 are obtainable from the single-player sim that already exists** — no server, no
   network, no accounts. That is what makes them first: they are the cheapest way to learn whether
   co-op is even affordable, and `10` §16.5's whole argument is that these decisions get *cheaper to
   make correctly the more measured single-player reality exists to make them against*.
2. **M3 requires only a local encode/decode benchmark** — still no server. It answers the one
   question the existing budget literally cannot (`13` §15a.2).
3. **M4 requires other people's networks.** It is last because it is the only one that cannot be
   taken from this machine, and it is the one that decides the user-visible feel.

**None of these requires building a server, an account, a room, or a transport.** That is the point:
the phase's first deliverable is *numbers*, not services, and a future milestone that starts by
building a login server has the order wrong.

### 10.3 What a reader should not expect here

There is no acceptance criterion, no gate ID, and no test name in §10, and their absence is correct
rather than an omission: `14-testing.md:719` records the taxonomy row — *"Network / server / accounts
/ co-op | Out of MVP … N/A — no such feature is designed or built."* A gate for a feature that does
not exist would be fake functionality (`AGENTS.md` §5) and would assert nothing (`AGENTS.md` §4:
*"a test that still passes when the implementation body is deleted"* is a defect).

---

## 11. What this document does not own and does not decide

Explicit, because the most likely failure of a future-phase design is quietly taking decisions that
belong to someone else.

| Not owned here | Owner | Where |
|---|---|---|
| The seam invariants (S1–S8) and their audit | `10` | §16, §16.3, §16.4's disposition rule |
| The performance consequences of crossing the seam, and the co-op budget requirement | `13` | §15a, especially §15a.3 items 1–4 |
| All numbers, formulas, state machines, rule IDs | `01` | `R-1.1`, `R-1.2`, `R-1.3`, `R-1.14`, `R-14.2`, `R-14.6`, `R-14.8`, `R-15.1`, `R-16.5`, `R-18.2` |
| The durable save schema, migrations, envelope and integrity check | `12` | §3.2, §4.2, §12.2, §12.3 |
| The start screen's shipped entries and their disabled labels | `08` | §2.4, §2.5 |
| Whether the MVP ships anything at all for co-op | The roadmap, and the owner | `15`'s Non-goals: *"Region 4+. Challenge Mode. Co-op. All are out of MVP (`01` R-1.3)."* |
| Any actual decision among the options above | An ADR | charter §1 (`adr/NNNN-*.md`) |

**Decisions this document explicitly does not make**, listed so a future reader cannot mistake a
lean for a decision: the authority model (N1), the rollback window (N2), the input delay (N3), the
desync recovery policy (N4), the transport (§6 — lean only), the disconnect policy's timeout value
(§4.3), the guest-migration shape (§3.3 — lean only), the password KDF and its cost parameter
(§3.2), the database choice (§8.3), and whether any measurement threshold in §2.4 or §11 is met.

---

## 12. Rulebook gaps and escalations

Recorded for their owners, per `AGENTS.md` §1 (*"If prose needs a value that has no ID, that is a
rulebook gap — raise it, do not inline the number"*) and `AGENTS.md` §8 (*"When the design is silent:
… raise it as a design-doc amendment"*). **No `R-*` ID is minted here**, per `10` §16.4: *"No new
`R-*` ID may be minted to carry a seam… minting one is `01`'s owner's call, raised as a rulebook
gap."*

| # | Gap / escalation | Owner | The quoted line that raises it |
|---|---|---|---|
| **E1** | **Is there a rule for input-tick authority?** Nothing in `01` says who decides the outcome of tick *t*, or whose input wins when two arrive for the same tick. `10` §16.5 names it as one of four decisions *"that cannot be made well before the single-player sim exists and is measured"* — but "not yet" is not "no rule needed". | `01`'s owner | `10-modules.md` §16.5: *"Realtime multiplayer forces four decisions that cannot be made well before the single-player sim exists and is measured. They are the A8 list — authority, rollback window, input delay, desync recovery — and each one is a *binding* choice: it constrains every system built on top of it."* |
| **E2** | **Does co-op change R-1.2's one-seed-per-run, and must R-16.5's hash be partitioned?** R-1.2 gives a run exactly one seed; R-16.5 hashes one flat global sequence. Under co-op the hash's *detection* job is unchanged, but its *recovery* job is not: a global hash says the room disagrees and not which partition did. Whether to partition is a rulebook change (`01` owns R-16.5) and is not decided here. | `01`'s owner | `01-core-rules.md:22` — *"A run owns exactly one deterministic `runSeed` (uint32) generated from the session RNG at run start."* And `10-modules.md` §16.3 A3: *"It is **one partition**, not per-player… Under co-op this becomes a per-player aggregate and the merge order becomes a live question."* |
| **E3** | **Who allocates `runSeed`, and can a client propose one?** R-1.2 says it is *"generated from the session RNG at run start"*. Under co-op, if a client can influence the seed, the run's determinism contract is client-controlled. The rule does not say who owns "the session RNG" in a networked run. | `01`'s owner | `01-core-rules.md:22` (quoted above), read against §4.1 of this document. |
| **E4** | **R-14.2's discard rule has no networked meaning.** *"Any frame delta beyond that is **discarded, never carried**"* is justified for a local hitch; §5.4 N3 records that the justification does not transfer to a peer's late packet. The rule needs a networked restatement or an explicit carve-out — and it is R-14.2, so this is `01`'s call. | `01`'s owner | `10-modules.md` §16.3 A8 item 3, quoting `02-simulation.md:137`: *"Discarding rather than bank: … the sim falls behind real time on a hitch and drops the debt instead of compounding it."* And `10` §16.3 A8: *"That reasoning is about a local hitch and does not transfer to a peer's late packet unchanged."* |
| **E5** | **WebTransport's browser support is not verified here.** §6.1 flags it rather than asserting it. This is an external-technology fact, not a HORDEN rule, and per the honesty rules it is recorded as unverified rather than claimed. | Whoever writes the transport ADR | This document, §6.1: *"**Flagged as uncertain — verify before relying on it.**"* |
| **E6** | **No rule states the singular-player cardinality invariant, and co-op needs it restated or retired.** Already raised by `10` §16.6 G2; this document re-cites it because §4.1's room model is the first thing that would break it. Not re-litigated here. | `01`'s owner | `10-modules.md` §16.6 G2: *"**No rule states the single-player cardinality invariant.** Nothing in `01` says 'there is exactly one player entity and no rule may index by player.'"* |
| **E7** | **`12` §12.2's "no conflict resolution" becomes load-bearing the moment §3.3's *Fork* or *Adopt* shape exists**, because two records are then written for one player. `12` already names conflict resolution as *"the hard part of a future change"*; this document only records that §3.3 is where it becomes unavoidable. | `12`'s owner | `12-save.md:765`: *"**No cloud sync, no upload/download, no conflict resolution, no merge, no last-writer-wins policy across devices.** Conflict resolution is explicitly **not designed here** — it is the hard part of a future change, and designing it now would create a placeholder the MVP does not need (charter §5)."* |

### 12.1 The one-line closing argument

Everything above is an argument for doing **nothing** until §10's four measurements exist. That is
not caution; it is the same judgement `10` §16.5 states — *"Guessed netcode is worse than absent
netcode, because it constrains everything built on it"* — applied to the services around the sim.
This document's job was to make the options and their costs visible while they are still free to
choose. It has no other output.

---

## 13. Docker, container split, and compose

**POST-MVP / NOT BUILT.** Per §1.1: *"This document designs a future phase. Nothing here is built,
scheduled, or promised."* **There is no server.** There is no image in this repository, no
Dockerfile, no compose file, no registry, and no host. Nothing in this section has been built,
pulled, run, or observed — `AGENTS.md` §6 (*"Never fabricate output"*) means this section contains
no build log and no command output, because there is nothing to build. **Every claim below is a
design position, not an observation.**

### 13.1 The instruction, the rule it overrides, and the line in which it was overridden

| # | The owner's words (verbatim) | What it asks for here |
|---|---|---|
| **O1** | *"and this game server should support running in docker mode in day-1"* | A container story from the server's first line. |
| **O2** | *(choice)* *"Containerize the whole stack: client image + server image + compose."* | Both tiers containerized, not just the server. **Superseded by O3** for the server tier. |
| **O3** | *"although we're creating this game in container, but pls split each core services in diff container, and run them in a compose"* | One container per core service, orchestrated by compose. **This supersedes O2's single server image.** |

**The rule overridden — one line, as `AGENTS.md`'s preamble requires:** *O3 is a direct owner
instruction, and it overrides this document's own §2.3 recommendation that one Node process hosting
rooms in memory is the first cut's default.* This document designs the split because it was
instructed to. **It does not pretend the split is what §2.3 would have chosen.**

What that override does **not** touch, and this is the part that is not negotiable:

- **§5's prohibition on fake functionality and placeholder modules still holds.** §13 is a design of
  a future phase; it creates no module, no path, and no file.
- **§1.3 of this document still holds:** no dependency is added to the project by this section.
  Docker is named as a *contract and a deployment shape*, not as a selected dependency of a build
  that cannot exist.
- **§12's escalation discipline still holds:** this section mints no `R-*` ID and opens no new gap.
  Everything it needs from someone else is already E1–E7 or is escalated to the owner in §13.11.
  **E5 gets no twin:** Docker's own facts are not a HORDEN rule, and the same honesty that flagged
  WebTransport's support as unverified applies to any container-runtime fact asserted here.

### 13.2 What "day-1 Docker" can and cannot mean — the three-way distinction

O1's phrase cannot mean *"a Dockerfile exists today"*. There is no server for it to build; a
Dockerfile written now would be a placeholder module in file form, which `AGENTS.md` §5 forbids in
the same sentence it forbids placeholder modules. So the instruction is read as three **distinct**
things, and **every part of §13 carries exactly one of these labels.** A reader must never mistake a
contract for a shipped Dockerfile.

| Label | What it is | When it can be true | Where §13 uses it |
|---|---|---|---|
| **(i) CONTAINER CONTRACT** | The shape constraints the server must satisfy **from its first line** — the things that are cheap now and expensive later. Binding on the phase, not a deliverable of it. | **Now.** These are design constraints on a design that does not exist yet, which is exactly what this document is for. | §13.3 (as verdicts), §13.4 |
| **(ii) CONTAINER-READY ARCHITECTURE DECISION** | A decision made *because* the deployment shape is known — e.g. no durable state on the container filesystem, so scaling is a replica count. | **Now**, as a decision. It constrains design, and it is recorded here so it is not rediscovered. | §13.4's statelessness and filesystem rules; §13.8's Redis answer |
| **(iii) BUILDABLE ARTIFACT SET** | Dockerfile(s) + a compose file, specified as a **deliverable of the server phase**. | **Not now, and unbuildable until the phase starts.** Specified below so the phase has a target; **not written**, because writing it now produces files that build nothing. | §13.5, §13.6, §13.7 |

**The rule this table creates:** nothing in §13 may be described as tested, verified, run, or
working. §13.5 describes a topology in prose and tables; it does not paste YAML that has never been
parsed. §13.6 describes an image layout; it does not claim a base-image tag is pinned.

### 13.3 The service split — one container per role, and what each boundary actually costs

**CONTAINER CONTRACT (i), derived from O3.** §2.1 names four roles and §2.2 asks of each *"must it be
a separate process?"*. O3 answers that question by instruction. This section asks the question that
is still open and still worth answering: **does the design demand this boundary, or is it a valid
packaging choice that buys nothing at first-cut scale?** Both answers are legitimate. Conflating them
is not, because only the first kind of boundary pays for itself.

**The central tension, stated plainly rather than papered over.** §2.3 says *"For a first cut, one
Node process hosting rooms in memory is likely sufficient, and should be the default until a
measurement says otherwise."* §2.2 says the session/room manager *"is a table plus a policy"* whose
split *"buys a hop and a failure mode"*, and that auth *"becomes a service when a second process …
needs to validate a token"*. §8 answers *"is Redis needed?"* with **no**. **A per-service container
split is therefore more infrastructure than §2.2 and §2.3 recommend, and §13 says so instead of
retrofitting an argument that would make the recommendation look prescient.** The owner's instruction
outranks the document's convenience; the document's obligation is to price the instruction honestly.

**The measurement that would settle this** is §2.4's M-topo-1 through M-topo-3, and it has not been
taken — §10 says the phase's first deliverable is *numbers*, not services. So every verdict below is
a **design judgement made before its own evidence**, and is labelled as such.

| Service | Role (§2.1/§2.2) | Verdict | What it owns | What it must **not** hold | Cost of the boundary |
|---|---|---|---|---|---|
| **Client image** | The browser tab — `render` + `ui` + the L2 `sim` (`10` §16) | **Owner-directed packaging**, and weaker than that (§13.7). | The static build output of the Vite/Three.js bundle (`charter` §2.5 names the stack; §13.6 names the image class). Nothing else. | Any secret, any server credential, any authoritative state. It is the **untrusted** side of §9.1's trust boundary — §9.1: *"The server must not trust the client beyond the `InputFrame`."* A secret in this image is a published secret. | **A hop for every player, plus a second deployable to keep in sync with the server's protocol.** Developers are, by assumption, on the same host as the static server; real players are not. In production this boundary is often a CDN, at which point the container is not the thing serving it (§13.7). |
| **Sim Host** (authority) | §2.1 — one authoritative `stepSim` per room, ticking the room's `runSeed` | **Required by design — the only unconditional one.** | The room's live simulation state: entities, components, the `runSeed` (`01` R-1.2), the input stream, and the authority decision of §5.4 N1. | Durable data of any kind. §7.1 places run-in-progress room state in *"the sim host's memory (§2.3), not a database"* — a container filesystem, including a writable layer, is not memory, and §13.4 forbids it standing in for one. | **None at first-cut scale, and this is the point.** §2.1 already draws the sim host as the authority that clients talk to (§6.2's justification 1: *"Clients talk to a server (§2.1), not to each other"*). The boundary already exists in the design; the container merely names it. **Its cost arrives with replicas, not with the container:** two sim hosts means room ownership crosses a process, which is §8's R1 trigger and §2.4's M-topo-4 answer. |
| **Session/Room Manager** | §2.1 — *"who is in which room"* | **Owner-directed packaging.** | The room registry: room id → (players, seed, tick, host process). The lobby policy of §4.5, if a lobby is ever built. | Room simulation state. It holds a *reference* to where a room runs, never the room. Duplicating state it does not own would create the consistency question §2.3 says one process avoids. | **One network hop per room lookup, answered locally today.** §2.2 is explicit: co-locating it *"makes 'which process owns room R' a local variable rather than a network call. Splitting it early buys a hop and a failure mode."* The failure mode is the sharper cost: **an unreachable room manager now fails joins while healthy sim hosts sit idle.** §2.3 also notes one process gets *"One `runSeed` per room, trivially… across processes it is a coordination problem (see §8)"* — this boundary is what creates that problem, and §13.8 records it as **not** yet Redis's. |
| **Auth** | §2.1 — identity, tokens; §3.2: *"credentials live ONLY here"* | **Owner-directed packaging at first-cut scale; required the moment a second process validates identity.** | Credentials (§3.2), the token signing key, the guest→account migration of §3.3, and `10` §15 D7's `SaveBoundary`-shaped account record when accounts exist. | Any client-side copy of credentials (§3.2 forbids it), and any game state. | **This is the one whose cost is not merely a hop — it is a trust boundary that must be crossed on a clock.** §2.2: auth *"becomes a service when a second process — another sim host, an HTTP edge, a matchmaker — needs to validate a token without holding the signing key or the user table."* Splitting it makes validation a network call on the join path, and an auth outage becomes a **cannot-play** rather than a **cannot-log-in**. It also **creates §8's R4 trigger by construction** (see §13.8). |
| **Persistence** | §2.1 — *"durable, account-scoped data behind a `SaveBoundary` impl"* | **Required by design as a storage engine; owner-directed as a container** — but it is not a service this document designs. | Durable account records (§7.1). §7.2: *"a server-backed profile is a new `SaveBoundary` implementation"* — the seam already exists via `10` §11. | Live room state (§7.1). Anything reconstructible from the seed and the input log. | **One hop and one ordered startup dependency.** §2.2 already prices the boundary: *"Separate as a storage engine, not necessarily as a service… a deployment choice with no design consequence at first-cut scale."* Its real cost in compose is **startup ordering** (§13.5): the sim host must not believe it is ready before storage can answer, and `depends_on` does not promise that (§13.4). |

**What the split buys, said kindly, because it is not nothing.** A per-service split makes the
*shape* of the eventual system legible from the first commit: the failure domains are named, the
configuration surface is enumerable, and a future §2.4 measurement can be answered by adding a
replica rather than by carving a process apart. **That is a real return, and it is a return on
*deployability*, not on coupling.** No boundary in the table above removes a coupling that exists at
first-cut scale; the sim host's verdict is *required by design* because §2.1 already decided it, not
because containerizing it changed anything.

### 13.4 The container contract — what every service image must satisfy

**CONTAINER CONTRACT (i) for items 1–4 and 6; CONTAINER-READY ARCHITECTURE DECISION (ii) for item 5.**
These are constraints the server satisfies from its first line. They are written now because each is
cheap to honour in new code and expensive to retrofit — which is the whole content of O1's *"day-1"*.

**1. Stateless per room where it must be, so replicas scale — tied to §2.3 and the verdict table.**

| Service | Stateless? | The precise meaning here |
|---|---|---|
| Sim Host | **No, and it must not be.** | A room *is* live state (§7.1). The correct claim is narrower: **a sim host is stateless *between* runs and disposable *after* one.** Any room in flight is pinned to one process for its lifetime. This is what makes a sim-host replica count a *capacity* knob, not a *resilience* knob — losing the process loses its rooms, exactly as §2.3 and §4.4 already state. |
| Session/Room Manager, Auth | **Yes.** | Nothing they hold survives a restart that must not. If a restart required recovery of state they hold, that state was in the wrong service — §2.3 and §8 both say one process avoids that question, and this contract keeps it avoided. |

**Scaling consequence, stated honestly:** "stateless" here buys *replica count*, and for the sim host
it does **not** buy availability. A replica count that hides a room's death is fake functionality
(`AGENTS.md` §5). §4.4 remains the position on host loss: *"a room dies with its host, and the players
are told."*

**2. Configuration by environment variable, never baked into an image.** The **classes** of
configuration are named here; **no value is chosen here**, and no default is invented.

| Class | Owner of the value | Why it must not be baked |
|---|---|---|
| **Listen port** | The compose file / the platform (§13.5) | A port is a deployment fact. Baking it makes one image per port. |
| **Log level / verbosity** | The operator | A debugging aid must not require a rebuild. |
| **Peer service addresses** (where the auth, session and persistence services are) | The orchestration layer | Service discovery is a deployment fact; an image that hard-codes a hostname is an image that only runs in one compose file. |
| **Future secret source** (a token signing key, a database credential) | **Not this document** — §3.2 owns credentials and the KDF, and §12 already records that the password KDF and its cost parameter are undecided. | The contract is only that a secret arrives **by injection at run time** and is never copied into a layer. `AGENTS.md` §7 is the reason this is a contract rather than a convenience: anything touching a live system needs the owner's explicit approval, and a baked secret is one that cannot be rotated without a rebuild. |
| **Content version** | `01` R-16.8 folds it into the hash seed | It must be observable by the deployment, not by reading the image. R-16.8: *"a content change invalidates old replay hashes deliberately rather than silently."* A client and a server on different content versions must be able to say so. |

**3. No durable state on the container filesystem.** §7.1's split makes this a requirement rather
than a preference: durable account data lives in a database behind `SaveBoundary` (§7.2), and
run-in-progress state lives in the sim host's memory. **The container's writable layer is neither.**
Two consequences worth writing down, because both are silent failures:

- **A container that writes saves to its own filesystem loses them at the next deploy**, and the
  deploy will look like it worked.
- **Therefore the split's replica count stays honest:** if a service needed a writable local disk to
  be correct, it could not be scaled by adding replicas, and §13.3's "scaling is a replica count"
  claim would be false.

This is the sense in which the section is an **architecture decision (ii)** rather than only a
contract: it was made *because* the deployment shape is known, and it constrains the design.

**4. Graceful shutdown — SIGTERM mid-run, and the options.**

This is the item O3 makes genuinely new. **A room in progress is live state (§7.1), so a container
being told to stop is not an abstract lifecycle event — it is §4.3's disconnect question arriving
with the players still connected.** `SIGTERM` is the only signal a container runtime is obliged to
send, and there is no rule anywhere in `01` about it: `R-14.5` covers `visibilitychange → PAUSED`
(*"On `visibilitychange → hidden` the session force-enters `PAUSED`"*), which is the *local* analogue
and does not transfer.

Stated as options, with the deciding factor — **and no mechanism invented**:

| Option | What happens to the players in the room | Honest cost |
|---|---|---|
| **A — Refuse to stop while a room is live** | They keep playing; the runtime's grace period expires and it is killed anyway. | **This is not an option; it is a deferred kill.** Naming it is the point: without a decision, the default behaviour *is* an abrupt termination, and every player's experience of it is a dropped connection indistinguishable from a crash. |
| **B — Stop accepting joins, finish the run, then exit** | They finish the run they are in. New players are routed elsewhere. | Longest possible shutdown. The grace period must exceed a run's worst-case remaining duration, which is bounded by rules this document does not own (`R-1.11`'s terminal outcomes). It also makes a rolling deploy as long as a run. |
| **C — Signal the room, then end it after a bound** | The room is told to stop, players are informed in-band, and the run ends at a defined point. | Fast and honest, but it ends a live run for people who did nothing wrong. **This is a product decision about someone's run, not a lifecycle detail.** |
| **D — Reuse §4.3's disconnect policy per player** | The room pauses (`Hold`) for the departing players, and the container exits. | Only expressible because §4.3's `Hold` already exists in `R-1.14`'s single `PAUSED` state. **But it answers the wrong question:** every player is leaving at once, so the pause has nobody to wait for. |

**The deciding factor, and it is not a preference: there is no way to make a live room survive its
own host (§4.4), so the only question is *how the players are told*.** Two facts decide which option
is correct, and **neither is available yet**:

1. **How long a run can last** — this bounds option B's grace period, and it is `01`'s (`R-1.11`'s
   terminal outcomes), not this document's.
2. **Whether a rolling deploy may end a live run** — this is a **product** decision, and per §4.4 it
   is the same question as "how bad is host loss?", whose deciding measurement is *"host-loss
   frequency in a realistic soak."*

**Therefore §13 selects no option and chooses no timeout.** What it does decide is the part that is
this document's to decide: **an abrupt `SIGTERM` with rooms live is a defect, not a default** — the
same claim `AGENTS.md` §5 makes about a control that renders but does nothing. The mechanism arrives
with the server phase, and this is escalated as **E8** in §13.11.

**5. Health and readiness — what an orchestrator can observe, and the trap in `depends_on`.**

Two different questions, and conflating them is the most common way a compose stack starts "cleanly"
and serves nothing:

| Probe | The question | What it must **not** be |
|---|---|---|
| **Liveness** | Is this process still making progress? | Not a dependency check. A sim host whose auth service is unreachable is *alive* — it should not be restarted into a crash loop because a neighbour is down. |
| **Readiness** | Should traffic be sent here *now*? | Not a liveness proxy. A sim host holds rooms; restarting it because it was briefly "unready" destroys live runs (§4.4). **Readiness gates admission; it must never trigger termination.** |

**`depends_on` does not make a service ready — and this is the trap worth naming explicitly.**
Compose's `depends_on` (in its short form) sequences **container start**, not **service
availability**. The container may be running while the process is still binding a socket, still
loading configuration, or still failing to reach its own dependency. A compose file that relies on
`depends_on` alone produces a startup race in which the first join after `up` fails and every
subsequent one succeeds — the hardest possible failure to diagnose, because it looks like a flake.
**Readiness is the answer:** the service itself must expose or signal that it is able to serve, and
the stack must gate on that rather than on the fact that a process was spawned.

**This is a contract, and it is deliberately mechanism-free.** Which readiness signal — a port
responding, a health endpoint, or a runtime-native readiness primitive — is a decision for the phase
that has something to probe, and §12 E5's honesty applies to any claim about a specific runtime
feature. **No endpoint is specified here; no path is invented.**

**6. Ports — one exposed port per service.**

§6.2 chose WebSocket over an HTTP upgrade, and §6.2's justification 2 is the one that decides this:
*"§2.3's one-process first cut is a Node process. A WebSocket listener is compatible with it; TURN is
not a thing you can skip when WebRTC's direct path fails."* The transport therefore needs **one
listener**, and §6.2 already notes it *"can serve HTTP and reuse the port"*.

| Service | Exposed ports | Why |
|---|---|---|
| Sim Host | **One.** | §6.2's WebSocket listener. §6.1's row for WebSocket: *"Lowest. One listener; the same process can serve HTTP and reuse the port."* Adding a second port for a second protocol would be a transport decision this document has not made (§6.4 states the condition under which the transport changes, and a *second* port is not that change — it would be a second transport). |
| Session/Room Manager, Auth, Persistence | **One each**, and only where a caller must reach it. | Any of these being reachable on two ports means two APIs, and two APIs on one service is the beginning of the split that §13.3 says buys nothing. |
| Client | **One** (the static server). | §13.7. |

**The rule, so it is checkable: a feature that appears to need a second exposed port is a design
change, not a compose change.** §6.1's comparison table already prices the one candidate that would
want one (WebRTC's signalling and TURN), and §6.4 names the condition under which that becomes the
answer.

### 13.5 The compose topology — described, not pasted

**BUILDABLE ARTIFACT SET (iii) — specified here, written when the server phase starts, unbuildable
today.** This subsection is a specification of what the compose file must express. **It is not the
file.** Pasting YAML that has never been parsed would be the exact failure mode §13.2 exists to
prevent, and it would read as verified configuration when it is nothing of the kind.

**The services, their roles, and their declared dependencies:**

| Compose service | Image | Exposed to the host? | Declared `depends_on` | Restart policy | Why |
|---|---|---|---|---|---|
| `sim-host` | Server image (§13.6) | **Yes** — one port, the WebSocket listener (§13.4 item 6) | `auth`, `session-manager` | Restart on failure | §13.3's only *required-by-design* boundary. **Restarting it destroys its live rooms** (§4.4) — the policy must not be read as resilience. |
| `session-manager` | Server image | **No** — reachable only on the compose network | *(none)* | Restart on failure | It holds a registry and no durable state (§13.4 item 1). It is a dependency of `sim-host`, never the reverse. |
| `auth` | Server image | **No** — reachable only on the compose network | *(none)* | Restart on failure | §3.2 keeps credentials **only** here. It is the one service whose absence is felt on the join path (§13.3). |
| `persistence` | **Its own image or an upstream one** — §8.3 does not choose the engine | **No** | *(none)* | Restart on failure, **plus a volume** — see below | §7.1's durable account records. Verdict in §13.3: required as a storage engine, owner-directed as a container. |
| `client` | Client image (§13.6/§13.7) | **Yes** — one port | `sim-host` *(for developer convenience only; see the warning below)* | Restart on failure | §13.7's honest answer about whether this earns its place. |

**`depends_on` and the startup race — repeated here because this is where it bites.** The table's
`depends_on` column expresses **ordering of start**, per §13.4 item 5, and **`depends_on` does not
make a service ready.** The client's `depends_on: sim-host` is listed for developer convenience —
it makes the stack come up in a sensible order — and it **must not be described as "the client
waits for the server"**, because it does not do that.

**Volumes.** The design intent is **no volumes except possibly one for durable data**, and §8 is why
most of the tempting ones are absent:

| Candidate volume | Verdict | Reason |
|---|---|---|
| Redis / shared session store | **Absent.** | §8's answer stands: *"Needed for a first cut? **No.** One process, rooms in memory, nothing shared."* §13.8 revisits this and changes nothing. |
| Room/run state | **Absent.** | §7.1: run-in-progress state is *"the sim host's memory (§2.3), not a database."* §13.4 item 3 forbids the filesystem standing in for it. |
| Durable account records | **Possibly one, when accounts exist — and it is the only candidate.** | §7.1 places the durable account record in the server DB, *"It must survive the device. That is the entire reason it is on the server."* A database whose data dies with its container contradicts its own reason for existing. **Justified, but only for the `persistence` service, and only once that service exists.** |
| Source, `node_modules`, build output | **Absent, and their presence would be a defect.** | §13.6: those belong to the build stage. A bind mount of the source over a runtime image is a development convenience that quietly makes the image untested. |
| Logs | **Absent.** | Container logs are the runtime's job. A log volume is a second, worse logging system. |

**`docker compose up` — what it gives a developer, stated without overselling.** It gives **one
command that brings up the topology §13.3 describes**, with each service's configuration supplied
by environment (§13.4 item 2) rather than by editing files. That is the whole return: **a
reproducible shape.** It gives no netcode, no players, no evidence that any part of §17 works
(§13.9). And it gives nothing at all until the server phase exists — today, `docker compose up`
against this repository would have no server image to start.

### 13.6 Image layout — build stage versus runtime stage

**BUILDABLE ARTIFACT SET (iii).** Described as a shape; **no Dockerfile is written, and no
base-image tag is asserted as pinned.**

**Both tiers use a multi-stage build, for the same reason: the build toolchain is not a runtime
dependency.** What the runtime stage must **not** contain is therefore the more important half of
this table.

| Stage | What it holds | The rule |
|---|---|---|
| **Build stage** | The toolchain, the full dependency set (**including dev dependencies**), the source, the tests, and the type definitions. For the client, the bundler (`charter` §2.5 names the stack) producing the static output. | Everything expensive and disposable. **Nothing from this stage is needed to run.** |
| **Runtime stage** | The runtime only: the compiled/bundled output, **production dependencies only**, and nothing else. | Started by a single defined entrypoint. |

**What must NOT appear in the runtime stage, and why each is a defect rather than an inefficiency:**

| Excluded | Why it is a defect, not just slack |
|---|---|
| **Dev dependencies** | They are attack surface, they enlarge the image, and — the real reason — **a test runner present in a runtime image is an invitation to treat the image as a test environment.** |
| **Tests** | Per `AGENTS.md` §4, *"Tests protect rules, not lines"*, and they run in the build stage where they can fail the build. A test directory in a runtime image cannot fail anything. |
| **Source maps** | They publish the original source. For the client this is a real consideration, and it is the one exclusion here that a developer will want to reverse deliberately rather than by accident. |
| **Source (server)** | If the runtime stage can read the source, the build stage was decorative and the tested artifact is not the shipped one. |
| **Secrets and configuration** | §13.4 item 2. Configuration is injected at run time; a value in a layer cannot be rotated without a rebuild. |

**Base-image class, and the pin question, answered honestly:**

- **Server:** the **Node runtime class**, per §2.3 (*"one Node process hosting rooms in memory"*) —
  a slim/runtime variant of an official Node image, matching the major version the repository pins.
  **The specific tag is a build-time decision, not a design decision**, and this document does not
  assert one. `charter` §2.5 sets the precedent exactly: *"Exact versions are pinned in
  `15-roadmap.md` Phase 0 and are not decided in this design pass."*
- **Client:** a **static-file server class** — something that serves a directory. Deliberately the
  smallest possible thing, for the reason §13.7 gives.

**One unresolved fact, named rather than assumed.** The client needs a **browser**; the server does
not. That much is certain, and `AGENTS.md` §4 is emphatic that the sim must run with *"no WebGL
context and no browser"* — the server tier's headless requirement is therefore already a project
rule. What is **not** decided here is whether any part of the test suite runs inside a container at
all: the client's browser-facing tests need a browser runtime, and whether that is a container, a
host-installed browser, or a hosted runner is `14-testing.md`'s and `15`'s question. **It is
recorded as an open question rather than settled by an image choice**, and it is escalated as
**E10** in §13.11.

### 13.7 Does the client image earn its place?

**Honest answer: it is useful for local and developer parity, and it is unnecessary in production.**
That is the whole answer, and it is worth separating the two because they are decided by different
things.

| | Verdict | The reason |
|---|---|---|
| **Local / developer parity** | **Earns its place.** | After a client build, the bundle is a directory of static files. Serving that directory from a container means the developer's stack has one entry point and one command, and the client is exercised under the same network shape as everything else. That is a real convenience and it is the actual return on O2's *"client image"* half. |
| **Production** | **Does not earn its place, on its own merits.** | The build output is static files. Static files are what a CDN is for. A container serving a static directory adds an origin to operate, a process to patch, and a hop between the player and bytes that could be at the edge — **and it buys nothing the CDN does not already do better.** A container is also a poor fit for the client's natural distribution: it is the one artifact where being *closer to the user* is the entire game. |

**What the client image must never be asked to do**, restated from §13.3 because this is where
someone will try: it **must not** hold a credential, a signing key, or authoritative state. §9.1's
trust boundary is the reason, and a client image is the most published artifact in the stack. The
`charter` §2.3 layer model already has the client running `render`, `ui` and the L2 `sim`; a
server secret inside that bundle would be a secret given to every player.

**So the honest disposition:** the client image is a **development-parity artifact** under O2, and
for production **the static output should be hosted rather than containerized** — which is a
deployment decision, and per `AGENTS.md` §7 a hosting decision is the owner's (escalated as **E9**
in §13.11). Building the image anyway is a legitimate choice for consistency; **describing it as a
production requirement is not.**

### 13.8 Does the split tempt a shared session store? §8's answer stands, unchanged

**Short answer: no, and this section does not reverse §8.** §8.4's row is *"Needed for a first cut?
**No.** One process, rooms in memory, nothing shared."* O3 changes the *packaging* of the roles; it
does not change what they hold, and §13.3's table is explicit that the Session/Room Manager holds a
registry and **not** room state, that Auth holds credentials and tokens, and that neither holds
anything the other needs to read per request.

**The one place the temptation is real, and the reason it still fails.** §13.3's split creates
exactly the arrangement §8's **R4** trigger describes:

> **R4** | **A session store shared by more than one service.** | When §3's auth becomes a separate
> process that sim hosts must validate against, session lookup is shared and latency-sensitive. Note
> the honest alternative: **a signed, stateless token needs no session store at all**, and is often
> the better answer to R4 — a store is only needed if sessions must be *revocable* immediately.

**That alternative is §8's own position, and §13 agrees with it rather than improving on it.**
Separate Auth and Session containers make the session question *visible*; they do not make a store
*necessary*. A token that a sim host can verify against a public key — without reaching Auth, and
without a shared lookup — leaves nothing to store. **The split therefore makes Redis tempting
without making it needed, and the correct response is to say so rather than to fit it "while we are
here"** (`AGENTS.md` §5: *"Do not add capabilities nobody asked for."*)

**§8's trigger conditions, re-examined against the split — none fires:**

| §8 trigger | Does O3's split fire it? | Why |
|---|---|---|
| **R1** — rooms span multiple processes | **No.** | A split into *services* is not a split of the *sim host* into peers. §8.2 is precise: Redis becomes relevant *"only once those processes must agree on something"*, and R1 is triggered by §2.4's M-topo-1/2/3 forcing a **second sim host** — a *measured* topology change that has not been measured (§10). |
| **R2** — a shared matchmaking queue | **No.** | §4.5 already leaned to **direct join** for a first cut, and O3 did not ask for matchmaking. §8.2 calls R2 *"a trigger rather than a given"* precisely because §4.5 leans away. |
| **R3** — cross-node notification | **No.** | The services here are not peers that must notify one another; they are a dependency chain (§13.5). One process's event reaching another is a request, not pub/sub. |
| **R4** — a session store shared by more than one service | **The split creates the shape, and the stateless token is the answer.** | Quoted above. **§8 already decided this**, and §13 records the agreement in writing so a later reader does not read the new containers as a silent reversal. |

**What would change §8's answer — the condition, stated so this section is falsifiable.** §8's
**R1**, on §2.4's measurements, and nothing in §13. If a second sim host is ever forced by M-topo-1
through M-topo-3, R1 becomes true and §8's answer is reopened **by §8's own terms**. §13 adds no
trigger of its own, mints no rule, and opens no gap: **the infrastructure question belongs to §8,
and this section only reports that the split did not move it.**

### 13.9 What day-1 Docker does not buy — bluntly

**Containers give reproducibility and deployment shape. That is all they give.**

- **No netcode.** §5 designs an option set and selects nothing; §5.2's lockstep is a *lean*, not an
  implementation. A container cannot make six players agree on a state hash.
- **No scale.** §2.3's first-cut argument is one process hosting rooms in memory, and §2.4 names the
  measurements that would change it. **A compose file is not a measurement.** Running five containers
  is not five times the capacity when one of them holds all the live rooms.
- **No latency improvement.** A container adds network hops (§13.3) and removes none. §10's M4 — the
  actual round-trip distribution — is *"the only one that cannot be taken from this machine"*, and
  Docker does not take it.
- **No availability.** §4.4 stands unchanged: a room dies with its host, and the players are told. A
  restart policy restarts a process; it does not bring back a run.
- **No evidence that any of this document works.** §10 is explicit that the phase's first deliverable
  is *numbers, not services*: *"a future milestone that starts by building a login server has the
  order wrong."* §13 does not change that ordering, and §13.10 says so.
- **No performance headroom.** `13` §15a.2's warning — headroom is *"derived, not additive
  capacity"* — is unaffected by where the process runs.

**And the sentence that matters most: a container running nothing is a container running nothing.**
Today there is no server, so there is no image, no build, no `docker compose up`, and no output this
document could honestly show. **Nothing in §13 has been run, and no part of it should be read as
having been run.**

### 13.10 The ordering constraint — when this becomes real

**§13 is unscheduled, and it becomes real only when the server phase does.**

`15`'s ladder is the authority on phases, and its M5 non-goals are unambiguous: *"Region 4+.
Challenge Mode. Co-op. All are out of MVP (`01` R-1.3)."* `01` R-1.3 declares co-op out of MVP, and
§1.2 of this document lists the triggers under which it is even *read* — none of which is the
existence of this document. **So the Docker artifacts of §13.5 and §13.6 are written when the server
is written, and not before.**

**Therefore, in order:**

1. **§10's four measurements**, which need no server (§10.2: *"The phase's first deliverable is
   *numbers*, not services"*).
2. **The owner's co-op decision** — §1.2's T1 — and an ADR for the decisions §11 lists as not this
   document's.
3. **The server phase**, whose first line already satisfies §13.4's contract, because that is what
   *"day-1"* is allowed to mean here.
4. **The images and the compose file** (§13.5–§13.6), which are **unbuildable until step 3 exists.**

**What can be done now, and is the only thing §13 asks for today:** keep the contract in §13.4 true
as the server is designed. **That is (i) and (ii) — a contract and an architecture decision — and it
is deliberately not (iii).** The deliverables of this section are constraints, not files.

### 13.11 Escalations — owner decisions required

Recorded here rather than added to §12's table, because **§12's E1–E7 are rulebook and design owners'
questions**, while these are the owner's. **No `R-*` ID is minted, no gap is opened, and none of
these is decided here.** Items marked **live system** are `AGENTS.md` §7 questions — *"Anything
landing on a live system needs the coordinator to get the owner's explicit approval first"* — and
**the owner's explicit approval, not this document's recommendation, is what unblocks them.**

| # | Escalation | Owner | The quoted line that raises it |
|---|---|---|---|
| **E8** | **What happens to a room when its container is told to stop?** §13.4 item 4 states the options and the deciding factor and **selects none**, because the deciding facts are a rule this document does not own (`R-1.11`'s terminal outcomes bound the shutdown window) and a product decision about whether a rolling deploy may end a live run. Until it is answered, the default behaviour is an abrupt `SIGTERM` with rooms live. | **Owner** (product), with `01`'s owner for the run-duration bound | This document, §13.4: *"an abrupt `SIGTERM` with rooms live is a defect, not a default"*, and §4.4: *"a room dies with its host, and the players are told."* |
| **E9** | **What is the target hosting environment, and does the client get hosted statically?** §13.7's honest answer is that the client image is useful for developer parity and unnecessary in production, where static hosting is the natural fit. Which host, and whether that is a CDN, an object store, or the compose stack itself, **is a live-system question** (§13.5's ports and §13.6's image class follow from it). | **Owner** — live system, `AGENTS.md` §7 | `AGENTS.md` §7: *"Anything landing on a live system needs the coordinator to get the owner's explicit approval first — installs, cron, config changes, a first production run, deploying."* And §13.7: *"the static output should be hosted rather than containerized."* |
| **E10** | **Where do the container images live, and does any test run inside a container?** A registry is a shared system with its own credentials and retention; a browser-based test runner needs a browser, and §13.6 records that this document does not choose where one comes from. | **Owner** — live system, `AGENTS.md` §7; `14`'s owner for the test-runner half | `AGENTS.md` §7, quoted above. And §13.6: *"whether that is a container, a host-installed browser, or a hosted runner is `14-testing.md`'s and `15`'s question."* |
| **E11** | **Is a domain name, and TLS, in scope for the first deploy?** §6.2's WebSocket recommendation assumes a `wss` endpoint reachable by players, and §3.2's credential handling assumes the connection is not plaintext. Neither a domain nor a certificate is designed here, and **both are live-system artifacts** — they exist on infrastructure the owner does not own. | **Owner** — live system, `AGENTS.md` §7 | `AGENTS.md` §7: *"'Live' means any host the owner does not own, or any shared environment."* |

**What is explicitly *not* escalated, so the escalation list does not grow by reflex:** the service
split itself (O3 is a decision the owner has already made, and §13.3 designed it as instructed), and
Redis (§8 answered it, §13.8 confirmed the answer, and no new trigger fired). **Neither needs an
owner decision; both needed a written position, which is what they now have.**
