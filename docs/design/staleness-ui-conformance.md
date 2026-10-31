# UI/UX spec conformance audit

Spec under test: `docs/design/08-ui-ux.md` (declares itself authoritative for the interface)
Method: `07-ARCHITECTURE-REVIEW.md` §1–§3 lenses + §3a Lens T. **Read-only; no document edited.**

**Stage:** design-stage review. `src/` does not exist, so conformance here is *document-to-document*
agreement, not code behaviour. Confirmed absent:

```
$ ls src
ls: src: No such file or directory
```

**Method applied.** `07` §3a Lens T is the primary lens. The two classes that carry this audit are:

- **T-d — cross-reference targets.** "Resolve every `§X.Y` to a real heading; resolve every `R-*` to a
  definition" (`07:132`). A screen whose module does not exist in `10`'s tree is a T-d failure of the
  strongest kind: the target is not merely renumbered, it is absent.
- **T-e — voided/superseded statements.** "Search for claims a later document reversed, without a
  tombstone" (`07:133`). The guest-play case (U-1) is exactly this.

Secondary classes invoked where they apply: **T-g** (dangling references to files, `07:135`) for module
paths, **T-f** (stale enumerations, `07:134`) for the milestone↔screen coverage check.

**Scope discipline.** `08` is the acceptance criterion. The question asked throughout is *"does this
document agree with `08`?"* — never *"is `08` a good design?"* Where `08` itself appears wrong, that is
recorded as a finding **about `08`**, labelled as such.

---

## Verdict

See "Verdict" at the foot of this report for the final roll-up. Interim verdict as written:
**CONCERN — `08` is internally coherent but two consumer documents and one owner instruction do not
agree with it.**

---

## Gap #2 — every node, checked

`08` §2.1 declares a module for each of 15 nodes. Each string is matched against the actual subtree
declared in `10-modules.md`. The `ui/` subtree as `10` declares it (`10:264-271`):

```
├── ui/                            # L5 — React menus, HUD, overlays (no direct sim import)
│   ├── hub/                       # main menu, character select, laboratory, statistics
│   ├── hud/                       # HP/XP/ability/ultimate/region/objective widgets
│   ├── overlays/                  # level-up, pause, results, boss bar
│   ├── components/                # shared React components
│   ├── store/                     # Zustand UI stores (UI-only state)
│   ├── sim-bridge/                # publishes the UI projection into ui/store (L2→L5 seam, …)
│   └── theme/                     # Tailwind tokens
```

| Node | `08` declares | Exists in `10`? | Evidence |
|---|---|---|---|
| N-1 `Start` | `ui/start` | **NO** | `grep -c 'ui/start' docs/design/10-modules.md` → **0**. `10`'s `ui/` tree (`10:264-271`) lists `hub/ hud/ overlays/ components/ store/ sim-bridge/ theme/` only. |
| N0 `Boot` | `app/App.tsx` | **YES** | `10:80` *"`app/App.tsx` (providers + routing)"*; table row `10:452`. |
| N1 `MainMenu` | `ui/hub` | **YES** | `10:264` tree `├── hub/`; table row `10:445` (*"Main menu, character select, laboratory, statistics"*). |
| N2 `CharacterSelect` | `ui/hub` | **YES** | `10:445` — hub covers *"character select"*; `08` §5 lands here. |
| N3 `ModeRegionSelect` | `ui/hub` | **YES** | `10:445`; `ui/hub`'s sub-screen union `08:211` includes `'modeRegionSelect'`. |
| N4 `CreatureCollection` | `ui/hub` | **YES** | `10:445` (*"laboratory, statistics"* family); `08:211` union member `'collection'`. |
| N5 `UpgradeLaboratory` | `ui/hub` | **YES** | `10:445` — *"laboratory"*; `10:1127` names `ui/hub` as the laboratory's renderer. |
| N6 `Statistics` | `ui/hub` | **YES** | `10:445` — *"statistics"*. |
| N7 `SettingsHub` | `ui/hub` | **YES** | `10:445`; `08:211` union member `'settings'`. |
| N8 `Run` | `app/run` (hosts `ui/hud`) | **YES** | `10:80`, `10:454` (*"Builds `SimDeps`, starts `SimLoop`, binds sim+render+ui+services"*); `ui/hud` at `10:446`. |
| N9 `LevelUpOverlay` | `ui/overlays` | **YES** | `10:267` tree `├── overlays/  # level-up, pause, results, boss bar`; exports `LevelUpOverlay` `10:447`. |
| N10 `PauseMenu` | `ui/overlays` | **YES** | `10:447` exports `PauseOverlay`. |
| N11 `SettingsOverlay` | `ui/hub` render, mounted by `ui/overlays` | **PARTIAL — module exists, mounting claim unbacked** | `ui/hub` and `ui/overlays` both exist (`10:445`, `10:447`), but `10:447`'s `ui/overlays` export list is `LevelUpOverlay, PauseOverlay, ResultsOverlay` — **no settings overlay** — and `ui/hub`'s row (`10:445`) does not list a settings screen. The cross-module *mount* relationship `08` declares is not recorded in `10`. |
| N12 `RunResults` | `ui/overlays` | **YES** | `10:447` exports `ResultsOverlay`. |
| N13 `PerfOverlay` | `render`/`ui` (dev only) | **AMBIGUOUS — matches `13`, not `10`** | `10`'s `render/` tree (`10:254-262`) has `scene/ camera/ actors/ effects/ telegraphs/ shake/ audio/ snapshot/` — **no overlay home**; no `PerfOverlay` string anywhere in `10` (`grep -in perf` → only §2.1 budget/IR-9 hits). `13:455` independently says the overlay *"is a `render`/`ui` surface"*, so `08` and `13` agree with each other while `10` declares no module for either. |

<!-- Skeleton written first per dispatch instruction; rows filled in as verified. -->
**Table result: 14 of 15 nodes resolve; `N-1 Start` is a hard mismatch.** `N13` is ambiguous
(`10` has no module for it, though `08` and `13` agree with each other), and `N11`'s cross-module mount
relationship is unrecorded in `10`.

**Per-node executable check.** One command resolves every declared string at once:

```
$ cd /Users/kylewang/projects/HORDEN
$ for m in 'ui/start' 'ui/hub' 'ui/hud' 'ui/overlays' 'ui/components' 'ui/store' \
            'ui/sim-bridge' 'ui/theme' 'app/App.tsx' 'app/run' 'app/routes' 'render/scene'; do
    printf '%-16s %s\n' "$m" "$(grep -c -- "$m" docs/design/10-modules.md)"; done
ui/start         0
ui/hub           4
ui/hud           2
ui/overlays      2
ui/components    4
ui/store         22
ui/sim-bridge    28
ui/theme         4
app/App.tsx      2
app/run          9
app/routes       4
render/scene     4
```

Every declared module is present in `10` **except `ui/start`**, which returns 0. Cross-checked against
the other spellings that could have hidden it:

```
$ grep -n 'ui/start' docs/design/10-modules.md   # exit=1, no output
$ grep -in 'PerfOverlay' docs/design/10-modules.md
0
```

---

## Findings

### U-1 · T-e (voided/superseded statement) · **HIGH** · owner: `08-ui-ux.md`

- **Claim (quoted).** `08:167`: *"**Decision: (a). Play is the existing local profile, persisted, and
  the owner's "guest play" is satisfied in the sense of "no account needed" — not in the sense of
  "nothing is saved".**"* And `08:159` heads the section: *"The "guest play (no saved)" wording,
  resolved — decision (a), not (b)"*.
- **Measured (command + output).** The owner's later instruction is that guest play **saves nothing —
  session-only mode**, i.e. decision **(b)**. `08` ships (a) and argues *against* (b) at length
  (`08:173-180`). A repo-wide search for any record of the reversal finds **only `08`'s own text, and
  no document recording the owner's change**:

  ```
  $ grep -rn 'session-only\|saves nothing\|no saved' docs/ --include=*.md
  # every persistence-relevant hit is 08's own §11.1 settings table or 08 §2.5.2;
  # no hit records the owner changing the guest-play answer to (b).
  ```

  And the owner-facing record still carries the earlier disposition, marked DELIVERED:

  ```
  $ grep -n 'guest play' docs/design/OWNER-REQUIREMENTS.md
  58:| 3.1 | "we need three options to start gaming — login, create account, guest play (no saved)" | `08-ui-ux.md` `N-1 Start` node | **DELIVERED** |
  59:| 3.2 | *(choice)* "Ship the 3-option start screen with sign-in visibly disabled" | ... | **DELIVERED** |
  ```
- **Consequence.** `08` is authoritative for the interface, and its §2.5.2 **affirmatively commits to the
  reading the owner has since reversed**. Three concrete consequences: (1) Play's helper text is fixed as
  `No account needed — progress is saved on this device` (`08:181`) — a sentence that becomes **false**
  under (b), and a UI string is a `08` deliverable, so shipping it under (b) is a wrong interface, not a
  wrong comment; (2) `08:1170` (Deferred item 13) tells implementers *"**No implementer may add a
  save-skip mode**, a second profile, a session-scoped save cache, or any account/session/auth path from
  this document"* — under (b) that prohibition now blocks the owner's actual instruction; (3) a worker
  implementing the start screen from `08` builds (a) and is *conforming to the spec*, which is precisely
  how a voided statement survives a correctness review (`07:120-123`).
- **Severity: high.** An owner instruction not reflected in the document that owns it. It is not a
  blocker only because no code exists yet; it becomes one the moment `N-1` is implemented.
- **Recommendation.** Do **not** fix by editing `08` in this audit. Route to the `08` owner as a
  **design-doc amendment**, in this order: (1) confirm with the owner that (b) is the instruction (the
  reversal is real but is recorded nowhere in the design set — see the note below); (2) if confirmed,
  `08` §2.5.2 flips to (b), §2.5.1/§2.5's Play row and the helper text change, and `08:1170`'s
  prohibition is rewritten to require the `12-save.md` §8 trigger amendment rather than forbid it;
  (3) `12-save.md` §8 is the **first** artifact to change, because `08`'s own analysis (`08:173-179`) is
  correct that a save-skipping mode cannot be expressed without amending `12`'s trigger list — that
  analysis stays true under (b); only the *decision* changes.

  **Note on the record.** The reversal is asserted by the dispatch and I could not locate it written down
  anywhere in `docs/`; `OWNER-REQUIREMENTS.md` §3.1/§3.2 still say `DELIVERED` against the old reading.
  So the disposition is: **the instruction the UI must follow has changed, and the document set —
  including the owner-requirements ledger — has not caught up.** `08` is not the only stale artifact here;
  `OWNER-REQUIREMENTS.md` §3 is a second, and I flag it because if the ledger is not flipped, the same
  correction will be re-lost.

### U-2 · T-d / T-g (cross-reference + dangling module) · **HIGH** · owner: `10-modules.md` (Gap #1)

- **Claim (quoted).** `08:53`: `` | N-1 | `Start` | `ui/start` (mounted by `app/App.tsx`) | full-screen |
  app start / reload | none needed — it is the root; it has two live exits (§2.5) | `` — and `08:4`
  states the governing assumption outright: *"`10-modules.md` (§3 module map — **every screen named here
  lives in a module that document already defines**)"*.
- **Measured (command + output).**

  ```
  $ grep -c 'ui/start' docs/design/10-modules.md
  0
  $ sed -n '264,271p' docs/design/10-modules.md      # 10's complete ui/ subtree
  ├── ui/                            # L5 — React menus, HUD, overlays (no direct sim import)
  │   ├── hub/                       # main menu, character select, laboratory, statistics
  │   ├── hud/                       # HP/XP/ability/ultimate/region/objective widgets
  │   ├── overlays/                  # level-up, pause, results, boss bar
  │   ├── components/                # shared React components
  │   ├── store/                     # Zustand UI stores (UI-only state)
  │   ├── sim-bridge/                # publishes the UI projection into ui/store (L2→L5 seam, LAY-1)
  │   └── theme/                     # Tailwind tokens
  ```

  There is no `start/`. `08:4`'s parenthetical is therefore false for exactly one node, and `08:53` names
  a path that does not exist in the owning document.
- **Consequence.** `10` owns the module map and the layer/import enforcement (`AGENTS.md` §1: *"the owner
  wins and the consumers conform"*). A module `10` does not declare has **no declared imports, no
  declared public exports, and no dependency-cruiser rule** — `10` §6.1's rules are written per module.
  A worker implementing `N-1` from `08` creates `src/ui/start/` and it is outside `10` §3.2's annotated
  table, so IR-5's prohibition on `ui/**` importing `sim` is not mechanically extended to it: the
  boundary would be enforced by discipline, which `08:42` explicitly says is not how this boundary works
  (*"enforced by dependency-cruiser, not by discipline"*). Additionally `08:236` requires
  `ui/start/start-store.ts`, a file the tree cannot place.
- **Severity: high.** It is not a blocker (the screen is well-specified; only its home is missing), but it
  is the single conformance break the owner's instruction most directly implicates.
- **Recommendation: (a) — `10` adds `ui/start/`.** Reasoning, and why (b) is worse:

  1. **`10`'s own decomposition principle decides it.** `10:84` introduces §3.1 as the map, and `10:445`
     decomposes `ui/hub` by *screen family* — *"Main menu, character select, laboratory, statistics"* —
     with `ui/overlays` split off precisely because overlays have a different presentation mode. `Start`
     is neither a hub screen nor an overlay: `08:236` states it is *"a sibling of `ui/hub`, not a
     `HubScreen`"*, and `08:229` gives a structural reason — it renders **outside `RouterProvider`**,
     before any route, whereas every `ui/hub` member renders inside the hub route. Folding a pre-route
     screen into the route-scoped `hub/` module would make `ui/hub`'s responsibility span two routing
     tiers, which `10:445`'s one-line responsibility ("Main menu, character select, laboratory,
     statistics") does not cover and `AGENTS.md` §3's "one file, one job" argues against.
  2. **(b) breaks a `08` invariant, not just a label.** `08:236` requires the start/store boundary at
     `ui/start/start-store.ts` **and** that the `HubScreen` union never gains a start-related member.
     Repointing `N-1` at `ui/hub` would put the start screen's UI state in the hub module while `08`
     forbids its screen from being in the hub's stack — the two documents would then disagree in a
     second place.
  3. **Provenance supports (a).** `08:1` and `08:1.3` record the start screen as a **direct owner
     instruction of 2026-10-30**, i.e. an addition that postdates the map. The established pattern in
     this repo for a late owner addition is to amend the owner doc in the same change (`AGENTS.md` §5);
     `10` is simply the owner doc that has not been amended yet.

  **Disposition is a hand-off, not an edit** (see Hand-offs). Note the fix is **not** one line: adding the
  module requires the tree (`10:264-271`), the annotated table (`10:445-450`), and a dependency-cruiser
  rule to make IR-5 cover it.

### U-3 · T-d (cross-reference) · **MEDIUM** · owner: `08-ui-ux.md` (self-count) / `10-modules.md`

- **Claim (quoted).** `08:1116`: *"**Coverage count: 63 distinct rule IDs in the table above; 72 distinct
  rule IDs cited across the whole document** (the extra nine appear in prose only: `R-1.2`, `R-1.4`,
  `R-1.5`, `R-1.10`, `R-1.12`, `R-12.2`, `R-12.6`, `R-12.9`, `R-15.10`)."*
- **Measured (command + output).**

  ```
  $ grep -o 'R-[0-9]\+\.[0-9]\+' docs/design/08-ui-ux.md | sort -u | wc -l
  75
  $ awk 'NR>=1048 && NR<=1115' docs/design/08-ui-ux.md \
      | grep -o '`R-[0-9]\+\.[0-9]\+`' | grep -o 'R-[0-9]\+\.[0-9]\+' | sort -u | wc -l
  65
  $ comm -23 /tmp/08_cites.txt /tmp/08_table.txt | wc -l
  10
  ```

  Measured: **65** in the table (claim 63 — off by 2), **75** across the document (claim 72 — off by 3),
  **10** prose-only (claim 9). The prose-only list omits **`R-18.10`**, which appears at `08:788`,
  `08:1118` and `08:1147` and nowhere in the table:

  ```
  $ awk 'NR>=1048 && NR<=1115' docs/design/08-ui-ux.md | grep -c 'R-18\.10'
  0
  ```
- **Consequence.** `07:130` classifies this as T-b/T-c. The counts are a genuine, if low-impact, staleness:
  the sentence that asserts *"Every cited ID was checked to exist in `01-core-rules.md`; none was
  invented"* is the audit trail for a large document, and a reader who re-derives it gets a different
  number. I independently confirmed the **substantive** half of the claim is **true** — all 75 resolve
  (see Clean results C-1) — so this is a count defect, not a coverage defect.
- **Recommendation.** `08` corrects the three counts to 65 / 75 / 10 and adds `R-18.10` to the prose-only
  list. Low urgency; fold into the next `08` amendment (e.g. the U-1 edit).
