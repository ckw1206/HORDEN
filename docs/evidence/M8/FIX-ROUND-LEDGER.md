# M8 fix round — fix ledger (worker `m8-fix-round`)

Scoped to the adjudicated findings P1…P12. This is a **fix ledger**, not a milestone
summary: every row states the change, the test that owns it, and the **measured**
discrimination (the break that was RUN, the RED it produced, the restore that was
byte-verified). Nothing here is estimated: line counts are `wc -l` read back from
disk, RED strings are copied from tool output.

Environment note: approvals were disabled and delegation depth was exhausted, so
all work was done in this named session inside the recorded write scope
(`src/services/save/**`, `tests/save/**`, `docs/evidence/M8/**`, and
`docs/design/12-save.md` §4.2 only). **No git command was run except one
inadvertent read-only `git diff --stat`** (see § "Rule deviations").

Suite state after P1–P12: 228 passed | 4 skipped (232 files); 2343 passed | 4
skipped (2347 tests). After the two follow-on items P13/P14, dispatched by the lead
into the same session: **228 passed | 4 skipped (232 files); 2351 passed | 4 skipped
(2355 tests)**, with `pnpm exec vitest run tests/save` at **29 files / 517 tests**.
Baseline before this round: 230 files / 2325 tests, `tests/save` 27 / 487. Delta:
**+2 files / +30 tests**, all inside `tests/save/**`. `pnpm run typecheck` clean; `pnpm run depcruise` → "no dependency
violations found (320 modules, 1249 dependencies cruised)"; `pnpm exec prettier
--check src/services/save tests/save` → "All matched files use Prettier style".

---

## P1 — declared-field completeness (the fold literals could drop a field and stay green)

**Fix.** `validate.ts` now exports the validator's own declared-field tables —
`SETTINGS_DECLARED` (`:781`), `PROFILE_DOMAINS_DECLARED` (`:965`),
`PROFILE_LEAVES_DECLARED`, `PROFILE_DECLARED` (`:998`) — built from a
`Record<Exclude<keyof ProfileDoc, "lastSettledRunId">, readonly string[]>` so the
type system fails the build if a domain is missing from the table;
`validateProfileDoc` collects unknown keys through `PROFILE_DECLARED` instead of a
hand-written list. New gate file `tests/save/gate/settle-fields.test.ts` (162 lines,
3 tests) asserts **both directions** against those tables for a settle and a
purchase, and `round-trip.test.ts` asserts the durable key set equals
`PROFILE_DECLARED` and the settings key set equals `SETTINGS_DECLARED`.

**Measured.** Deleting `achievements: { … }` from the settle fold
(`settle.ts:162-171`) → **4 RED**, including the declared pin in
`round-trip.test.ts` (`expected [ Array(6) ] to strictly equal [ 'achievements',
'currency', …(5) ]`) and the durability gate (`expected 'repaired' to be 'loaded'`).
Note the *deep-equal* assertion sitting directly above the declared pin stayed
GREEN — the pin is what caught it. Same deletion in the purchase fold
(`meta.ts:159-169`) → purchase arm RED, settle arm GREEN (the two literals are
independently policed). Both files restored, `diff` clean, gate green.

## P2 — the digest arms trusted the same code they were testing

**Fix.** `round-trip.test.ts` pins two **literal** digests and recomputes over the
fixture bytes: `GOLDEN_V11_PAYLOAD_DIGEST = "53ad3e1f8885690b"`,
`SETTLED_61002_PAYLOAD_DIGEST = "ffccc86aefde1158"` (the second MEASURED from a RED
tail, not guessed — an earlier draft carried a made-up hex that was replaced).

**Measured.** Replacing `Object.keys(value).sort()` with a no-op
(`canonical.ts:194`) → `expected 'fec2cf9046d91a7b' to be '53ad3e1f8885690b'` while
both field-equality arms in the same file stayed GREEN. Restored, `diff` clean.

## P3 — §6.8's "existing save loads unchanged" test compared nothing

**Fix.** The §6.8 arm now asserts `expect(result.doc).toStrictEqual(V11_PAYLOAD)`
before the zero-puts assertions.

**Measured.** Replacing the clean-load return (`save-service.ts:706`) with a canned
`defaultProfile()` → the content pin RED naming `"essenceBalance": 0` against `742`
and `lastSettledRunId: 0` against `2884109021`; with the pin disabled the same
break left that file **4/4 GREEN** — the vacuity the finding claimed, proven in both
directions. Restored, `diff` clean.

## P4 — the durability spy could not see a deferred write

**Fix.** `tests/save/service/env.ts` exports `drainWriteQueue(turns = 3)` and the
F4 arm now drains inside a `try/finally` around the live spy, so the zero-puts count
and the byte re-read are measured after the write queue has had its turns.

**Measured.** DEMO: a deferred `writeRecord("profile", …)` after a refused load —
WITH the drain → `expected 1 to be +0`; WITHOUT the drain → **`2 passed`**, i.e. the
whole test was blind (the header comment records this measured result rather than
the narrower claim first written).

## P5 — repairs, F2 detections and F6 escalations were silent

**Fix.** `save-service.ts` gained `logRepairs(where, repairs, via, extra)`
(`:1357`; §7.4 `:851` "Logged with the field path", §7.5 `:889`), called from
all six repaired / recovered-repaired arms of `load()`, `loadSettings()` and
`getCharacter()` (with `via: "primary" | "profile_backup" | "settings_backup" |
"characters_backup"`, and `{ id }` on the D8 arms because a character's id exists
nowhere else in the line — §5.1 `:500`). F2 now logs on **detection**
(`:763`, before the backup is tried, symmetric with F4 `:717` / F5 `:741`) and F6
logs the escalation (`:1377`, with a `detail` naming *which* shape of F6 it was).
New `tests/save/service/diagnostics.test.ts` (263 lines / 13 tests as written; 439 lines / 21 tests after P14 and P15) pins every arm
with its absence control.

**Measured** (four breaks, each run on the src and `diff -q`-verified restored):

| break | result |
| --- | --- |
| `logRepairs` body emptied | **5 RED** (every presence arm), absence controls GREEN |
| `logRepairs`'s empty-list guard removed | **2 RED — and exactly the ABSENCE arms** (clean profile load, clean settings load) |
| the two refusal `this.log` lines removed | **3 RED** (F2 arm + both F6 arms), every F3 arm GREEN |
| reject arm back to `new Error` | **1 RED** (the typed arm) with the message-prose half still GREEN |

**Known limitation, stated up front:** the settings and character readers still
carry **no F-class line on a refusal** (`F4-refused` / `F5-refused` / `F6-fresh`
outcomes in `loadSettings`/`getCharacter`). That asymmetry predates this round —
F4/F5 never logged there either — and closing it means adding four classes × two
readers, which is beyond what P5 adjudicated. Flagged for the coordinator.

## P6 — `saveSettings` discarded its repairs and rejected with prose

**Fix.** The repaired arm logs (`logRepairs("saveSettings", …)`), and the reject arm
now returns `SaveInputRejectedError` with a `kind` discriminant
(`"not-a-settings-record"`) plus the validator's own words on `.reason`, following
the module's existing convention for typed rejection (`SaveStorageError`,
`storage.ts:117-127`). `message` keeps its previous text, so nothing downstream
breaks.

**Measured.** See the fourth break row above.

## P7 — "integer ≥ 0" accepted values that are no longer integers, and kept `-0`

**Fix** (`validate.ts`, shared ladder `repairNumericField`): a rung for
`fieldRule.int && !Number.isSafeInteger(value)` → `non-finite-replaced` (§7.4 `:879`)
to the field default, and a rung normalising `-0` → `0` as `out-of-range-clamped`
(`:878`). The ceiling is in the **ladder**, not in D1, so every open-max int
(`essenceBalance`, `totalRuns`, …) gets it. Tests: 4 new arms in
`tests/save/schema/validate.test.ts` (now 703 lines, 58 tests), including the
control that `Number.MAX_SAFE_INTEGER` stays `ok` on two fields, and the data
assertions `Number.isInteger(2 ** 53) === true` / `2 ** 53 + 1 === 2 ** 53`.

**Measured.** Safe-int rung out → **2 RED** with tails showing the pre-fix outcome
`{"status":"ok", … "essenceBalance":9007199254740992}` (and the same on
`statistics.totalRuns`), MAX_SAFE control GREEN. `-0` rung out → **1 RED**
(`expected repaired, got ok`). Both restored, `diff` clean.

## P8 — the canonical error-path table varied one axis at a time

**Fix.** `tests/save/format/canonical.test.ts` (650 lines) gained an arm of eight
**axis-crossings** (surrogate two objects deep; lone surrogate as a property NAME
inside an array element; exotic as an array element; exotic inside an object inside
an array; NaN inside an array inside an object; `undefined` two containers deep; an
array hole reached through an array; a surrogate in a name at depth 3), each
asserting the **exact reported path** string, plus the legal neighbour of every
crossing and a separate arm pinning the message ROOT.

**Measured.** Dropping the key from a child path (`serialize(child, path)`) → the
whole depth-1 error TABLE stayed GREEN (21 arms passing) while only the nested arms
reddened (3 RED). Dropping the index from an element path
(`serialize(element, path)`) → **exactly one arm reddened: the new one** — before
this round no test in the file could see an array-element path defect at all. Both
restored, `diff` clean, file back to 70/70.

## P9 — vacuous fixtures and a starter test that called no validator

**Half rejected in writing.** The finding's premise was that the deleted-domain and
deleted-field arms are vacuous because "the default is already 0". The cited lines
are:

> `it("a wholly missing domain → its §5.3 default (§7.4 :873 verbatim case)", () => {`
> `  const doc = doc43();`
> `  delete doc["currency"];`

`doc43()` is `currency: { essenceBalance: 742 }` (`validate.test.ts:37`), so the
value being deleted is legal and **non-default**, and `toEqual({ essenceBalance: 0 })`
could fail — the arm was not the "passes when the implementation body is deleted"
defect the finding described. Counter-argument verified by the P3/P1 runs above:
deleting a repair arm produced RED in this file, not GREEN.

**Half accepted, and the strengthening landed anyway** (the control is now *data*,
not an assumption): the deleted-domain and deleted-field arms assert the pre-delete
value (`expect(doc["currency"]).toStrictEqual({ essenceBalance: 742 })`) against the
constructor's default (`expect(defaultProfile().currency.essenceBalance).toBe(0)`),
and the expected restoration is **read from `defaultProfile()`** instead of a second
typed literal. The starter test's premise was **correct**: its body called no
validator. Measured both ways — with the `starter-restored` arm of `buildUnlocksDoc`
disabled, a throwaway file holding the **exact old body** passed
(`✓ zz-probe-oldform.test.ts (1 test)`, deleted by the same command that created it)
while the rewritten arm went RED (`expected … to contain "starter-restored"`).

## P13 — §7.4's `:879` row now covers the precision-unsafe int (doc, same change)

Dispatched by the lead after P7 shipped, precisely because §7.4 was outside this
worker's original authority. `docs/design/12-save.md:879` extended **inside the
existing line**, in the doc's voice, with no new repair-action name — it is the same
`:879` class the row already names:

> A non-finite number (`NaN`, `Infinity`) → replaced by the field's default … The same
> class covers a **finite but precision-unsafe** integer: a declared-int value beyond
> ±(2^53−1) is a double that can no longer hold every whole number — `2 ** 53` and
> `2 ** 53 + 1` ARE the same value — so it cannot be trusted as the exact integer the
> field declares, and range clamping cannot see it (the bound is open). Replace with
> the field's default, logged, exactly as for a non-finite one. `MAX_SAFE_INTEGER`
> itself remains legal: the ceiling is the safe-integer range, not a smaller cap.

**Measured.** `wc -l docs/design/12-save.md` → **1304 before, 1304 after**; `diff`
against `/tmp/m8-pre-p13/12-save.md` reports **exactly 2 lines (1 old + 1 new)**; the
neighbouring rows the code cites were re-read after the edit and are unmoved (`:878`
clamp, `:880` enum, `:882` loud/quiet boundary), and `pnpm exec prettier --check
docs/design/12-save.md` → "All matched files use Prettier code style!". `15-roadmap.md`
untouched (2105 lines, not this worker's file).

## P14 — the settings and character readers now name their refusals too

**Fix.** Symmetric with the profile precedent (`:717` F4, `:741` F5, `:763` F2,
`:1377` F6): `loadSettings` logs F4 / F5 on refusal, **F2 on detection** before the
backup is tried, and F6 with the same two-shape `detail` ("both slots bad …" versus
"no backup slot …"); `getCharacter` logs F4-or-F5 / F2 / F6 **carrying the `id`**,
which matters there more than anywhere — §5.1 `:500` keeps the id out of the payload,
so a per-record refusal is attributable to a creature nowhere else. Eight arms added
to `tests/save/service/diagnostics.test.ts` (21 tests, **439 lines** — the "405" this line first carried was written without reading it back, which is the §6 failure this round exists to clear; see the round-2 addendum), each a strict
`toStrictEqual` over the *set* of `where:fClass` pairs plus its absence control, so a
line fired on the wrong arm fails the neighbouring arm too.

**Measured.** Six breaks, every one run on the src and `diff -q`-verified restored:

| break | result |
| --- | --- |
| settings F4 + F5 lines out | **2 RED** (the settings F4/F5 arms), everything else GREEN |
| settings F2 + F6 lines out | **2 RED** (the settings recovery arms) |
| all four D8 lines out | **2 RED** (the two character arms) |
| F2 hoisted to fire on every *failed* settings read | **4 RED** — the strict line-set catches the extra F2 on F4/F5/F6 |
| an F-class line pushed into the clean ok-arm | **2 RED** (settings control), then **1 RED** (character control) when pushed into the D8 `loaded` arm instead — the absence controls are live in both readers |
| settings F6 line out, re-run **after** the refactor below | **1 RED** — `expected [ 'loadSettings:F2' ] to strictly equal [ Array(2) ]` |

One mid-item correction, recorded because it was mine: the settings `f6Detail` was
first initialised to the "both slots bad" string and then overwritten in *both*
branches, leaving a dead default that described a shape that never happens. Fixed to
initialise on the no-backup shape (matching the D8 arm) with the redundant assignment
removed — and the F6 discrimination was **re-run on the refactored code** rather than
trusted from the earlier run, then restored to 517 GREEN.

## P10 — "real historical shapes" was a claim the milestone cannot support

**Fix.** `docs/evidence/M8/INTAKE.md:46-47` rewritten **in place, line-count delta
0** (209 → 209, because `settle.ts:75` cites `INTAKE.md:178` and `meta.ts:14` cites
`:155`): the fixtures are labelled **spec-derived, not captured** — `profile_v1_0.json`
is §6.5's worked example transcribed into the 1.0 shape, `profile_v1_1.json` is the
§13.2 chain golden — with `15-roadmap.md:1326-1330` quoted ("no v1 record on disk to
migrate from"). `tests/save/gate/migration.test.ts` gained a PROVENANCE header, and
its describe title plus the two "historical bytes" comments now say
committed/spec-derived; the digest-pin footer says plainly that a pin verifies
BYTES, not pedigree.

**Measured.** `wc -l docs/evidence/M8/INTAKE.md` → **209** before and after;
`pnpm exec prettier --check` on INTAKE.md, 12-save.md → clean; `pnpm exec vitest run
tests/save/gate/migration.test.ts` → 3 passed.

## P11 — §4.2 said the checksum buys more than the mechanism does

**Fix** (`docs/design/12-save.md`, §4.2, **lines 381 and 383 only**): the scheme is
now named (**RFC 8785 / JCS over UTF-8**) with its clause mapping; the doc states
that JCS **renders, it does not declare** — "integers where integers are declared"
belongs to §7.4's int repair, not to the serializer; the mandated error inputs
(§3.2.2.2 lone surrogates, §3.2.2.3 non-finite, plus RFC 7493's out-of-domain
values) are rejected at encode time naming the path; the "already in `core`" phrase
is corrected to the measured fact (the primitive is `src/sim/hash/fnv1a64.ts`, the
save layer folds its own octets in `src/services/save/integrity.ts`, and the two
byte mappings differ per §1.2); and the "buys" sentence now says **payload, not
record**, with the header fields' actual guards named (the §7.1 step-1 decode gate +
§7 validation) instead of crediting the digest with them.

**Line-count decision, reported deliberately: delta ZERO** (1304 → 1304, verified by
`wc -l` and by `diff` showing exactly 4 changed lines = 2 old + 2 new). The rewrite
was done inside the existing long lines because hundreds of `12-save.md:NNN`
citations across the repo — including ~40 in `validate.ts` alone — are positional;
adding two lines would have shifted every one of them for a clarification that fits
in the lines being corrected. `docs/design/15-roadmap.md` was **not** touched
(not in the write scope; it is the owner's artifact).

## P12 — canonical.ts cited the wrong module for the int guarantee and stale line numbers

**Fix** (`canonical.ts`, comments only): the header no longer claims JCS provides
"integers where integers are declared" (it measures `String(9800.5) === "9800.5"` —
the guarantee is `validate.ts`'s ladder, with the P7 ceiling now in it); the
envelope copy sites are re-cited to the measured `envelope.ts:296` / `:457` with the
CreateDataProperty note at `:454-456`; and the deliberate non-invocation of `toJSON`
is recorded with its reason (RFC 8785's normative text never mentions it; only the
informative Appendix A does, and honouring it would let a stored record choose what
its own digest covers).

**Measured (point-in-time).** File 230 → 240 lines at that round (242 after P15-d's rewording in round 2), every added line placed **after** the last line
any other file cites: `canonical.ts:194` (the sort line, cited by
`round-trip.test.ts:164`) is still line 194, and the cites in
`M8-REPORT.md:164` (decision row (a); it moved from `:161` when the §1 honesty rewrite in the P15 batch grew that section by 3 lines) were re-read
after the edit and still resolve to the text they describe. `tests/save/format` 217
tests green.

---

## Citation-shift audit (done as part of the round, not left for later)

Every `.ts:NNN` cite inside the write scope was extracted by script and re-read
against the current file. Re-pointed: `quarantine.ts:127` (`save-service.ts:586` →
`:621`); `round-trip.test.ts` (`validate.ts:724` → `:781`, `save-service.ts:667` →
`:706`); `durability.test.ts:23` (`:670-:688` → `:709-:729`);
`settle-fields.test.ts` (`meta.ts:158-168` → `:159-169`); `diagnostics.test.ts`
(`:678`/`:702` → `:717`/`:741`) and the three internal cites this round's own
comments had just written; plus `stats.ts:55/:65`, `unlocks.test.ts:9` and
`meta.test.ts:8` (re-pointed earlier in the round after the validate.ts insert).
`12-save.md` line cites needed nothing: the two doc edits are line-neutral.

**Deliberately NOT edited (out of scope, listed for the coordinator):**
`docs/evidence/M8/M8-REPORT.md` (`:165` → `validate.ts:290-307`, `:166` →
`save-service.ts:509`, `:219` → `validate.ts:373`, `:244` → `save-service.ts:782`,
`:188`/`:161` canonical cites) and `docs/plans/M8-GRILL-ADJUDICATION.md`
(`:26` → `save-service.ts:1459`, `:104` → `validate.ts:272`, `:154` →
`save-service.ts:678`/`:702`, `validate.ts:1032-1042`). Both are records of the
round that made them, not live pointers; `M8-REPORT.md` is also outside this
worker's brief even though the filesystem allows it.

## Tooling state at hand-off (measured, not summarised)

| command | result |
| --- | --- |
| `pnpm exec vitest run tests/save` | **29 files / 525 tests passed** at hand-off. Point-in-time: 27 / 487 baseline → 29 / 509 after P1–P12 → 29 / 517 after P14 (+8 arms) → 29 / **525** after P15-h (+8 more: the crossings loop became 8 named `it.each` arms plus a control arm). |
| `pnpm run test` (one full run per batch) | **228 passed \| 4 skipped (232 files); 2359 passed \| 4 skipped (2363 tests)** at hand-off. Point-in-time: 2325 baseline → 2347 after P1–P12 → 2355 after P13/P14 → **2363** after P15-h. File count never moved off 232 (the +2 came from the two files this round added, and nothing has been added since). |
| `pnpm run typecheck` | clean (`tsc --noEmit`, no output) |
| `pnpm run depcruise` | ✔ no dependency violations (320 modules, 1249 dependencies) |
| `pnpm exec prettier --check src/services/save tests/save` | "All matched files use Prettier code style!" |
| `pnpm run lint` (eslint **and** depcruise **and** `prettier --check .`) | **fails at its third stage**, on 23 files: 18 under `scratch/**`, plus `src/sim/boss/boss-store.ts`, `tests/headless/campaign-driving.test.ts`, `tests/headless/control-tape.test.ts`, `tests/unit/boss/gate-tick-recycling.test.ts`, `tests/unit/combat/store-class-guard.test.ts`. **Zero of the 23 are files this round touched** (the changed-file inventory above lists 5 src + 10 test files, none in that set), all 23 are outside the recorded write scope, and eslint + depcruise — the earlier stages of the same script — passed. Reported, not fixed: `src/sim/**` is off-limits to this worker and `scratch/`, `tests/headless`, `tests/unit` are not in scope. |

## Open questions for the coordinator (things this worker could not land)

1. ~~**§7.4's `:879` row needs one clause**~~ — **CLOSED as P13**, in this same
   session once the lead extended the write authority to the §7.4 area. P7 had
   implemented "an int past 2^53−1 is not an integer" as the `:879` arm
   (replace-with-default, logged), reusing the existing action vocabulary so no new
   action name was invented; the doc row covered only non-finite values, so the code
   was wider than the rulebook until P13 said it in the row itself (§8's "design is
   silent" case: smallest reversible option **plus the doc amendment in the same
   change** — which is the part that had been missing).
2. ~~**The settings/character refusal silence**~~ — **CLOSED as P14** (the lead ruled
   it the same class as P5; see that section). What is left in that family is a copy
   question, not a diagnostics one: settings refusals still ship `notice: null`,
   because §10.2 `:1041` ("a settings loss is never reported as a progression
   problem") forbids reusing progression copy and inventing settings copy belongs to
   `08`'s surface. Recorded in the code comment above `loadSettings`; still the
   owner's call, not mine.
3. **The stale line cites in `M8-REPORT.md` and `M8-GRILL-ADJUDICATION.md`** listed
   under the citation audit: kept as records, but if the coordinator wants them live
   they need a pass by a session holding those files.

## Rule deviations, stated plainly

1. **`git diff --stat` was run once**, by accident, inside a chained command
   (`; git diff --stat 2>/dev/null`) while re-checking prettier. It is read-only,
   wrote nothing, and touched no refs — but the brief said *no git operations of any
   kind*, so it is reported rather than glossed. No other git command was run, and
   nothing was committed or pushed (§7).
2. A throwaway probe file, `tests/save/schema/zz-probe-oldform.test.ts`, existed for
   the duration of one command — it was the only way to measure the **pre-fix** test
   body against the deleted implementation (P9's second half). It was deleted by the
   same command that created it; `ls tests/save/schema/` afterwards shows only
   `chain.test.ts`, `migration-step-1_0_to_1_1.test.ts` and `validate.test.ts`, and
   the full suite counts 232 files, which is 230 baseline + the 2 files this round
   added on purpose.
3. Break runs were made on the src and restored from per-item copies with `diff -q`
   / `diff` verification each time; no break was left in place, and the final full
   suite was run from the restored state (`grep "if (false &&\|BREAK "` over `src`
   and `tests` returns nothing).
4. **The P13/P14 round ran no git command at all**, chained or otherwise, per the
   lead's instruction. Its snapshots are `/tmp/m8-pre-p13/` (`12-save.md`,
   `save-service.ts`, `diagnostics.test.ts`) plus
   `/tmp/m8-pre-p13/save-service.post-P14.ts`, which was the restore point for all
   six of P14's break runs.

---

## Round 2 (P15) — attribution and citation residue from the fix round itself

Round-2 audits found no behavioural defect but ten attribution/citation defects, **all
of them created by this round's own edits**. All ten are fixed; every one is
comment/doc/test-label only — **zero behaviour changes** — and the save suite moved
only where P15-h deliberately added arms. Snapshots: `/tmp/m8-pre-p15/` (8 files).

| item | fix | measured |
| --- | --- | --- |
| **P15-a** | `12-save.md:381` no longer credits RFC 7493 with the ECMAScript non-JSON exclusions. They are now "the **I-JSON/JSON data model plus this build's ruling**", mirroring `canonical.ts:31` ("`RFC §1 input constraint to the I-JSON/RFC 7493 subset + the ruling`"), and RFC 7493 keeps credit for what it constrains — the JSON *text*: duplicate member names, sequences unrepresentable in UTF-8, numbers outside IEEE-754. | line 381 contains "duplicate member names" ✓ and no longer says the exotic set is "RFC 7493['s] … constraint"; `wc -l` **1304 → 1304**, `diff` = **2 lines (1 old + 1 new)** |
| **P15-b** | the declared-int repair cite `:872` (the **missing-field** row) → `:851`, the F3 row which is what `validate.ts:279` actually cites. | python check on line 381: `':872' in line` → **False**; `validate.ts:279` reads `` rule: `12-save.md:851; …` `` ✓ |
| **P15-c** | `save-service.ts:174` cited the H-12.a hand-off row as `12-save.md:1306`, past the row and near EOF → **`:1303`**. | `sed -n '1303p'` → the `**H-12.a** \| 08-ui-ux.md` row ✓; `:1304` is H-12.b |
| **P15-d** | `M8-REPORT.md` row (a) claimed `grep toJSON canonical.ts` → no hits, which P12's own decision comment falsified. Both that row and the comment now say what is true: **no code path invokes `toJSON`; the mentions are the comment's own prose**. | `grep -n toJSON canonical.ts` → **4 hits, `:217`/`:221`/`:226`/`:228`**, all inside the comment block `:210-:230`, none a call site; canonical.ts **240 → 244** lines; the comment's back-cite re-pointed `M8-REPORT.md:161 → :164` (see P15-j) rather than left on a moved line |
| **P15-e** | four off-by-one re-points: ledger `:1378 → :1377` (×2), `diagnostics.test.ts:220 :1378 → :1377`, ledger `logRepairs :1358 → :1357`. | `grep -n 'fClass: "F6"'` → profile arm at **`:1377`**; `grep -n 'private logRepairs'` → **`:1357`**; nothing in scope cites the old numbers now |
| **P15-f** | re-measured every count in this file. One was never measured at all: "405 lines" for `diagnostics.test.ts` was written from memory — the file was **438** (R2-A's number, confirmed) and is **439** after P15-g's 3→4-line rewrite. My hand-off message's "save-service 1850" was true when measured but went stale when the `f6Detail` refactor removed one line: **1849** now. | fresh `wc -l`: settle-fields **162**, diagnostics **439**, validate.test **703**, canonical.test **693** (was 650), canonical.ts **244**, validate.ts **1152**, save-service.ts **1849**, 12-save.md **1304**, INTAKE **209**; `depcruise` re-run → still "320 modules, 1249 dependencies" ✓; earlier suite numbers relabelled point-in-time above |
| **P15-g** | three comments quoted §7.5 as saying *"Every repair and every refusal names itself on the diagnostics channel… A silent repair is a diagnostics defect."* **That sentence is not in `12-save.md`.** They now quote `:889`'s actual words and attribute the "diagnostics defect" phrasing where it really comes from — AGENTS §4. | `grep -n "names itself\|Every repair\|every refusal" docs/design/12-save.md` → **no hits**; `:889` verbatim is *"**Diagnostics go to the console/log**, with the field path, the class, and the outcome…"*; sites fixed: `save-service.ts:965-967`, `save-service.ts:1336-1339`, `diagnostics.test.ts:218-221`; the genuine `:851` quote ("Logged with the field path") was checked and kept |
| **P15-h** | the crossings `for` loop lived inside one `it`, so a path defect could only ever report "the crossings block". The block is a `describe` now, with **8 named `it.each` arms** and a separate control arm. | `it.each` run shows the arms by name; the break re-run — `serialize(element, \`${path}[${i}]\`)` → `serialize(element, path)` at `canonical.ts:183` — gives **6 failed \| 72 passed (78)** and names the six array-crossing arms while both pure-object rows, the control arm and the FULL-root-path arm stay GREEN; restored `diff -q` clean. Save suite **517 → 525** (+8, exactly the split) |
| **P15-i** | a duty-bearing warning at the drain site in `durability.test.ts`: without `drainWriteQueue()` the put-counters read 0 for a refusal that *did* write, and the byte re-read can race the commit — "never remove in a refactor", with the measured both-way result quoted in place. | `pnpm exec vitest run tests/save/gate/durability.test.ts` → **2 passed** after the edit; the cited measurement is the P4 one (`expected 1 to be +0` with the drain, `2 passed` without) |
| **P15-j** | `M8-REPORT.md` §1 asserted "the browser half has no surface in this milestone" on the authority of §15.5/§15.6. **False**: §15.5 has an M8 row with a command, an assertion set and four named artifacts; §15.6's no-browser milestone is M1 and says it is the only one. §1 now rests on the legal route — `14` §15.1 `:858`, "a milestone whose surface is not yet mounted" — and states why the half is unexecutable *here*, plus one line holding the open mechanical duty (app mount + `@M8` spec + the four artifacts, tracked as **M8.1**). Status wording unchanged: **complete-sim / unverified-render**, owner acceptance, never "done". | inputs measured before writing: `14:938` (M8 row + `M8-before-reload.png`, `M8-after-reload.png`, `M8-saved-before.json`, `M8-saved-after.json`), `14:948`/"*exactly one milestone has no browser surface: M1*", `14:950`/"*the only milestone in it*", `14:858` (the route, quoted verbatim), `15-roadmap.md:1287` (M8's write scope names no `src/app`, no `tests/browser`); absence measured: `grep -rn "@M8" tests/browser` → **0 files**, `ls artifacts/browser \| grep -c M8` → **0**, `grep -rn 'SaveService\|SaveBoundary' src/app src/ui src/render` → **0 hits**. §1 grew **3 lines**, so `M8-REPORT.md` is **288 → 291** and the one inbound positional cite (`canonical.ts:226`) was re-pointed `:161 → :164` in this same batch; the report's own §-headers keep their positions relative to §2 onward by +3 |

**Round-2 gates, with tails:** `pnpm exec vitest run tests/save` → **29 files / 525
tests passed**; `pnpm run typecheck` → clean; `pnpm exec prettier --check
src/services/save tests/save docs/evidence/M8 docs/design/12-save.md` → "All matched
files use Prettier code style!"; `pnpm run depcruise` → "no dependency violations
found (320 modules, 1249 dependencies cruised)"; one full `pnpm run test` → **228
passed | 4 skipped (232 files); 2359 passed | 4 skipped (2363 tests)**. Break runs:
two this round (`canonical.ts:183` element-index, and the settings-F6 re-check), each
restored and `diff -q`-verified; `grep "if (false &&\|BREAK "` over `src` + `tests`
returns nothing. **No git command of any kind was run in round 2** — the one
read-only `git diff --stat` belongs to round 1 and is recorded above.
