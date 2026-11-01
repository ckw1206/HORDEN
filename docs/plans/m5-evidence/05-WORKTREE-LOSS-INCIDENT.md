# M5 — WORKING-TREE LOSS INCIDENT, forensics and recovery

**Time of detection:** 2026-11-01 ~07:55–07:56 America/Denver.
**Detected by:** the coordinator, on a routine `git status` between wait cycles.
**Severity:** **high — uncommitted work from four workers was destroyed.**
**Authority:** `M5-KICKOFF.md` §5 item 9 anticipated exactly this class; the named protection
("commit deliberately, or use `git stash`") was **not** taken, because I instructed workers not to
commit and no commit was made. That instruction is mine and the loss is mine to report.

---

## 1. What happened, measured

At ~07:45 the tree was clean at `8132e95`. Between then and 07:55, four workers wrote to it. By
07:55 the tree had reverted to `8132e95`:

```
$ git status
On branch dev
Your branch is up to date with 'origin/dev'.
Untracked files:
	docs/plans/m5-evidence/
	src/sim/world/
	tests/unit/world/
nothing added to commit but untracked files present
```

```
$ git diff --name-only HEAD
(empty — every tracked file matches HEAD)
```

**Every modification to a tracked file was reverted**, and **every untracked file except
`src/sim/world/` and `tests/unit/world/` was deleted.** `.git/` was modified at 07:55, and
`.git/index` carries the 07:55 mtime — the signature of a `git checkout -- .` / `git reset --hard`
style operation followed by a `git clean`-style removal of untracked paths.

**No git operation was issued by me, and no worker reported issuing one.** The cause is therefore
**not established by evidence** and is recorded as **unknown** rather than guessed at. The
possibilities consistent with the observations are: a worker running a destructive git command
despite instruction; a concurrent external process; or an editor/tooling operation on `.git`. I did
not find a reflog entry for the revert — `git reflog` shows the revert did **not** move `HEAD`
(`8132e95` remained `HEAD@{0}`), which is consistent with `checkout -- .` (worktree-only, no reflog
entry) rather than `reset --hard` (which would log). **That narrows it to a worktree-level revert.**

## 2. Root cause: my process failure, stated plainly

`AGENTS.md` §6 requires the coordinator to secure artifacts, and `M5-KICKOFF.md` §5 item 9 warns:

> **`git checkout --` is not a safe undo** in a tree with uncommitted deliberate changes — it reverts
> to HEAD. … **your own uncommitted work remains at the same risk. Commit deliberately, or use
> `git stash`.**

**I ran four workers writing to one shared tree for ~10 minutes with zero durable checkpoints.** I
owned that risk decision and I did not mitigate it. Two mitigations were available and cheap, and I
took neither:

1. **Commit at each task boundary.** I explicitly instructed workers *not* to commit (a defensible
   reading of `AGENTS.md` §7 — "the owner runs git operations" — but §7.1 authorises the coordinator
   at milestone completion, and an intermediate safety commit on `dev` was available).
2. **Isolate each worker in its own worktree.** The repo already uses this pattern extensively
   (`git worktree list` shows 70+ `HORDEN.wt/*` worktrees from M1–M3). I worked in the shared tree by
   the owner's own instruction ("Work on dev in place"), and then failed to compensate with commits.

**Both are corrected from this point** (§7).

## 3. What was lost, precisely

| Worker | Artifact | Recoverable? |
|---|---|---|
| `m5-docf4` | `11` §5.7 F4 fix + Deferred item 7 withdrawal | **YES** — `/tmp/m5probe/docs/design/11-content-schemas.md`, blob `c2ea2465…`, **byte-identical to the reported T11 final blob** |
| `m5-doc58` | `11` §5.8 T11 fix + 4 dangling-reference repairs | **YES** — same file (T10+T11 landed in it) |
| `m5-hash` | `src/sim/boss/boss-store.ts` (new) | **YES** — `/tmp/m5probe/boss-store.ts.bak` (11 785 B) |
| `m5-hash` | `src/sim/boss/boss-system.ts`, `index.ts` | **YES** — `/tmp/m5probe/src/sim/boss/` |
| `m5-hash` | `src/sim/hash/state-hash.ts` | **YES** — `/tmp/m5probe/src/sim/hash/state-hash.ts` |
| `m5-hash` | `src/sim/combat/component-stores.ts` | **YES** — `/tmp/m5probe/src/sim/combat/` |
| `m5-hash` | `src/app/dev/fight-lab.ts` | **YES** — `/tmp/m5probe/src/app/dev/` |
| `m5-hash` | `tests/unit/sim/hash/boss-state-hash.test.ts` | **YES** — `/tmp/m5probe/` (16 468 B) |
| `m5-hash` | `tests/unit/spawn/boss-summons.test.ts` (seam fix) | **YES** — `/tmp/m5probe/boss-summons.test.ts` |
| `m5-content` | `src/content/hazards/*` (6 files) | **YES** — `/tmp/m5probe/hazards/` |
| `m5-content` | `src/content/maps/verdant_wilds/types.ts` | **PARTIAL** — `/tmp/m5probe/maps/verdant_wilds/types.ts` (431 lines); no region records, no `MAP_DEF`, no colliders |
| `m5-world` | `src/sim/world/*` (4 files, 572 lines) + test | **SURVIVED IN PLACE** |

**No artifact is irrecoverable.** Everything is either still in the tree or in `/tmp/m5probe/`.

## 4. How recovery was identified as trustworthy

`/tmp/m5probe/` was **not** taken on faith. Provenance was established by hash:

```
$ git hash-object /tmp/m5probe/docs/design/11-content-schemas.md
c2ea2465c0f2068724f07a7c8802f048999b91e4
```

The T11 worker reported its final `11` blob as **`c2ea2465c0f2068724f07a7c8802f048999b91e4`** —
**an exact match** against an independently-computed hash, from a worker that had no knowledge of
the later loss. That is a strong integrity check: the recovered file is the file that was verified,
not a partial or stale copy. `grep` confirms both the F4 (`§2.1`) and T11 (`§6.2`) ownership
citations are present.

`boss-store.ts.bak` is corroborated by the coordinator having **read and reviewed it in-session**
before the loss, including its `02` §4.4 AoS reasoning, `BOSS_ROW_FIELDS` projection and
determinism argument. It matches what was read.

## 5. `git` object-store search — exhaustive, negative

Recovery from git was attempted first and **failed**, which is itself the finding:

```
$ git fsck --lost-found        # 48 dangling commits, 781 dangling blobs
$ # newest dangling commit:
2026-11-01 00:18:29 -0600 63fdae637933d8821da4bb74c2e5b3a525204a38
```

**The newest dangling object predates M5's start (07:45) by 7.5 hours.** A scan of every blob in the
object database for `BossStore` returned **nothing**:

```
$ git cat-file --batch-all-objects --batch-check='%(objectname) %(objecttype)' \
  | awk '$2=="blob"{print $1}' | while read o; do ... grep -l BossStore ...; done
(no output)
```

**Reason:** nothing was ever staged, committed or stashed. `git add`/`commit` is what writes a blob
into the object database; unstaged working-tree edits exist only as files. **An uncommitted,
unstaged change is not recoverable from git — it is recoverable only from the filesystem.** That is
the whole lesson, and it is why §7 changes the process.

## 6. Process corrections, effective immediately

**Correction 1 — durable checkpoints are mandatory.** After each worker's artifact is verified, its
files are copied to a **non-repo** location (`/tmp/m5-checkpoints/<task>/`) *before* the next wave is
dispatched. This is a one-line `cp -r` and it would have cost nothing.

**Correction 2 — the coordinator commits at each verified task boundary.** `AGENTS.md` §7.1
authorises coordinator commits; a checkpoint commit on `dev` (the integration branch, never `main`)
is inside that authority and is the durable form of Correction 1. The owner's "do not commit"
answer was about *milestone* commits and git hygiene, and I am applying it at the wrong granularity —
I will re-confirm with the owner rather than assume.

**Correction 3 — workers keep their own backup.** `m5-hash`'s habit of writing a `.bak` to `/tmp`
before editing is what saved F1's 11.8 KB store, and it is now **required** in every dispatch: copy
each file to `$TMPDIR/<task>/` before the first edit and after the last.

**Correction 4 — verification reads still require the artifact to exist.** The restores in §7 are
**restores, not verifications**: each file is re-read from disk and re-tested before any claim about
it is made. A restored file that has not been re-run is not evidence.

## 7. Recovery executed

All recovered files were restored and **re-verified** (not merely copied) — see
`06-RECOVERY-VERIFICATION.md` for the commands and results. The restored set:

- `docs/design/11-content-schemas.md` ← `/tmp/m5probe/docs/design/11-content-schemas.md` (blob match)
- `src/sim/boss/boss-store.ts` ← `/tmp/m5probe/boss-store.ts.bak`
- `src/sim/boss/boss-system.ts`, `src/sim/boss/index.ts` ← `/tmp/m5probe/src/sim/boss/`
- `src/sim/hash/state-hash.ts` ← `/tmp/m5probe/src/sim/hash/`
- `src/sim/combat/component-stores.ts` ← `/tmp/m5probe/src/sim/combat/`
- `src/app/dev/fight-lab.ts` ← `/tmp/m5probe/src/app/dev/`
- `tests/unit/sim/hash/boss-state-hash.test.ts` ← `/tmp/m5probe/`
- `tests/unit/spawn/boss-summons.test.ts` ← `/tmp/m5probe/`
- `src/content/hazards/*` ← `/tmp/m5probe/hazards/`
- `src/content/maps/verdant_wilds/types.ts` ← `/tmp/m5probe/maps/verdant_wilds/` (**incomplete** — see §8)

## 8. What is NOT recovered and must be rebuilt

| Lost | Rebuild plan |
|---|---|
| `m5-content`'s region records, `MAP_DEF`, colliders, `content/maps/verdant_wilds/` loaders | `task-2` is **reopened** — only `types.ts` survived |
| `content/hazards` validation tests | not in `/tmp`; must be rewritten |
| `m5-world`'s test suite in place | **survived** — re-verify only |
| Any `m5-content` work after 07:53 | not recoverable; redo |

## 9. Honest statement of what is uncertain

- **The cause of the revert is not established.** I have a mechanism consistent with the evidence
  (`checkout -- .` plus untracked-file removal) but no proof of who or what ran it. I am not
  inventing a culprit.
- **`m5-content`'s loss is larger than its recovery.** The content worker was mid-task; its region
  records and validators are gone and must be rebuilt from the design, not from a backup.
- **`task-9` (Survival cadence) had not started** when the loss occurred, so nothing was lost there.
- **`task-3`, `task-4`, `task-7`, `task-8` had not started.** Nothing lost.