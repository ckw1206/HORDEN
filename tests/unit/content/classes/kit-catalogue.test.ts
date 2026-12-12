/**
 * `R-21.11` — the kit catalogue. The rulebook's table (`01-core-rules.md`) and the upgrade
 * tracks of `04` §15.3 are read from disk and compared with the content records, so the records
 * cannot drift from the numbers they implement. Also the class pools of `R-21.1` and the
 * class-gated offers of `R-21.12`.
 */
import { arrowAttributeCounts } from "@/content/arrow-attributes";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById, type AbilityDef } from "@/content/abilities";
import { CLASS_DEFS, CLASS_POOL_MIN_ABILITIES, classPools } from "@/content/classes";
import { CHARACTER_DEFS } from "@/content/creatures";
import type { ClassId } from "@/content/keys";
import { NEW_ABILITY_UPGRADES, UPGRADE_DEFS } from "@/content/upgrades";
import { createRngStreams } from "@/core/rng";
import { generateOffers } from "@/sim/upgrades";
import { createAbilityStats, fillAbilityStats } from "@/sim/abilities/stats";

const DOCS = join(dirname(fileURLToPath(import.meta.url)), "../../../../docs/design");
const readDoc = (name: string): string => readFileSync(join(DOCS, name), "utf8");
const BY_ID = abilityDefsById(ABILITY_DEFS);
const POOLS = classPools(UPGRADE_DEFS, BY_ID);

/** The rows of the markdown table that follows `heading`, as trimmed cells. */
function tableRows(doc: string, heading: string): string[][] {
  const at = doc.indexOf(heading);
  expect(at, `heading "${heading}" not found`).toBeGreaterThan(-1);
  const rows: string[][] = [];
  let started = false;
  for (const line of doc.slice(at).split("\n").slice(1)) {
    if (line.startsWith("|")) {
      started = true;
      const cells = line
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim());
      if (cells.every((c) => /^-+$/.test(c))) continue;
      rows.push(cells);
    } else if (started) break;
  }
  return rows.slice(1); // the header row
}

const ticks = (s: string): string[] => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
const numberIn = (s: string): number | null => {
  const m = /-?\d+(?:\.\d+)?/.exec(s);
  return m === null ? null : Number(m[0]);
};

const CATALOGUE = tableRows(readDoc("01-core-rules.md"), "**R-21.11 — Kit catalogue.**");

/** The class a catalogue id belongs to: its pool, its basic attack, or its creature's ultimate. */
function classOf(id: string): ClassId | undefined {
  for (const [cls, pool] of POOLS) if (pool.some((a) => a.id === id)) return cls;
  const basic = CLASS_DEFS.find((c) => c.basicAttackId === id);
  if (basic !== undefined) return basic.id;
  return CHARACTER_DEFS.find((c) => c.ultimateId === id)?.classId;
}

describe("R-21.11 the catalogue table equals the records", () => {
  it("R-21.11: is parsed: every row but the passive upgrade names an ability record", () => {
    expect(CATALOGUE.length).toBe(13);
    const ids = CATALOGUE.map((r) => ticks(r[0]!)[0]!).filter((id) => id !== "windstep");
    expect(ids.length).toBe(12);
    for (const id of ids) expect(BY_ID.has(id), id).toBe(true);
  });

  for (const row of CATALOGUE) {
    const id = ticks(row[0]!)[0]!;
    if (id === "windstep") continue;
    const [, display, klass, delivery, element, trigger, damage, reach, other] = row as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];

    describe(id, () => {
      const def = BY_ID.get(id) as AbilityDef;

      it("R-21.11: name and class", () => {
        expect(def.name).toBe(display);
        expect(classOf(id)).toBe(klass.toLowerCase());
      });

      it("R-21.11: delivery, motion, targeting and element", () => {
        const [kind, second] = ticks(delivery);
        expect(def.deliveryKind).toBe(kind);
        if (second === "ground_targeted") expect(def.targetStrategy).toBe("ground_targeted");
        else if (second === "cone") expect(def.shape).toBe("cone");
        else if (second !== undefined) expect(def.motion).toBe(second);
        if (element !== "—") expect(def.element).toBe(element);
      });

      it("R-21.11: trigger and cadence", () => {
        if (trigger.startsWith("interval")) {
          expect(def.trigger).toBe("interval");
          expect(def.attackIntervalS).toBe(numberIn(trigger));
        } else if (trigger.startsWith("cooldown")) {
          expect(def.trigger).toBe("cooldown");
          expect(def.cooldownS).toBe(numberIn(trigger));
        } else {
          expect(def.trigger).toBe("manual");
        }
      });

      it("R-21.11: damage per instance and hits", () => {
        if (damage === "—") return;
        expect(def.baseDamage).toBe(numberIn(damage));
        const hits = /× (\d+) hits/.exec(damage);
        if (hits !== null) expect(def.multiHitTicks).toBe(Number(hits[1]));
      });

      it("R-21.11: range and radius", () => {
        const [range, radius] = reach.split("/").map((s) => s.trim());
        if (range !== undefined && range !== "—") expect(def.range).toBe(Number(range));
        if (radius !== undefined && radius !== "—") expect(def.radiusM).toBe(Number(radius));
      });

      it("R-21.11: the other numbers", () => {
        for (const m of other.matchAll(/(Burn|Freeze|Slow|Shock|Poison) (\d+(?:\.\d+)?)/g)) {
          const application = def.statusApplications.find((a) => a.kind === m[1]);
          expect(application?.chance, `${id} ${m[1]}`).toBe(Number(m[2]));
        }
        const field = (re: RegExp, actual: number | undefined): void => {
          const m = re.exec(other);
          if (m !== null) expect(actual).toBe(Number(m[1]));
        };
        field(/speed (\d+(?:\.\d+)?) m\/s/, def.projectileSpeed);
        field(/`bounceCount` (\d+)/, def.bounceCount);
        field(/pierce (\d+)/, def.piercing);
        field(/(\d+) projectiles/, def.projectileCount);
        field(/area (\d+(?:\.\d+)?) s/, def.areaDurationS);
        field(/tick (\d+(?:\.\d+)?) s/, def.areaTickIntervalS);
        field(/`angleDeg` (\d+)/, def.angleDeg);
        field(/knockback (\d+)/, def.knockback);
        field(/hit interval (\d+(?:\.\d+)?) s/, def.multiHitIntervalS);
        field(/stun (\d+(?:\.\d+)?)/, def.stunChance);
        field(/`lineCount` (\d+)/, def.lineCount);
        field(/`lineSpacingM` (\d+(?:\.\d+)?)/, def.lineSpacingM);
        field(/`lineStepS` (\d+(?:\.\d+)?)/, def.lineStepS);
        if (other.includes("`contagion`")) {
          expect(def.statusApplications.some((a) => a.contagion === true)).toBe(true);
        } else {
          expect(def.statusApplications.some((a) => a.contagion === true)).toBe(false);
        }
        if (def.deliveryKind === "self_buff") {
          expect(def.buffDurationS).toBe(Number(/(\d+) s:/.exec(other)![1]));
          const listed = [...other.matchAll(/`(\w+)` \+(\d+\.\d+)/g)].map((m) => [
            m[1],
            Number(m[2]),
          ]);
          expect((def.buffEntries ?? []).map((e) => [e.stat, e.value])).toEqual(listed);
        }
      });
    });
  }
});

describe("04 §15.3 upgrade tracks", () => {
  const rows = tableRows(
    readDoc("04-abilities-upgrades.md"),
    "### 15.3 Upgrade tracks of the new records",
  );

  /** `L3`/`L4` cell → the track field it names and the value it adds or sets. */
  function parseStep(cell: string): { key: string; value: number } {
    const field = /`(\w+)` \+?(-?\d+(?:\.\d+)?)/.exec(cell);
    if (field !== null) return { key: field[1]!, value: Number(field[2]) };
    const bounce = /bounce \+(\d+)/.exec(cell);
    if (bounce !== null) return { key: "bounceCountAdd", value: Number(bounce[1]) };
    const line = /line \+(\d+) eruptions/.exec(cell);
    if (line !== null) return { key: "lineCountAdd", value: Number(line[1]) };
    throw new Error(`unparsed track step: ${cell}`);
  }

  it("R-21.11: parses a row for every record the table names", () => {
    expect(rows.length).toBe(10);
  });

  for (const row of rows) {
    for (const id of ticks(row[0]!)) {
      it(`R-21.11: ${id}: L2 ×1.2, L5 ×1.35 and the two signature steps`, () => {
        const def = BY_ID.get(id)!;
        const track = def.upgradeTrack;
        expect(track.map((e) => e.level)).toEqual([2, 3, 4, 5]);
        // D-678: Creeping Blight's L2 and L5 damage steps were traded for its max-level step.
        const [two, five] = id === "creeping_blight" ? [1.05, 1.0] : [1.2, 1.35];
        expect(track[0]!.baseDamageMult).toBe(two);
        expect(track[3]!.baseDamageMult).toBe(five);
        for (const [entry, cell] of [
          [track[1]!, row[1]!],
          [track[2]!, row[2]!],
        ] as const) {
          const step = parseStep(cell);
          const actual = (entry as unknown as Record<string, number | readonly number[]>)[step.key];
          const first = Array.isArray(actual) ? actual[0] : actual;
          expect(first, `${id} ${step.key}`).toBe(step.value);
        }
      });
    }
  }

  it("R-21.11: thornline_eruption L3 adds two eruptions to the stats", () => {
    const line = BY_ID.get("thornline_eruption")!;
    const out = createAbilityStats();
    expect(fillAbilityStats(line, 1, out).lineCount).toBe(6);
    expect(fillAbilityStats(line, 3, out).lineCount).toBe(8);
  });
});

describe("R-21.1 class pools", () => {
  const TABLE = tableRows(readDoc("01-core-rules.md"), "**R-21.1 — Kit composition.**");

  it("R-21.1: equal the rulebook's table, existing and new records together", () => {
    expect(TABLE.length).toBe(3);
    for (const row of TABLE) {
      const cls = row[0]!.toLowerCase() as ClassId;
      const listed = [...ticks(row[2]!), ...ticks(row[3]!)].sort();
      expect(
        POOLS.get(cls)!
          .map((a) => a.id)
          .sort(),
      ).toEqual(listed);
      expect(ticks(row[1]!)[0]).toBe(CHARACTER_DEFS.find((c) => c.classId === cls)!.ultimateId);
    }
  });

  it("R-21.1: each pool holds at least CLASS_POOL_MIN_ABILITIES skills plus attributes (D-591)", () => {
    const attributes = arrowAttributeCounts();
    for (const cls of CLASS_DEFS) {
      const count = POOLS.get(cls.id)!.length + (attributes.get(cls.id) ?? 0);
      expect(count, cls.id).toBeGreaterThanOrEqual(CLASS_POOL_MIN_ABILITIES);
    }
  });

  it("R-21.1: no ability belongs to two pools, and every NewAbility upgrade is class-gated (R-21.12)", () => {
    const seen = new Set<string>();
    for (const pool of POOLS.values()) {
      for (const a of pool) {
        expect(seen.has(a.id), a.id).toBe(false);
        seen.add(a.id);
      }
    }
    for (const upgrade of NEW_ABILITY_UPGRADES) expect(upgrade.classIds?.length).toBe(1);
  });

  it("R-21.1: classes are told apart by what their pools do (04 §11C): no shared record, no equal tag set", () => {
    const identity = (cls: ClassId): string[] => {
      const counts = new Map<string, number>();
      for (const a of POOLS.get(cls)!)
        for (const t of a.synergyTags) counts.set(t, (counts.get(t) ?? 0) + 1);
      return [...counts.entries()]
        .sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
        .map(([t]) => t);
    };
    const ids = CLASS_DEFS.map((c) => c.id);
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = identity(ids[i]!);
        const b = identity(ids[j]!);
        expect(a.slice(0, 2), `${ids[i]} vs ${ids[j]} leading tags`).not.toEqual(b.slice(0, 2));
        expect(new Set(a), `${ids[i]} vs ${ids[j]} tag sets`).not.toEqual(new Set(b));
        const poolA = new Set(POOLS.get(ids[i]!)!.map((x) => x.id));
        expect(POOLS.get(ids[j]!)!.some((x) => poolA.has(x.id))).toBe(false);
      }
    }
  });
});

describe("R-21.1 / R-21.12 offers over ten level-ups", () => {
  it("R-21.1: each class is offered only its own pool's NewAbility records, and every pool record is deliverable", () => {
    for (const cls of CLASS_DEFS) {
      const own = new Set(POOLS.get(cls.id)!.map((a) => `up_new_${a.id}`));
      const seen = new Set<string>();
      for (let seed = 1; seed <= 20; seed += 1) {
        const rng = createRngStreams(seed).STREAM_CHOICE;
        for (let level = 1; level <= 10; level += 1) {
          const { offers } = generateOffers(
            {
              creatureTags: ["any"],
              ownedAbilities: [],
              activeSlotsFull: false,
              passiveSlotsFull: false,
              appliedCounts: [],
              banished: [],
              playerLevel: level,
              fortune: 0,
              classId: cls.id,
            },
            rng,
            { ownedTags: new Set() },
          );
          for (const offer of offers) {
            if (offer.category !== "NewAbility") continue;
            expect(own.has(offer.id), `${cls.id} was offered ${offer.id}`).toBe(true);
            seen.add(offer.id);
          }
        }
      }
      // Across the draws every record of the pool surfaces: none is hidden by a delivery the sim lacks.
      expect([...seen].sort()).toEqual([...own].sort());
    }
  });
});
