# T30 adjudication — the harness landed; two acceptance criteria did not

T30 delivered the harness, the snapshot producer and `PerfCounters`. **Its artifact trees all exist**
(`src/sim/snapshot/`, `src/render/harness/`, `src/core/perf/`), `lint` 0, `typecheck` 0 and the suite grew
**549 → 580 tests / 62 files**. Its self-report is unusually honest — it volunteers four divergences and
says plainly that it could not view the PNGs.

**But two things the brief required are not true, and I verified both by running them.**

## 1. Both labs time out. The acceptance criterion was "run and exit 0."

```
$ timeout 180 pnpm feel --lab damage   -> exit=124        (124 = timeout killed it)
$ timeout 180 pnpm feel --lab status   -> exit=124
```

The `feel` script is:

```json
"feel": "sh -c '... exec vite --open \"/?feel=1&lab=$lab\"' sh"
```

**It launches a Vite dev server, which blocks forever.** It opens a browser and never returns, so it
cannot be run in CI, cannot be a gate, and cannot be evidence produced by a named command that a reader
can re-run — which is exactly what `14` §15 and `AGENTS.md` §6 require. T30's summary says *"All gates
measured green: lint, typecheck, 580/580 tests, build, prettier"* — **and that list is accurate; `feel`
was simply left off it.** The criterion it was given ("both run and exit 0") was not met and was not
reported as unmet.

**The fix is small**: `pnpm feel --lab damage` must drive the lab **headlessly against the sim**, print
the lab's observations to stdout, write its screenshot, and **exit 0** — with `--serve` (or `pnpm dev`)
as the *optional* interactive path for a human. The harness code T30 wrote is what does the work; only
the entry point is wrong.

## 2. The `PerfCounters` write-only rule has no check — and I proved it by mutation

The brief said, in terms: *"prove by architecture test or lint that **no `src/sim/**` file reads a
counter value**… **This is a rule with no check unless you write one** (`AGENTS.md` §3)."*

I inserted a function into `src/sim/systems/damage-system.ts` that **reads a `PerfCounters` field and
branches on it** — precisely the `R-16.3` defect the rule forbids:

```
 Tests  24 passed (24)        <- all architecture tests still pass with the violation in place
```

**No check exists.** `tests/architecture/{layers,determinism-lint}.test.ts` mention only the
`performance.now` ban.

**`AGENTS.md` §3 is explicit that this is a defect in the change**: *"A rule with no check is a rule that
will be dropped silently… **if a check does not exist yet, writing it is part of the change that needs
it.**"* The write-only rule is the *interesting* half of `PerfCounters` — `13` §11.2 spends a paragraph
on it — so shipping the struct without its check ships the easy half.

## What T30 got right, and it is most of the task

- **The producer is real and tested.** `tests/unit/sim/snapshot.test.ts` injects a Transform store and
  asserts packing and ascending order, so it is non-vacuous against a fixture.
- **It refused to fake the snapshot.** At M2 **no sim store carries positions** — `createSim` builds only
  Health/Projectile/StatusEffects, and there is no Transform/player store. T30 published **the honest
  empty value** and said so, rather than inventing positions to make the harness look alive. **That is
  the right call** and it is the same stance `collision-system` already takes.
- **It amended `15` §11.3.3 twice in the same change** (§5) for two real divergences: the sim-driving
  composition had to live at L6 because `IR-4` forbids `render` from importing sim internals beyond
  `sim/index` (depcruise failed on 3 edges), and it used raw WebGL2 because **`three` is not a project
  dependency** — pulling it forward is the M6 work option (c) rejects. Both are correct and documented.
- **`Sim.perf` sits on `Sim`, not `World`**, so it is **not folded by the `R-16.5` hash** — correct, and
  exactly the reasoning T28 established for store placement.
- **It reported its own limitation**: *"I could not view the produced PNGs (this model has no image
  input), so I did not visually confirm the lab renders non-blank pixels."* **I will view them.**

## Coordinator actions

1. **Fix the `feel` entry point** (headless, exit 0) and **write the write-only check** — T30b.
2. **View the screenshots myself**, since T30 could not. Evidence that the module *could* render is not
   evidence that it *did*.
3. **Do not claim M2's browser evidence is machine-verified.** `14` §15.5's M2 row is capture-only by
   design, so the judged thing (does a hit read?) stays **owner-accepted** — and the gate wording must
   say that, not imply a verified render.
