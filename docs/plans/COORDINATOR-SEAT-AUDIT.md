# Seat audit — the M4–M9 placeholder chain

**By:** the milestone-gate coordinator (`session-7c37887b`), 2026-11-01, 23:23.
**Why:** the mandate names six placeholder sessions by id. If one is missing or already writing, the
chain fails at the *next* transition rather than this one. Audited once, so it does not need re-deriving.

---

## 1. Every named seat exists

| Seat | Session id | Events | Last write | State |
|---|---|---|---|---|
| **M4** | `session-f67fc108` | 23 | 22:43:23 | idle |
| **M5** | `session-3560ef1c` | 23 | 22:50:53 | idle |
| **M6** | `session-478420e4` | 24 | 22:51:04 | idle |
| **M7** | `session-049f808d` | 45 | 22:46:53 | idle |
| **M8** | `session-47971e21` | 23 | 22:51:12 | idle |
| **M9** | `session-5c2661e9` | 37 | 22:51:09 | idle |

**No seat is missing. No seat has started its milestone.** All six are parked.

---

## 2. The two seats with extra events are clean

M7 (45 events) and M9 (37 events) carry more than a bare placeholder. **Checked, not assumed** — both
are idle and correct:

- **M7, verbatim:** *"The question came back with no selection — so I don't have an answer, and I won't
  invent one. **Status: standing by. No files changed, no tasks claimed, nothing written.**"*
- **M9, verbatim:** *"Understood — standing by. **Status: idle, holding the M9 placeholder slot.** …
  No files written, no git operations, no workers spawned."*

**Both refused to invent a task rather than proceeding on a guess** — which is the correct behaviour for
a placeholder seat, and worth recording as a positive.

---

## 3. Nothing is scheduled anywhere

```
$ cat ~/.dsh/storages/schedule.json
{'unit': {'name': 'schedule', 'version': 1}, 'global': None, 'tables': {'tasks': {}}}
```

**No reminder or timer is pending for any session.** So no seat will self-start by a scheduled trigger —
the chain advances only when the owner prompts the next seat.

---

## 4. What this does and does not establish

**Establishes:** the M4–M9 chain is intact and unstarted, so a future transition will find its seat
waiting. It also means the M4 blocker (`COORDINATOR-CAPABILITY-BOUNDARY.md`) is the *only* obstacle —
there is no second, hidden problem downstream.

**Does not establish:** anything about whether a seat will pick up its handoff correctly when prompted.
Each seat has 23–45 events and no goal; none has yet read a handoff. **That is first tested at the
M4 kick.**

---

## 5. Retired seats, for the record

Not part of the chain and not to be prompted:

| Session | Why |
|---|---|
| `session-39773bd7` | old M6 — killed 22:49:56 mid-turn |
| `session-06416a34` | M1 — the session that delivered M1–M3; still running, wrapping up |
| `session-92fdc0b9` | M0 — stopped |
