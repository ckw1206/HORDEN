# M4 gate input: the named playtest commands do not exist yet

**By:** the milestone-gate coordinator (`session-7c37887b`), 2026-11-01, round 11/60.
**Type:** a **gate-input** finding, found while verifying that M4's gate conditions can each have a
named artifact on disk. **Not** a code defect diagnosis — the coordinator records the gap and its
evidence; building the harness is M4's work.

---

## 1. What the design names

`15-roadmap.md` §11.5 defines M4's two playtest rows, and both name a command:

| Where | Command |
|---|---|
| `15-roadmap.md:1698` | `pnpm feel --fight` → `artifacts/playtest/M4-fight-30s.webm` + `M4-caps.json` |
| `15-roadmap.md:1699` | `pnpm feel --stress` → `artifacts/playtest/M4-stress.png` + counter sample |
| `15-roadmap.md:869` | *"the harness of §11.3 **grows** the real archetypes and the real spawn director"* |
| `18-milestone-review.md:332` | lists both commands as **R4's** evidence, "verbatim" |

---

## 2. What the harness actually implements

`package.json:13` → `"feel": "node tools/feel-lab.mjs"`.

`tools/feel-lab.mjs:31-44` accepts **one** flag, `--lab`, with **two** legal values:

```js
function parseLab(argv) {
  let lab = "damage";
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--lab") { lab = argv[i + 1] ?? lab; i += 1; }
  }
  if (lab !== "damage" && lab !== "status") {
    throw new Error(`feel: unknown lab "${lab}" (expected damage|status)`);
  }
  return lab;
}
```

Evidence output is hard-wired to `docs/evidence/M2/` (`tools/feel-lab.mjs:29`), overridable only by the
`FEEL_EVIDENCE_DIR` env var — **not** by a flag, and **not** to `artifacts/playtest/`.

---

## 3. Measured: the flag is silently ignored

```
$ pnpm feel --fight
> node tools/feel-lab.mjs --fight

lab: damage                                   <-- NOT "fight"
R-6.13 hit — inputs: baseDamage=12 crit=false element=Physical
...
png: docs/evidence/M2/M2-damage-lab.png       <-- an M2 artifact
exit=0
```

**Four facts, all measured** — `--stress` behaves identically, and so does a deliberately bogus flag:

```
$ pnpm feel --stress     -> lab: damage / png: docs/evidence/M2/M2-damage-lab.png
$ pnpm feel --nonsense   -> lab: damage          (exit 0)
```

1. **No unknown flag is recognised or rejected.** `parseLab` only looks for `--lab`, so **any** other
   argv falls through to the `damage` default — **exit 0, no error.** A typo is indistinguishable from
   success.
2. **The artifact path is M2's** (`docs/evidence/M2/…`), not `artifacts/playtest/M4-*.webm`.
3. **No `.webm` is produced at all** — the harness captures a PNG.

**This is the §5 "no fake functionality" shape in a *gate*:** a command that appears to run, exits 0,
and silently produces the wrong lab's artifact. A reviewer following `18` §332 verbatim would get a
green exit code and an M2 PNG, and could plausibly record it as M4's evidence.

---

## 4. Why this is expected, and not a defect to fix now

`15-roadmap.md:869` says the §11.3 harness **grows** in M4 — *"the real archetypes and the real spawn
director, which is where the questions §11.3.4 reserves for M4 … become answerable."*

**So `--fight` and `--stress` are M4's to build**, together with the archetypes and the director that
make the questions meaningful. Building them now would be **building M4's content to green an earlier
gate** — prohibited by the objective's standing constraints.

**The finding is the naming trap, not the absence.** No harm today because M4 has not run. The harm
would be at M4's gate: a session running `pnpm feel --fight`, seeing exit 0 and a PNG path, and filing
it.

---

## 5. What M4 must do — stated as a gate requirement, not an implementation

For M4's R4 rows to have **named artifacts on disk** (`AGENTS.md` §6/§7.1 item 1), M4 must:

1. **Implement** `--fight` and `--stress` (or whatever the design's §11.3 amendment lands as), such
   that an **unknown flag is an error**, not a silent fallback to `damage`.
2. **Write to `artifacts/playtest/`** the exact filenames `15` §1698/§1699 names:
   `M4-fight-30s.webm` (30 s, unedited, continuous) and `M4-stress.png` + the counter sample.
3. **Amend `15` §11.5 in the same change** if the real command differs from the named one —
   `AGENTS.md` §5: the doc amendment belongs to the change that caused it.

**Recommendation to M4, not a directive:** make the flag parser **reject** unknown flags. The silent
fallback is the part that turns a missing feature into a false gate pass.

---

## 6. Added to the M4 handoff

Recorded in `M4-HANDOFF-from-coordinator.md` §3 so M4 starts with it, and reflected in
`M4-COMPLETION-CONTRACT.md` §3's artifact requirement — which already demands each gate condition's
artifact be **a path on disk, not a claim**.
