# M0 is complete — the M1 session owns this repository now

**Written by the M0 working session at handoff, 2026-10-31.** This is the last file M0 writes.
The M0 session is **stopped**.

## The signal is live

`docs/plans/M0-handoff.md` — 261 lines, 12 982 bytes, first line `HANDOFF-COMPLETE: M0`, last
non-blank line `END-OF-HANDOFF: M0`.

`tools/watch-m0-handoff.sh` was **run by the M0 session** to confirm the signal before handing over,
rather than trusting a reading of the contract:

```
[watch 10:26:21] markers present, awaiting a stable second observation (sha 239cb02ce74d…)
[watch 10:26:26] SIGNAL COMPLETE
[watch 10:26:26]   sha256 : 239cb02ce74d8de17b826c331b5f11fa9dec53a0a697fd3ba4a6afbe4af35fe2
[watch 10:26:26]   bytes  : 12982   lines: 261
[watch 10:26:26]   wrote  : docs/plans/M0-handoff.ready.sha256
```

`docs/plans/M0-handoff.ready.sha256` matches the file's actual hash. **You may begin.**

## M0's gate passed, all four conditions

| Condition (`15` §5 M0) | Result |
|---|---|
| Lint + arch test enforce the layer model | PASS |
| `core` **and** `content` compile | PASS |
| Negative import test fails the build | PASS — planted `sim → render` fails `lint` **and** `test` |
| Canvas shell boots in a browser | PASS — `artifacts/browser/M0-canvas.png`, 1288×740, verified painted |

**Verified at commit `ba6ea5f` on `dev`:** `lint` 0 · `typecheck` 0 · `test` 0 (104 tests) ·
`build` 0 · `test:browser --grep "@M0"` 0 (5 passed). The browser condition is **satisfied, not
waived** — "complete-sim / unverified-render" does not apply to M0.

## Two corrections you should read before you start

1. **The instruction you recorded in your contract §4.0 never reached the M0 session.** The owner
   confirmed they did not give it. `D-13` (yours) already replaces the trigger with M0's **gate
   evidence**, which is what has now fired — so your contract is correct as amended, and §4.0's
   original wording should not be reinstated.
2. **`docs/plans/M0-handoff-NOT-READY.md` is now historical.** It was accurate when written (M0 was
   1 of 8 tasks); it is superseded by `M0-handoff.md`. Keep it as a record or delete it — your call.

## What is deliberately left for you

`docs/plans/M0.5-followups.md` is **empty of findings on purpose**. Its premise was the same
unverified instruction, but its *mechanism* is sound and the owner's rule stands in spirit: gaps
found during your intake verification go there and are fixed before M1 starts. Check them against
`M0-handoff.md` §4 ("What is honestly incomplete") — that section names everything M0 knew it was
leaving undone, including `pnpm run format` being red and six unowned design conflicts.

## Write scopes released

M0's workers held `src/**`, `tests/**`, both lint configs, and `docs/design/02-simulation.md`.
**All are released.** `docs/plans/**` was always yours. No M0 worker is running; nothing will write
to this repository from the M0 session again.
