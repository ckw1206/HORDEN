# Staleness audit — subsystem documents

> ## How to read this file: it holds two independent passes
>
> This artifact is **two audits of the same nine documents, run concurrently by two sessions that did
> not see each other's work.**
>
> | Pass | Findings | Author | What it establishes |
> |---|---|---|---|
> | **First pass** (from line 24) | **S-1 … S-17**, **S-41 … S-46** | the first audit session | The primary findings, per-class coverage, and the two required verification answers |
> | **Second pass** (`# Second pass — independent re-audit`, ~line 947) | **S-18 … S-33** | a second session | An **independent re-audit**, explicitly because `AGENTS.md` §6 treats a worker's report as a self-report. It closed the first pass's largest gap — that pass verified a subset of the line-number citations; the second resolved **all 87** |
>
> **The two passes are kept, not merged.** They mostly agree, and the places where they agree are
> stronger for being reached twice from different evidence. Neither pass overwrote the other: the
> second found the first already on disk and appended rather than replacing a 58 KB artifact.
>
> **On the ID ranges.** Both passes originally numbered from `S-18`, colliding across six IDs. The
> **first pass was renumbered `S-18…S-23 → S-41…S-46`** (S-41 `13` `sim/pools`, S-42 `13:141`,
> S-43 `10:494`, S-44 `10:487–495`, S-45 `R-1.11a/c`, S-46 `R-2.13`) so that every `S-N` in this file
> is unique. **The second pass's IDs were left untouched**, because its detail sections anchor to them.
> A reader quoting "S-20" must therefore say *which pass*; the table above is the disambiguator.
>
> **Both passes are dated 2026-10-30 and both audit a moving tree** — see the in-flight note under the
> first pass's summary table. Four findings were fixed by other sessions while these audits ran.

**Method:** `07-ARCHITECTURE-REVIEW.md` §3a Lens T. **Read-only; no document was edited.** The only
file written by this run is this report.

**Scope (9 documents):** `06-enemies-bosses.md`, `07-world-stages.md`, `08-ui-ux.md`,
`09-presentation.md`, `10-modules.md`, `11-content-schemas.md`, `12-save.md`,
`13-performance.md`, `14-testing.md`.

**Baseline measured at the start of this run** (`wc -l docs/design/*.md`):

| Doc | Lines | Doc | Lines |
|---|---:|---|---:|
| `06-enemies-bosses.md` | 796 | `11-content-schemas.md` | 2282 |
| `07-world-stages.md` | 734 | `12-save.md` | 1225 |
| `08-ui-ux.md` | 1173 | `13-performance.md` | 635 |
| `09-presentation.md` | 917 | `14-testing.md` | 999 |
| `10-modules.md` | 1837 | | |

Reading order followed: charter → `01` → `07-ARCHITECTURE-REVIEW.md` §3a → the nine in scope.

---

## Summary table

| # | Class | Document:line | Claimed | Actual | Severity | Suggested owner |
|---|---|---|---|---|---|---|
| S-1 | T-c | `11:1739` | *"`12`'s persisted set is exactly seven domains and closed … lists D1–D7"* | `12` §2 lists **eight** domains, D1–D8 (`12:62–69`); the D8 row is an owner instruction of the same day | high | `11` |
| S-2 | T-c | `11:2227` | *"does not add a domain to `12-save.md` §2's closed seven (D1–D7)"* | Same as S-1 — the closure includes D8 | high | `11` |
| S-3 | T-e | `14:923`, `14:928` | *"Per `15` §3.1: **M0** opens a blank canvas; **M1–M5** add nothing on screen"* and the `M1–M5` row *"No browser evidence. Does not apply."* | `15:182` was **revised 2026-10-30**: *"**M2–M5** | **Yes — the feel-check harness (§11.3)**"*. `15:1501` carries an explicit hand-off to `14`'s owner recording exactly this | high | `14` — **FIXED in flight, see the note under this table** |
| S-4 | T-e/T-f | `14:937`, `14:940` | *"`15` §3.1 records it as docs-only"*; *"**This section deliberately invents no browser gate for M1–M5**"* | Same revision as S-3 — from M2 a surface exists | high | `14` — **FIXED in flight** |
| S-5 | T-b/T-c | `14:930` | M7 artifact: *"`M7-<scenario>.png` per scenario (**5 named PNGs, one per §8 row**)"* | `14` §8 declares **six** scenarios (`start a run`, `move and attack`, `select an upgrade`, `pause and resume`, `complete a basic encounter`, `reload and verify persistence`). M7's own instruction cell enumerates five — so "one per §8 row" is self-contradictory | medium | `14` — **FIXED in flight** |
| S-6 | T-a | `10:1541` | cites `10-modules.md:1423` for D6's leaning | `10:1423` is `---`; D6 is at **`10:1448`** | medium | `10` |
| S-7 | T-a | `10:1511` | cites `10-modules.md:1424` for *"names `SaveBoundary` as the seam"* | `10:1424` is blank; D7 is at **`10:1449`** | medium | `10` |
| S-8 | T-a | `11:2278` (item 32) | *"`12` (`12:250`, `12:277`, `12:456`, `12:516`)"* | All four targets are blank / unrelated in the 1225-line `12`; the real hits are **`12:315`, `12:476`, `12:536`** | high | `11` |
| S-9 | T-a | `11:209` | *"`12` (`12:250`, `12:277`, `12:456`, `12:516`)"* | Same as S-8 | high | `11` |
| S-10 | T-g | `10:1684`, `10:1685` | *"`12` §3.2's store table (`12-save.md:178–181`) … and `12-save.md:184` states…"* | `12:178–184` is §2.9.1's **D8 shape** table; `12` §3.2's store table is `12:233–241` and the key-scheme sentence is `12:243` | high | `10` |
| S-11 | T-g | `05:1263`, `04:1402` | `content/characters` | The directory is `content/creatures/`; `10:70` and `10:115` both say `creatures/`. `11:146` records the correction for `11` only | medium | `05`, `04` |
| S-12 | T-a | `16:268` (`16`, outside scope — recorded for its owner) | *"`11-content-schemas.md:149,183`"* for `CharacterDef.modelId` | `11:149` is `interface CharacterDef {` (correct); **`11:183` is `{`**, not the worked example. The example record is at `11:186–189` | low | `16` |
| S-13 | T-h | `13:611–613` region | *"five of the eight seams are `expensive-later` (S1, S3, S4, S6, S8) and three are `cheap-now` (S2, S5, S7)"* | **CURRENT** — table count matches. Recorded as the required `13:606`-area correction check; the earlier *"seven of eight expensive-later"* wording is gone | — | — |
| S-14 | T-a | `13:621` | cites `14-testing.md:719` for *"no co-op"* | **CURRENT** — `14:719` reads *"**Network / server / accounts / co-op** | Out of MVP… N/A — no such feature is designed or built."* | — | — |
| S-15 | T-g | `10:70`, `10:115`, `11:87`, `11:219`, `11:146` | `creatures/` | **CURRENT** — the `characters/` → `creatures/` contradiction is resolved inside `10` and `11`; see S-11 for the two residue sites outside them | — | — |
| S-16 | T-b | `11:9`, `11:19` | *"§5 the content types (21)"*, *"For each of the 21 content types"* | **CURRENT** — `grep -cE '^### 5\.[0-9]+[a]? '` = 21 headings (`5.1`…`5.8a`…`5.20`) | — | — |
| S-17 | T-b | `12:58` | *"Seven domains"* | **STALE on the prose, not on the table** — the section now carries **8** D-rows (D1–D8), added by the D8 work. Same root cause as S-1; `12`'s own sentence is the one `11` quotes | high | `12` |
| S-41 | T-b | `13:178`, `13:185`, `13:441`, `13:524–543` | `sim/pools` | **CURRENT** — 0 occurrences of `sim/pools`; 8 of `sim/ecs/pools` | — | — |
| S-42 | T-h | `13:141` | grid-rebuild budget | **CURRENT** — *"the rebuild is currently UNBUDGETED"*; the false *"one of the sim subtotals in `02` §12.1"* claim is explicitly withdrawn in place | — | — |
| S-43 | T-f | `10:494` | vitest/dep-cruiser stale-site audit list, incl. `13-performance.md` *"~~8~~ **0** (corrected)"* | **CURRENT** for the `13` row (verified 8 → 0). The audit list's other rows for `05`/`02`/`04` are **stale line numbers in a different way** — see S-44 | low | `10` |
| S-44 | T-f/T-a | `10:487–495` | The per-file stale-site audit table (counts + line numbers) | `05`'s **10 of 12** listed lines, `02`'s single line, and `04`'s two lines no longer hold the named path — the files grew. `07`, `06`, `03` verified **CURRENT** | medium | `10` |
| S-45 | T-d | `07:488`, `08:89`, `08:90`, `08:255`, `08:269`, `08:607`, `12:66`, `12:121`, `12:1161` | `R-1.11a` / `R-1.11c` | **UNVERIFIABLE-as-stale-here** — no definitions exist in `01`, but this is the `01` auditor's finding (`staleness-01-core.md` S-2), already filed. Recorded, not re-claimed | — | `01` (already filed) |
| S-46 | T-d | `10:1421` | *"the `R-2.13` citations were a typo"* | **CURRENT** — resolution text present; `R-2.13` no longer appears as a live citation in `10` | — | — |

**Severity roll-up as measured:** 6 high, 5 medium, 2 low, 9 clean/verified.

> ### ⚠ In-flight fixes — read this before acting on any finding
>
> **This audit ran concurrently with other workers, and four findings were fixed while it was being
> written.** The verdicts below are the state I **measured**, and each is dated; several are no longer
> the state on disk. Re-measure before actioning anything.
>
> | Finding | State when measured | State at report time (2026-10-30, late) |
> |---|---|---|
> | **S-17** `12:58` "Seven domains" | stale | **FIXED** — now reads *"Eight domains, each with its own `schemaVersion`"* |
> | **S-1** `11:1739` | stale | **FIXED** — now reads *"`12`'s persisted set is exactly eight domains and closed"* |
> | **S-2** `11:2227` | stale | **FIXED** — the "closed seven (D1–D7)" clause is gone |
> | **S-3** `14:923`/`14:928` | stale | **FIXED** — summary now reads *"**as amended on 2026-10-30 by §11.3's feel-check harness**"*, and the table splits `M1` (no surface) from **`M2–M5` — the §11.3 feel-check harness is the surface*** |
> | **S-4** `14:940` | stale | **FIXED** — §15.6 retitled *"The milestone with no browser evidence"*, boundary now **M1 only** |
> | **S-5** `14:930` | stale | **FIXED** — `14:940` records *"Measured against the table it cites, §8 declares **six** scenarios"* |
> | **S-11** `04:1402` / `05:1263` | stale | unchanged at report time |
> | **S-6/S-7/S-8/S-9/S-10/S-12/S-44/S-45** | stale | unchanged at report time |
>
> **Two things follow, and both matter.**
>
> 1. **Three of my six high findings were the same defect `15` had already filed a hand-off for**
>    (`15:1501`, P3 in `15` §11.8). They were fixed by `14`'s owner *in response to that hand-off*,
>    not in response to this report. My independent measurement agreed with `15`'s — which is the
>    useful part: two sessions reached the same result from different evidence.
> 2. **`14`'s own fix records the staleness class**: `14:955` names *"`07-ARCHITECTURE-REVIEW.md` §3a"*
>    directly and `14:940` reproduces my §8 count. This report's S-3/S-4/S-5 should therefore be read
>    as **corroboration of a fix that has landed**, not as open work.
>
> **The un-fixed findings are S-6, S-7, S-8, S-9, S-10, S-11, S-12, S-44 and S-45.** S-45 is
> partially fixed: `08` was cleaned mid-run, `07:488` and `12:66`/`12:121`/`12:1161` were not.
>
> **➜ This note describes the first pass's findings only.** The **second pass** carries its own
> re-verification against the post-write files (`## Post-pass live status`, near the end of this
> file), and **that section is the authoritative live status for the whole artifact.** Where the two
> disagree, the post-pass status wins — it was measured later. In particular the second pass reports
> `S-19` (the domain count) as **resolved** and adds one finding this note does not have: **`14:977`'s
> stale "`12` is now authored (846 lines)"**, where `12` is 1225 lines.

---

## Detail

### S-1 · T-c · `11:1739` claims `12`'s domain set is `D1–D7`

**Quoted claim** (`11-content-schemas.md:1739`):

> `- **`12`'s persisted set is exactly seven domains and closed.** `12-save.md` §2 states *"Exactly the durable set of `05-progression-meta.md` §1.1 … Nothing else. Seven domains"*, and lists D1–D7.`

**Measured:**

```
$ sed -n '60,70p' docs/design/12-save.md
| # | Domain key | Backing rule / owner | Record |
| D1 | `currency` | R-15.4, R-15.10 (05 §7) | Essence balance |
| D2 | `metaUpgrades` | R-15.5 (05 §9) | per-upgrade purchased level |
| D3 | `unlocks` | R-15.7 (05 §10) | owned creature ids |
| D4 | `statistics` | R-15.1 (05 §11) | the nine durable counters |
| D5 | `progress` | init brief §18 "completed stages"; R-1.11a | per-stage completion flags |
| D6 | `settings` | R-14.11, R-4.2, R-11.5 (05 §1.1) | player settings — **separate record** (§10) |
| D7 | `achievements` | init brief §18; 05 §12 (out of MVP) | **reserved, empty** |
| D8 | `characters` | owner instruction (2026-10-30); 05 owns *what* is durable and *when*, **not edited here** | **per-character durable tier** … **separate store** (§3.3) |

$ sed -n '58,70p' docs/design/12-save.md | grep -cE '^\| D[0-9]'
8
```

**Consequence.** `11` §5.19/§5.20's whole escalation argument is *"a durable owned-appearance set
would be a new domain, and `12`'s set is closed at seven."* The closure premise is what makes the
escalation necessary; with D8 present, `12` has already demonstrated the precedent for adding a
domain by owner instruction — which is precisely the path §5.19(a) asks about. `11`'s reasoning is
not wrong in substance, but its stated count of the set it is arguing against is now off by one, and
the sentence it quotes from `12` is itself stale (S-17).

**Suggested fix (owner `11`).** Restate §5.19(a)/Deferred item 28 against **D1–D8**, and cite `12`
§2 by heading rather than restating its count. Note that `11` does not edit `12` (AGENTS.md §1).

---

### S-2 · T-c · `11:2227` repeats the seven-domain closure

**Quoted claim** (`11-content-schemas.md:2227`):

> `This document does **not** decide that an appearance selection persists, **does not** add a domain to `12-save.md` §2's closed seven (D1–D7), and **does** not define the `ProfileDoc` field that would hold a selection`

**Measured:** identical command and result to S-1 (`12:62–69` is D1–D8).

**Consequence.** Same as S-1, one section later. Two sites must move together or `11` will contradict
itself after a partial fix.

**Suggested fix (owner `11`).** Fix both `11:1739` and `11:2227` in one change.

---

### S-3 · T-e · `14` §15.5 says M1–M5 have no on-screen surface; `15` §3.1 was revised to say M2–M5 do

**Quoted claim** (`14-testing.md:923` and `14-testing.md:928`):

> `Per `15` §3.1: **M0** opens a blank canvas; **M1–M5** add nothing on screen; **M6** renders a replay; **M7** is the first playable milestone; **M8** adds persistence.`
>
> `| **M1–M5** — no user-facing surface | — | — | **No browser evidence. Does not apply.** See §15.6. | — (headless suite output is the evidence) | Headless half only; …`

**Measured:**

```
$ sed -n '182p' docs/design/15-roadmap.md
| **M2–M5** | **Yes — the feel-check harness (§11.3)** | **No — a lab, not a game** | The **§11.3 harness**: the milestone's own behaviour, drawn through `16` §5's placeholder …

$ sed -n '187,190p' docs/design/15-roadmap.md
*[revised 2026-10-30]* **The table above is amended from M2 onward by §11.3's feel-check
harness** — the first version's rows read "**M1–M2** | No" and "**M3–M5** | No | Nothing new",
which was accurate for the ladder as it stood and is the gap §11.1 measures. The rows are
corrected here because §3.1 is the table the rest of the document and `14` §15.5 read from;

$ sed -n '1501,1503p' docs/design/15-roadmap.md
> **Hand-off to `14`'s owner — M2–M5's browser row is no longer "does not apply".** *[revised]*
> `14` §15.5 currently records M1–M5 as **"No browser evidence. Does not apply."** and §15.6
> argues that position explicitly
```

**Consequence.** `15` §3.1 is the document `14` §15.5 declares it reads from, and it has moved. The
hand-off is **already written** by `15`'s owner and names `14` as the fix site — so this is a
disposition that was recorded and not landed. Until `14` §15.5 changes, a worker following `14` §15.5
will not run the harness capture that `15` §11.5's playtest gate depends on, and the M2–M5 browser
half silently disappears. It also propagates: `AGENTS.md` §7.1.3 points at `14` §15.5/§15.6 to decide
whether a milestone is "complete-sim / unverified-render", so the stale row is load-bearing for
push-eligibility.

**Suggested fix (owner `14`).** Split the `M1–M5` row into `M1` (no surface) and `M2–M5`
(§11.3 harness). Per `15:1509` the M2–M5 row should be **capture-only** — the §11.5 artifact,
accepted by the owner, with **no Playwright assertion** and **no §15.4 vacuity control** (a
capture-only row is not a spec). Do **not** invent a machine gate to fill the row (`15:1516`).

---

### S-4 · T-e · `14` §15.6 argues the position `15` §11.3.5 has already superseded

**Quoted claim** (`14-testing.md:940`, `14-testing.md:937`):

> `- **Browser evidence does not apply.** This is not an omission and not a deferred task. There is no flow to evidence, so a browser gate here would assert either nothing …`
>
> `Per `15` §3.1, **M1, M2, M3, M4 and M5 have no user-facing surface**: the engine, combat, build system, enemies/spawning and world/stages all land headless …`

**Measured:** `15:1503–1506` quotes this text and states *"**That reasoning was correct for the ladder
as it stood and is now incomplete**, because from M2 there *is* a surface to evidence: the harness,
which is M2's user-facing claim."* The revision marker is `15:187` (*[revised 2026-10-30]*).

**Consequence.** A reader who reaches `14` §15.6 gets an explicit instruction not to close the gap
(`15:1504` quotes it as *"a future reader should not 'close the gap' by adding one"*), which now
conflicts with `15` §11.5's playtest-gate ladder.

**Suggested fix (owner `14`).** Rewrite §15.6's M2–M5 paragraph to record the harness surface and
point at §11.3, keeping §15.6's valid part for **M1** only.

---

### S-5 · T-b/T-c · `14:930` says "5 named PNGs, one per §8 row" but §8 has six rows

**Quoted claim** (`14-testing.md:930`, M7 row, Artifact column):

> `` `artifacts/browser/M7-<scenario>.png` per scenario (5 named PNGs, one per §8 row) + `artifacts/browser/M7-trace.zip` (Playwright trace) ``
>
> and the gate: `` **PASS** iff every §8 scenario's assertions hold **and** all five PNGs exist. ``

**Measured:**

```
$ awk '/^## 8\. Browser tests/,/^## 9\./' docs/design/14-testing.md | grep -cE '^\| `[a-z]'
6
$ awk '/^## 8\. Browser tests/,/^## 9\./' docs/design/14-testing.md | grep -oE '^\| `[a-z ]+`'
| `start a run`
| `move and attack`
| `select an upgrade`
| `pause and resume`
| `complete a basic encounter`
| `reload and verify persistence`
```

**Consequence.** Self-contradiction inside one table cell: *"one per §8 row"* implies 6, *"5 named
PNGs"* implies 5. The M7 instruction cell enumerates five scenarios (correctly excluding the sixth,
`reload and verify persistence`, which the M8 row owns). So the **count of 5 is right and the
justification "one per §8 row" is wrong**. A worker implementing the M7 gate literally cannot satisfy
both halves, and the pass condition ("all five PNGs exist") is the half that would be enforced —
meaning the §8 scenario set is only 5/6 evidenced at M7.

**Suggested fix (owner `14`).** Change the parenthetical to name the five M7 scenarios explicitly, or
say *"one per M7 scenario (the sixth, `reload and verify persistence`, is M8's)"*.

---

### S-6 · T-a · `10:1541` cites `10-modules.md:1423` for D6's leaning

**Quoted claim** (`10-modules.md:1541`):

> `D6 (`10-modules.md:1423`) states, as its leaning:`
>
> `> *"Note the seam (`ui/store` keys by player id; `World` holds a player *set*); do not build it."*`

**Measured:**

```
$ sed -n '1423p' docs/design/10-modules.md
---
$ grep -nE '^\| D6 ' docs/design/10-modules.md
1448:| D6 | **Co-op / multi-run seams.** …
$ sed -n '1448p' docs/design/10-modules.md | grep -o 'Note the seam.*'
Note the seam (`ui/store` keys by player id; `World` holds a player *set*); do not build it.
```

**Consequence.** This is the single most load-bearing audit in `10` §16.3 — the finding that §15 D6's
seam claim is **false** turns on this quotation. The quoted text is correct in substance (it is
verbatim line 1448) but the pointer lands on `---` after §13's `R-2.13` resolution block was inserted
above §14. A verifier following the citation finds nothing. The `:1423` reference is also *self*-
referential, which is exactly the T-a failure mode §3a names.

**Suggested fix (owner `10`).** Cite `10` §15 D6 by heading/id (`§15 D6`), which cannot go stale.

---

### S-7 · T-a · `10:1511` cites `10-modules.md:1424` for the `SaveBoundary` seam

**Quoted claim** (`10-modules.md:1511`, S7 row of the §16.2 seam table):

> `` `10` §15 D7 (`10-modules.md:1424`) names `SaveBoundary` as the seam ``

**Measured:**

```
$ sed -n '1424p' docs/design/10-modules.md
(blank)
$ grep -nE '^\| D7 ' docs/design/10-modules.md
1449:| D7 | **Accounts / cloud saves.** Out of MVP (init §20). | `SaveBoundary` is the seam: a remote implementation could satisfy it later without any module change. | Leave `SaveBoundary` local-only; no code for remote. |
```

**Consequence.** Same shift as S-6 (D-rows sit at 1443–1450). S7 is the `12`/`10` save seam; a reader
verifying it lands on a blank line. Low blast radius because the same cell also cites `12` §3.2 by
heading — but the line number is wrong and should not be relied on.

**Suggested fix (owner `10`).** Cite `§15 D7`.

---

### S-8 · T-a · `11:2278` cites four line numbers into `12` that are all wrong

**Quoted claim** (`11-content-schemas.md:2278`, Deferred item 32):

> `` `CharacterDef`/`CharacterId`/`CharacterDefId` are cited **by name in six other documents** — `04` (`04:848`, `04:908`, `04:1176`), `05` (`05:972`, `05:1003`, `05:1037`, `05:1205`, `05:1217`), `12` (`12:250`, `12:277`, `12:456`, `12:516`), `16` (`16:5`, `16:77`, `16:134`, `16:260`, `16:268`, `16:272`) ``

**Measured — the `12` group:**

```
$ for l in 250 277 456 516; do printf '12:%s -> %s\n' $l "$(sed -n "${l}p" docs/design/12-save.md | cut -c1-60)"; done
12:250 ->
12:277 ->
12:456 ->   totalEssenceEarned: number;
12:516 ->

$ grep -n 'CharacterDef\|CharacterId\|CharacterDefId' docs/design/12-save.md | awk -F: '{print $1}' | tr '\n' ' '
5 253 280 315 476 536 1195
```

The real hits are **`12:315`, `12:476`, `12:536`** (plus `12:5`, `12:253`, `12:280`, `12:1195`).
`11:250`/`277` are blank and `456`/`516` are unrelated `ProfileDoc` fields.

**Also measured — the `04` and `05` groups carry the same defect:**

```
$ for l in 848 908 1176; do printf '04:%s -> %s\n' $l "$(sed -n "${l}p" docs/design/04-abilities-upgrades.md | cut -c1-50)"; done
04:848 -> > is `element:fire`.
04:908 -> `characterCompatible` predicate is a genuine **hard partition**
04:1176 -> evolution violates R-10.12)"*) is satisfiable for all four.

$ grep -n 'CharacterDef\|CharacterId\|CharacterDefId' docs/design/04-abilities-upgrades.md | awk -F: '{print $1}' | tr '\n' ' '
738 936 1006 1392 1400 1628

$ for l in 972 1003 1037 1205 1217; do printf '05:%s len=%s :: %s\n' $l "$(sed -n "${l}p" docs/design/05-progression-meta.md | wc -c)" "$(sed -n "${l}p" docs/design/05-progression-meta.md | cut -c1-55)"; done
05:972  len=133 :: Those three hits are **not** an equipment system, and the …
05:1003 len=1   :: (blank)
05:1037 len=146 :: | Written when? | at settle, in the same transaction as §8.2…
05:1205 len=100 :: > the rank staying personal. It is quoted here so the reade…
05:1217 len=900 :: **What must change when the server arrives** — recorded so …
```

**None of the five lines contains `CharacterDef`.** `:1003` is blank; `:972`, `:1037`, `:1205`, `:1217`
hold unrelated prose. The real hits are `05:885`, `981`, `1012`, `1014`, `1046` (+`1048`, `1214`,
`1220`, `1235`) — the `05` table below begins *"05:972"* in the original and is wrong at all five
listed positions:

$ grep -n 'CharacterDef\|CharacterId\|CharacterDefId' docs/design/05-progression-meta.md | awk -F: '{print $1}' | tr '\n' ' '
885 981 1012 1014 1046 1048 1214 1220 1225 1226 1235 1244 1249
```

**`16`'s group is the only one that verifies clean** (`16:5`, `77`, `134`, `260`, `268`, `272` all
contain the token).

**Consequence.** The citation list is the *evidence* for `11`'s argument that renaming
`CharacterDef`/`CharacterId` is a six-document coordinated change. Four of the six groups cite wrong
lines: `12` is 0/4, `04` is 0/3, `05` is 0/5. Because the **count of six documents** happens to be
right, the argument survives — but the operand set does not, and any worker who tried to action this
escalation by visiting the cited lines would conclude the rename has a *smaller* blast radius than
`11` claims, which is the argument's whole point. `12`'s four are the worst case: they were probably
correct before D8 grew `12` from 846 → 1225 lines, i.e. this is textbook T-a rot.

**Suggested fix (owner `11`).** Cite by type name + `grep`, or re-aim: `04` → `738, 936, 1006`;
`05` → `885, 981, 1012, 1014, 1046`; `12` → `253, 280, 315, 476, 536`. Better: state the count and the
`grep` command rather than 21 line numbers.

---

### S-9 · T-a · `11:209` carries the same four dead `12` line numbers

**Quoted claim** (`11-content-schemas.md:209`):

> `` `- ``CharacterDef`` is cited **by name** in at least six other documents — `04` (`04:848`, `04:908`, `04:1176`), `05` (`05:972`, `05:1003`, `05:1037`, `05:1205`, `05:1217`), `12` (`12:250`, `12:277`, `12:456`, `12:516`), and `16` (`16:5`, `16:77`, `16:134`, `16:260`, `16:268`, `16:272`). ``

**Measured:** identical to S-8 (same command; `12:250/277/456/516` are blank/unrelated).

**Consequence.** The same list appears **twice** in `11` (`209` and `2278`). Fixing one and not the
other leaves `11` internally inconsistent.

**Suggested fix (owner `11`).** Fix both sites in one change; consider hoisting the list to one place.

---

### S-10 · T-g · `10` cites `12-save.md:178–181` / `:184` for the §3.2 store table

**Quoted claim** (`10-modules.md:1684–1685`, and the same pair at `10:1511`):

> ``` `12` §3.2's store table (`12-save.md:178–181`) keys all four records — `profile`, `profile_backup`, `settings`, `settings_backup` — under the fixed string `"local"`, and `12-save.md:184` states the … ```

**Measured:**

```
$ awk 'NR>=178 && NR<=184 {printf "%d: %s\n", NR, substr($0,1,70)}' docs/design/12-save.md
178: #### 2.9.1 D8 shape
179:
180: | Field | Type | Default | Rule |
181: |---|---|---|---|
182: | `bestRunScore` | `number` (int ≥ 0) | `0` | personal record; mirrors D4's a
183: | `bestSurvivalTimeS` | `number` (float ≥ 0) | `0` | personal record; as above |
184: | `runsCompleted` | `number` (int ≥ 0) | `0` | per-character run count; **never**

$ sed -n '233,243p' docs/design/12-save.md
| Object store | Key | Holds | Purpose |
| `profile` | `"local"` | … |
… (7 stores)
- **Key scheme.** One fixed string key `"local"` per store for `profile`/`profile_backup`/`settings`/`settings_backup`; **one key per character id** in `characters`/`characters_backup`. MVP is a **single local profile** …
```

**Consequence.** `10:1684` is the S7 seam's evidence and `10:1511` is the same claim one section
earlier. Both point into §2.9.1's **D8** table, which is a different artifact entirely. The
underlying claim is still true (`12:243` says it), but the citations are wrong **and** the quoted
store list is now incomplete — `12` §3.2 lists **seven** stores, not four, because D8 added
`characters`/`characters_backup`. A co-op reader taking S7 at face value would plan for four stores.

**Suggested fix (owner `10`).** Cite `12` §3.2 by heading; note the two D8 stores.

---

### S-11 · T-g · `content/characters` survives in `05` and `04` after the `creatures/` fix

**Quoted claim** (`05-progression-meta.md:1263` and `04-abilities-upgrades.md:1402`):

> `| R-5.1, R-5.2, R-15.8 (creature build identity) | 16.2.3 | `content/characters` (read-only); **no** T-C field |`
>
> `` `11` §5.1 owns the record shape. **Add these three records** (`content/characters/data/`); only the ``

**Measured:**

```
$ grep -rn 'content/characters' docs/design/
docs/design/04-abilities-upgrades.md:1402:… (`content/characters/data/`) …
docs/design/05-progression-meta.md:1263:| … | `content/characters` (read-only); **no** T-C field |

$ grep -n 'creatures/' docs/design/10-modules.md
70:**L1 `content`** — … `content/creatures/`, …
115:│   ├── creatures/                 # creature records (emberling, aquafin, thornback)
```

**Consequence.** The `characters/` → `creatures/` rename was applied inside `11` (five sites, recorded
at `11:146`) and `10` was already `creatures/` — see S-15. Two sites outside those two documents
still name the old directory. `04:1402` is an **instruction to a worker** ("Add these three
records") that names a path that does not exist in the module map, so a worker following it creates
`content/characters/`. This is the consumer-divergence `AGENTS.md` §1 exists to prevent.

**Suggested fix (owners `04` and `05`).** Change to `content/creatures/`. (`04` and `05` are both
outside this audit's scope; recorded because the paths are named *by* in-scope documents' shared
artifact, and because `04:1402` is an actionable worker instruction.)

---

### S-12 · T-a · `16:268` cites `11-content-schemas.md:183` for the worked example

**Quoted claim** (`16-object-specs.md:268` — `16` is **outside this audit's scope**; recorded for its
owner):

> `` `11` §5.1's interface requires a `CharacterDef.modelId` and its worked example fills `mdl_emberling` (`11-content-schemas.md:149,183`) ``

**Measured:**

```
$ sed -n '149p;183p' docs/design/11-content-schemas.md
interface CharacterDef {
{
$ grep -n 'mdl_emberling' docs/design/11-content-schemas.md | head -3
186:  modelId: "mdl_emberling",
```

**Consequence.** `11:149` is correct; `11:183` is a bare `{`. The worked example is at 186. Low
severity — the claim is true, only the second pointer is off by 3, and `11` is a file that just grew
by 406 lines.

**Suggested fix (owner `16`).** `:186`.

---

### S-17 · T-b · `12:58` says "Seven domains" over an eight-row table

**Quoted claim** (`12-save.md:58`):

> `Exactly the durable set of `05-progression-meta.md` §1.1, the init brief §18, and R-15.1. Nothing else. Seven domains, each with its own `schemaVersion` in the envelope (§4):`

**Measured:** `sed -n '58,70p' docs/design/12-save.md | grep -cE '^\| D[0-9]'` → **8**.

**Consequence.** This is the *root* of S-1/S-2: `11` quotes this sentence as its premise for the
seven-domain closure. The D8 addition updated the table (line 69) and the surrounding prose row
(`12:117`–`121` region) but not this summary count. `12` is internally inconsistent within 12 lines.
Note `12`'s own header already registers the change — §2.9 is new, `grep -c '\bD8\b'` = 117 — so this
is an un-propagated count, not a missed feature.

**Suggested fix (owner `12`).** `"Seven domains"` → `"Eight domains"`, or drop the numeral and cite
the table. Do this **first**: S-1/S-2 cannot be correctly re-aimed until `12`'s own count is right.

---

### S-44 · T-f/T-a · `10`'s stale-site audit list cites line numbers that no longer hold the path

**Quoted claims** (`10-modules.md:487–495`, the per-file stale-reference audit that follows §3.3):

> `` > | `05-progression-meta.md` | 12 | `sim/progression/derivedStats`: 809, 810, 811, 815, 816, 817, 819, 821, 853 · `sim/time/runTimer.ts`: 808 · `sim/replay/hash.ts`: 857 · `sim/upgrade/`: 830, 832, 835, 836, 837, 838, 839 · `content/balance/xpCurve.ts`: 822, 826 · `sim/progression/levelUp.ts`: 807, 829, 831, 833, 834, 844, 862 | ``
>
> `` > | `07-world-stages.md` | 4 | `sim/run`: 677, 679, 704 · `sim/scaling`: 698 · `sim/player/movement`: 687 · `sim/hazards`: 683 | ``
>
> `` > | `06-enemies-bosses.md` | 4 | C8 `sim/ecs/pools/enemyPool.ts`: 753 · … `behaviourRegistry.ts`: 226, 742 · … `BossRewards.ts`: 771 | ``
>
> `` > | `03-combat.md` | 3 | … `spatial-hash.ts`: 664, 665 · `physics-bridge.ts`: 663 | ``
>
> `` > | `04-abilities-upgrades.md` | 2 | C7 `sim/abilities/targeting.ts`: 818, 819 | ``
>
> `` > | `02-simulation.md` | 1 | C5 `sim/spatial/SpatialHash.ts`: 735 | ``
>
> `` > | `13-performance.md` | ~~8~~ **0** (corrected) | C8 `sim/pools`: 177, 185, 441, 524, 525, 529, 533, 539 — all eight conformed … | ``

**Measured** (script `verify()`: for each line, check the target line contains the named path):

```
=== 05-progression-meta.md :: derivedStats ===
  ROT  L809 :: | R-1.11 (run end conditions) | 6.1, 6.2 | `sim/progression/runResult.ts` |
  ROT  L810 :: | R-1.13 (survival scoreboard) | 6.3, 7.5 | `sim/progression/runResult.ts` |
  ROT  L811 :: | R-1.14 (run session FSM) | 3.1 | `sim/progression/levelUp.ts` (nested FSM) |
  OK   L815 :: | R-3.11 (status resist) | 5.4 | `sim/progression/derivedStats.ts` |
  ROT  L816 :: | R-5.3 (intervals/cooldowns) | 5.4 | `sim/abilities/cooldown.ts` |
  ROT  L817 :: | R-5.14 (reward step ordering) | 2.2, 7.3 | `sim/combat/drops.ts` |
  OK   L819 :: | R-6.1, R-6.2 (damage pools) | 5.3 | `sim/progression/derivedStats.ts` |
  OK   L821 :: | R-6.4 (DR), R-6.5 (resist) | 5.4 | `sim/progression/derivedStats.ts` |
  ROT  L853 :: | R-15.4 (run reward calculation) | 7.1, 8.2 | `sim/progression/essenceLedger.ts` |
=== 05-progression-meta.md :: runTimer.ts ===      ROT  L808
=== 05-progression-meta.md :: sim/replay/hash.ts === ROT  L857
=== 05-progression-meta.md :: sim/upgrade/ ===
  ROT L830  ROT L832  ROT L835  OK L836  ROT L837  ROT L838  OK L839
=== 04-abilities-upgrades.md :: sim/abilities/targeting.ts ===
  ROT  L818 :: none of its seven axes is a tag.
  ROT  L819 :: (blank)
=== 02-simulation.md :: sim/spatial/SpatialHash.ts ===
  ROT  L735 :: | # | Extension | What you add | What you do not touch |

=== 07-world-stages.md :: sim/run ===      OK L677  OK L679  OK L704
=== 07-world-stages.md :: sim/scaling ===  OK L698
=== 07-world-stages.md :: sim/player/movement === OK L687
=== 07-world-stages.md :: sim/hazards ===  OK L683
=== 06-enemies-bosses.md ===               OK L753  OK L226  OK L742  OK L771
=== 03-combat.md ===                       OK L664  OK L665  OK L663
=== 13-performance.md :: sim/pools ===     0 occurrences remain (CURRENT)
```

**Consequence.** The list is a *count* claim ("12 stale sites in `05`") backed by *line numbers*.
The **counts are right** — the row content is not. `05` grew 895 → 1299 lines, `04` 851 → 1641,
`02` 814 → 897; the stale *sites* are still there (the wrong paths are still in those files) but at
different lines. `07`, `06`, `03` and `13` verify clean.

Two sub-cases worth separating:

- **`05` (10 of 12 wrong).** The named paths still exist in `05` — at `808`→`~815?` etc. — but not at
  the listed numbers. The audit is right about *what* is stale, wrong about *where*.
- **`04` and `02` (3 of 3 wrong).** `04:818/819` is now prose ("none of its seven axes is a tag"),
  and `02:735` is a table header. The real sites are `04:1570/1571` (`sim/abilities/targeting.ts`)
  and `02:816` (`sim/spatial/SpatialHash.ts`).

**Suggested fix (owner `10`).** Replace the line numbers with the `grep -n` command that produced
them, or re-measure and date the table. §3a's rule applies to `10`'s own audit table: *"Cite by
section or rule ID, never by bare line number."* Note the `13` row is the model to copy — it records
the count, the correction and the reconciliation (`43 outstanding + 8 fixed = 51`), which is why it
survived.

---

### S-45 · T-d · `R-1.11a` / `R-1.11c` resolve to nothing in `01`

**Measured:**

```
$ grep -rhoE 'R-[0-9]+\.[0-9]+[a-z]?' docs/design/0{6,7,8,9}-*.md docs/design/1{0,1,2,3,4}-*.md | sort -u > /tmp/cited.txt
$ grep -oE '\*\*R-[0-9]+\.[0-9]+[a-z]?' docs/design/01-core-rules.md | tr -d '*' | sort -u > /tmp/defined.txt
$ wc -l < /tmp/cited.txt ; wc -l < /tmp/defined.txt
217
219
$ comm -23 /tmp/cited.txt /tmp/defined.txt
R-1.11a
R-1.11c
R-2.13
```

In-scope citation sites measured at the **start** of this run: `07:488`, `08:89`, `08:90`, `08:255`,
`08:269`, `08:607`, `12:66`, `12:121`, `12:1161`. `R-2.13` is resolved in `10:1421` (see S-46).

**Observed mid-run (2026-10-30): a concurrent worker fixed the `08` sites.** `git status` shows
`docs/design/08-ui-ux.md` modified by a session that is not this one (7 insertions / 7 deletions,
none authored here). Re-measured after that edit:

```
$ grep -n 'R-1\.11a\|R-1\.11c' docs/design/08-ui-ux.md docs/design/07-world-stages.md docs/design/12-save.md
docs/design/07-world-stages.md:488:`RUN_COMPLETE` is only reached on victory; player death (`R-7.8`) or abando…
docs/design/12-save.md:121:| `stages` | `Record<StageId, { completed: boolean; firstCompletedAt?: number }>` |…
docs/design/12-save.md:1161:| R-1.11 / R-1.11a | run-end is the settle trigger; stage completion | §8.1 (T1), …
```

`08` is now clean (every `R-1.11c` replaced with `` `R-1.11`'s abandonment clause (c) ``). **`07:488`
and `12:66`/`12:121`/`12:1161` remain** — a partial fix, which per `AGENTS.md` §2 is the state to
avoid: the same ID is now cited two different ways across sibling documents.

**Consequence.** **This is not claimed as a new finding.** `grep -rn 'R-1.11a' docs/design/` shows it
is already filed: `staleness-01-core.md` S-2 covers it (*"Confirmed dangling"*), and
`REVIEW-FINDINGS.md:307` counts it at 16 citations across four documents. Recorded here only so
this report's T-d class is not reported as clean when it is not — **and** so the coordinator knows
the fix is in flight and must be completed across `07` and `12` in the same pass. **Owner: `01`'s
owner (already filed) + `07`/`12`.**

---

## Clean classes, with the command that established each

Per `07` §3a and `AGENTS.md` §2, a null result is legal only as "no findings because I checked X, Y,
Z — here is the command and output."

### Clean — the three named corrections from the brief

| Correction to verify | Command | Result | Verdict |
|---|---|---|---|
| `13` cited `10` §16.2 as *"seven of eight expensive-later"*; real figure **5 expensive-later / 3 cheap-now** | `sed -n '610,613p' docs/design/13-performance.md` | *"five of the eight seams are `expensive-later` (S1, S3, S4, S6, S8) and three are `cheap-now` (S2, S5, S7)"* | **CURRENT — corrected** |
| | `awk 'NR>=1500 && NR<=1515' docs/design/10-modules.md \| grep -oE '\*\*(expensive-later\|cheap-now)\*\*' \| sort \| uniq -c` | `3 **cheap-now**` / `5 **expensive-later**` | matches |
| **The `13:606` target.** Cite-site is correct *by accident*: `sed -n '606,613p'` shows point 4 of §15a.3 holds the corrected sentence | — | — | **CURRENT** |
| `13` §15a's multiplayer arithmetic reconciles with §2.1 | `python3`: `5.45+0.15+0.05+2*(2.50+6.00+0.60+0.50)` | `24.85`; over by `8.18` — matches the doc's *"24.85 ms … 8.18 ms over"* | **CURRENT** |
| | `16.67 − 15.25` | `1.42` — matches `PERF_HEADROOM_MS = 1.42` and §15a.2's *"1.42 ms of headroom, total"* | **CURRENT** |
| `13` §2.1's seven phase lines sum to 15.25 | `5.45+2.50+6.00+0.60+0.50+0.15+0.05` | `15.25` | **CURRENT** |
| `13`'s 8 `sim/pools` → `sim/ecs/pools` | `grep -c 'sim/ecs/pools' docs/design/13-performance.md` → `8`; `grep -c 'sim/pools' docs/design/13-performance.md` → `0` | — | **CURRENT** |
| `13`'s grid-rebuild budget wording | `sed -n '141p' docs/design/13-performance.md` | *"**This is a target owned here, not a `02` §12.1 row — the rebuild is currently UNBUDGETED.**"*; the false claim is withdrawn by name in place | **CURRENT** |
| `10`'s `creatures/` vs `11`'s `characters/` contradiction | `grep -n 'creatures/' docs/design/10-modules.md` → `70`, `115`; `grep -n 'creatures/' docs/design/11-content-schemas.md` → `87`, `146`, `219`, `2279`; `grep -rn '\`characters/\`' docs/design/` → only the correction note at `11:146` | — | **RESOLVED inside `10` and `11`.** Residue in `04`/`05` is S-11 |

### Clean — T-b / T-h (counts and measurements)

| Claim | Command | Result |
|---|---|---|
| `11` states its type total as **21** | `grep -cE '^### 5\.[0-9]+[a]? ' docs/design/11-content-schemas.md` | `21` (headings `5.1`…`5.8`, `5.8a`, `5.9`…`5.20`). Every number `5.1`–`5.20` present; `grep` loop over `1..20` + `8a` all `OK` | **CURRENT** |
| `11:9` / `11:19` say 21 | `grep -c '21 content types' docs/design/11-content-schemas.md` | `1` (`11:9`); `11:19` reads *"For each of the 21 content types"* | **CURRENT** |
| `12`'s domain count | `sed -n '58,70p' \| grep -cE '^\| D[0-9]'` | `8` → prose says 7 | **STALE — S-17** |
| `12`'s **store** count | `sed -n '233,241p' docs/design/12-save.md \| grep -cE '^\| \`[a-z_]+\`'` | `7` (`profile`, `profile_backup`, `settings`, `settings_backup`, `quarantine`, `characters`, `characters_backup`). `12:243` describes the key scheme for all seven and explicitly explains the two new ones | **CURRENT** (the brief's *"5 stores, now 7"* is confirmed at source) |
| `12` line growth 846 → 1225 | `wc -l docs/design/12-save.md` | `1225` | **CURRENT** |
| `11` line growth 1876 → 2282 | `wc -l docs/design/11-content-schemas.md` | `2282` | **CURRENT** |
| `08` line growth 1002 → 1173 | `wc -l docs/design/08-ui-ux.md` | `1173` | **CURRENT** |
| `14`'s `§8` scenario count | see S-5 | `6` | drives S-5 |
| `14`'s boundary-test block size | `grep -cE '^\| B[0-9]+ \|' docs/design/14-testing.md` | `40` rows (`B1`–`B40`) | no count claim found that disagrees |
| `14:809` *"`05` B13–B15"* range | `grep -n 'B1[3-5] ' docs/design/14-testing.md` | `B13` = 469, `B14` = 470, `B15` = 471 — contiguous | **CURRENT** |

### Clean — T-a, the full citation sweep

Command used to enumerate every citation form in scope:

```
$ grep -rnoE '`?[0-9]{2}`?:[0-9]+' docs/design/06-enemies-bosses.md … docs/design/14-testing.md
$ grep -rnoE '\b[a-zA-Z0-9._-]+\.md:[0-9]+' docs/design/*.md | wc -l      → 191
$ grep -rnoE '`?[0-9]{2}`?:[0-9]+' docs/design/*.md | awk -F: '{print $1}' | sort | uniq -c
```

Citation density by in-scope document (all forms, self-cites included):

| Doc | `file.md:NNN` | `` `NN`:NNN `` shorthand | `§X.Y` refs |
|---|---:|---:|---:|
| `06` | 0 | 0 | 0 |
| `07` | 0 | 0 | 0 |
| `08` | 0 | 0 | 101 |
| `09` | 0 | 0 | 157 |
| `10` | 73 | 5 | 123 |
| `11` | 4 | 69 | 394 |
| `12` | 9 | 5 | 100 |
| `13` | 1 | 2 | 61 |
| `14` | 0 | 0 | 104 |

**`06`, `07`, `08`, `09` and `14` carry zero `file.md:NNN` citations** — they cite by `§` and `R-*`
only, which is the §3a-endorsed form. `08:949` and `13:621`'s `file.md:NNN` forms are the only ones
in the whole set.

**Citations into the five documents the brief flagged as grown — every one, verified:**

| Cite site | Target | Claimed content | Actual | Verdict |
|---|---|---|---|---|
| `10:1505` | `02-simulation.md:235` | *"Exactly one live instance but hot every tick"* | `\| `Player` (controllerState, dashState, coyote, buffer) \| **SoA** \| Exactly one live instance b…` | **CURRENT** |
| `10:1505` | `02:78–90` | `World` field table, `stores`/`handles`/`rng`/`input`/`run` | `02:76` = *"The `World` is a plain data aggregate. It holds:"*, table `78–90` | **CURRENT** |
| `10:1505` | `02:81` | `RunState` | `\| `run` \| `RunState` \| session phase…` | **CURRENT** |
| `10:1506` | `01-core-rules.md:689` | R-14.6 one `InputFrame` per frame | `**R-14.6 — Input frame contract.** Each render frame the input service produces exactly one `InputFrame`;` | **CURRENT** |
| `10:1506` | `01:692` | `InputFrame` type | `InputFrame {` | **CURRENT** |
| `10:1506` | `02:161–168` | `InputFrame` fields | `02:161` = `interface InputFrame {`, `:167` = `seq: number;` | **CURRENT** |
| `10:1506` | `02:88` | `World.input` latch | `\| `input` \| `InputFrame` \| the latched frame for this frame's ticks (R-14.6) \|` | **CURRENT** |
| `10:1506` | `10-modules.md:427` | `services/input` producer site | in-doc, row present | **CURRENT** |
| `10:1507` | `01:786` | R-16.5 hash contents | `**R-16.5 — Replay state hash.** `stateHash` is a 64-bit FNV-1a … over, in order: the tick co…` | **CURRENT** |
| `10:1507` | `02:394–397` | §7.4 exact order | `:395`–`:397` = items 1–3; **`:394` is blank**, so the range opens one line early | **STALE-by-one (low)** |
| `10:1508` | `01:769` | R-16.1/R-16.2 | `**R-16.1 — RNG streams.** The sim uses `RNG_STREAM_COUNT = 5` …` | **CURRENT** |
| `10:1508` | `02:369–377` | §7.1 consumers of 0–3 | `:369` intro, `:371` table header, `:377` `STREAM_COSMETIC` row | **CURRENT** |
| `10:1509` | `01:795` | R-16.7 handle shape | `**R-16.7 — Entity handle stability.** Handles are `{ index: uint32, generation: uint16 }`…` | **CURRENT** |
| `10:1509` | `02:183–189` | handle alloc | `:187`–`:189` = the free-list prose; `:183` opens a code fence | **CURRENT** (context) |
| `10:1510` | `02:645–646` | `UiState` `phase` / `level` | `:645` = `interface UiState {`, `:646` = `phase: SessionPhase;` | **CURRENT** |
| `10:1510` | `02:627` | `RenderSnapshot.player` singular | `player: { handle, x, y, z, rotY, grounded };` | **CURRENT** |
| `10:1510` | `02:637` | `lockOnHandle` beside `player` | `- **`lockOnHandle` is publish-only sim truth.** …` | **CURRENT** |
| `10:1510` | `01:60` | R-1.14 one session FSM | `**R-1.14 — Run session lifecycle.** …` | **CURRENT** |
| `10:1510` | `02:624` | `camera?: never` | `:624` = `alpha: number;`; **`camera?: never` is at `:625`** | **STALE-by-one (low)** |
| `10:1511` | `12-save.md:178–181` / `:184` | §3.2 store table | points into §2.9.1 D8 table | **STALE — S-10** |
| `10:1512` | `01:659` | `MAX_SUB_STEPS` clamp | `**R-14.2 — Accumulator clamp / anti-spiral-of-death.** The accumulator is clamped to `MAX_SUB_STEPS = 5`` | **CURRENT** |
| `10:1512` | `02:113–122` | clamp code | `02:113` = `MAX_SUB_STEPS = 5` | **CURRENT** |
| `10:1512` | `02:97` | injected clock | `\| `Clock` \| The tick source must be advanceable by hand in tests (R-14.12)…` | **CURRENT** |
| `10:1549` | `02:76` | `World` closed table | `The `World` is a plain data aggregate. It holds:` | **CURRENT** |
| `10:1550` | `02:80–90` | eleven rows | `:80` = tick row, `:90` last row | **CURRENT** |
| `10:1553` | `02:82` | `stores` | `\| `stores` \| `ComponentStores` \| the SoA/AoS stores of §5 \|` | **CURRENT** |
| `10:1553`, `1578`, `1661`, `1810` | `02:235` | Player store | as above | **CURRENT** |
| `10:1564` | `10-modules.md:449` | in-doc | — | **CURRENT** |
| `10:1566`, `1809` | `10-modules.md:449` | in-doc | — | **CURRENT** |
| `10:1576` | `02:82` / `10:1577` `02:83` | `stores` / `handles` | `:83` = `handles` `SparseSet<EntityMeta>` | **CURRENT** |
| `10:1591` | `01:689` | R-14.6 | as above | **CURRENT** |
| `10:1592` | `01:692–701` | `InputFrame` block | `:692` opens; block closes by `:701` | **CURRENT** |
| `10:1592` | `02:161–168`, `:158` | — | `:158` = *"Exactly as authored in R-14.6. Restated here as the interface the sim consumes"* | **CURRENT** |
| `10:1593` | `02:88` | `World.input` | as above | **CURRENT** |
| `10:1594` | `01:705` | R-14.8 | `**R-14.8 — Determinism of control.** …` | **CURRENT** |
| `10:1597` | `02:167` | `seq` | `seq: number;   // u32 monotonic frame sequence, for replay` | **CURRENT** |
| `10:1606`, `1612` | `01:786` | R-16.5 | as above | **CURRENT** |
| `10:1609` | `02:394` | §7.4 | **blank** | **STALE-by-one (low)** |
| `10:1616` | `01:103` | R-2.11 | `**R-2.11 — Iteration order.** All systems iterate entity stores in ascending entity-index order` | **CURRENT** |
| `10:1617` | `01:784` | R-16.4 | `**R-16.4 — Iteration-order guarantees.** …` | **CURRENT** |
| `10:1626` | `02:369–377` | four gameplay streams + cosmetic | `:369` intro names 5; `:377` cosmetic row. `10:1626`'s *"declares four gameplay streams"* is correct (4 gameplay + 1 cosmetic) | **CURRENT** |
| `10:1629` | `01:769` | R-16.1 | as above | **CURRENT** |
| `10:1633` | `02:371` | `STREAM_SIM` row | `\| 0 \| `STREAM_SIM` \| spawn placement, AI think jitter, arena mechanics \| Draw count varies with the alive population …` | **CURRENT** |
| `10:1640` | `01:1026` | `RNG_STREAM_COUNT` table | `\| `RNG_STREAM_COUNT` \| 5 \| count \| R-16.1 \|` | **CURRENT** |
| `10:1645` | `01:795` | R-16.7 | as above | **CURRENT** |
| `10:1649` | `02:187–189` | free-list | as above | **CURRENT** |
| `10:1652`, `1811` | `02:240` | `AbilityInstance` | `\| `AbilityInstance` (ownerHandle, abilityId, cooldownLeft, triggerKind, slotIndex) \| **SoA** \|` | **CURRENT** |
| `10:1653`, `1811` | `02:249` | `Summon` | `\| `Summon` (ownerHandle, purpose) \| **SoA** \|` | **CURRENT** |
| `10:1672`, `1812` | `02:627` | `RenderSnapshot.player` | as above | **CURRENT** |
| `10:1673` | `02:625` | `camera?: never` | `camera?: never;   // render owns the camera; sim never publishes one` | **CURRENT** |
| `10:1674` | `02:637` | `lockOnHandle` | as above | **CURRENT** |
| `10:1675` | `02:646`, `:648` | `phase` / `level`+`xp` | `:648` = `level: u16; xp: f64; xpToNext: f64;` | **CURRENT** |
| `10:1676` | `01:60`, `01:72` | R-1.14 + transitions | `:72` = `Transitions are the only way state changes; …` | **CURRENT** |
| `10:1684` | `12-save.md:178–181` | §3.2 | **STALE — S-10** |
| `10:1685` | `12-save.md:184` | §3.2 key scheme | **STALE — S-10** |
| `10:1694` | `12-save.md:763` | — | `:763` = *"Is the account tier affected? \| **No.** …"*; the intended sentence is `12:§12.3`. `12`'s own `E-12.6` (`12:1224`) already flags `12:765` as stale | **STALE — already filed by `12`** |
| `10:1701` | `01:659` | R-14.2 | as above | **CURRENT** |
| `10:1703` | `02:113–122` | clamp | as above | **CURRENT** |
| `10:1704` | `02:97` | injected clock | as above | **CURRENT** |
| `10:1706` | `02:109` | frame clock | `Driven by L3's frame clock. `stepSimulation` advances *whole ticks only*…` | **CURRENT** |
| `10:1716` | `02:137` | accumulator clamp | `- **Accumulator clamp.** At most `MAX_SUB_STEPS` ticks per frame (83.3 ms); …` | **CURRENT** |
| `10:1809` | `02:76–90` | `World` | as above | **CURRENT** |
| `13:577` | `13:32` | *"in a single foreground tab"* | `Numbers in this document are measured **on the target machine class running the §10 stress scene**, in a single foreground tab, …` | **CURRENT** |
| `13:579` | `02:235` | `Player` store | as above | **CURRENT** |
| `13:621` | `14-testing.md:719` | no co-op | `\| **Network / server / accounts / co-op** \| Out of MVP (init brief §8.3, §20). \| N/A — no such feature is designed or built. \|` | **CURRENT** |
| `11:1643` | `12-save.md:85` | §5.15 basis | `12:85` = the `levels` row of §2.2; `12:87` cites `11` §5.15 | **CURRENT** |
| `11:209`, `2278` | `12:250/277/456/516` | `CharacterDef` cites | all four dead | **STALE — S-8/S-9** |
| `11:209`, `2278` | `04:848/908/1176` | `CharacterDef` cites | all three dead | **STALE — S-8** |
| `11:209`, `2278` | `05:972/1003/1037/1205/1217` | `CharacterDef` cites | all five dead | **STALE — S-8** |
| `11:209`, `2278` | `16:5/77/134/260/268/272` | `CharacterDef` cites | all six hold the token | **CURRENT** |
| `11:1648` | `09:572`, `574`, `23`, `567`, `630`, `631` | the eight stale `09` §11 pointers | `:572` cites *"§11.4"* ✓; `:574` cites *"§11.6.2"* ✓; `:23` placeholder ✓; `:567` cue registry ✓; `:630` *"§11.3-conforming GLB"* ✓ | **`11`'s report of `09`'s rot is itself CURRENT** |
| `12:564` | `12-save.md:250` | self-cite, flagged as `17`'s numbering | `12:375` holds the sentence; `12` says so in place | **CURRENT by construction** |
| `12:1102`, `1224` | `17:864`, `17:600` | `17` E7 | `17:864` = E7 row quoting `12-save.md:765` ✓ | **CURRENT** |
| `12:191` | `12:21` | *"Run state is not persisted. Ever."* | `12:21` holds it verbatim | **CURRENT** |

**Sub-total for T-a: 5 stale line-number citations inside scope** (`10:1507`→`02:394`, `10:1510`→`02:624`,
`10:1609`→`02:394`, `10:1511`/`1684`/`1685`→`12:178–184`, `10:1541`/`1511`→`10:1423/1424`), plus
`11:209`/`11:2278` (21 numbers, 12 dead) and the already-filed `10:1694`→`12:763`.

### Clean — T-d (cross-reference targets), excluding the two external findings

```
$ grep -rnoE '§[0-9]+(\.[0-9]+)*' docs/design/06-… 14-… | wc -l     → 939 heading refs
$ for each in-scope §X.Y: resolve against the target document's `^#{2,4} X.Y` headings
```

**Result: every `§X.Y` in `06`, `07`, `10`, `11`, `12`, `13`, `14` resolves to a real heading in its
target.** Spot-verified in bulk across the high-traffic targets:

- **`12`** — `§2.9` ok, `§2.9.1` ok (D8 shape), `§2.9.2` ok, `§3.2` ok, `§3.3` ok, `§3.3.1`–`§3.3.4` ok,
  `§5.5.3` ok, `§6.7`–`§6.10` ok, `§8.3` ok, `§9.4` ok, `§9.6` ok, `§9.7` ok, **`§12.1`–`§12.4` ok**,
  `§15` ok (`grep -nE '^#{2,4} ' docs/design/12-save.md` → §12.1 `1068`, §12.2 `1082`, §12.3 `1089`,
  §12.4 `1096`).
- **`13`** — all `§2.1`–`§15a.4` resolve (`grep -nE '^#{2,4} '` → 47 headings, §15a.1–§15a.4 present).
- **`10`** — `§16`, `§16.2`, `§16.3`, `§17` all resolve (`10:1453`, `1517`, `1527`, `1816`).
- **`11`** — `§5.19`, `§5.19.1`–`§5.19.3`, `§5.20` present.
- **`08`** — `§10.5`–`§10.10` present. **`08`'s own header cites `12` §12.1 and §12.3** — both exist.

**One thing this does *not* cover:** `14`'s and `08`'s `§` refs into the **init brief**
(`init brief §20.1`, `§18`, `§21`, `§22`, `§23`) were **not** resolved — the brief is outside scope
and was not opened. Verdict **UNVERIFIABLE** for those, stated rather than assumed.

### Clean — T-f (stale enumerations), beyond S-11 and S-44

| Enumeration | Command | Result |
|---|---|---|
| `10` §2.3's L1 `content/` list vs §3.1's tree | `sed -n '70p;115p' docs/design/10-modules.md` | both `creatures/` | **CURRENT** |
| `11` §3.2's directory list | `sed -n '87p' docs/design/11-content-schemas.md` | lists 20 concrete dirs incl. `creatures/`, `equipment/`, `skins/`; matches §5's 21 types (one type, `BossPhaseScript`, is co-located in the boss's `data/` rather than a top-level dir — the line says so: *"`boss-phases/` (§5.10 — phase scripts live with their boss's `data/`)"* ) | **CURRENT** |
| `12` §3.2's store list | `sed -n '233,241p'` | 7 stores, all named, key scheme described | **CURRENT** |
| `12` §2's D-list | `sed -n '62,69p'` | 8 rows | **CURRENT** (prose S-17) |
| `13` §5.6's pool inventory | `sed -n '216,232p' docs/design/13-performance.md` | 11 pools; prose says *"Pools 6–7 are presentation … 1–5 and 8–9 are sim … 10–11 are render/service"* → 11 accounted | **CURRENT** |
| `10:494`'s stale-site table, `13` row | `grep -c 'sim/ecs/pools' docs/design/13-performance.md` | `8` = `~~8~~ 0` correction | **CURRENT** |
| `10:494`'s stale-site table, `05`/`02`/`04` rows | `bash /tmp/verify.sh` | 13 of 15 line numbers no longer hold the named path | **STALE — S-44** |
| `10` §17's seam traceability vs §16.2's S1–S8 | `sed -n '1823,1832p'` | 8 rows S1–S8, same IDs, same owners | **CURRENT** |
| `13` §15a.3's seam lists vs `10` §16.2 | `sed -n '610,611p'` | S1,S3,S4,S6,S8 expensive / S2,S5,S7 cheap — matches the table | **CURRENT** |
| `12` §12.4's `17` E7 acknowledgement | `sed -n '1096,1110p'` | present and consistent with `17:864` | **CURRENT** |

### Clean — T-g (dangling file references)

```
$ ls -d src content tests public docs
ls: content: No such file or directory
ls: public: No such file or directory
ls: src: No such file or directory
ls: tests: No such file or directory
docs

$ ls artifacts docs/evidence
ls: artifacts: No such file or directory
ls: docs/evidence: No such file or directory
```

**No finding.** The repo is at design phase: `package.json`'s only script is the npm-init stub, and
`AGENTS.md` §10 records *"Until M0 lands this table, NOTHING IN THIS REPO CAN BE RUN."* Every path the
nine documents name (`src/**`, `content/**`, `tests/**`, `public/assets/**`, `artifacts/browser/**`,
`docs/evidence/M<n>/**`) is **prospective**, and the documents say so — `14:950` states *"Nothing in
§15.2 has been executed against an app, because no app exists yet — this is a design-phase document
and the repo has no `src/`."* Reporting these as dangling would be a false finding.

**The one path-level check that is meaningful** is directory-name consistency *within* the design
set, and that is S-11 (`content/characters` vs `content/creatures`). All other named content
directories agree between `10:70`, `10:115` and `11:87`.

### Clean — T-e (voided/superseded), beyond S-3 and S-4

| Superseded claim | Command | Result |
|---|---|---|
| `13`'s *"seven of eight expensive-later"* | `sed -n '610,611p' docs/design/13-performance.md` | corrected to *"five … three"*, with the seam IDs named | **CURRENT** |
| `13`'s rebuild *"one of the sim subtotals in `02` §12.1"* | `sed -n '141p'` | withdrawn in place: *"An earlier revision of this line called 0.25 ms 'one of the sim subtotals in `02` §12.1'; it is not."* | **CURRENT** |
| `10`'s `services/sim-bridge` (L3) | `grep -rn 'services/sim-bridge' docs/design/` | only `02:661`, `10:74`, `10:456`, `10:482`, `15:893` — **every hit is a correction note**, not a live claim. `08:4` and `08:27` now both say **`ui/sim-bridge` (L5)** and `08:4` says *"`services/sim-bridge` never exists"* | **RESOLVED** |
| `10`'s vitest `ALLOWED` map | `python3` upward-edge check over the map at `10:839–846` | **zero upward edges**; every layer's import set covers exactly its strictly-lower layers. The `ui: {… "sim"}` entry is the IR-5a carve-out and is explained at `10:923`/`925` | **CURRENT — corrected** |
| `10`'s `R-2.13` citations | `grep -n 'R-2.13' docs/design/10-modules.md` | single hit at `1421`, a resolution note; no live citation | **RESOLVED** |
| `12`'s checksum sentence, `05`/`17`/`19` citing it | `grep -n 'checksum is not a signature' docs/design/*.md` | `05:1189`, `05:1276`, `12:375`, `12:564`, `12:1223`, `12:1224`, `17:596`, `19:127` — the sentence is at **`12:375`**, and `12:564` explicitly records *"the line number as `17` cites it; after this change the sentence sits at line 375"* | **`12`'s side CURRENT; `17`'s four stale cites are `17`'s to fix and `12`'s `E-12.6` already filed them** |

### UNVERIFIABLE, stated honestly

| Claim | Why unverifiable by reading |
|---|---|
| `14` §15.2's *"Observed here: Playwright **1.64.1**; browser build `chromium-headless-shell 1248`"*, `browser.version()` = `156.0.8078.4`, and the SwiftShader renderer string | A **measurement**, not a statement about the design set. `09`/`14`'s own §7 note in `07` §3a applies: *"a claim about a measurement that was never taken cannot be confirmed by reading."* A `.pw-browsers/` directory exists, which is consistent, but I did not launch a browser and do not claim the numbers. |
| `14` §15.7's *"the exact commands in §15.2's Command columns … have **not** been run"* | `AGENTS.md` §10 confirms no runnable script exists (`package.json`'s `test` is the failing npm-init stub), which is **consistent** — but "not run" is not independently falsifiable here. |
| `13`'s frame-budget figures (`5.45`, `2.50`, `6.00`, `0.60`, `0.50`, `0.15`, `0.05`, `1.42`) | **Arithmetic verified** (sums checked above); the numbers themselves are **targets**, and `13` says so (`§1.1`, §7 of `07`). Not a measurement. |
| `init brief §18/§20/§20.1/§21/§22/§23` references | The brief was **not opened** (outside scope). `14`'s §8 scenario list claims to be *"from init brief §22"* and `12` §2.5 claims *"init brief §18 names 'Completed stages'"* — both **UNVERIFIED**. |
| `05`'s and `04`'s in-scope status generally | Both grew (1299 and 1641 lines) and appear in S-8/S-11/S-44 only as **targets**. Neither was audited as a document — another worker owns them. |

---

## The two required verification answers

**1. The `13:606` correction — VERIFIED CORRECT.**

The brief asked me to confirm that `13` now says *5 expensive-later / 3 cheap-now* where it once said
*"seven of eight expensive-later"*. It does:

```
$ sed -n '610,611p' docs/design/13-performance.md
4. **Do not pre-optimise for co-op now.** Per `10` §16.2's cost-class column, **five of the eight
   seams are `expensive-later` (S1, S3, S4, S6, S8) and three are `cheap-now` (S2, S5, S7)** — and

$ awk 'NR>=1500 && NR<=1515' docs/design/10-modules.md | grep -oE '\*\*(expensive-later|cheap-now)\*\*' | sort | uniq -c
   3 **cheap-now**
   5 **expensive-later**
```

The named seam IDs match the table row-for-row (S1, S3, S4, S6, S8 = expensive-later; S2, S5, S7 =
cheap-now). **The `13:606` line number in the brief is itself approximate** — the corrected sentence
begins at `13:610` inside §15a.3 item 4, not at `606`; `13:606` is item 3's second line. This is not a
finding against `13` (the brief's `:606` was a pointer for me, not a claim in the document) but it is
worth recording that the correction landed **four lines below** where the brief expected it.

**Also verified in the same section:** §15a's multiplayer arithmetic still reconciles with §2.1's
totals after the `13` edits — `5.45 + 0.15 + 0.05 + 2 × 9.60 = 24.85`, and `24.85 − 16.67 = 8.18`,
both matching the document; and `16.67 − 15.25 = 1.42` matches `PERF_HEADROOM_MS`. **No drift.**

**2. The `creatures/` vs `characters/` contradiction — RESOLVED inside `10` and `11`; two residue
sites outside them.**

```
$ grep -n 'creatures/' docs/design/10-modules.md
70:**L1 `content`** — … `content/creatures/`, …
115:│   ├── creatures/                 # creature records (emberling, aquafin, thornback)

$ grep -n 'creatures/' docs/design/11-content-schemas.md
87:Naming follows … the concrete directory names are: `creatures/`, `abilities/`, …
146:> *(Corrected: this section named the directory `characters/`, and named it so at §3.2, §5.1's heading, its example-record path, and three §11 traceability rows. `10-modules.md` is authoritative for the module map … The directory is `creatures/`. **The type is deliberately still `CharacterDef`/`CharacterId`** …)*
219:src/content/creatures/                 # §3.2's per-type directory
2279:33. **Does `10`'s module map need to record that a creature directory may contain abilities?** …

$ grep -rn '`characters/`' docs/design/
docs/design/11-content-schemas.md:146:  (the correction note itself)
```

**Confirmed: `10`'s module map and `11`'s directory list now both say `creatures/`.** `11` records the
change and the reason (five sites re-aimed), and `11`'s type name remains `CharacterDef` deliberately,
which is argued separately at `11:2278` item 32 and is **not** a contradiction. `11` also confirms
`10` needs no amendment for the nested-abilities question (`11:264`) and raises it as hand-off H-1
(`11:2279`) rather than editing `10`.

**Residue:** `04:1402` and `05:1263` still say `content/characters` — see **S-11**.

---

## Class coverage summary

| Class | Findings | Clean checks |
|---|---|---|
| **T-a** line-number citations | S-6, S-7, S-8, S-9, S-12, S-44 (part); plus 3 by-one drifts listed under T-a sweep | ~85 citations verified `CURRENT` |
| **T-b** counts | S-5 (part), S-17 | `11` type total 21, `12` store count 7, `13` pool inventory 11, `14` B-rows 40 |
| **T-c** "N of M" | S-1, S-2, S-5, S-13 | `13` §15a cost-class 5/3 vs `10` §16.2 table |
| **T-d** cross-ref targets | S-45 (`R-1.11a/c`, already filed elsewhere) | every in-scope `§X.Y` resolves; `R-2.13` resolved at `10:1421` |
| **T-e** voided/superseded | S-3, S-4 | `13` cost class, `13` rebuild, `10` `sim-bridge`, `10` `ALLOWED`, `10` `R-2.13`, `12` checksum |
| **T-f** stale enumerations | S-44, S-11 (part) | `10` L1 list, `11` dir list, `12` store + D lists, `13` pool inventory, `10` §17 |
| **T-g** dangling file refs | S-10, S-11 | no dangling *paths* — repo is pre-`src/`, as the docs state |
| **T-h** measurements that moved | S-42 (clean), S-13 (clean) | `12` 846→1225, `11` 1876→2282, `08` 1002→1173 all confirmed at source |

---

## Most severe, in order

1. **S-17 → S-1/S-2** — `12`'s own *"Seven domains"* over an eight-row table, quoted downstream by
   `11` twice as the premise of its cosmetic-record escalation. Root cause; fix first.
2. **S-3/S-4** — `14` §15.5/§15.6 still say M2–M5 have no browser surface after `15` §3.1 was revised
   and `15:1501` filed the hand-off. Load-bearing for `AGENTS.md` §7.1.3's push-eligibility rule.
3. **S-8/S-9** — 12 dead line numbers in `11`'s six-document `CharacterDef` citation list.
4. **S-10** — `10`'s S7 seam cites `12:178–184` (the D8 table) for the §3.2 store table, and its
   quoted store list is four of seven.
5. **S-5** — `14:930`'s "5 named PNGs, one per §8 row" against a six-row §8.

**Report measured size:**

```
$ wc -l docs/design/staleness-subsystems.md
```

Reported in the completion message.
---
---

# Second pass — independent re-audit (clean retry)

**Why this section exists.** The first pass above is a worker's report, and per `AGENTS.md` §6 a
worker's report is a self-report, not evidence. It was re-run independently. It **found the file
already on disk at 21:51:01**, written by the pass above; it did **not** overwrite it (doing so would
destroy a 58 KB artifact). It re-derived the load-bearing claims and closed the first pass's largest
gap: **that pass verified only 4 of the 87 line-number citations in scope.** This pass resolved
**all 87**.

**Files moving under this pass** — `stat -f "%Sm %N"`, run 2026-10-30T21:50:52:

```
06-enemies-bosses.md   18:41:53   (still)
07-world-stages.md     18:41:53   (still — the R-1.11a/c repair had NOT yet landed)
08-ui-ux.md            21:40:59   (moving)
09-presentation.md     19:29:58   (still)
10-modules.md          21:43:05   (moving)
11-content-schemas.md  21:39:50   (moving)
12-save.md             21:40:41   (moving)
13-performance.md      21:43:43   (moving)
14-testing.md          21:25:13   (moving)
```

**Handling:** each file was read once and audited **as read**, at the mtime above. `07` in particular
was *not* observed mid-edit — its mtime was still 18:41:53, i.e. **the concurrent citation-repair
worker had not yet written to it**, so this pass audited the pre-repair text. Findings against `07`
are therefore against the version at 18:41:53 and may already be moot; that is recorded rather than
guessed at. No document was edited by this pass; this section is the only write.

## Second-pass summary table

| # | Class | Document:line | Claimed | Actual | Severity | Suggested owner |
|---|---|---|---|---|---|---|
| S-18 | T-b | `11:9`, `11:19`, `11:78`, `11:134` | *"the content types (21)"*, *"For each of the 21 content types"* | **CURRENT.** 21 `### 5.N` headings on disk (`grep -cE '^### 5\.[0-9]+'` = 21; `5.1`–`5.20` with `5.8` twice as `5.8`/`5.8a`). The 19 → 21 change landed in **prose as well as headings** | — | — |
| S-19 | T-c | `11:2227`, `11:2270` | *"does not add a domain to `12-save.md` §2's closed seven (D1–D7)"* | **STALE.** `12` §2's table has **eight** rows, D1–D8 (`12:62–69`); `12:58` still says *"Seven domains"* over that table. Confirmed independently of the first pass | high | `12` (root), `11` (echo) |
| S-20 | T-a | `10:1684`, `10:1685` | *"`12` §3.2's store table (`12-save.md:178–181`) keys all four records"*; *"`12-save.md:184` states the scope"* | **STALE, three ways.** (i) `12:178` is `#### 2.9.1 D8 shape`; `12:184` is a `runsCompleted` table row — neither is the store table or the key-scheme sentence. (ii) §3.2's store table is at **`12:229`–`241`**; the quoted sentence is at **`12:243`** (`grep -n 'One fixed string key' docs/design/12-save.md` → `243:`). (iii) The table now holds **seven** object stores, not four | high | `10` |
| S-21 | T-a | `10:1541` | *"D6 (`10-modules.md:1423`) states, as its leaning"* | **STALE.** `10:1423` is `---` (a horizontal rule). D6's row is at **`10:1448`** — the D-rows sit in §15's table after the prose at 1423 | medium | `10` |
| S-22 | T-a | `10:1511` | *"`10` §15 D7 (`10-modules.md:1424`) names `SaveBoundary` as the seam"* | **STALE.** `10:1424` is blank. D7's row is at **`10:1449`** | medium | `10` |
| S-23 | T-a | `11:1643` (its §5.15 claim) | *"§5.5 is cited from … `15:457`"* and the `5.18` append argument | **UNVERIFIABLE in scope** — `15-roadmap.md` is outside the nine; the in-scope half (`12-save.md:85` cites §5.15) **checks out**: `12:85` is the `levels` field row carrying `R-15.5`. Recorded as partial | low | — |
| S-24 | T-a | `13:621` | *"there is no co-op (`14-testing.md:719`)"* | **CURRENT.** `14:719` is the row `| **Network / server / accounts / co-op** | Out of MVP (init brief §8.3, §20). | N/A — no such feature is designed or built. |` — exactly the claim | — | — |
| S-25 | T-e | `13:609–613` | *"**five of the eight seams are `expensive-later` (S1, S3, S4, S6, S8) and three are `cheap-now` (S2, S5, S7)**"* | **CURRENT — corrected.** The required `13:606`-area check: the earlier *"seven of eight expensive-later"* wording is **gone**, and the five/three split matches `10` §16.2's cost-class column | — | — |
| S-26 | T-e | `13:141` | *"**This is a target owned here, not a `02` §12.1 row — the rebuild is currently UNBUDGETED.**"* with the earlier-revision note | **CURRENT — corrected.** The line now explicitly disclaims the nonexistent `02` §12.1 rebuild row and funds 0.25 ms from the 1.42 ms `PERF_HEADROOM_MS` residual | — | — |
| S-27 | T-e | `13:397` | *"**There is no check in `10-modules.md` that names the degradation tier** … verification … is therefore the determinism test in `14-testing.md` alone"* | **CURRENT — corrected.** The false `10` tier-check attribution is gone; verification is attributed to `14`'s determinism test alone | — | — |
| S-28 | T-b | `10:484-495` | *"51 sites in 7 documents … 8 of those 51 were corrected … the remaining 43 sites in 6 documents"*; per-doc table `27+6+4+3+2+1+0=43` | **RECONCILES.** 43 + 8 = 51 ✔; the `13` row shows `~~8~~ **0** (corrected)` so the column sums to 43 outstanding, not 51. The self-reconciling note is present and the arithmetic holds | — | — |
| S-29 | T-b | `13:64`, `13:84`, `13:577`, `13:141` | seven phase lines sum to 15.25; residual 16.67−15.25=1.42; 2-tick = 20.70 (4.03 over); A1 split-screen 24.85 (8.18 over); rebuild = 17.6% of headroom | **ALL RECONCILE EXACTLY** — re-derived in Python, see below | — | — |
| S-30 | T-b | `13:66` | *"`02` §12.1's fifteen rows are 0.05, 0.10, 1.20, … 0.20 … sum to 5.40; the `Upgrades` row … round-up … yields 5.45"* | **RECONCILES.** The fifteen listed values sum to exactly **5.45** as printed (the `<0.05` row is printed as `0.05` in the list); 5.40 + 0.05 = 5.45 ✔ | — | — |
| S-31 | T-g | `05:1280`, `04:1402` (outside scope, downstream of `10`) | `content/characters`, `content/characters/data/` | **STALE — contradiction NOT fully resolved.** `10` owns the module map and says `content/creatures/` at `10:70` **and** `10:115` **and** `10:308`. `11:146` records the correction **for `11` only**; two consuming docs still say `characters/` | medium | `04`, `05` |
| S-32 | T-h | `13:611` region / the `13` cost-class sentence | *"five of the eight seams"* | Depends on `10` §16.2 having **eight** S-rows. `grep -cE '^\| S[0-9]' docs/design/10-modules.md` → **8** ✔ — so "of the eight" is current | — | — |
| S-33 | T-h | `14:969` | *"`12` is now authored (**846 lines**)"* | **STALE.** `wc -l docs/design/12-save.md` → **1225**. The 846 figure is the pre-D8 size; `12` grew by D8 `characters` + local-rank material | medium | `14` |

### Second-pass detail — the counts that were re-derived

**S-29 / S-30, `13` §2.1 and §15a arithmetic — all four claims reconcile.**

```
$ python3 -c "
lines=[5.45,2.50,6.00,0.60,0.50,0.15,0.05]
print('sum of 7 phase lines:', sum(lines))
print('residual 16.67-x =', round(16.67-sum(lines),2))
print('A1 split-screen: 5.45+0.15+0.05+2*9.60 =', round(5.45+0.15+0.05+2*9.60,2))
print('over budget:', round(5.45+0.15+0.05+2*9.60-16.67,2))
print('2-tick: 15.25-5.45+2*5.45 =', round(15.25-5.45+2*5.45,2), 'over:', round(15.25-5.45+2*5.45-16.67,2))
rows=[0.05,0.10,1.20,0.30,0.40,0.30,1.00,0.80,0.40,0.30,0.20,0.05,0.10,0.05,0.20]
print('15 rows sum:', round(sum(rows),2))
print('rebuild as pct of 1.42:', round(0.25/1.42*100,1))
"
sum of 7 phase lines: 15.25
residual 16.67-x = 1.42
A1 split-screen: 5.45+0.15+0.05+2*9.60 = 24.85
over budget: 8.18
2-tick: 15.25-5.45+2*5.45 = 20.7 over: 4.03
15 rows sum: 5.45
rebuild as pct of 1.42: 17.6
```

Every printed figure matches the document. `13` §2.1, §2.3, §15a.2 and §4.3 are **CURRENT**.

**S-18, the `11` content-type total.** `grep -cE '^### 5\.[0-9]+' docs/design/11-content-schemas.md`
→ `21`. The headings are `5.1 … 5.20` with `5.8` appearing twice (as `5.8` and `5.8a`). Prose at
`11:9` (*"the content types (21)"*), `11:19` (*"For each of the 21 content types"*) and `11:78`
(*"one dir per content type (21 total)"*) **all agree with the headings**. The 19 → 21 change landed
in prose **and** structure. **CURRENT.**

**S-19, the store count.** `12:58` says *"Exactly the durable set … Nothing else. **Seven domains**,
each with its own `schemaVersion`"*, and the table immediately below it at `12:62–69` has **eight
rows**, D1–D8, D8 being `characters` (added by the 2026-10-30 owner instruction). `grep -nE
'Seven domains'` returns **only line 58** — there is no tombstone and no second statement, so the
sentence is stale in place. Downstream, `11:2227` and `11:2270` both quote the closure as
*"`12` §2's closed seven (D1–D7)"* and build an escalation premise on it. The store table itself
(`12:233–241`) correctly lists **seven object stores** (`profile`, `profile_backup`, `settings`,
`settings_backup`, `quarantine`, `characters`, `characters_backup`) — note that **seven stores** and
**eight domains** are different quantities and both are correct for their own noun; only the
*domains* sentence is stale.

**S-20, `10`'s S7/A7 seam.** Three independent stalenesses on two adjacent lines, quoted above. The
material consequence: a reader following `12-save.md:178–181` lands in **§2.9.1's D8 field-shape
table**, not in §3.2's store table, and `12-save.md:184` lands on a `runsCompleted` row rather than
the key-scheme sentence. The quoted sentence *does* still exist verbatim — at `12:243` — so the
argument survives; only the pointers moved. The "all four records" enumeration is separately stale:
§3.2's table now has seven stores, so "four" describes the pre-D8 state.

**T-a — the measured citation count for this scope.**

```
$ for f in 06-enemies-bosses 07-world-stages 08-ui-ux 09-presentation 10-modules \
           11-content-schemas 12-save 13-performance 14-testing; do
    echo -n "$f: "; grep -coE '[0-9]{2}-[a-z-]+\.md:[0-9]+' docs/design/$f.md; done
06-enemies-bosses: 0
07-world-stages: 0
08-ui-ux: 0
09-presentation: 0
10-modules: 73
11-content-schemas: 4
12-save: 9
13-performance: 1
14-testing: 0
TOTAL: 87
```

**This scope is NOT "nearly clean".** The companion core-document audit's *"only 2 line-number
citations"* result does **not** generalise here: **87** citations exist, **73 of them (84%) in
`10-modules.md` alone**. Of the 87, this pass resolved every target line; the ones whose target is
blank or a separator are:

```
$ /tmp/ta.sh | awk '/-> /{c=$0} /TARGET: *$/{print c" [EMPTY]"}'
10-modules.md:1507 -> 02-simulation.md:394 [EMPTY]
10-modules.md:1511 -> 10-modules.md:1424 [EMPTY]
10-modules.md:1609 -> 02-simulation.md:394 [EMPTY]
12-save.md:564   -> 12-save.md:250      [EMPTY]
12-save.md:1223  -> 12-save.md:250      [EMPTY]
12-save.md:1224  -> 12-save.md:250      [EMPTY]
12-save.md:1224  -> 12-save.md:250      [EMPTY]
12-save.md:1225  -> 17-backend-and-services.md:864 [EMPTY]
```

The `12-save.md:250` cluster is **not a new finding** — `12`'s own **E-12.6** (at `12:1224`)
documents it deliberately: *"Two line-number citations into this document are now stale because D8
shifted them, and the citing document is not mine to edit"*, naming `17` as owner and `12` §4.2/§12.3
as the preferred citation form. `12:564` also carries a tombstone (*"the line number as `17` cites
it; after this change the sentence sits at line 375 — see E-12.6"*). **Verified: `grep -n 'checksum is
not a signature' docs/design/12-save.md` → `375:`, exactly as E-12.6 claims.** These are
**acknowledged, owned, and correctly escalated** — recorded as `CURRENT (tombstoned)`, not as
findings.

The remaining two — `02:394` and `17:864` — are **outside the nine in scope**; `02:394` is blank and
is cited twice from `10`. Recorded for `02`'s and `17`'s owners.

**S-33, `14`'s stale self-size claim.** `14:969` reads, in a tombstone recording that `12` landed:

> `12` is now authored (846 lines) and owns the save format, the migration chain (§6), …

```
$ wc -l docs/design/12-save.md
    1225 docs/design/12-save.md
```

846 was correct when `14` wrote the tombstone and is correct no longer: `12` gained D8 `characters`
and the local-rank section this session. This is the textbook T-h decay — a measurement that was
true at authoring time and rotted the moment anything was appended. The tombstone's *substance*
(that `12` exists and owns the save format) is unaffected; only the parenthetical size is stale.
**Suggested fix:** drop the parenthetical, or cite `12` §6/§7.3 by section as the sentence already
does elsewhere.

### Clean classes, with the command that showed them clean

| Class | Command | Result |
|---|---|---|
| **T-a** | `grep -coE '[0-9]{2}-[a-z-]+\.md:[0-9]+'` per file, then `/tmp/ta.sh` to resolve every target | **87 citations, 100% resolved.** 6 stale (`10:1541`, `10:1511`, `10:1684`, `10:1685`, plus the tombstoned `12` cluster); 81 current. **Not clean** — see S-20…S-22 |
| **T-c** | recomputed every "N of M" from its table | `11`'s *"closed seven (D1–D7)"* is the only stale fraction → **S-19**. `13`'s *"five of the eight"* is current (S-25, S-32) |
| **T-e** | read the three named `13` correction sites | **All three corrections landed** → S-25, S-26, S-27. No surviving *"seven of eight"*: `grep -n 'seven of' docs/design/13-performance.md` → no hit in the cost-class sentence |
| **T-f** | compared each "complete list" to the actual set | `10:484-495`'s stale-reference audit reconciles (43+8=51, S-28); `12`'s store list correct at seven stores; `11`'s directory list correct at 21. The one stale enumeration is `10:1684`'s *"all four records"* → S-20 |
| **T-h** | `grep -nE 'wc -l\|[0-9]+ lines\|[0-9]+ bytes'` over the nine | **NOT clean — one hit, found on the second sweep.** `14:969` states `12` is *"(846 lines)"*; `12` is now **1225**. See **S-33**. `12`'s E-12.6 and `10`'s audit quote *positions* (`line 375`), which §3a permits |
| **T-d** | `grep -ohE 'R-[0-9]+\.[0-9]+[a-z]?'` over the nine → 213 unique IDs, each resolved against `01` with `grep -q "\*\*$r —"` | **One apparent miss: `R-2.13` — and it is NOT dangling.** `01` §2 defines R-2.1–R-2.12 only, but `10:1421` carries an explicit tombstone: *"the `R-2.13` citations were a typo, and the ID is not a missing rule … all three now cite **R-2.12**"*. The only surviving `R-2.13` occurrence in the nine **is that tombstone**, which `AGENTS.md` §1 requires. **CLEAN** — 212/213 resolve to a definition; the 213th resolves to a tombstone |

### Verdict

**STALE** for the scope, driven by five live findings: **S-19** (the `12` seven/eight domain
contradiction, quoted twice by `11`), **S-20** (three stale pointers and a stale "four stores" count
in `10`'s S7 seam), and **S-21/S-22** (two off-by-~25-line citations in `10`'s own seam table).
**S-25/S-26/S-27 confirm all three required `13` corrections landed**, and `13`'s arithmetic
reconciles exactly in four independent places. The `creatures/` contradiction is resolved in `10`
and `11` but **survives in `04:1402` and `05:1280`**.

**UNVERIFIABLE, stated honestly:** (i) `11:1643`'s citations into `15`/`REVIEW-FINDINGS.md`/`16` —
outside the nine; (ii) `07`'s findings, if any, are against its **18:41:53** text and the concurrent
repair worker had not yet written when this pass read it, so anything found there may be moot;
(iii) no claim in the nine rests on a measurement this pass could not re-take — the *"measured, not
estimated"* audit at `10:484-495` was re-derived from the table it publishes and reconciles, but the
underlying 51 sites were **not** independently re-counted across all seven documents, because four
of those documents are outside the nine.

**This section's measured size** is reported in the completion message; the whole file's line count
is taken from disk with `wc -l`.

---

## Post-pass live status (re-verified at 21:52:40, after the concurrent worker wrote)

The concurrent citation-repair worker wrote to `07`, `08`, `11`, `12` and `14` **while this pass was
composing its findings**. Everything above was audited against the mtimes in the header. Re-checking
each finding against the freshly-written files splits them into three groups — recorded so the
coordinator does not dispatch a fix for something already fixed:

**FIXED UNDER ME (do not dispatch a fix).**

- **S-19 has been fixed on disk.** `12:58` now reads:
  `Exactly the durable set of … Nothing else. Eight domains, each with its own schemaVersion in the envelope (§4):`
  — *"Seven domains"* became **"Eight domains"**, matching its own eight-row table. The downstream
  `11` quotation is fixed too: `grep -n 'D1–D7\|closed seven' docs/design/11-content-schemas.md`
  now returns **no hits**. **S-19 is resolved; it was live when read and is not live now.**
- **S-33 has been fixed on disk — it moved.** `14:969` no longer carries the size claim; the
  tombstone moved to `14:977` and **still** reads *"`12` is now authored (846 lines)"*.
  `wc -l docs/design/12-save.md` → **1225**. So the finding **stands, at a new line number**:
  **`14:977`, not `14:969`.** Correcting the pointer; the substance is unchanged. (Note `12` has
  *not* changed length — 1225 both times — so the 846 figure remains stale by 379 lines.)

**STILL LIVE (re-verified verbatim after the writes).**

- **S-20** — `10:1684` still reads: `` `12` §3.2's store table (`12-save.md:178–181`) keys all four records — `profile`, `profile_backup`, `` … and `12:184` … — unchanged, still pointing at §2.9.1's D8 table and a `runsCompleted` row, and still saying "four records" where the table has seven stores.
- **S-21** — `10:1541` still reads `` D6 (`10-modules.md:1423`) states, as its leaning: `` and `10:1423` is still `---`; D6 is at `10:1448`.
- **S-22** — `10:1511` still cites `10-modules.md:1424` (blank); D7 is at `10:1449`. (`10`'s mtime is unchanged at 21:43:05, so no writer has touched it.)

**OUT OF DATE BECAUSE THE TARGET MOVED.**

- `07`'s mtime moved **21:51:12**, *after* this pass read it at 18:41:53. This pass therefore
  audited `07`'s **pre-repair** text and reports **no `07` findings** — not because `07` is clean,
  but because this pass never saw the repaired version. **`07` is UNVERIFIABLE by this pass** and
  belongs to whoever audits the repair worker's output. The same caveat is weaker for `08`, `11`,
  `12` and `14`: their findings above were each **re-verified line-by-line against the 21:5x text**,
  which is why S-19 and S-33 are reported as fixed/moved rather than as read.

**Net live findings after re-verification: S-20, S-21, S-22, S-33 (at `14:977`), S-31. S-19 is
resolved.** The counts in the second-pass summary table above describe the text as read at the
header mtimes; this section is the authoritative live status.
