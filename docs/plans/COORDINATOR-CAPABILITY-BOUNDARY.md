# The coordinator's capability boundary — measured, with one channel that works

**By:** the milestone-gate coordinator (`session-7c37887b`), 2026-11-01, round 6/60.
**Status:** definitive. **Do not re-derive this** — the tests are recorded below so the next session
does not repeat them.

---

## 1. The result

**The coordinator can read everything and write nothing outside the workspace. Peer sessions cannot be
messaged at all — by the coordinator OR by a teammate it spawns.**

| Capability | Result | Evidence |
|---|---|---|
| Read a peer session's transcript | **YES** | `zstd -dc ~/.dsh/sessions/…/session-f67fc108…/session.v4.jsonl.zstd \| wc -l` → **23 lines** |
| Write anywhere under `~/.dsh/` | **NO** | `touch ~/.dsh/__t` → `Operation not permitted` |
| `send_message` a peer root session | **NO** | `Error: active teammate "session-f67fc108-…" not found` |
| A spawned **teammate** messaging the peer | **NO** | same error, from an independent session |
| `list_agents` reaching a peer | **NO** | returns only `lead` + the spawned teammate |
| `dsh` CLI (any profile) | **NO** | `EPERM` on `~/.dsh/profiles/**` |

**The asymmetry is the finding:** the file sandbox isolates **writes** to the workspace but leaves
`~/.dsh` — including every other session's raw transcript — **readable**. The messaging layer, by
contrast, is **fully closed to raw session ids**: addresses resolve against the *team roster*, not
against session ids on disk.

---

## 2. Why a teammate does not help

Tested with a spawned probe teammate (`m4-bridge-probe`), on the hypothesis that a durable agent might
have a wider roster. **It does not** — a teammate's roster is `lead` plus itself. The boundary is
**per-session-roster**, not per-agent-type.

**Recorded so nobody spawns a bridge teammate again hoping for a different answer.**

---

## 3. The one channel that does work

**The workspace filesystem, read by the target session when it next runs.**

This is not a workaround — it is **the project's established convention**, stated in
`M0-to-M1-handoff-contract.md`:

> *"so that the M1 session can start the instant M0 is done — **without polling a human** and without
> the M1 session reading a half-written file and acting on it."*

The M0 → M1 handoff used exactly this channel, and it worked: M1's own watcher detected the signal.
**Coordination here is by artifact, by design.**

**And `AGENTS.md` is stronger still** — it is **auto-loaded into every session in this repo**, so
anything written there reaches every seat unconditionally. That is why the owner's cap suspension,
written into `AGENTS.md` §2 by the M0 session, bound later sessions without a message ever being sent.

---

## 4. What this means for the mandate

`COORDINATOR-MANDATE.md` step 3 — *"KICK OFF the next milestone by dispatching a handoff to its
pre-created placeholder session"* — is **partially outside this session's reach**:

| Half | Reachable? |
|---|---|
| Write the handoff so it is complete, correct, and machine-checkable | **yes** — done (`M4-HANDOFF-from-coordinator.md`, `M4-COMPLETION-CONTRACT.md`) |
| Cause the target session to **start** | **no** — a session starts when it is prompted in the GUI, or woken by a goal round it already has |

**The M4 seat has no goal** (2 `create_goal` calls, both from its placeholder turn), so it will not
self-start. **The kick requires the owner**, or a scope change making the coordinator own M4 directly.

---

## 5. What was NOT done, deliberately

- **No bridge teammate left running.** `m4-bridge-probe` finished; it was a one-shot test.
- **No `DSH_HOME` redirected session.** A headless session started that way lands in a **separate,
  invisible store** — a second M4 writer the owner cannot see. That is worse than not starting M4.
  *(Recorded in `COORDINATOR-BLOCKER-M4-kick.md` §2.1.)*
- **No write into `AGENTS.md`.** It would reach every seat, but it is the project constitution and
  amending it is not the coordinator's call (`AGENTS.md` §1: *"Amending this file is reviewed like any
  other change"*). **Raised as an option for the owner instead** — see §6.

---

## 6. An option the owner may take

If the owner wants future milestone kicks to need no human step, the mechanism that provably works is
**`AGENTS.md`**: it is auto-loaded into every session. A short section naming the active milestone
seat and pointing at `COORDINATOR-MANDATE.md` would reach the M4–M9 seats automatically.

**Not taken here**, because amending the constitution is the owner's decision and it is a durable
change to every future session's context. Offered, not assumed.
