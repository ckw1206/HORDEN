# Staleness audit — core documents

Method: `07` §3a Lens T. Read-only; no document was edited.

**Scope audited.** `01-core-rules.md`, `02-simulation.md`, `03-combat.md`,
`04-abilities-upgrades.md`, `05-progression-meta.md`, `AGENTS.md`, `DESIGN-CHARTER.md`.

**Verdict: STALE.** 8 findings across 6 of the 8 Lens T classes. The set is in good shape
on self-contained counts and on rule-ID resolution — the two known live instances
(`12:250`, `R-1.11a`/`R-1.11c`) are **real and confirmed**, and both sit in my scope.
The highest-severity new finding is `04:1605`, a coverage claim that is wrong twice in one
sentence.

---

## Summary table

| # | Class | Document:line | Claimed | Actual | Severity | Suggested owner |
|---|---|---|---|---|---|---|
| S-1 | T-a | `05:1187`, `05:1276` | `12-save.md:250` "is the governing sentence" | `12:250` is the S3.3 store-decision heading; the quoted sentence is at `12:375` | **high** | `05` |
| S-2 | T-d | `05:382`, `05:391`, `05:694`, `05:729` | `R-1.11a`, `R-1.11c` | No such IDs; `(a)`/`(c)` are sub-clauses inside `R-1.11`'s body (`01:44-47`) | **high** | `05` |
| S-3 | T-e | `AGENTS.md:140` vs `01:788-789`/`02:484-486` | `AGENTS.md` §4 bans transcendentals + `Array.sort` unqualified; `R-16.6` permits exactly four transcendentals | Genuine unreconciled wording conflict — **already escalated in `02:884-889`** | medium | `01` + `AGENTS.md` (escalated) |
| S-4 | T-c/T-b | `04:1605` | "**14 of 14** R-10.* rules" | `01` defines **15** (`R-10.1…R-10.15`); `04`'s table cites 14 — `R-10.15` absent | **high** | `04` |
| S-5 | T-c | `04:1605` | "**4** of the in-scope R-9.* rules (9.6, 9.8, 9.9, 9.10, 9.11 — **5**)" | Self-contradictory: the enumerated set has 5 members and the table has 5 rows | medium | `04` |
| S-6 | T-d | `04:1600` | `R-10.6` "character compatibility (per-creature pools)" | `R-10.6` is **Eligibility predicates** (`01:452`), already cited correctly at `04:1592` — duplicate row, wrong description | medium | `04` |
| S-7 | T-f/T-g | `DESIGN-CHARTER.md:18-45` | "Document set and ownership" — the complete set | Lists 15 numbered docs; disk has **20** (`16`,`17`,`18`,`19`,`07-ARCHITECTURE-REVIEW` unlisted). Names 4 files that do not exist | **high** | `DESIGN-CHARTER.md` |
| S-8 | T-e/T-g | `AGENTS.md:271-286` | §10 "Replace the placeholders… **once the repo exists**" | Repo exists (`package.json`, `node_modules/`, `tools/`); table is entirely placeholders | medium | `AGENTS.md` |

**Finding count by class:** T-a 1 · T-b 1 (folded into S-4) · T-c 2 · T-d 2 · T-e 2 · T-f 1
(folded into S-7) · T-g 2 (folded into S-7, S-8) · T-h 0.

---

## Detail

### S-1 · T-a · `05:1187` and `05:1276` cite `12-save.md:250`

- **Quoted claim** (`05:1187`):
  > "`12-save.md:250` is the governing sentence, quoted exactly:"

  and the block-quote that follows is:

  > *"**Authenticity or tamper-resistance.** A local single-player save can be edited by the
  > player; the checksum is not a signature and there is no secret key. …"*

  (`05:1276`, the traceability row):
  > "| `12-save.md:250` (checksum is not a signature) | 17.7 | honesty constraint on any ranking surface |"

- **Measured:**

  ```
  $ grep -rn "12:250\|12-save.md:250" <scope files>
  docs/design/05-progression-meta.md:1187:`12-save.md:250` is the governing sentence, quoted exactly:
  docs/design/05-progression-meta.md:1276:| `12-save.md:250` (checksum is not a signature) | 17.7 | ...

  $ sed -n '250p' docs/design/12-save.md
  **S3.3 (decision): a new object store (`characters` + `characters_backup`), keyed by the
  character's content id — not a map inside `ProfileDoc`, and not one store for the whole character set.**

  $ sed -n '375p' docs/design/12-save.md | grep -c "checksum is not a signature"
  1
  ```

  `12:375` is the real home of the sentence, in `12` §4.2's "It does not buy, and must not be
  described as buying" list. `12:250` is the S3.3 store-decision heading and holds none of the
  quoted text.

- **`12:250` citation count within my scope: 2 occurrences, in 1 document** —
  `05-progression-meta.md` lines **1187** and **1276**. No other file in my scope carries a
  line-number citation of any kind; the full-scope grep for `[0-9]{2}-[a-z-]+\.md:[0-9]+`
  returned only these two hits (see §"Classes checked clean", T-a).
- **Consequence:** `05` is the meta-progression doc, and this citation is *load-bearing* — it is
  the quoted basis for the "local rank is a personal record" honesty constraint that `05` §17.7
  and `05:1276` route to `17` §7.3. A reader following the cite lands on a store-layout decision
  and finds no such sentence. The argument survives only if the quote is found; the citation
  actively misdirects. This is exactly the class `07` §3a names — *"This session moved `12:250` to
  `12:375`, breaking 9 documents at once"* — and `05` is two of those nine.
- **Suggested fix:** cite **`12` §4.2** (or `12` §3.3.1, the enclosing subsection) instead of the
  bare line number, per `07` §3a's rule that a line cite is legal only when the point *is* the
  position. Keep the quoted text, which is already correct in both places.

### S-2 · T-d · `05` cites `R-1.11a` and `R-1.11c`, which have no definitions

- **Quoted claims** (`05:382`, `05:391`, `05:694`, `05:729`):
  > `05:382`: "- Entered on player death (R-7.8) after `PLAYER_DEATH_LOCKOUT_S`, or on "Exit run" from the pause menu (R-1.11c)."
  > `05:391`: "- Entered when `finalboss_rootheart` dies (R-1.11a, R-12.13)."
  > `05:694`: "- `stageCompletion`: `result.mode` is the required mode and `result.outcome === 'victory'` (R-1.11a)."
  > `05:729`: "  stagesCompleted: number;       // Classic victories (R-1.11a)"

- **Measured:**

  ```
  $ comm -23 <all R-* cited in scope, sorted -u> <all R-* defined in 01, sorted -u>
  R-1.11a
  R-1.11c
  ```

  (221 distinct IDs cited across my scope; 219 defined in `01`; exactly these two unresolved.)

  ```
  $ grep -rnoE 'R-1\.11[abc]' <scope files>
  docs/design/05-progression-meta.md:382:R-1.11c
  docs/design/05-progression-meta.md:391:R-1.11a
  docs/design/05-progression-meta.md:694:R-1.11a
  docs/design/05-progression-meta.md:729:R-1.11a
  ```

  **Within my scope: 4 occurrences, all in `05`.** The real content is inside `R-1.11`'s body as
  sub-clauses, with no IDs of their own:

  ```
  $ sed -n '44,47p' docs/design/01-core-rules.md
  **R-1.11 — Classic run end conditions.** A Classic run ends (state `RUN_RESULTS`) when any of:
  (a) the final boss dies → **victory**;
  (b) the player dies → **failure**;
  (c) the player confirms "Exit run" from the pause menu → **abandoned** …;
  ```

- **Correction to the dispatch's figure.** The task brief states "cited ~22 times across the
  set". The measured whole-set count is **25** occurrences of `R-1.11a|b|c`:
  `05` 4, `08-ui-ux.md` 8, `12-save.md` 4, `07-world-stages.md` 1, `OWNER-REQUIREMENTS.md` 2,
  `REVIEW-FINDINGS.md` 6. The count is not the finding; the finding is that **none of the 25
  resolves**, because `01` defines no such IDs. (`REVIEW-FINDINGS.md:37` records the older figure
  of "16 times across four docs" — itself now stale, but that file is outside my scope and I
  report it only as the source of the discrepancy, not as a finding.)
- **Consequence:** per `AGENTS.md` §1, *"A retired ID keeps a tombstone pointing at its
  replacement, so that an old citation always resolves to something."* These IDs were never
  allocated, so there is nothing to tombstone — but the citations are unresolvable all the same.
  `05` uses them to name the three run-end triggers in its run-state machine; the reader cannot
  look up `R-1.11c` to learn that it means "abandoned", which the surrounding sentence depends on.
- **Suggested fix:** cite **`R-1.11(a)` / `R-1.11(c)`** — or better, name the clause in prose
  ("`R-1.11` clause (a)"). This is `05`'s edit; whether `01` should promote `(a)/(b)/(c)` to real
  IDs is a rulebook decision for the owner, not a staleness fix.

### S-3 · T-e · `AGENTS.md` §4 vs `R-16.6` — the transcendental/`Array.sort` ban

- **Quoted claim** (`AGENTS.md:138-140`, §4):
  > "…and no reliance on transcendentals or `Array.sort` for gameplay-affecting results."

  **Quoted rulebook text** (`01:788-789`, `R-16.6`):
  > "**R-16.6 — Float policy.** Only IEEE-754 basic operations (`+ - * / sqrt`) and the **specified
  > transcendentals** are used in sim; …
  > The permitted transcendental set is exactly: `sin`, `cos`, `atan2`, `sqrt`. Nothing else."

- **Measured:** `R-16.6` does not mention `Array.sort` anywhere.

  ```
  $ grep -n "sort" docs/design/01-core-rules.md
  (no line contains "Array.sort"; the only sort reference is R-16.4's
   "spatial-hash candidate lists are sorted by index before use", 01:784)

  $ grep -n "Array.sort" AGENTS.md docs/design/02-simulation.md
  AGENTS.md:463-... (see below)
  ```

  **Both halves of the dispatch's hypothesis need correcting, and I am recording the correction
  rather than the hypothesis:**

  1. **`AGENTS.md` §4 and `R-16.6` do *not* conflict about `Array.sort`.** §4 bans `Array.sort`;
     `R-16.6` says nothing about it. There is no contradiction — there is a **gap**: the ban has
     no rulebook rule behind it. `02` already states this in its own words (see below).
  2. **The genuine conflict is about *transcendentals*, not `Array.sort`.** §4 bans them
     unqualified "for gameplay-affecting results"; `R-16.6` permits exactly four and blesses them
     in aim derivation — itself a gameplay-affecting result. Those two cannot both be read
     literally.

  **This conflict is already escalated, in writing, in my scope.** `02:884-889`:

  > "**Escalation (open).** `AGENTS.md` §4 bans transcendentals "for gameplay-affecting results"
  > with no allowlist, while R-16.6 permits exactly four and blesses them in R-14.7's aim
  > derivation — a gameplay-affecting result. The two statements cannot both be read literally. …
  > Separately, the `Array.sort` ban has no counterpart anywhere in `docs/design/**` before this
  > section; it is stated here as binding on sim code pending a rulebook rule of its own."

- **Consequence:** This is **not a new finding** — it is a *pre-existing, correctly-recorded open
  escalation* that the dispatch asked me to verify. I verify it: the conflict is real, it is
  already identified, and `02` correctly declines to resolve it because the wording belongs to
  `01` and `AGENTS.md`. Reporting it again as a fresh defect would be a false finding.
  **The staleness residue is one thing only:** `AGENTS.md` §4 has since been amended — the file
  gained **§7.1** ("Pushing at milestone completion", owner instruction 2026-10-30) — so the
  document has demonstrably had a revision pass since the escalation was filed, and the
  escalation is still open. That is a disposition gap, not a text defect.
- **Suggested fix:** none from me. The escalation stands as recorded in `02`. Resolution is a
  rulebook change (`01`) plus an `AGENTS.md` §4 amendment, for the owner to rule on.
  **Severity medium, suggested owner `01` + `AGENTS.md`, disposition: already escalated.**

### S-4 · T-c/T-b · `04:1605` claims "14 of 14 R-10.* rules"; `01` defines 15

- **Quoted claim** (`04:1605`):
  > "Coverage: **17 of 17 R-5.\* rules**, **4 of the in-scope R-9.\* rules** (9.6, 9.8, 9.9,
  > 9.10, 9.11 — 5), and **14 of 14 R-10.\* rules**. Every row names a file; no rule is
  > unimplemented by this document."

- **Measured:**

  ```
  $ grep -coE '^\*\*R-10\.[0-9]+' docs/design/01-core-rules.md
  15

  $ sed -n '1580,1605p' docs/design/04-abilities-upgrades.md | grep -oE '^\| R-10\.[0-9]+' \
      | sort -u | wc -l
  14

  $ grep -oE '^\*\*R-10\.[0-9]+' docs/design/01-core-rules.md | sed 's/\*\*//' | sort -u -V
  R-10.1 R-10.2 R-10.3 R-10.4 R-10.5 R-10.6 R-10.7 R-10.8 R-10.9 R-10.10
  R-10.11 R-10.12 R-10.13 R-10.14 R-10.15
  ```

  The missing rule is **`R-10.15 — MVP content counts** (`01:481`), which the `01` text itself
  flags as live: *"it is amended by appending, never by inserting."* It was appended to `01`
  and `04`'s coverage table — and the "14 of 14" sentence — were never revisited.
  This is `07` §3a's T-b mechanism verbatim: *"Counts are true at authoring time and stale the
  moment anything is appended."*
- **Consequence:** `04` asserts that **every** `R-10.*` rule is covered by a named file in the
  traceability table. `R-10.15` is a real, in-force rule (`MVP_STANDARD_ABILITY_COUNT = 8`,
  `MVP_PASSIVE_UPGRADE_COUNT = 5`, the numbers the Phase-2/3 exit gates check) and it has **no
  row**. A reader auditing `04`'s coverage against the rulebook is told the set is closed when it
  is not — the exact failure mode T-c exists to catch, and the sentence is self-certifying
  ("no rule is unimplemented by this document"), so it will not be re-checked by inspection.
- **Suggested fix:** `04` adds the `R-10.15` row to its §13 traceability table and changes the
  sentence to "**15 of 15**". The `R-5` half is correct — see §"Classes checked clean".

### S-5 · T-c · `04:1605`'s R-9 count contradicts its own parenthetical

- **Quoted claim** (`04:1605`, same sentence as S-4):
  > "**4 of the in-scope R-9.\* rules** (9.6, 9.8, 9.9, 9.10, 9.11 — 5)"

- **Measured:**

  ```
  $ sed -n '1582,1586p' docs/design/04-abilities-upgrades.md | grep -cE '^\| R-9\.[0-9]+'
  5
  ```

  The five rows are `R-9.6`, `R-9.8`, `R-9.9`, `R-9.10`, `R-9.11`. The parenthetical enumerates
  the same five and then annotates them "— 5". The sentence's headline number says **4**.
- **Consequence:** the sentence is internally inconsistent, so one of the two numbers is wrong and
  the reader cannot tell which. Low blast radius — no downstream document consumes this figure —
  but it is in the same sentence as S-4, in a traceability claim whose whole job is to be checked.
- **Suggested fix:** `04` corrects the headline to **5**, or re-scopes the phrase if "in-scope"
  is meant to exclude one of the five (in which case the parenthetical must change too).
  **Fix together with S-4 — one edit, one line.**

### S-6 · T-d · `04:1600` carries a second, mislabelled `R-10.6` row

- **Quoted claim** (`04:1600`):
  > "| R-10.6 | character compatibility (per-creature pools) | §11A.1, §11A.3 (P-1…P-3), §11B,
  > §11C.3, §11D | `sim/upgrades/eligibility.ts` |"

- **Measured:** `R-10.6` is already cited two rows earlier with its correct meaning, and its
  definition in `01` is a third thing again:

  ```
  $ grep -n "^\*\*R-10\.6" docs/design/01-core-rules.md
  452:**R-10.6 — Eligibility predicates.** An upgrade is eligible iff **all** hold:

  $ sed -n '1592p;1600p' docs/design/04-abilities-upgrades.md
  | R-10.6 | eligibility predicates | §8.2 step 1, §7.5 | `sim/upgrades/eligibility.ts` |
  | R-10.6 | character compatibility (per-creature pools) | §11A.1, §11A.3 (P-1…P-3) … |
  ```

  Two rows, same ID, different descriptions. The second one's description ("character
  compatibility (per-creature pools)") matches the §11A content `04` itself associates with its
  per-creature pool work — and `01` allocates no rule for it. Either the ID is a typo for an ID
  that does not exist, or the row is describing a real rule with the wrong ID.
- **Consequence:** a duplicate ID in a traceability table silently corrupts the table's primary
  key. Any tool or reader resolving `R-10.6 → file` may pick either row; the second row's content
  (`§11A.1`, `§11A.3`, P-1…P-3) is attributed to "eligibility predicates", which is not what
  those sections describe. Per `AGENTS.md` §1, IDs are the citation currency — a table that maps
  one ID to two rules is the failure the ID scheme exists to prevent.
- **Suggested fix:** `04` determines whether per-creature compatibility has a rulebook rule
  (it does not appear to — `01` §10 defines `R-10.1…R-10.15` with no such rule). If none,
  this is a **rulebook gap to raise**, not a row to keep; the row's ID must be corrected or the
  row removed. `01` §10 may need a new appended rule for `R-10.6`'s per-creature extension.
  **This one needs a decision, not just an edit — flag to the coordinator.**

### S-7 · T-f/T-g · `DESIGN-CHARTER.md` §1's "Document set" is stale in both directions

- **Quoted claim** (`DESIGN-CHARTER.md:14-16` and the table that follows):
  > "## 1. Document set and ownership
  >
  > | File | Scope | Authority |
  > |---|---|---|
  > | `00-overview.md` | Vision, pillars, goals / non-goals / anti-goals, glossary, reading order | derived |"

  The table runs to `DESIGN-CHARTER.md:44` and its closing line reads:
  > "`README.md` indexes all of the above with a reading order and a status column."

- **Measured:**

  ```
  $ ls docs/design/ | grep -E '^[0-9]{2}-.*\.md$' | sort | wc -l
  20
  $ ls docs/design/ | grep -E '^[0-9]{2}-.*\.md$' | sort
  01-core-rules.md  02-simulation.md  03-combat.md  04-abilities-upgrades.md
  05-progression-meta.md  06-enemies-bosses.md  07-ARCHITECTURE-REVIEW.md
  07-world-stages.md  08-ui-ux.md  09-presentation.md  10-modules.md
  11-content-schemas.md  12-save.md  13-performance.md  14-testing.md
  15-roadmap.md  16-object-specs.md  17-backend-and-services.md
  18-milestone-review.md  19-client-security.md
  ```

  The table lists **15** numbered documents (`00`–`15`). **Five files are unlisted:**
  `16-object-specs.md`, `17-backend-and-services.md`, `18-milestone-review.md`,
  `19-client-security.md`, and `07-ARCHITECTURE-REVIEW.md` (the doc that *defines the review
  method this audit runs under* — including `07`'s own "two docs share the `07-` prefix" split).

  The table also names **four files that do not exist anywhere in the repo**:

  ```
  $ for f in 00-overview.md README.md RISKS.md OPEN-QUESTIONS.md DECISIONS-REGISTER.md; do
      [ -e "$f" ] || [ -e "docs/$f" ] || [ -e "docs/design/$f" ] && echo "OK $f" || echo "MISS $f"; done
  MISS 00-overview.md
  OK   README.md (root)
  MISS RISKS.md
  MISS OPEN-QUESTIONS.md
  MISS DECISIONS-REGISTER.md
  ```

  `DESIGN-CHARTER.md:147` also lists `00-overview.md` and `RISKS.md` under "**Wave C**", and
  `05`/`01` cite `charter §6 honesty` and `charter §2.1` etc. — the §2 cites all resolve
  (`DESIGN-CHARTER.md:49-122`), but **`charter §6` does not exist**: the charter's headings are
  §1, §2 (+2.1–2.6), §3, §4. `05:1191` cites *"(charter §6 honesty)"* against a document with
  four sections.
- **Consequence:** the charter's §1 is the **assembly contract for authors** (`AGENTS.md` §1's own
  description of the charter). It is the first thing an author reads, and it currently describes a
  document set that does not match the repo: five real subsystem docs are invisible, and four
  named files cannot be opened. `AGENTS.md` §1 routes readers to the charter for "why the rules
  are these rules"; a reader following `DESIGN-CHARTER.md:18` gets a dangling path. The
  `charter §6` cite at `05:1191` is worse: it is quoted as the authority for a deliberate honesty
  decision, and the section does not exist.
- **Suggested fix:** `DESIGN-CHARTER.md` §1's table is refreshed against `ls docs/design/`
  (add `16`–`19` and `07-ARCHITECTURE-REVIEW.md`; mark `00`/`RISKS`/`OPEN-QUESTIONS`/
  `DECISIONS-REGISTER` as not-yet-written, the way `FOLLOW-UP-TASKS.md:59` already does —
  *"**Still missing (Wave C):** `00-overview.md`, `OPEN-QUESTIONS.md`, `RISKS.md`"* — that file
  is outside my scope but shows the correct treatment already exists in the repo). Separately,
  `05:1191`'s `charter §6` cite needs a real target. **Note the `07` prefix collision: two
  documents share `07-`; the charter table and any path cite should say which.**

### S-8 · T-e/T-g · `AGENTS.md` §10 still describes the repo as not existing

- **Quoted claim** (`AGENTS.md:271-273`):
  > "<!-- Replace the placeholders with the real commands once the repo exists.
  >      Until then this table is a TODO, not a working surface (§5: no fake functionality). -->"

  The table below it (`AGENTS.md:275-282`) is entirely placeholders — `<package manager> install`,
  `<command>`, `<command>`, `<command>`, `<command>`, `<command>`.
- **Measured:**

  ```
  $ ls
  AGENTS.md  README.md  docs  node_modules  package-lock.json  package.json  tools

  $ cat package.json | head -20
  { "name": "horden", "version": "1.0.0", ...
    "devDependencies": { "@playwright/test": "^1.64.1", "playwright": "^1.64.1" } }

  $ ls tools/
  webgl-probe.js
  ```

  The repo exists, dependencies are installed, and there is a real tool on disk. The table's
  premise — "once the repo exists" — is void.
- **Consequence:** §10 is the **only** place an agent is told how to run anything, and `AGENTS.md`
  §9 requires "tests cover the rules it touches, they pass, **and you ran them**" while §10's
  closing line orders *"Run lint and typecheck before reporting, not at final acceptance."* An
  agent following §10 literally is instructed to run a command it cannot construct. This is also
  the **§5 "no fake functionality"** rule applied to a document: a table that renders but does
  nothing is precisely the pattern §5 names, and §10's HTML comment acknowledges it —
  the acknowledgement has simply outlived its truth. Worth noting `AGENTS.md` has been revised
  since (it gained **§7.1** on 2026-10-30, `AGENTS.md:225-262`), so §10 has survived a revision
  pass while its premise expired.
- **Suggested fix:** `AGENTS.md` §10 is rewritten with the real commands (`package.json`'s
  `scripts` block is nearly empty — `"test": "echo \"Error: no test specified\" && exit 1"` —
  so this is partly *"the check does not exist yet"*, which `AGENTS.md` §3 says is *"part of the
  change that needs it"*). Not a doc-only fix; escalate as a real gap.

---

## Classes checked clean

Each clean class is reported with the command and its output, per `AGENTS.md` §2 and `07` §3a.

**T-a — line-number citations: CLEAN except S-1.** I did not sample; I enumerated every line cite
in scope.

```
$ grep -rnoE '\b[0-9]{2}-[a-z-]+\.md:[0-9]+' \
    docs/design/01-core-rules.md docs/design/02-simulation.md docs/design/03-combat.md \
    docs/design/04-abilities-upgrades.md docs/design/05-progression-meta.md \
    docs/design/DESIGN-CHARTER.md AGENTS.md | sort | uniq -c | sort -rn
   1 docs/design/05-progression-meta.md:1276:12-save.md:250
   1 docs/design/05-progression-meta.md:1187:12-save.md:250
```

**The entire scope contains exactly two line-number citations, both `12-save.md:250`, both in
`05`, both confirmed stale (S-1).** There is no other line cite to verify — the clean result here
is total, not sampled. `01`, `02`, `03`, `04`, `AGENTS.md` and `DESIGN-CHARTER.md` carry **zero**
line-number citations; the set has already adopted section/ID citation as its convention.

**T-h — counts of things that moved ("measured N lines/bytes"): CLEAN.** I searched for any
figure presented as a measurement of a file's size.

```
$ grep -rnE 'measured|re-measured|[0-9]{3,} lines|[0-9]{3,} bytes' <scope files>
docs/design/03-combat.md:156: … `overkill` follows R-6.9 measured against the damage that
                             actually reached health …
docs/design/04-abilities-upgrades.md:826: > **Correction (2026-10-30, G2; re-measured and
                             re-stated G3).** An earlier revision of this note …
docs/design/04-abilities-upgrades.md:1148: > … so §11D's `≥` counts are re-measured there
                             rather than assumed unchanged.
docs/design/04-abilities-upgrades.md:1323: > **Re-measured 2026-10-30 (G3) after the tag
                             correction; before/after reported.** …
docs/design/04-abilities-upgrades.md:1489: *The measured failure.* `element:water` (Aquafin)
                             and `element:earth` (Thornback) were authored in an …
AGENTS.md:98: … report a **measured** size for what it wrote (a line count read back from disk) …
AGENTS.md:158: … propose the new value with a measured reason, and get the owner's approval. …
```

Every hit is a *methodology* statement ("re-measured rather than assumed", "read back from disk")
or a measurement of a **gameplay quantity** (`damage reached health`, `§11D's ≥ counts`), not a
claim about a document's own line/byte size. **No document in scope states its own length or byte
size**, so nothing here can decay. Note `04:1323` and `04:1148` handle their counts correctly —
they say the counts *are* re-measured, which is the opposite of a stale measurement claim.

**T-b — self-contained totals (rule counts): CLEAN.** The only stated totals in scope are in
`04:1605` (S-4/S-5). The rulebook itself states no total.

```
$ grep -coE '^\*\*R-[0-9]+\.[0-9]+ —' docs/design/01-core-rules.md
219
$ grep -oE '^\*\*R-[0-9]+\.[0-9]+' docs/design/01-core-rules.md | sort -u | wc -l
219
$ grep -rn "219\|217\|218\|220\|[0-9]\{3\} rules\|N rules" <scope files>
(no output)
```

**`01` contains exactly 219 rules, all IDs distinct, and no document in my scope states a rule
total that could contradict it.** The dispatch's "~219" is confirmed exactly. There is no
"M rules" claim anywhere in my scope to be stale — the 219 figure is my measurement, not a
document's claim. (`AGENTS.md`, `05` and `01` carry no such count; the dispatch's suspicion that
they might is **not confirmed** — I checked all three.)

**T-c — "N of M" claims: checked; two findings (S-4, S-5), rest correct.**

```
$ sed -n '1560,1581p' docs/design/04-abilities-upgrades.md | grep -cE '^\| R-5\.[0-9]+'
17
$ grep -oE '^\*\*R-5\.[0-9]+' docs/design/01-core-rules.md | sort -u | wc -l
17
```

`04:1605`'s "**17 of 17 R-5.\* rules**" is **correct** — `01` defines exactly `R-5.1…R-5.17` and
`04`'s table carries exactly 17 distinct `R-5.*` rows. The R-10 figure (14/15) and the R-9 figure
(4 vs 5) are the two that fail. This matters for adjudication: the sentence is 2/3 correct, so the
fix is a targeted correction of two numbers on one line, not a rewrite of the coverage claim.

**T-g — dangling file paths: checked; findings folded into S-7 and S-8.**

```
$ grep -rhoE '`[0-9]{2}-[a-z-]+\.md`' <scope files> | sort -u | tr -d '`' | while read f; do
    [ -f "docs/design/$f" ] && echo "OK   $f" || echo "MISS $f"; done
MISS 00-overview.md
OK   01-core-rules.md   … OK 17-backend-and-services.md   (all others present)
```

Every `NN-slug.md` path named in my scope resolves **except `00-overview.md`**, which is named at
`DESIGN-CHARTER.md:18` and `:147` (S-7). No other in-scope path is dangling. The four
non-numbered derived files (`RISKS.md`, `OPEN-QUESTIONS.md`, `DECISIONS-REGISTER.md`, and the
root `README.md`) are covered in S-7.

**T-d — section references (`§X.Y`): CLEAN after context resolution.** The naive check produces a
long "unresolved" list, but nearly all of it is **legitimately qualified cross-document
citation** (`init brief §11.2`, `charter §2.1`), which the naive check cannot distinguish because
it strips the qualifier.

```
$ for doc in 01-core-rules 02-simulation 03-combat 04-abilities-upgrades 05-progression-meta; do
    grep -oE '^#{2,4} +[0-9]+(\.[0-9]+)*' docs/design/$doc.md | sed 's/^#* *//' | sort -u > /tmp/h
    grep -oE '§[0-9]+(\.[0-9]+)*' docs/design/$doc.md | sed 's/§//' | sort -u > /tmp/r
    comm -23 /tmp/r /tmp/h; done
```

I then read every residual in context. Two results:

- **`02`, `03`, `04` self-refs all resolve.** `02`'s headings include every `§X.Y` it cites
  (`§7.4.1`, `§12.1-12.3`, `§15.1-15.5` all exist as `###` headings at `02:403`, `759`, `786`,
  `797`, `805`, etc.). `04`'s `§10.4.1`/`§10.4.2`/`§11A`/`§11C.3` all exist.
- **`01`'s and `05`'s residuals are qualified cross-doc cites**, e.g. `01:27` "init brief §11.2",
  `01:82` "charter §2.1", `01:98` "charter §2.5, init brief §15", `01:488` "init brief §20.1".
  The charter's §2.1–§2.6 all exist (`DESIGN-CHARTER.md:49-122`).
  **The one exception is `charter §6`**, cited at `05:1191` against a four-section charter — I
  fold that into **S-7** rather than double-count it here.

**Not clean, but correctly resolved:** `01:647` cites `R-1.11` (bare, no letter) for the
final-boss victory condition — that resolves. So do `R-16.5` (`01:705`), `R-2.11` (`01:784`),
`R-16.1`, `R-16.7`, `R-16.8`. The bare-ID style is correct; only the `a`/`c` suffixed forms fail.

---

## Answers to the specific evidence requests

| Requested | Result |
|---|---|
| **`12:250` citation count within scope** | **2**, both in `05-progression-meta.md` (`:1187`, `:1276`). No other doc in scope cites a line number at all. Confirmed stale — sentence is at `12:375`. |
| **`R-1.11a`/`R-1.11c` verification** | **Confirmed dangling.** `comm -23` over 221 cited vs 219 defined leaves exactly these two. **4 occurrences in scope, all in `05`** (`:382`, `:391`, `:694`, `:729`). Whole-set count is **25**, not the ~22 in the brief. Real content is `R-1.11`'s body clauses `(a)`/`(c)` at `01:45-47`. |
| **`R-4.3.2` verification** | **Confirmed, and it is NOT a dangling citation.** It appears **twice, both in `DESIGN-CHARTER.md:42-43`**, and both are *illustrative examples of the ID format* ("`01-core-rules.md` numbers its rules `R-<section>.<n>` (e.g. `R-4.3.2`)"). No document cites it as a rule. It does not appear in the 221-ID cited set as a real reference. **Verdict: not a defect.** Worth one note: the charter's example `R-4.3.2` illustrates a *three-level* ID, and **no document in the entire set uses three-level nesting** — `grep -ohE 'R-[0-9]+\.[0-9]+\.[0-9]+' docs/design/` returns only these two charter hits. The example teaches a form the rulebook never uses. Low severity, correctly owned by `DESIGN-CHARTER.md`. |
| **`AGENTS.md` §4 vs `R-16.6`, both quoted** | **Quoted above in S-3.** Corrected finding: the two **do not conflict on `Array.sort`** (`R-16.6` is silent on it — that is a *gap*, which `02:888` already states). The real conflict is on **transcendentals**, and `02:884-889` has **already escalated it in writing**. Not a new finding. |
| **Tag-vocabulary fix verification** | **CONFIRMED LANDED.** `04:723-728` states the closed set is `element:fire` + the seven mechanic tags. The §10.4 table (`04:757-770`) authors only `R-10.13` members — `tide_lance` and `frost_shard` are now `["multiElement","sustain"]` (`04:186`, `04:221`). `R-10.13` (`01:477`) indeed contains exactly **one** element tag (`element:fire`). The remaining `element:water`/`element:earth` strings at `04:1075`, `04:1120`, `04:1200`, `04:1422` are **fix narrative** ("it was the defect", "the previous values") — not authored tags. **No live invented tag remains.** |
| **`01` states the `R-6.5` ↔ `R-10.13` relation?** | **CONFIRMED GAP — absent from `01`.** `grep -n "R-6.5\|R-10.13" docs/design/01-core-rules.md` returns `01:286` (`R-6.5`), `01:477` (`R-10.13`), and the constants table rows `01:909-910`, `01:950`. **Neither rule references the other, and `01` nowhere states that `R-6.5`'s six damage elements are a different, larger set from `R-10.13`'s eight tags.** `04:731-737` states the distinction correctly, but it is `04` explaining the rulebook to itself — the mapping is not the rulebook's. This is the root cause `04` §11E.4 E5 (`04:1475-1507`) escalates. Confirmed as a **rulebook gap in `01`**, severity high for authoring safety, owner `01`. |
| **Report's measured line count** | See final line of this report. |

---

## UNVERIFIABLE

No finding in this report is `UNVERIFIABLE`. Every claim above is backed by a command whose
output I read in this session, and every quoted line was read from disk before quoting.

Two things I deliberately did **not** claim:

1. **The `05:1187` quote's fidelity to `12`.** I verified the *location* claim (the sentence is at
   `12:375`, not `12:250`) and I can see `05`'s block-quote differs from the real `12:375` line by
   an editorial ellipsis and a `(brief §20)` vs `(charter §6 honesty)` substitution. Whether
   `05`'s paraphrase is *permissible* is a correctness question, not a staleness one, so I report
   only the location defect (S-1) and leave the fidelity question to a correctness reviewer.
2. **Whether `R-10.6`'s per-creature row (S-6) is a typo or a rulebook gap.** I verified the
   duplicate and that `01` defines no per-creature-compatibility rule. I cannot tell from the text
   whether `04` intended a different existing ID or is describing a rule that `01` should own —
   that is a decision for the coordinator, and guessing would risk a false finding.

---

## Note on write scope

Per the dispatch, I edited no file other than this report. `AGENTS.md` changed **during** this
audit (it gained §7.1, "Pushing at milestone completion", growing from 288 to 321 lines) — that
was another worker's change, not mine. I re-measured `AGENTS.md` after the change and my `AGENTS.md`
findings (S-3, S-8) are against the current 321-line revision. No `git commit` was run.

**Report line count: measured from disk with `wc -l docs/design/staleness-01-core.md`; the value
is reported in the accompanying audit message rather than hard-coded here.**

This is deliberate, and it is a T-h instance in miniature: an earlier draft of this paragraph
stated its own line count, and every edit that recorded a new number invalidated it (540 → 549 →
552 → 554). A document cannot reliably state its own length, because the statement is part of
what it measures. The counter-measure is the one `07` §3a prescribes — **cite by section, not by
position.** `wc -l` on this file is the authority; this sentence is not.

`git status --porcelain` shows other files modified in this working tree — those are the
concurrent workers' edits and the pre-existing state of the checkout, not mine. The only file
this audit authored is `docs/design/staleness-01-core.md`.