/**
 * Archer controlled damage measurement (R-21.14, R-21.15, R-22.23): the Archer, immortal and
 * standing still, shoots a fixed target for a fixed number of ticks, per seed, with no
 * attribute, one arrow attribute active, or one extra skill at level 1 in slot 1. The spawn
 * director is held at zero budget so only the placed targets exist.
 *
 * Scenarios: `pack` is 8 identical dummies in a 4 x 2 grid 6.5 to 8 m in front (each respawns in
 * place when it dies), `single` is one dummy of 1e9 HP. Damage is the HP the targets lost, so
 * damage over time counts; kills count pack deaths.
 *
 * Skipped unless `ARCHER_PROBE=1`, so `pnpm run measure:aim` is unaffected. Variables:
 *   PROBE_VARIANTS  comma list of `none`, `attr:<fire|ice|lightning|poison>`, `skill:<ability id>`
 *   PROBE_SEEDS     seeds 1..N (default 10)        PROBE_TICKS  ticks per run (default 3600)
 *   PROBE_PACK_HP   pack dummy HP (default 150)
 *   PROBE_OUT       JSON path for the rows (default: archer-attribute-damage.json in the OS temp
 *                   directory); the summary table goes beside it as `<PROBE_OUT>.txt`, because the
 *                   test reporter does not show console output
 *   PROBE_TUNINGS   optional JSON BuildTuning[] laid on the run (e.g. an R-22.23 tuning)
 *
 *   ARCHER_PROBE=1 PROBE_VARIANTS=none,attr:fire npx vitest run --config vitest.measure.config.ts \
 *     tests/measure/archer-attribute-damage.measure.test.ts
 */
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "vitest";
import { ABILITY_DEFS } from "@/content/abilities";
import type { BuildTuning } from "@/content/skill-trees";
import type { EntityHandle } from "@/core/ids";
import { deliverLevelUpSelection } from "@/sim/progression";
import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim } from "../harness/make-sim";
import { equip, healthOf, immortal, spawnDummy, tape } from "../unit/abilities/ability-harness";

const env = process.env;
const VARIANTS = (env.PROBE_VARIANTS ?? "none").split(",");
const SEEDS = Number(env.PROBE_SEEDS ?? 10);
const TICKS = Number(env.PROBE_TICKS ?? 3600);
const PACK_HP = Number(env.PROBE_PACK_HP ?? 150);
const SINGLE_HP = 1e9;
const PACK: readonly (readonly [number, number])[] = [6.5, 8].flatMap((z) =>
  [-1.2, -0.4, 0.4, 1.2].map((x) => [x, z] as const),
);

interface Row {
  variant: string;
  scenario: "pack" | "single";
  seed: number;
  hpLost: number;
  kills: number;
  byAbility: Record<string, number>;
  statuses: Record<string, number>;
}

interface ProbeEvent {
  kind: string;
  targetHandle?: number;
  handle?: number;
  amount?: number;
  abilityId?: string | null;
  statusKind?: string;
}

function runOne(variant: string, scenario: Row["scenario"], seed: number): Row {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "aquafin",
    difficulty: "Normal",
  });
  immortal(h.sim);
  if (env.PROBE_TUNINGS !== undefined)
    h.sim.world.progression.tunings = JSON.parse(env.PROBE_TUNINGS) as BuildTuning[];
  const swift = ABILITY_DEFS.find((a) => a.id === "swiftshot")!;
  if (variant.startsWith("skill:")) {
    const def = ABILITY_DEFS.find((a) => a.id === variant.slice(6));
    if (def === undefined) throw new Error(`no ability ${variant}`);
    equip(h.sim, [swift, def]);
  } else {
    equip(h.sim, [swift]);
    if (variant.startsWith("attr:"))
      h.sim.world.progression.appliedCounts.push({ id: `up_arrow_${variant.slice(5)}`, count: 1 });
  }
  const pos = scenario === "pack" ? PACK : ([[0, 7]] as const);
  const hp = scenario === "pack" ? PACK_HP : SINGLE_HP;
  const live: EntityHandle[] = pos.map(([x, z]) => spawnDummy(h.sim, x, z, hp));
  h.drainEvents();
  const row: Row = { variant, scenario, seed, hpLost: 0, kills: 0, byAbility: {}, statuses: {} };
  for (let t = 0; t < TICKS; t += 1) {
    const p = h.sim.world.progression;
    if (p.levelUpState === "LU_PRESENT")
      deliverLevelUpSelection(p, { kind: "skip" }, h.sim.world.slots);
    const budget = h.sim.world.budget as { budget: number; waveSpawnMult: number };
    budget.budget = 0;
    budget.waveSpawnMult = 0;
    h.step(1, tape());
    for (const e of h.drainEvents() as unknown as ProbeEvent[]) {
      if (e.kind === "DamageDealt" && live.includes(e.targetHandle as EntityHandle)) {
        const k = e.abilityId ?? "none";
        row.byAbility[k] = (row.byAbility[k] ?? 0) + (e.amount ?? 0);
      } else if (e.kind === "EntityDied" && live.includes(e.handle as EntityHandle)) {
        row.kills += 1;
        const i = live.indexOf(e.handle as EntityHandle);
        live[i] = spawnDummy(h.sim, pos[i]![0], pos[i]![1], hp);
      } else if (e.statusKind !== undefined && live.includes(e.targetHandle as EntityHandle)) {
        row.statuses[e.statusKind] = (row.statuses[e.statusKind] ?? 0) + 1;
      }
    }
  }
  row.hpLost = row.kills * hp;
  for (const handle of live) row.hpLost += hp - healthOf(h.sim, handle);
  return row;
}

function summarise(rows: readonly Row[]): string {
  const lines: string[] = [];
  const secs = TICKS / 60;
  for (const scenario of ["pack", "single"] as const) {
    let base = 0;
    for (const variant of VARIANTS) {
      const rr = rows.filter((r) => r.variant === variant && r.scenario === scenario);
      const dps = rr.map((r) => r.hpLost / secs);
      const mean = dps.reduce((a, b) => a + b, 0) / dps.length;
      const sd = Math.sqrt(dps.reduce((a, b) => a + (b - mean) ** 2, 0) / (dps.length - 1 || 1));
      if (variant === VARIANTS[0]) base = mean;
      const kills = rr.reduce((a, r) => a + r.kills, 0) / rr.length;
      lines.push(
        `${scenario.padEnd(6)} ${variant.padEnd(22)} dps ${mean.toFixed(1).padStart(7)} ` +
          `±${((2 * sd) / Math.sqrt(dps.length)).toFixed(1)} gain ` +
          `${(100 * (mean / base - 1)).toFixed(1).padStart(6)}% kills ${kills.toFixed(1)}`,
      );
    }
  }
  return lines.join("\n");
}

it.skipIf(env.ARCHER_PROBE !== "1")(
  "Archer controlled damage measurement",
  () => {
    const rows: Row[] = [];
    for (const v of VARIANTS)
      for (const sc of ["pack", "single"] as const)
        for (let s = 1; s <= SEEDS; s += 1) rows.push(runOne(v, sc, s));
    const out = env.PROBE_OUT ?? join(tmpdir(), "archer-attribute-damage.json");
    writeFileSync(out, JSON.stringify(rows));
    writeFileSync(`${out}.txt`, `${summarise(rows)}\n`);
  },
  3_600_000,
);
