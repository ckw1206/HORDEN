# Hand-off: `16-object-specs.md` → the owner of `11-content-schemas.md`

**Date:** 2026-10-30 · **Author:** the `16` worker · **Scope:** cross-document reference repair.
**Files this worker changed:** `docs/design/16-object-specs.md` (all), `docs/design/10-modules.md` **§7.8 only**.
**Files this worker did NOT change, and must not:** `09-presentation.md`, `11-content-schemas.md`, `15-roadmap.md`, `01-core-rules.md`, `06`, `07`, `04`, `03`.

This note exists because `11` §5.18 contains **nine citations to `16` `D-*` ids** and **six citations to `16` `IV-*` ids** that resolved to nothing on disk before this change. `16` has been fixed so they resolve. Two items below need action **from `11`'s owner**, and one is a **correction of a stale claim inside `11` itself**.

Run these to verify the state this note describes:

```bash
grep -c 'D-[0-9]' docs/design/16-object-specs.md          # was 0 before the fix
grep -o '\bD-[0-9]*' docs/design/11-content-schemas.md | sort -u
grep -n 'D-16\|D-17\|D-1\b' docs/design/11-content-schemas.md
```

---

## 1. The `D-*` mapping — every cited id now has a real target

`16` §10 now gives every Deferred item a permanent `D-<n>` id, and every id `11` cites resolves. **The id is not the position**: items 14–17 deliberately carry ids `D-16`, `D-17`, `D-14`, `D-15`, because `11` had already used `D-16` for the boss-name discrepancy and `D-17` for `grunt_melee`. Do not renumber those four to restore positional neatness — it would silently repoint two live citations in `11`.

| `11` cites | `16` target item | Does `11`'s meaning match? |
|---|---|---|
| `D-1` (×5) | `D-1` — `OBJ_MESH_HEIGHT_FRAC_DEFAULT` | **Yes.** `11:1333`, `:1469`, `:1499`, `:1557`, `:1870` all use it to derive `visualBoundsM.height`. Matches exactly. |
| `D-4` (×1) | `D-4` — the shared player placeholder extents (`OBJ_PLAYER_*`) | **Yes.** `11:1468` cites it as "shared player extents" for `emberling`'s `visualBoundsM`. Matches. |
| `D-5` (×1) | `D-5` — ownership of the object spec record (§1.3) | **Yes.** `11:1303` cites it for the §11.3a schema-move recommendation. Matches. |
| `D-6` (×3) | `D-6` — the table stays document data, not a runtime registry (§2.4) | **Yes.** `11:1303`, `:1549`, `:1611`, `:1618` cite it for exactly that. Matches. |
| `D-7` (×1) | `D-7` — the FBX/import toolchain | **Yes.** `11:1341`, `:1561`, `:1874` cite it as "defers the FBX toolchain". Matches. |
| `D-9` (×5) | `D-9` — no enemy `modelId` is fixed | **Yes.** `11:1511`, `:1515`, `:1418`, `:1560` cite it for `basic_crawler.modelId: "TBD"` / missing `modelId` values. Matches. |
| `D-10` (×4) | `D-10` — no other `modelId` is fixed | **Yes.** Same usage as `D-9`, for the remaining objects. Matches. |
| `D-16` (×3) | `D-16` — `guardian_rootbeast` vs `guardian_verdant` | **Yes.** `11:1875` says "the name discrepancy `16` **D-16** escalated". Matches. |
| `D-17` (×3) | `D-17` — `grunt_melee` is off-roster | **Yes.** `11:1497` says "`16` **D-17** records as NOT on the MVP roster"; `:1511`, `:1515` use it the same way. Matches. |

**No cited `D-*` id had to be reported as "no sensible target".** Every one of the nine maps to exactly one item, and the mapping is the one `11` clearly means. `D-2`, `D-3`, `D-8`, `D-11`–`D-15` and `D-18`–`D-23` are not cited by `11`; they are defined anyway so the list is complete and any future citation resolves.

**Two ids are deliberately *not* adjacent-valued, and this is the one thing a reviewer may flag as an error when it is not.** `11` uses `D-16` for the boss name and `D-17` for `grunt_melee`. `16`'s list positions 14 and 15 are `guardian_rootbeast` and `grunt_melee`, so those carry `D-16`/`D-17`, and positions 16/17 (`orb primitive`, `heal_globe size`) carry `D-14`/`D-15`. `16` §10 states this explicitly. **Semantics win over ordering**, per `AGENTS.md` §1 (ids are permanent, never renumbered).

---

## 2. The `IV-*` gate — `11`'s citation was to a definition site that did not exist, and now does

`11` §5.18.1(4) asserts, as fact:

> **The intake *procedure*** — accepted formats, the conversion steps C1–C11, and the rejection gate IV-1…IV-13 — is **`16` §7.3/§7.4** … `16` §7.4 already names the rules; this document **does not duplicate them**.

**That was false on disk.** `16`'s only `IV-` ids were `IV-14`/`IV-15` (§7.2), and `IV-1`…`IV-13` were named nowhere in any document. So `11` §5.18.4's validation table cited `16` **IV-1**, **IV-2**, **IV-5**, **IV-10**, **IV-12**, and `16` §8.2 cited **IV-6** — six citations to nothing, including the load-bearing intake gate.

**Fixed in `16`, not in `11`.** `16` §7.4 is now the definition site and defines **IV-1…IV-15** with real checks, real failure codes and real named rules. `16` §7.3 and §7.4 now sit exactly where `11` §5.18.1(4) says they do, so `11`'s existing sentence is **now true and needs no edit**.

### Why the checks belong in `16` and not in `09` §11.5

This is the part to confirm, because `11` §5.18.1(4) also says "a forthcoming `09` §11 intake section" owns them. **`09` cannot own them.**

`09` §11.5 (read at `09-presentation.md:656-687`) is a **per-source-file** gate: it validates a GLB against its *declared class*. Its §11.5.2 table has fourteen rows — units, forward axis, pivot, clips, triangle/material/texture/bone caps, IP, format — and **none of them can answer "is this the right object for the right record?"**, because `09` carries no roster and no `ObjectSpec` records. That is precisely the gap `16` exists to close, and `16` §1.1 says so.

So the split `16` §7.4 now states is:

| Question | Owner |
|---|---|
| Is the file a conforming GLB *at all*? | `09` §11.3 + §11.5.2 |
| Is it the *right object*, at the right size, for the right record? | **`16`** — IV-1…IV-15 |

**No duplication.** IV-6/IV-7/IV-8/IV-9 are *routed* to `09`'s codes (`TRIANGLES_OVER_BUDGET`, `MATERIALS_OVER_LIMIT`, `BONES_OVER_LIMIT`, `TEXTURE_*`), not redefined — the row says "routed to `09`'s code". IV-4 cites `09`'s `CLIP_MISSING`/`CLIP_UNMAPPED`. Only the checks that genuinely need the roster are `16`-owned.

### The IV ids `11` cites, and what each now means

| `11` cites | `16` IV id | What it checks |
|---|---|---|
| `11:1333`, `:1536`, `:1870` — `IV-10` | **IV-10** | silhouette ≥ collider, **per object** (the per-object binding of `09` §11.5.2's class-level `SILHOUETTE_SMALLER_THAN_COLLIDER`) |
| `11:1528`, `:1323` — `IV-12` | **IV-12** | `collisionShape.ruleId` names a real `R-*`; `"TBD"` is a hard error |
| `11:1531` — `IV-5` | **IV-5** | boss clip set complete / non-boss carries no boss clip |
| `11:1532` — `IV-1`, `IV-2` | **IV-1**, **IV-2** | pivot is feet centre; forward is `+Z` |

(`11:1340`, `:1519`, `:1545` refer to the range `IV-1…IV-13` generically — that range is now real.)

**Action for `11`'s owner: none required.** Every citation resolves and every §5.18.4 row's behaviour matches the `16` row it cites. The one optional edit is cosmetic — `11` §5.18.1(4)'s phrase "and, per `15-roadmap.md` §3.3, a forthcoming `09` §11 intake section" now overstates `09`'s role; the gate is `16` §7.4's. That is `11`'s call.

---

## 3. Correction: `11` §5.18 item 23 is stale on one point

`11` §5.18 item 23 (`11-content-schemas.md:1558`, `:1871`) states:

> **`16` D-7 likewise cites a "`09` §11.4.4" that does not exist.**

**`09` §11.4.4 does exist.** Verified:

```bash
grep -n '^#\{3,4\} 11\.4\.4' docs/design/09-presentation.md
# 643:#### 11.4.4 Toolchain
```

It is titled **"Toolchain"**, and `16` §7.1's table cites it for exactly that ("The toolchain | `09` §11.4.4"). **The citation is correct and is not stale.** `11`'s item 23 also says `16` §5 carries a stale `§11.7 (placeholder strategy)` pointer; `16` now cites `§11.10` there (`§11.7` is Texture compression), so that half of the note is also out of date.

**Action for `11`'s owner:** amend item 23's two `16`-related clauses. The rest of item 23 — the eight stale pointers inside `09` itself — is **verified correct** and remains `09`'s to fix. `16` made no edit to `09`.

`16` §10 `D-7` records this disagreement explicitly so it is not silently resolved in either direction.

---

## 4. What `11` may still want to know

- **`16` §7.2 grew two subsections** (§7.2.1, §7.2.2) so `IV-14`/`IV-15` have a precise home. `11`'s references to "§7.2's IV-14/IV-15" still read correctly.
- **`16` §10's items renumbered** to a contiguous 1–23 (a stray `0.` item sat between 2 and 3). `11` cites the list **by `D-*` id, never by position**, so this renumber is invisible to `11`. If any `11` text cites "`16` Deferred 25" or similar, note that `11`'s own Deferred list is separate and unchanged.
- **`16` §8.1's `basic_enemy` count was corrected 3 → 2.** `11` does not cite that cell, but if any `11` text depends on `16`'s roster totalling 18, it still does: 3+2+1+1+1+2+2+3+2+0+1 = 18.
- **`16` §4.6's orb rows now print `aabb` as the collision kind** (was `sphere`, contradicting its own justification). `11` §5.18.3's worked records use `capsule` for other objects and are unaffected; if `11` ever authors an orb record, the kind is `aabb` with `ruleId: "R-2.7"`.
- **`16` §3.2's `explosive_enemy`/`summon` clip narrowing is now labelled as a *requested* `09` §11.3 amendment** (`D-20`), not an accomplished fact. `16` §2.3 makes `requiredClips` derived from `09`, and only `09` may change that contract. If `11` §5.18's validator enforces `requiredClips` against `09` §11.3, it will reject a legal `explosive_bloom` record until `09` rules. **Flagging, not asking `11` to change**: the fix belongs to `09`.

---

## 5. Nothing was invented

Per `AGENTS.md` §5, this hand-off contains **no invented id, no invented `modelId` and no invented section target**. Every `D-*` id maps to an item that already existed in `16`'s Deferred list; every `IV-*` id maps to a check that `16`'s prose already described; the one unresolvable claim found (`11` item 23's "`09` §11.4.4 does not exist") is **reported above as a correction, not papered over by editing `09`**.