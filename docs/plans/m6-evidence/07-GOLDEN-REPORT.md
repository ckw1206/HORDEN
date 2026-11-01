# M6-GOLDEN — `golden.bin` regeneration report, 2026-11-01

**Worker:** `m6-golden` (shared `task-11`). **Brief:** regenerate `tests/fixtures/replays/golden.bin`
after `m6-b1`'s rule change, and **prove that only the hash field moved**.
**Governed by:** `docs/plans/m6-evidence/05-GOLDEN-TAPE-DECISION.md` (read in full) and
`AGENTS.md` §6 (evidence over claims).

**Verdict: REGENERATION, not a finding.** The control passed. Exactly 8 bytes changed — the
`expectedHash` field at `[38, 46)` — and no other byte of the 370-byte fixture moved. Full suite
9 files / 53 tests green.

**Environment:** branch `dev`, HEAD `80486e97bc4f10b8a1125376fa8431aff3bc206f`, clean tree at start
(`git status --porcelain` empty).

---

## 1. The format lock, decoded first (so "the hash field" is a measured offset, not a guess)

The claim "only the hash field moved" is only meaningful if the hash field's byte range is
**known independently**. It is not taken from a comment; the layout was re-derived from the writer
in `tests/harness/tape.ts` (`encodeTape`, little-endian) and then **re-parsed from the file itself**:

| Region | Bytes `[start, end)` |
|---|---|
| Config prologue (`mode` u8, `difficulty` u8, `creatureId` len-prefixed u8+str, `reduceMotion` u8) | `[0, 16)` |
| Magic `HRDT` u32, format version u16, `runSeed` u32 | `[16, 26)` |
| `contentVersion` u16 len + UTF-8 | `[26, 38)` |
| **`expectedHash` (lo u32, hi u32)** | **`[38, 46)`** |
| `frameCount` u32 | `[46, 50)` |
| 8 × frame (`x,y,yaw,pitch` f64 ×4, `buttons` u16, `pressed` u16, `seq` u32 = 40 B each) | `[50, 370)` |

Independent re-parse of the committed bytes confirmed the offset:

```
prologue: mode=classic difficulty=Normal creatureId='fix_creature' reduceMotion=False -> ends at 16
tape: magic=0x48524454 (HRDT) ver=1 runSeed=0x5eed0001 contentVersion='fixture-v0'
contentVersion string occupies [26, 38) ; it ends at 38
expectedHash field = [38, 46) -> value 9764350337574597099
next field (frameCount) = 8 at [46, 50)
hash field offset derived by re-parse = 38; matches [38,46) = True
```

The parse consumes **all 370 bytes with 0 trailing bytes**, so the layout is fully accounted for —
there is no unexamined region of the file where a silent change could hide.

---

## 2. Before-state, recorded

```
$ wc -c tests/fixtures/replays/golden.bin
     370 tests/fixtures/replays/golden.bin

$ git hash-object tests/fixtures/replays/golden.bin
8c461936c3c8dbc909a3e5423e0da0385cc8185c

$ shasum -a 256 tests/fixtures/replays/golden.bin
1ff76946c9915b7c320a5be533f41b6b339f829efa7a9ed24ce2ad4f7c97a03e  tests/fixtures/replays/golden.bin
```

Header bytes, before (`hexdump -C`, offsets `0x20`–`0x2f` show the hash field):

```
00000020  75 72 65 2d 76 30 85 34  47 76 64 1d 13 c2 08 00  |ure-v0.4Gvd.....|
```

`85 34 47 76 64 1d 13 c2` little-endian = `13984553585233835141n` — **the recorded old hash**,
matching the value the red tests reported as "expected".

### 2.1 Which command is which, and why both

- **`git hash-object` = Git's blob object id: SHA-1 over `"blob <len>\0" + <content>`.** It is the
  hash that decides whether Git considers the file changed and what lands in the commit — it is the
  hash that *matters to the repository*. It also sees the length prefix, so a pure length change
  cannot hide behind identical content.
- **`shasum -a 256` = SHA-256 over the raw file bytes, with no framing.** It is the hash of what is
  actually on disk, independent of Git's object format and independent of the index.

**Why both.** `task-11` records that the coordinator once used `shasum` where `git hash-object` was
required and nearly filed a false finding. The two answer different questions and can legitimately
disagree — `git hash-object` is not derivable from `shasum -a 256` and vice versa. Reporting only
one leaves an auditability gap: `shasum` alone cannot confirm the *committed object* changed, and
`git hash-object` alone cannot confirm the *on-disk bytes* outside Git's view. Both moved here, so
the change is real in both framings — and neither is a restatement of the other.

---

## 3. The red state was reproduced, not quoted

```
$ pnpm exec vitest run tests/determinism
 Test Files  3 failed | 6 passed (9)
      Tests  3 failed | 50 passed (53)

 FAIL  tests/determinism/golden-tape.test.ts > the committed golden.bin is byte-identical to a fresh build
 FAIL  tests/determinism/replay.test.ts:48 > replaying the tape reproduces its recorded expectedHash exactly
   AssertionError: expected 9764350337574597099n to be 13984553585233835141n
 FAIL  tests/determinism/store-fold.test.ts:107 > the committed golden tape's expectedHash encodes the store fold
   AssertionError: expected 9764350337574597099n to be 13984553585233835141n
```

The numbers match the brief exactly: old `13984553585233835141n`, new `9764350337574597099n`.

---

## 4. The control — taken BEFORE writing, which is the strongest form

Rather than regenerate and then check for collateral damage (too late if there is any), the fresh
build was compared against the **unmodified committed file first**, via a temporary read-only probe
under `tests/determinism/` (since removed — `git status` confirms the directory is back to its
10 tracked files):

```
committed.len=370 fresh.len=370
DIFFERING_OFFSETS=[38,39,40,41,42,43,44,45]
DIFFERING_OFFSETS_OUTSIDE_[38,46)=[]
HASH_RANGE_OLD=85344776641d13c2
HASH_RANGE_NEW=eb7199f5e5f08187
```

**This is the decisive evidence, and it precedes the write.** If the struct layout, the tape bytes or
any *input* had changed, an offset outside `[38,46)` would have appeared here and the job would have
stopped as a finding. Offsets outside the hash field: **none**.

The generator was also confirmed to be a pure function (three consecutive builds produced identical
bytes, length 370), so "the file now equals the generator's output" is a stable statement and not a
lucky draw.

---

## 5. Regeneration

```
$ WRITE_GOLDEN=1 pnpm exec vitest run tests/determinism/golden-tape.test.ts
 ✓ tests/determinism/golden-tape.test.ts (1 test) 7ms
 Test Files  1 passed (1)
      Tests  1 passed (1)
```

This is the exact command the fixture's own header prescribes. Both halves of `14` §6.5's condition
are met (`05-GOLDEN-TAPE-DECISION.md` §2): it is a **rule** change, and it was **not** run to make a
red test green — the property assertions already passed before it.

---

## 6. After-state and the byte-diff scope proof

```
$ wc -c tests/fixtures/replays/golden.bin
     370 tests/fixtures/replays/golden.bin          <- SIZE UNCHANGED

$ git hash-object tests/fixtures/replays/golden.bin
abdb00344d84b47ec739fabee27b266a9a149cb0

$ shasum -a 256 tests/fixtures/replays/golden.bin
cb93a20103cdf470d97d024b3f7339ae67ce5c1c897fcfbdb89c2d6eb09eecac  tests/fixtures/replays/golden.bin
```

Header bytes, after (`0x20`–`0x2f`):

```
00000020  75 72 65 2d 76 30 eb 71  99 f5 e5 f0 81 87 08 00  |ure-v0.q........|
```

`eb 71 99 f5 e5 f0 81 87` little-endian = `9764350337574597099n` — **the value a fresh replay
actually produces**. The fixture records reality; it was not nudged to an arbitrary number.

### 6.1 The diff, by command (not by eye)

```
$ cmp -l /tmp/golden.before.bin /tmp/golden.after.bin
    39 205 353
    40  64 161
    41 107 231
    42 166 365
    43 144 345
    44  35 360
    45  23 201
    46 302 207
$ cmp -l ... | wc -l
       8
```

Eight lines, `cmp`'s offsets **1-based**: `39..46`. Converted to 0-based that is `38..45` — precisely
the `expectedHash` field `[38,46)` derived in §1. (`cmp` exits 1 on difference, which is expected and
is why the earlier invocation's output was truncated.)

Belt-and-braces, computed over the raw bytes:

```
before length = 370
after  length = 370
length unchanged = True
differing 0-based offsets = [38, 39, 40, 41, 42, 43, 44, 45]
differing count = 8
hash field range = [38, 46)  len 8
differing offsets OUTSIDE hash field = []
CONTROL PASSES (only hash moved) = True

before[30:50] = 78747572652d763085344776641d13c208000000
after [30:50] = 78747572652d7630eb7199f5e5f0818708000000
old expectedHash (LE u64) = 13984553585233835141
new expectedHash (LE u64) = 9764350337574597099
tail [46:] identical = True
head [:38] identical = True
```

### 6.2 Confirmed against `HEAD` as well

Doing the comparison against the committed blob (not just my own copy) closes the loop — it proves
the "before" copy *was* HEAD:

```
$ git show HEAD:tests/fixtures/replays/golden.bin > /tmp/golden.head.bin
HEAD blob: 370 bytes, git hash-object: 8c461936c3c8dbc909a3e5423e0da0385cc8185c
HEAD-vs-before differing bytes: 0        <- my before-copy IS the committed blob
$ cmp -l /tmp/golden.head.bin tests/fixtures/replays/golden.bin
  offset(0-based) 38  HEAD=205  NOW=353
  offset(0-based) 39  HEAD=64   NOW=161
  offset(0-based) 40  HEAD=107  NOW=231
  offset(0-based) 41  HEAD=166  NOW=365
  offset(0-based) 42  HEAD=144  NOW=345
  offset(0-based) 43  HEAD=35   NOW=360
  offset(0-based) 44  HEAD=23   NOW=201
  offset(0-based) 45  HEAD=302  NOW=207
```

HEAD→working differs at `38..45` and nowhere else. `git diff --stat` reports
`Bin 370 -> 370 bytes` — the size field itself confirms no growth or truncation.

### 6.3 Every input and metadata field is unchanged

Re-parsed from the regenerated file: `mode=classic`, `difficulty=Normal`,
`creatureId='fix_creature'`, `reduceMotion=false`, magic `0x48524454` (`HRDT`), format version `1`,
`runSeed=0x5eed0001`, `contentVersion='fixture-v0'`, `frameCount=8`. Identical to §1's before-parse.

The tape bytes `[50, 370)` — all 320 of them, every f64 input component — are **byte-identical**
(`tail [46:] identical = True` covers them; `[46,50)` is `frameCount` and `[50,370)` is the frames).

---

## 7. Before/after, side by side

| | Before (HEAD `80486e97`) | After (working tree) |
|---|---|---|
| Size | 370 bytes | **370 bytes** (unchanged) |
| `git hash-object` (blob SHA-1) | `8c461936c3c8dbc909a3e5423e0da0385cc8185c` | `abdb00344d84b47ec739fabee27b266a9a149cb0` |
| `shasum -a 256` (raw SHA-256) | `1ff76946c9915b7c320a5be533f41b6b339f829efa7a9ed24ce2ad4f7c97a03e` | `cb93a20103cdf470d97d024b3f7339ae67ce5c1c897fcfbdb89c2d6eb09eecac` |
| `expectedHash` (LE u64 @ `[38,46)`) | `13984553585233835141` | `9764350337574597099` |
| hex @ `[38,46)` | `85344776641d13c2` | `eb7199f5e5f08187` |
| Bytes changed outside `[38,46)` | — | **0** |

**Hash movement is auditable and explained:** every byte that moved encodes exactly one number —
the `R-16.5` digest — and that number moved because B1's rule change made the player move, so the
position is now folded into the digest. A digest that had *not* moved across that change would mean
position is not folded, which would be the worse defect.

Both hashes were re-measured **after** all test runs and are unchanged (no drift from the suite):
`abdb00344d84b47ec739fabee27b266a9a149cb0` / `cb93a201...9eecac`, 370 bytes.

---

## 8. Full determinism suite — green

```
$ pnpm exec vitest run tests/determinism
 Test Files  9 passed (9)
      Tests  53 passed (53)
   Duration  940ms
```

The brief required 9 files / 53 tests. Every file passed; no test was skipped, weakened or altered —
`git status` shows `tests/determinism/` untouched.

The three previously-red tests now pass:

```
✓ golden-tape.test.ts > the committed golden.bin is byte-identical to a fresh build (format lock is stable)
✓ replay.test.ts > replaying the tape reproduces its recorded expectedHash exactly (02 §10.3, R-16.5)
✓ store-fold.test.ts > the committed golden tape's expectedHash encodes the store fold
```

---

## 9. The property controls, re-run specifically

These are what prove the regeneration did **not** launder a broken property. Each was run in
isolation (`-t`), so a pass is that test passing, not a suite-level average.

```
$ pnpm exec vitest run tests/determinism/replay.test.ts -t "vacuity"
 ✓ the vacuity control: a mutated tick produces a DIFFERENT hash (14 §6)
 Test Files  1 passed (1) | Tests  1 passed | 6 skipped (7)

$ pnpm exec vitest run tests/determinism/replay.test.ts -t "diverges"
 ✓ a tape with an extra input frame diverges — inputs are actually consumed
 Test Files  1 passed (1) | Tests  1 passed | 6 skipped (7)

$ pnpm exec vitest run tests/determinism/replay.test.ts -t "never calls stepSimulation"
 ✓ a harness that never calls stepSimulation cannot hash like a real replay
 Test Files  1 passed (1) | Tests  1 passed | 6 skipped (7)

$ pnpm exec vitest run tests/determinism/replay.test.ts -t "refuses to replay"
 ✓ refuses to replay a tape against content with a different version (R-16.8)
 Test Files  1 passed (1) | Tests  1 passed | 6 skipped (7)
```

And the store fold's discriminating half — **`expect(empty.hash).not.toBe(fixture.header.expectedHash)`**
still holds, so the fold is still load-bearing and was not rendered vacuous by the new recorded value:

```
$ pnpm exec vitest run tests/determinism/store-fold.test.ts
 ✓ a world with entities in real stores hashes differently from an empty world
 ✓ the store fold is load-bearing: one changed =hashed field changes the hash
 ✓ removing one seeded entity from a store changes the hash
 ✓ two replays of the seeded world hash identically (determinism holds with a non-empty world)
 ✓ the committed golden tape's expectedHash encodes the store fold
 Test Files  1 passed (1) | Tests  5 passed (5)
```

**Why this matters (the falsification test per `AGENTS.md` §6):** if regeneration had recorded a
constant, or a value that the fold could not distinguish from an empty world, the vacuity control
would fail and the store-fold discriminating half would fail. Both pass. The property is intact
**independently of the recorded value** — which is exactly the check that distinguishes a
regeneration from a green-washing.

---

## 10. Script, lint, typecheck

```
$ pnpm run test:determinism
 Test Files  9 passed (9)
      Tests  53 passed (53)

$ pnpm run lint
✔ no dependency violations found (273 modules, 1043 dependencies cruised)
Checking formatting...
All matched files use Prettier code style!

$ pnpm run typecheck
> tsc --noEmit          (no output, exit 0)
```

---

## 11. Write scope — respected

```
$ git status --porcelain
 M tests/fixtures/replays/golden.bin
?? src/sim/spawn/spawn-drain.ts
```

- **`tests/fixtures/replays/golden.bin`** — mine, the single intended change.
- **`src/sim/spawn/spawn-drain.ts`** — **not mine.** It is untracked, appears in B2's scope, and its
  mtime (`10:02:25`) is *after* my fixture write (`10:01:36`). I did not create, read-for-edit, or
  modify it. Flagged here so the Lead does not attribute it to this task, and so it is not swept into
  a commit with the fixture.
- **`tests/headless/**`** — untouched (`git status tests/headless` empty).
- **`tests/determinism/**`** — untouched; the two temporary read-only probes were removed and the
  directory holds its original 10 files. No assertion was commented out, weakened, or given a new
  expected value.

Two temporary probe files were written to `tests/determinism/` (permitted scope), used for the
pre-write controls, and deleted; their removal is confirmed by `git status --porcelain`, which shows
no additions there.

---

## 12. What I could NOT verify / assumptions

Stated plainly, per §6:

1. **I did not independently verify B1's rule change is correct.** I verified the *consequence* — the
   digest moved, and it moved because the replay now produces a different hash. That B1's movement
   logic satisfies `R-1.9`/`R-1.10` is B1's claim and B2/`src` territory, outside my scope and
   outside what this task can establish. My control proves the fixture was not the thing that
   changed beyond its hash field; it does not certify the rule.
2. **`git hash-object` here hashes the working-tree file and the HEAD blob, neither of which is
   staged.** I did not run `git add`, so I have not verified what the *index* would record. The
   content is what it is; staging is the Lead's act.
3. **Nothing was committed.** Per `AGENTS.md` §7 the owner/coordinator runs git operations. The
   fixture's header requires the new bytes be committed **with the rule change in the same commit** —
   that is a hand-off obligation, not something I performed. If `golden.bin` is committed separately
   from B1's `src` change, the fixture's own rule is violated.
4. **The pre-write probe was a temporary file, not a committed test.** The byte-scope control is
   therefore *evidence from this session*, not a regression guard that will fail in future if someone
   later changes the layout. Task 6 of my brief (a durable assertion that only the hash field may
   move across a regeneration) was not listed as in scope, so I did not add it. If the Lead wants
   that control to persist, it should be a follow-up: it is a real gap, and the honest characterisation
   is that this control currently protects one regeneration, not the next one.
5. **I did not run the full `pnpm run test` suite or the browser suite.** The brief listed the
   determinism suite, the script, lint and typecheck. A wider run would also touch B2/B3's
   in-flight work and produce noise not attributable to this change.

---

## 13. Conclusion

The three failures were **value comparisons against a recorded fixture**, and the recorded value
legitimately moved because a rule changed. The regeneration is honest, and the evidence that it is
honest is the byte-diff: **8 bytes changed, all inside `[38,46)`, the `expectedHash` field; 362 bytes
unchanged; length unchanged at 370.** The struct layout, the tape bytes, and every input field are
byte-identical to HEAD. Every property control passes independently of the recorded value.

**This is a regeneration. It is not a finding.**