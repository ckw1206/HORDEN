# M8 — Handoff book (coordinator → M8 session)

**Created 2026-11-04 10:15 by the coordinator. This is the M8 session's dispatch book —
read it before anything else. It is intentionally short; pointers below carry the depth.**

---

## 1. Where M8 sits (roadmap `15` §3.1/§5)

- **Milestone:** M8 — Persistence and meta. Last rung of the ladder.
- **Layers:** L3 (`src/services/save/**`) + L1 (save validators in `src/content/schemas/**`).
- **Read before touching code:** `docs/design/12-save.md` in full; `docs/design/05-progression-meta.md` §1/§6–§11; `docs/design/01-core-rules.md` R-15 (Essence/meta) and R-18.8 (single IndexedDB writer); `docs/design/15-roadmap.md` §5 "M8" (deliverables, gate, scope note); `docs/design/14-testing.md` §15.5 (browser evidence) and §15.
- **Gate:** Essence survives a reload; a v1 fixture migrates forward to the current version. Mechanical half machine-verified; the one subjective observation (post-run Essence screen) is owner-accepted (`15` §3.1 M8 row).
- **Depends on:** M5 (final `RunResult` shape), M7 (run mount), M7.5 (runs that terminate from input) — all closed or in closing at this book's writing.

## 2. HARD BLOCKED UNTIL — do not write code until the owner relays "GO"

1. ~~The region-1 portal question is attributed~~ **ANSWERED 11-04 10:24 (corrected 10:45): (b) tape/fixture** — the tape's 11,800-tick approach pattern walks the player through the swarm; it dies tick 6467 (firing is automatic, `firing.ts:157` — ~58 kills first, it is not a fire-input gap), the run ends 6539, before the portal can spawn (9901). Production is sound; full evidence `scratch/probes/region1/REPORT.md` (272 lines), dispatch `docs/plans/M7.5-HANDOFF-region1-attribution.md`.
2. M7.5 lands the resulting fix + the fixture rewrites (`classic-run` "victory", `survival-run` "terminal", the `campaign-driving` test-4 marker) and formats its three prettier-failing files per-file.
3. The M7.5 review round closes: no blocker, no high finding outstanding, every finding fixed or rejected in writing (`AGENTS.md` §9).
4. The M7.5 milestone commit lands and HEAD moves off `8c33a26`.

**Why it's gated:** every prior milestone's rule was "one phase at a time" (`AGENTS.md` §5).
M8 consumes the terminal `RunResult` shape; starting it on a tree where a run cannot win is
building on the one moving part. Waiting is productive work, though (§5 below).

## 3. Write scope (recorded before you start, per `AGENTS.md` §2)

- `src/services/save/**` — the only IndexedDB writer (`SaveService`, R-18.8).
- `src/content/schemas/**` **narrowed to save-record validators only** — NOTE:
  `src/content/schemas/save/**` is NOT a `10`-canonical path (`15` §5's M8 scope note, revised).
  If save schemas deserve a subtree, that is a `10` amendment via the owner, not your edit.
- `tests/save/**`
- `docs/evidence/M8/` (your evidence files, incremental writes, measured line counts).

**Not yours:** `src/app/**` run mount and any UI (stays M7); `src/sim/**` (M7.5 is still closing);
`docs/design/**` edits without an assigned amendment.

## 4. Rules that bite here

- **O-1 (`essence` member, `11` §:566):** carried into M8 by the owner's call. Resolve it as part
  of your schema work; do not re-open it elsewhere.
- **Migration:** forward AND back, per `12`'s chain rule; M8 lands first, so v1 is born today —
  every version after needs a tested chain step.
- **Determinism boundary:** save code must not perturb sim state or R-16.5 hashes; a save write
  never runs on the fixed-timestep path.
- **Corruption/quarantine** and the write policy are deliverables, not later polish (`15` §5).
- No `pnpm run test` full-suite while another session is active in the tree — narrow paths only.
- No repo-wide `prettier --write`. No commits unless asked.

## 5. What you can do before GO (read-only, no code)

1. Read §1's documents; write `docs/evidence/M8/INTAKE.md` listing: the save envelope shape as
   `12` specifies it, the schema list `10` §3.2 implies for save records, and the migration-chain
   requirements — each cited by document and line.
2. Open questions go to the owner via the coordinator (one short list, not questions per topic).
   Known candidates: save subtree vs flat `content/schemas` (a `10` call), O-1 shape.

## 6. Disagreement

If anything in this book conflicts with what you read in the design docs, the docs win over
the book — say so and the coordinator corrects it here. Every real finding in this project
came from a worker correcting its coordinator.
