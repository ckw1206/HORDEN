# Archer arrow attribute balance (D-591, R-21.14, R-21.15, R-22.23)

Status: measurements 1, 2, 3 and 5 are done on `e1be1e2a`, and the D-597 tuning (`331dede4`) is
re-checked. Not measured: Hard difficulty, and ice's defensive value at Hard. How to run every
measurement is at the end.

Revisions measured:

- before: `0616218b` (parent of `4f62f6ba`, the arrow attribute change): the four elemental
  arrows are Archer skills.
- after: `e1be1e2a` (origin/dev when measured): the arrows are arrow attributes.

## Measurement 3: controlled damage

Probe: `tests/measure/archer-attribute-damage.measure.test.ts` (measure config only; skipped
unless `ARCHER_PROBE=1`, so neither `pnpm run test` nor `pnpm run measure:aim` runs it).

Setup: Archer (`aquafin`), Normal, no tree, no gear, immortal, standing still, `swiftshot` in
slot 0. The spawn director is held at zero budget, so only the placed dummies exist (checked: no
hit lands on anything else). 3600 ticks (60 s) per run, seeds 1..10. Damage = HP the dummies lost
(damage over time included). The band is 2σ of the mean over the 10 seeds.

- `single`: one dummy, 1e9 HP, 7 m ahead.
- `pack`: 8 identical dummies in a 4 × 2 grid 6.5 to 8 m ahead (0.8 m apart, inside
  `BOUNCE_RANGE_M`). Run twice: 1e9 HP (sustained crowd throughput) and 120 HP (each dummy
  respawns in place on death; kills per 60 s).
- "after" variants: `none`, each attribute active (`up_arrow_<id>` in the applied counts, as a
  pick does). "before" variants: `none`, each arrow skill at L1 in slot 1. Both: `tide_lance`,
  `umbral_darts` and `skyfall_volley` at L1 in slot 1 as the typical L1 skill reference (their
  numbers are identical on both revisions).

Commands (one per revision worktree; copy the probe into the `0616218b` worktree for "before"):

```sh
# after (this branch / origin/dev)
for hp in 1000000000 120; do
  ARCHER_PROBE=1 PROBE_PACK_HP=$hp PROBE_SEEDS=10 PROBE_OUT=/tmp/m3-after-$hp.json \
  PROBE_VARIANTS=none,attr:fire,attr:ice,attr:lightning,attr:poison,skill:tide_lance,skill:umbral_darts,skill:skyfall_volley \
  npx vitest run --config vitest.measure.config.ts tests/measure/archer-attribute-damage.measure.test.ts
done
# before (worktree at 0616218b, probe file copied into tests/measure/)
for hp in 1000000000 120; do
  ARCHER_PROBE=1 PROBE_PACK_HP=$hp PROBE_SEEDS=10 PROBE_OUT=/tmp/m3-before-$hp.json \
  PROBE_VARIANTS=none,skill:ember_arrow,skill:rime_arrow,skill:storm_arrow,skill:venom_arrow,skill:tide_lance,skill:umbral_darts \
  npx vitest run --config vitest.measure.config.ts tests/measure/archer-attribute-damage.measure.test.ts
done
# the summary table is written to <PROBE_OUT>.txt
```

### Results (DPS gain over plain `swiftshot`, mean of 10 seeds)

Plain `swiftshot`: 54.9 DPS on `single` and on the 1e9 pack; 52.5 DPS and 26.0 kills/60 s on the
120 HP pack. Every band is ±3.4 DPS or narrower (lightning on the pack: ±3.4; all others ±0.9 or
less).

| Variant | Single target | Pack, sustained (1e9 HP) | Pack, 120 HP | Kills/60 s (120 HP) |
|---|---|---|---|---|
| none | 0 | 0 | 0 | 26.0 |
| attr `fire` | +8.9% | +8.9% | +0.1% | 26.0 |
| attr `ice` | 0.0% | 0.0% | 0.0% | 26.0 |
| attr `lightning` | +10.0% | **+275.2%** | **+235.1%** | **84.5** |
| attr `poison` | +4.7% | +4.7% | 0.0% | 26.0 |
| before: `ember_arrow` L1 | +19.9% | +19.9% | +6.7% | 27.4 |
| before: `rime_arrow` L1 | +15.6% | +15.6% | +2.1% | 26.0 |
| before: `storm_arrow` L1 | +22.4% | +58.7% | +41.9% | 33.7 |
| before: `venom_arrow` L1 | +14.2% | +14.2% | +1.5% | 26.0 |
| `tide_lance` L1 | +15.8% | +35.3% | +27.8% | 31.0 |
| `umbral_darts` L1 | +11.9% | +29.8% | +21.7% | 29.9 |
| `skyfall_volley` L1 | +9.4% | +75.0% | +70.5% | 40.0 |

Statuses applied per 60 s on `single`, after: fire 25 Burn, ice 7 Freeze + 8 Slow, lightning 17
Shock, poison 30 Poison. Before: `ember_arrow` 20 Burn, `venom_arrow` 24 Poison.

### Passive framing: attribute gain as a share of an L1 skill (`tide_lance` L1)

| Attribute | Single | Sustained pack | Share of its old L1 arrow (single / pack) |
|---|---|---|---|
| `fire` | 56% | 25% | 45% / 45% |
| `ice` | 0% | 0% | 0% / 0% (damage only) |
| `lightning` | 63% | **780%** | 45% / 469% |
| `poison` | 30% | 13% | 33% / 33% |

### Sensitivity (after, 10 seeds, 1e9 HP)

Lightning bounces, via a `bounceCountAdd` tuning on the run:

| Bounces | 1 | 2 | 3 (shipped) | 4 (B2 rank 1) |
|---|---|---|---|---|
| Pack gain | +118.8% | +199.1% | +275.2% | +337.6% |
| Single gain | +10.0% | +10.0% | +10.0% | +10.0% |

Status chance, via an `active` `statusChanceAdd` tuning (A2 is +0.10 per rank):

| Added chance | fire | poison | lightning (single / pack) |
|---|---|---|---|
| 0 | +8.9% | +4.7% | +10.0% / +275.2% |
| +0.10 | +11.8% | +6.0% | +15.7% / +309.0% |
| +0.30 | +18.5% | +8.9% | +26.5% / +385.2% |

### What this does not measure

- Freeze and Slow are worth nothing against static dummies; ice's value is defensive (damage taken
  and space) and needs whole runs (measurement 2, damage in per segment).
- Moving enemies, pierce geometry and how often a real crowd sits inside `BOUNCE_RANGE_M`: the
  pack is a tight cluster, so the lightning pack figure is an upper bound for crowds.
- Burn and Poison on the 120 HP pack add nothing because the dummy dies to direct hits before the
  ticks matter; real enemy HP varies, so the whole-run numbers decide how much this costs.

## Measurement 2: each attribute forced active, whole bot runs

Archer, Normal, mid build, seeds 1..40, after revision. The forcing hook is the one under "How to
run the remaining measurements", with two changes. For a forced attribute X, the other three
attribute cards are first added as spent (`count: 1`) and X is added last. X is then active from
tick 0, and no attribute card is ever offered, so the bot cannot replace X. "Strict none" sets
every attribute entry's count to 0 on each tick, so no picked attribute ever acts. "Shipped none"
is the plain bot.

| Variant | Wins | r2 boss time | r3 boss time | Damage taken per run | Lowest HP | Run length |
|---|---|---|---|---|---|---|
| strict none | 39/40 | 66.2 s ±5.3 | 192.6 s ±14.9 | 77.9 ±19.0 | 0.70 | 602 s |
| shipped none | 39/40 | 66.1 ±6.5 | 178.4 ±11.9 | 62.8 ±15.9 | 0.71 | 588 s |
| `fire` | 39/40 | 57.7 ±4.0 | 185.0 ±26.6 | 64.8 ±14.5 | 0.70 | 587 s |
| `ice` | 40/40 | 63.7 ±5.7 | 180.5 ±10.2 | 78.8 ±21.7 | 0.67 | 594 s |
| `lightning` | 40/40 | 58.1 ±4.5 | **143.4 ±8.0** | **44.6 ±14.6** | 0.80 | 551 s |
| `poison` | 39/40 | 61.4 ±3.8 | 173.6 ±6.1 | 72.1 ±14.0 | 0.72 | 579 s |

Wins at Normal with the mid build saturate (97.5 to 100%, band ±4.9 points). Kills per second in
the waves are the same in every variant (1.24/s in r1), so wave out-DPS follows the spawn rate
and tells the variants nothing. Boss time to kill and damage taken are the columns that separate
them. The plain bot ranks attribute cards last but still takes them: 37 of 40 runs picked one.
The attribute active at the end was lightning 15, ice 8, fire 7, poison 7, and none 3, so the
plain "none" run is a mix of attributes.

What it shows:

- `lightning` is the only clear outlier. The final boss dies 26% faster (the bands do not
  overlap), damage taken is about 40% lower and the run is 51 s shorter.
- `fire` kills the r2 boss 13% faster, just outside the band.
- `poison` and `ice` stay inside the noise.
- `ice` shows no defensive value at Normal: damage taken and lowest HP are unchanged.

## Measurement 1: before vs after, whole bot runs

Archer, Normal, seeds 1..40. "Before" forced runs put the arrow skill at L1 in slot 1 at tick 0
(`w.slots.active[1] = createAbilityInstance(def, 1, 1)`). "After" forced runs use the measurement
2 hook. The after mid rows are the measurement 2 runs.

Build `none` (no tree, no gear):

| Variant | Wins | Final boss reached | Deaths in r2 |
|---|---|---|---|
| before, plain bot | 0/40 | 1 | 39 |
| before, `ember_arrow` L1 | 0/40 | 2 | 37 or more |
| before, `rime_arrow` L1 | 1/40 | 2 | 37 or more |
| before, `storm_arrow` L1 | 0/40 | 1 | 37 |
| before, `venom_arrow` L1 | 0/40 | 1 | 37 or more |
| after, plain bot | 3/40 (7.5% ±8.3) | 7 | 32 |
| after, `fire` | 0/40 | 1 | 38 |
| after, `ice` | 2/40 | 3 | 36 |
| after, `lightning` | **33/40 (82.5% ±12.0)** | **38** | 2 |
| after, `poison` | 1/40 | 3 | 37 |

For the after plain bot, outcomes by the attribute active at the end (wins / losses): lightning
1 / 1, fire 2 / 13, poison 0 / 10, ice 0 / 9, none 0 / 4.

Build `mid`:

| Variant | Wins | r2 boss time | r3 boss time | Damage taken per run |
|---|---|---|---|---|
| before, plain bot | 39/40 | 71.4 s ±7.2 | 191.3 s ±11.1 | 64.8 ±16.6 |
| before, `ember_arrow` L1 | 39/40 | 74.3 ±9.4 | 190.8 ±13.1 | 62.0 ±13.6 |
| before, `rime_arrow` L1 | 40/40 | 67.7 ±6.3 | 188.7 ±10.2 | 77.9 ±19.0 |
| before, `storm_arrow` L1 | 39/40 | 74.0 ±8.0 | 190.0 ±11.1 | 78.0 ±17.5 |
| before, `venom_arrow` L1 | 36/40 (90% ±9.5) | 65.3 ±6.6 | 183.1 ±4.7 | 81.8 ±17.6 |
| after, plain bot | 39/40 | 66.1 ±6.5 | 178.4 ±11.9 | 62.8 ±15.9 |
| after, `lightning` | 40/40 | 58.1 ±4.5 | 143.4 ±8.0 | 44.6 ±14.6 |

Caveat: the bot replaces its lowest-level skill when every slot is full, so a forced L1 arrow was
still equipped at the end in only 9 to 15 of 40 mid runs and 11 to 22 of 40 none runs. The
"before" forced rows therefore understate an arrow the player keeps. An attribute cannot be
replaced in the forced "after" runs.

Overall: with the mid build, before and after are the same, because wins saturate. With build
`none`, the plain bot goes from 0% to 7.5%, and forced lightning alone carries the Archer from 0%
to 82.5%: the bounces clear the r2 waves, which kill every other variant.

## Measurement 5: cross-class check

Normal, mid build, plain bot, seeds 1..40, after revision.

| Class | Wins | Final boss reached | Damage taken per run | Lowest HP | Run length |
|---|---|---|---|---|---|
| Archer (`aquafin`) | 39/40 (97.5% ±4.9) | 39 | 62.8 ±15.9 | 0.71 | 588 s |
| Mage (`emberling`) | 25/40 (62.5% ±15.3) | 28 | 205.8 ±23.8 | 0.23 | 506 s |
| Warrior (`thornback`) | 2/40 (5.0% ±6.9) | 5 | 387.7 ±49.5 | 0.01 | 375 s |

The Archer is above the other two on the mid build, but it was already 39/40 before the
attribute change, so its lead comes from its mid build (tree and gear), not the attributes. The
Warrior is far below both.

## Re-check after the D-597 tuning (`331dede4`)

D-597 made an attribute bounce hop deal 0.12 × the hit (R-21.16) and doubled the Poison attribute's
tick (R-21.17). The same probes were re-run on `331dede4`, with the same seeds and setup.

Controlled damage (gain over plain `swiftshot`, seeds 1..10):

| Variant | Single | Pack, sustained | Pack, 120 HP | Kills/60 s (120 HP) |
|---|---|---|---|---|
| `lightning`, `e1be1e2a` | +10.0% | +275.2% | +235.1% | 84.5 |
| `lightning`, `331dede4` | +10.0% | **+52.9%** (±3.1 DPS) | **+39.1%** | 33.2 |
| `poison`, `e1be1e2a` | +4.7% | +4.7% | 0.0% | 26.0 |
| `poison`, `331dede4` | **+9.1%** | **+9.1%** | 0.0% | 26.0 |

`fire`, `ice` and the L1 skills read the same on both revisions.

Whole bot runs (Normal, seeds 1..40):

| Variant | `e1be1e2a` | `331dede4` |
|---|---|---|
| none build, forced `lightning`: wins (final boss reached) | 33/40, 82.5% ±12.0 (38) | **5/40, 12.5% ±10.5 (11)** |
| none build, forced `poison` | 1/40 (3) | 4/40, 10.0% ±9.5 (6) |
| none build, plain bot | 3/40, 7.5% ±8.3 (7) | 3/40, 7.5% ±8.3 (4) |
| mid build, forced `lightning`: wins | 40/40 | 40/40 |
| mid, forced `lightning`: r3 boss time | 143.4 s ±8.0 | 162.1 s ±13.2 |
| mid, forced `lightning`: damage taken per run | 44.6 ±14.6 | 56.8 ±13.5 |

For reference, strict none on mid at `e1be1e2a`: r3 boss 192.6 s ±14.9, damage taken 77.9 ±19.0.

Commands: the measurement 3 commands above, run on a `331dede4` worktree, and the forced bot runs
below with `FORCE_ATTR=lightning|poison|` (empty means the plain bot) at `--build none` and
`--build mid`.

## Verdicts

At `e1be1e2a` (as shipped by D-591):

- `lightning`: **far too strong for a free passive.** It adds +275% on a pack, 7.8 × an L1
  `tide_lance`, and lifts build `none` wins from 0 to 82.5%.
- `poison`: **weak.** It adds +4.7%, under the 5% bar.
- `fire`: **fine** at +8.9%.
- `ice`: **weak.** It adds 0% damage and showed no defensive value at Normal.

At `331dede4` (after D-597):

- `lightning`: **fine in whole runs, still slightly strong on packs.** Build `none` wins are inside
  the plain bot's band. On a pack it adds +52.9%: 1.5 × an L1 `tide_lance` (+35.3%) and 1.8 × an
  L1 `umbral_darts` (+29.8%), but under an L1 `skyfall_volley` (+75.0%). Single target +10%.
- `poison`: **fine.** It adds +9.1%, level with fire. Like fire, it adds 0% on packs that die in a
  few hits.
- `fire`: **fine** at +8.9%, 56% of an L1 skill on a single target.
- `ice`: **weak on damage (0%)**, and its defensive value was not visible at Normal (damage taken
  and lowest HP unchanged). It may show at Hard, which was not measured.

## Recommendation (owner decides; nothing is changed here)

1. **Lightning hop factor (R-21.16).** If a free passive must add less than an L1 skill, lower 0.12
   to about 0.06 to 0.08. This is a linear projection, not measured: of the +52.9 points on the
   pack, about 43 come from the bounces, so 0.08 gives about +39% and 0.06 about +31%. On the
   whole-run evidence alone, 0.12 is defensible. Chain Fletching (B2, +1 bounce per rank) adds on
   top of whatever value is chosen. Re-measure the tree's B2 rank with `PROBE_TUNINGS`.
2. **Poison (R-21.17).** Keep ×2.
3. **Fire.** Keep.
4. **Ice.** A damage-in measurement at Hard (`--difficulty Hard`, mid, 40 seeds, forced `ice` vs
   strict none) would show whether Freeze and Slow are worth a pick. If not, Freeze is the lever.
5. **The R-21.15 0.8 factor.** Not the lever for any of the four: lightning's value is its bounces,
   and Poison's chance saturates (+0.30 chance only reached +8.9% before D-597).
6. **Class spread (not an attribute issue).** On mid the Archer wins 97.5%, the Mage 62.5% and
   the Warrior 5%. That was already true before D-591.

Re-running measurement 3 after any change takes about 15 s per revision.

## How to run the measurements

Common: work in throwaway worktrees (`git worktree add --detach <dir> <sha>`, then
`pnpm install --frozen-lockfile --offline`). Use contiguous seeds 1..N and report counts, rates
and the 2σ band (D-582). Archer = `aquafin`, Mage = `emberling`, Warrior = `thornback`.

**Bot card policy (decides what the bot numbers mean).** `tests/harness/play-bot.ts`
`CATEGORY_RANK` takes `AbilityUpgrade` before `NewAbility` before `Passive` before `Special`. The
old arrows were `NewAbility` cards, so the bot took them often; an attribute card is a `Special`,
so the bot takes one only when an offer has no ability card and no passive. A plain before/after
bot run therefore compares different builds; force the arrow/attribute as below.

**Forcing hook (scratch copy of `tools/balance-probe.mjs`, not committed).** The hook used for
every bot number above. In `runBotMode`, insert this block before `const runOne = (seed) => {`
(the "before" part is used only on the `0616218b` worktree):

```js
const { ABILITY_DEFS: ZZ_DEFS } = await server.ssrLoadModule("/src/content/abilities/index.ts");
const { createAbilityInstance: zzInst } = await server.ssrLoadModule("/src/sim/abilities/index.ts");
const FS = process.env.FORCE_SKILL;
const FS_DEF = FS ? ZZ_DEFS.find((a) => a.id === FS) : null;
```

Insert this block right after `const w = sim.world;`:

```js
// after: FORCE_ATTR=<fire|ice|lightning|poison> active from tick 0. The other three cards are
// added as spent first, so no attribute card is ever offered.
const FA = process.env.FORCE_ATTR;
const ALL = ["fire", "ice", "lightning", "poison"];
if (FA && ALL.includes(FA)) {
  for (const a of ALL) if (a !== FA) w.progression.appliedCounts.push({ id: `up_arrow_${a}`, count: 1 });
  w.progression.appliedCounts.push({ id: `up_arrow_${FA}`, count: 1 });
}
// before: FORCE_SKILL=<arrow id> at L1 in slot 1
if (FS_DEF) w.slots.active[1] = zzInst(FS_DEF, 1, 1);
```

For "strict none" (`FORCE_ATTR=nonestrict`), add this to `onTick`:
`for (const c of w.progression.appliedCounts) if (c.id.startsWith("up_arrow_")) c.count = 0;`

To split seeds across workers, change the seed loop to start at `Number(process.env.SEED_FROM ?? 1)`.
To see what the bot picked, add to the row `attrs` (the `up_arrow_` applied counts) and
`slotsEnd` (`w.slots.active` ids and levels).

Caveat: on "before", the bot may upgrade the forced arrow, or replace it when all slots are full.
It was kept to the end in only 9 to 22 of 40 runs.

**Measurement 2: per-attribute value (after).** 40 seeds, Normal, mid build, `--diag --json`:

```sh
node tools/balance-probe.mjs --mode bot --creature aquafin --build mid --difficulty Normal --seeds 40 --diag --json > none.json
for a in fire ice lightning poison; do
  FORCE_ATTR=$a node <scratch-probe>.mjs --mode bot --creature aquafin --build mid --difficulty Normal --seeds 40 --diag --json > $a.json
done
```

Compare wins, final-boss reach, and per segment the outgoing DPS and the incoming damage per
second (the incoming column is the one that shows ice). Flag any attribute whose win rate is
outside the `none` run's 2σ band.

**Measurement 1: whole-run before vs after.** Normal, build `none` and `mid`, 40 seeds each (80
if time allows), `--diag --json`:

- plain bot on both revisions (reports the policy-biased difference; label it so);
- fair: before with `FORCE_SKILL=<arrow>_arrow` for each of the four, after with
  `FORCE_ATTR=<id>` for the matching attribute, same seeds.

Report wins, final-boss reach and per-segment damage out/in.

**Measurement 5: cross-class.** After revision, Normal, mid, 40 seeds, plain bot:

```sh
for c in aquafin emberling thornback; do
  node tools/balance-probe.mjs --mode bot --creature $c --build mid --difficulty Normal --seeds 40 --json > $c.json
done
```

Put the Archer's win rate and 2σ band next to the Mage and the Warrior.

Run at most 3 at once while another long measurement shares the machine.
