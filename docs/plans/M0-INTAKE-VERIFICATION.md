# M0 intake verification — passed, 2026-10-31 10:27

**Per:** `docs/plans/M0-to-M1-handoff-contract.md` §4. **Performed by:** the M1 session, on the
artifact read back from disk — **never on M0's word** (contract §4.0, `D-13`).

## 1. Signal — verified independently, twice over

```
$ head -1 docs/plans/M0-handoff.md
HANDOFF-COMPLETE: M0
$ grep -v '^[[:space:]]*$' docs/plans/M0-handoff.md | tail -1
END-OF-HANDOFF: M0
```

Both exact via `grep -qx` — **no trailing whitespace**, which is the case that silently defeats a
line-equality check. The markers appear **only** at lines 1 and 261 (`grep -n` → 2 hits), so M0-H3's
anti-scaffold rule holds and the file is not a stub with quoted markers.

**Hash binding, recomputed rather than trusted:**

```
$ shasum -a 256 docs/plans/M0-handoff.md
239cb02ce74d8de17b826c331b5f11fa9dec53a0a697fd3ba4a6afbe4af35fe2
$ cat docs/plans/M0-handoff.ready.sha256
239cb02ce74d8de17b826c331b5f11fa9dec53a0a697fd3ba4a6afbe4af35fe2   <- identical
```

The watcher's own log confirms the four-condition test fired on a **stable second observation**,
not a first sighting (`10:26:21 markers present, awaiting a stable second observation` →
`10:26:36 SIGNAL COMPLETE`), so the artifact had stopped growing when it was read.

## 2. Contract §3's required content — all fourteen sections present

`G1 G2 G3 G4 L1 L2 L3 L4 L5 L6 I1 I2 I3 I4` — checked by `grep "^### <id>"`, all found.

## 3. Every falsifiable claim re-measured by the M1 session

| Handoff claim | Verdict | M1 session's own measurement |
|---|---|---|
| G1 `lint` / `typecheck` / `test` / `build` exit 0 | **CONFIRMED** | all four exit 0 |
| G1 `test` = 20 files / 104 tests | **CONFIRMED** | `Test Files 20 passed (20) \| Tests 104 passed (104)` |
| G3 `test:browser --grep "@M0"` → 5 passed | **CONFIRMED** | 5 passed, incl. all four vacuity controls |
| G3 artifacts exist and are gitignored | **CONFIRMED** | `artifacts/browser/M0-canvas.png` (4475 B) + `M0-console.log`; `.gitignore:18:artifacts/` |
| G3 canvas is a flat painted field | **CONFIRMED** | PNG decoded: 2 distinct colours, dominant `rgb(13,15,23)` = `BACKGROUND_COLOR` exactly |
| L2 no `src/`, `tests/`, config dirty | **CONFIRMED** | `git status` shows only `docs/plans/**` |
| I1 `sim`/`services`/`ui` hold only barrels | **CONFIRMED** | 1 file each (`index.ts`) |
| I4 `passWithNoTests: true` and does not mask failures | **CONFIRMED** | planted `expect(1).toBe(2)` → **exit 1** |
| §4 `pnpm run format` is red | **CONFIRMED** | exit 1, **28** files (handoff said 34 — see §5) |

## 4. Launch state taken

**M0 is stopped and its write scopes are released.** Measured: no `opencode`/`oc-dispatch` process
running; M0's own `M0-HANDED-OFF.md` declares *"The M0 session is **stopped**"* and *"All are
released."* `git worktree list` shows only the main checkout — **all eight `oc/task-N` branches were
cleaned by `oc-cleanup` after verifying all eight were ancestors of `dev`**, freeing the `oc/task-N`
namespace M1's dispatch needs. *(This is the collision predicted in `M0-status-measured.md` §6; it
resolved exactly as forecast, and the check was run rather than assumed.)*

**Note on `dev` HEAD:** the handoff documents `a0e0820`; `dev` is now `afe4ffc`. **`a0e0820` is an
ancestor of HEAD**, and the only commits after it touch `docs/plans/**` and `docs/design/**` — no
`src/`, no `tests/`, no config. **So the gate evidence is reproducible at the handoff's SHA and
remains valid at HEAD.** The handoff file's own SHA is unchanged across those commits.

## 5. Findings for the M0.5 queue

**Two, neither blocking M1's start:**

1. **`pnpm run format` is red — 28 files** (the handoff says 34; the difference is drift, and the
   count is flagged as approximate either way). M0 lists it as **unclaimed** in §4. **Trivial to
   close**, and it touches files across several workers' scope, so it wants one worker with a
   whole-repo mandate — **not** a scatter of edits. `M0.5-4`.
2. **Six unowned design conflicts** (handoff L4 items 2–5): the enum-home conflict (`11` vs `10`),
   the `EventSink`/`EventSource` shape conflict, `ContentReader`/`ContentRegistry` (`Q-19`), and the
   dangling `EntityKind`/`EssenceReason` types. **None blocks M1** — each is implemented and
   compiles — but each needs an owner's ruling. **Doc-owner work, not code**; `M0.5-5`.

**The three pre-signal findings (`M0.5-1/2/3`) are all CLOSED** — two by M0's own work, one by
written adjudication. See `M0.5-followups.md`.

## 6. Verdict

**M0's handoff is accepted. M1 may begin.**

The gate is satisfied on evidence, not on summary; the handoff is complete against the contract's
own section list; and every claim it makes that the M1 session could falsify, it survived. Its §4
("What is honestly incomplete") is the part that earns the acceptance: **it names `format` being red
and six unowned conflicts rather than leaving them for intake to discover**, which is what makes the
rest of the document believable.
