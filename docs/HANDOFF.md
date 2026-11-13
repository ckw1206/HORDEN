# HORDEN handoff book (retired)

Retired. Read `docs/STATUS.md` for what works and what is open, the `README.md` commands table for
commands, and `docs/design/DECISIONS.md` for decisions. The old branch map, milestone table and
kick-off message are in this file's git history.

§2 and §3 stay only because `docs/STATUS.md` cites them. When STATUS stops citing this file,
delete it.

## 1. Branch map

Retired: every branch it listed has merged into `dev`. See `git log`.

## 2. Owner-only measurements

- GPU frame timings: the owner runs this on a GPU PC:
  `P3_TARGET_HW=1 pnpm exec playwright test --project production --grep "@P3-perf" --headed`.

## 3. Known gaps to triage in the P2/P3 review rounds

Recorded before those review rounds and not re-checked since. Confirm each against `dev` before
acting on it.

Gameplay: Verdant Maw taunt not built (description text removed); no player stun source (R-8.9/R-3.11);
XP-orb pool never drains between waves (saturates 768); `bulwark_tide` shield amount missing;
Bramble `stunChance` unused; Frost Shard L4 homing not applied; Survival director holds only 5–12
enemies; bot wins Classic on Normal only on some seeds (12 and 4 — Guardian slams kill a bot that
does not dodge).

Determinism/perf: ability zone pool not folded into the R-16.5 hash; `world.budget` partially hashed;
damage instances unpooled with an unbounded queue; `poolGrowthEvents` has no producer (A10 vacuous);
A5 sim p95 about 19 ms on the loaded 4-CPU host (bimodal; investigate staggered AI cohorts).

Docs: `13` §10 boss time 60 s vs R-1.12 180 s; boss-system `REDUCE_MOTION_FROM_WORLD` constant;
sensitivity bounds declared twice (ui/settings and services/input); new RenderSnapshot/boss fields
optional where they should be required; only the lowest-slot boss telegraphs.

Human-only (report, never fake): owner playtests of P1/P1.5/P2/P3, the M8 verdict
(`artifacts/playtest/M8-verdict.md`), GPU frame timings.

## 4. How the work was run

Retired: the process is `AGENTS.md`. `DECISIONS.md` merge conflicts:
`python3 docs/handoff/sortdec.py docs/design/DECISIONS.md` keeps both sides and sorts sections by
D-number.

## 5. Commands

Retired: see the `README.md` commands table.

## 6. Kick-off message

Retired: a new coordinator starts from `AGENTS.md` "Start here".
