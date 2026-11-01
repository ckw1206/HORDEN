# The concurrency cap — owner's instruction, and a two-document conflict

**Raised by:** the coordination (Lead) session, 2026-11-01, at the owner's direction.
**Status:** needs one owner decision. The conflict is recorded here; it is **not** silently resolved.

---

## 1. The owner's instruction (confirmed)

The owner confirms asking the **M0 session** to disable the concurrency cap. It is on the record:

- **`AGENTS.md` §2** carries it: *"**Suspended in the M0 session (owner instruction, 2026-10-31).**
  The owner lifted the cap explicitly, on the reasoning that review throughput was the bottleneck.
  It is **suspended, not revoked** — a new session inherits the cap unless the owner lifts it again."*
- The M0 session wrote that text itself (transcript seq 10153, an `edit` to `AGENTS.md`), citing the
  owner instruction — so the suspension is **documented and attributed**, not inferred.

**Your recollection is correct.**

---

## 2. The conflict — two documents disagree, and both are load-bearing

| Document | What it says about the cap | Effect on a new session |
|---|---|---|
| **`AGENTS.md` §2** | Cap **suspended** in M0; *"a new session inherits the cap unless the owner lifts it again"* | New session runs **capped at 4** by default |
| **`15-roadmap.md` §8** | *"**The behaviour expected of future sessions is the cap: 4 in flight, the rest queued.**"* The 7-reviewer run is *"recorded as an override, for owner ratification"* | New session runs **capped at 4** |

**These do not contradict each other on the default** — both say a new session is capped at 4. The
gap is that **`15` §8 was never updated** to know the suspension exists. It still describes the cap
as unbroken, and describes the 7-reviewer run as *"an unauthorized override"* awaiting ratification,
without noting that the owner has since lifted the cap for M0 by instruction.

**Net effect: the two files agree on the rule, and disagree on whether the owner has ever ruled.**
A reader of `15` §8 alone would conclude the owner has *not* ruled and the cap holds absolutely; a
reader of `AGENTS.md` §2 would conclude the owner *has* ruled, for M0 only.

**Measured, so this claim is checkable:**

```
$ grep -n -i 'suspended' docs/design/15-roadmap.md
(no output — §8 never learned the suspension happened)
```

*(Corrected on a second pass: the file contains six occurrences of `2026-10-31`, and a first grep
for that date returned 6, which briefly read as "already reconciled". Every one is an **unrelated**
dated correction — M⁻¹'s blocker count, M1's `Q-17` marker, `R-6.9`'s owner ruling, M7's PNG count.
None concerns the cap. The check that discriminates is `suspended`, not the date.)*

Per `AGENTS.md` §1, a shared artifact has one owner and *"when two documents disagree, the owner wins
and the consumers conform."* Here the owning document for the cap is `AGENTS.md` §2 (**§2 is the
constitution; `15` §8 cites it rather than owning it**). So `15` §8 is the **consumer and is stale**.

---

## 3. What this means for the M3 placeholder — the decision needed

The M3 placeholder already spotted this and is waiting on it. Its words:

> *"`AGENTS.md` §2 records that the cap was suspended in the M0 session by owner instruction, and
> that a new session inherits the cap unless the owner lifts it again. This is a new session, so
> I'm treating the cap of 4 in-flight delegated workers as in force unless you say otherwise."*

**That reading is correct**, and it is the conservative one. The owner now needs to say which applies:

| Option | Meaning |
|---|---|
| **(a) Cap holds at 4** | The default. Safest; matches both documents' letter. Review throughput may again become the bottleneck the suspension was meant to fix. |
| **(b) Renew the suspension for the M3 placeholder** | Keeps M0's throughput model. Requires a stated bound — M0's model was **batched reviewers against one frozen revision, each on a narrow slice**, not unlimited parallelism. |
| **(c) Ratify the 7-reviewer override generally** | Settles `15` §8's open ratification question. Broadest, and the one `15` §8 explicitly asks the owner to rule on. |

**Recommendation: (b), stated as a bound rather than a removal.** The suspension was justified by
*review throughput on a read-only adversarial pass where no two workers shared a write scope* — that
justification is **scope-conditional**, and M3's current work is a **write** fix round (T57 changes
`src/sim/hash/**`). Carrying a read-only-pass exemption into a write round would remove the cap
exactly where §8's rule 1 — *"one artifact, one writer, at any instant"* — is doing real work.

**Concretely: lift the cap for review rounds on a frozen revision; hold it at 4 for fix rounds.**

---

## 4. The doc amendment owed, whichever option is chosen

`15` §8 must be corrected in the **same change** that answers this (`AGENTS.md` §5: the doc amendment
belongs to the change that caused it). It needs:

1. A note that the owner lifted the cap for the M0 session by instruction on 2026-10-31, citing
   `AGENTS.md` §2.
2. The disposition of its own open ratification question (the 7-reviewer run) — ratified or required
   to hold.
3. The rule for a **new** session, which today only `AGENTS.md` §2 states.

**This is a documentation defect, not a code defect** — no behaviour is wrong. It is recorded because
a future session reading `15` §8 alone would apply the wrong rule, and because the owner has now
confirmed the instruction `15` §8 does not mention.

---

## 5. Inherited state — what else the M3 placeholder must know

The M0 session's suspension came with a **method**, and `AGENTS.md` §2 records it as *"what is worth
copying"*: reviewers **batched against one frozen revision**, each on a **narrow slice** (one file
set, or one adversarial question), rather than one reviewer reading everything. That found defects a
single deep review missed, **twice**.

That method is exactly what M3's current fix round needs, and it is more valuable than the raw
number the cap was lifted from.
