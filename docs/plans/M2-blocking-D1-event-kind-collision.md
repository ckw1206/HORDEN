# M2 blocking defect D1 — `GameEvent`'s discriminant collides with four catalogue payloads

**Found by:** the M2 coordinator while verifying T24's truncated output. **Not** a worker's claim — I
reproduced it with `tsc` and pasted the errors below.

## The defect

`src/core/events/index.ts:184-188` defines the event envelope as an **intersection**:

```ts
export type GameEvent<K extends EventKind = EventKind> = {
  kind: K;          // the discriminant
  tick: number;
} & EventPayload[K];
```

Four entries of `EventPayload` — the catalogue owned and frozen by **`02-simulation.md` §8.2** — declare
their own payload field named **`kind`**:

| Line | Entry | Payload `kind` |
|---|---|---|
| 103 | `EntitySpawned` | `kind: EntityKind` |
| 117-122 | `StatusApplied` | `kind: StatusKind` |
| 123 | `StatusExpired` | `kind: StatusKind` |
| 158 | `TelegraphStarted` | `kind: string` |

The intersection collapses the discriminant to `never`, so **these four events cannot be constructed
type-safely at all.** Measured, with `tsc` over a probe file:

```
src/sim/__probe.ts(10,14): error TS2322: Type '"StatusApplied"' is not assignable to type 'never'.
src/sim/__probe2.ts(5,14): error TS2322: Type '"StatusApplied"' is not assignable to type 'never'.
src/sim/__probe2.ts(6,14): error TS2322: Type '"StatusExpired"' is not assignable to type 'never'.
src/sim/__probe2.ts(7,14): error TS2322: Type '"EntitySpawned"' is not assignable to type
                                   '"EntitySpawned" & { readonly __brand: "EntityKind"; }'.
```

`EntityKind` is branded, so that one is doubly unsatisfiable. `TelegraphStarted` widens to
`"TelegraphStarted" & string` — which **is** satisfiable, and therefore fails *silently* rather than
loudly: a consumer reading `event.kind` gets the event name, and the telegraph's own kind is
unreachable.

## Why this is not a worker's bug

`02` §8.1/§8.2 owns the catalogue and is **frozen** (`AGENTS.md` §1). The generated TypeScript is a
faithful transcription of it — I checked each row against §8.2's tables, and the payloads match. **The
defect is in the owned artifact, not in the transcription.** `AGENTS.md` §1: *"When two documents
disagree about a shared artifact, the owner wins and the consumers conform."* Here the owner's own
shape is internally inconsistent, which §8 covers (*"when the design is wrong"*): quote the line, state
the reality, propose the correction, **do not silently diverge**.

## How it surfaced

T24 (statuses) was implementing `R-8.4`'s stacking table and needed to emit `StatusApplied`. Its worker
hit a **context-length truncation** mid-fix and left `src/sim/systems/status-effect-system.ts:103` with
a duplicate `kind` property and an `as never` cast — a **cast that suppresses exactly the compiler error
that identifies this defect.** That is how a real design defect survives: the workaround is one keyword
long, and it makes the type system stop complaining.

**I am recording the truncation as a failed worker (§2) and keeping its code**, because the code is
otherwise sound (45 files / 419 tests pass, lint clean) and the defect it exposed is worth more than a
clean re-run would have been.

## The three candidate fixes — owner's call

**Option A — rename the payload field (recommended).** Change `kind` → `statusKind` / `entityKind` /
`telegraphKind` in `02` §8.2's table and in `src/core/events/index.ts`. **Cost:** a payload field rename
in a frozen catalogue; every consumer that reads `event.kind` for these four events updates. **Benefit:**
the envelope keeps the obvious discriminant name, the type becomes satisfiable with no cast, and the
inconsistency cannot recur because `kind` is then reserved for the envelope. This is the smallest change
that removes the *class* of defect rather than one instance.

**Option B — rename the discriminant** (e.g. envelope `kind` → `type`). **Cost:** touches **every** event
consumer, not four, and contradicts `02` §8.1's own prose if it names the field. **Benefit:** none over A.

**Option C — keep `kind` and let colliding entries carry the payload under a nested object.** **Cost:**
asymmetric payload shapes, and every consumer needs a branch. **Rejected.**

**Recommendation: Option A.** It is reversible, it is confined to the four colliding rows, and it fixes
the silent `TelegraphStarted` case as a side effect.

## What is blocked, and what is not

- **Blocked:** anything that **emits or consumes** these four events with a type-safe payload —
  `StatusApplied`/`StatusExpired` (T24's status system, T25's projectile status application),
  `EntitySpawned` (M4's spawn director), `TelegraphStarted` (M6's telegraphs).
- **Not blocked:** the damage pipeline (T21, emits `DamageDealt`, which does **not** collide), targeting
  and collision (T23), the rule-coverage checker, and all of M1.
- **Workaround in place:** the `as never` cast at `status-effect-system.ts:103`, which is honest about
  being a workaround and is the exact thing this document proposes to delete.

## Why I am not choosing unilaterally

`AGENTS.md` §8 permits the coordinator to take the minimal reversible option and record it as the
owner's call **when the owner does not answer before the task's next dependency.** That condition is not
yet met — T24's statuses work today behind the cast, and the next consumer is T25. **If the owner has not
answered by the time T25 needs to emit a status event, I will take Option A and record it as the owner's
call**, per §8, rather than stalling the milestone.


---

# D1 / Q-23 — RESOLVED by the coordinator: the owner's artifact is **internally** contradictory

I previously escalated this as an owner question. **It is not one** — the contradiction is inside a
**single owning document**, and `AGENTS.md` §1 tells me how to settle that.

## The two halves are both `02-simulation.md`

**The envelope, `02` line 523** (in §8.1's TypeScript block):

```ts
type GameEvent<K extends EventKind = EventKind> = { kind: K; tick: number } & EventPayload<K>;
```

**The catalogue rows, `02` §8.2** — four rows, exactly as the original finding said:

| Row | Payload |
|---|---|
| `EntitySpawned` | `handle, kind: EntityKind, tick` |
| `StatusApplied` | `targetHandle, kind: StatusKind, stacks: u8, sourceHandle, tick` |
| `StatusExpired` | `targetHandle, kind: StatusKind, tick` |
| `TelegraphStarted` | `handle, kind, windupTicks: u32, tick` |

**Both halves are the same document**, so there is no owner-versus-consumer conflict to escalate. `02`
§8.2 contradicts `02` §8.1, and the resolution is to amend the **owner** so it stops contradicting itself.

## Measured severity, per row — they are not all the same

`StatusKind = "Burn" | "Slow" | "Shock" | "Poison" | "Freeze" | "Vulnerability"`
(`src/core/content-enums/index.ts:38`), and `EntityKind = string & { readonly __brand: "EntityKind" }`
(line 58).

| Row | `kind: K` ∩ payload `kind` | Consequence |
|---|---|---|
| **`StatusApplied`** | `"StatusApplied"` ∩ `StatusKind` | **`never`** — unconstructible. A **hard** type error (`TS2322`), so it fails loudly. |
| **`StatusExpired`** | `"StatusExpired"` ∩ `StatusKind` | **`never`** — same |
| **`EntitySpawned`** | `"EntitySpawned"` ∩ `EntityKind` | **satisfiable** — a branded `string` absorbs the literal. **Compiles, and the field silently means two different things.** |
| **`TelegraphStarted`** | `"TelegraphStarted"` ∩ (no type given) | **widens to `"TelegraphStarted" & string`** — satisfiable, compiles, **silently wrong** |

**So two rows fail loudly and two fail silently.** `EntitySpawned` and `TelegraphStarted` are the
dangerous pair: `AGENTS.md` §6's pattern — a defect whose check cannot distinguish the two hypotheses.
`EntitySpawned` blocks **M4**; `TelegraphStarted` blocks **M6**.

## The ruling

**Option A — rename the payload field. Adopted, and `02` is amended.**

- `EntitySpawned`: `kind` → **`entityKind`**
- `StatusApplied`: `kind` → **`statusKind`**
- `StatusExpired`: `kind` → **`statusKind`**
- `TelegraphStarted`: `kind` → **`telegraphKind`**

**Why A and not the alternatives:**

- **The envelope's `kind` is not the weaker side.** It is the **discriminant** — what
  `subscribe(kind, fn)` narrows on, what a consumer switches on. Renaming it (option B) would change
  every event in the catalogue and every subscriber, to fix four rows.
- **Nesting (option C) is rejected** — it changes the payload shape for every consumer of those four
  events, and `AGENTS.md` §1 forbids widening an owned artifact to satisfy a consumer.
- **A is four payload fields in one table**, it touches no envelope, no consumer, and no other event.

**`AGENTS.md` §1 authorises this**: *"fix the consumer, never compromise by editing both"* — but here the
**owner is the one at fault**, and §8's *"when the design is wrong: stop, quote the line, state the
implementation reality, propose the correction"* is the applicable path. **The correction is to the
owner, in one pass, so every consumer is corrected against the same source.**

## What this changes about M2

**M2's workaround was already half of Option A**, and it was disclosed honestly — the comment at
`src/sim/systems/status-effect-system.ts:97-106` names the collision, cites this plan, says the catalogue
is the owner's to amend, and explains why the previous `as never` hid the defect. **That is the right way
to record a design conflict.**

**It is still a divergence, and it is now closed by amending the owner rather than by leaving the code
and the doc disagreeing.** The `02` §8.2 rows are edited in the same change that removes the local
`as GameEvent<"StatusApplied">` assertion, so the code, the doc, and the event type agree for the first
time.

**Dispatched as T36.** No other milestone is unblocked by this until M4/M6, but the divergence is a live
`§5` violation until it lands, and leaving it would mean M4 inherits a catalogue it cannot construct.
