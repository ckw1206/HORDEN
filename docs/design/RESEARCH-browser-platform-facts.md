# Research — browser/platform facts and dependency pinning for HORDEN

Agent: research. Date: 2026-10-31 (all checks performed 2026-10-31, UTC 03:59–04:30).
Method: primary sources via `curl` (npm registry JSON, W3C/WHATWG specs, MDN) and `web_fetch`.
**`web_search` is UNAVAILABLE** in this session (fails with "no API key for DEEPSEEK_API_KEY");
it was not used. Every row below was fetched with a URL recorded.

> **Status of this document.** A research answer that contradicts the design set is an
> **ESCALATION, not an edit** (`AGENTS.md` §8, §10.1). This file reports findings only — it
> changes no other file, and every CONTRADICTS row below is written as an escalation addressed
> to the coordinator, with the quoted design line and the measured reality.

**Headline:** the dependency set is **internally consistent today** — **no peer-dependency
conflict exists** across IR-10's set. **Three findings contradict something:**
1. **`08` §10.5.1 calls `Esc` "interceptable" — for the pointer-lock path that is wrong.** The
   Pointer Lock spec makes the unlock gesture *mandatory and uninterceptable*
   (`"A default unlock gesture must always be available"`). The architecture in §10.3 is still
   **correct**; the wording is not. → **E-12.**
2. **Rapier's cross-platform determinism is an opt-in Cargo feature (`enhanced-determinism`),
   incompatible with `simd8`, and conditional on matching `block-solver`/f32-vs-f64** — it is not
   a default property. The design's `R-16.5` hedge is right; it should name Rapier explicitly.
   → **R-15.1.**
3. **`19` §D1's WASM token uncertainty can be closed now, from the specification:** the required
   token is **`'wasm-unsafe-eval'`**; **`'unsafe-eval'` is never required for WASM** and MDN warns
   it *overrides* the narrow token, so adding it is a net widening. → **E-5.**

Two things the design does **not** currently cover: `12-save.md` is **silent on
`navigator.storage.persist()`** while durable data is *evictable best-effort by default* (→ **E-9**),
and `@react-three/drei` — pinned by IR-10 — is by far the largest third-party code surface in the
set (**20 runtime deps**, including `hls.js` and `@mediapipe/tasks-vision`).

## Summary table

| # | Question | Answer | Source (URL) | Confirms/Contradicts design? |
|---|---|---|---|---|
| R-1 | `@dimforge/rapier3d` latest, license, deps, cadence, determinism claims | `0.21.0`, `Apache-2.0`, **zero** deps, published `2026-09-25T08:43:56Z`; 71 stable releases since 2020. **Determinism is an opt-in build variant** — a `nodeterminism` dist-tag exists, and the changelog names an `enhanced-determinism` Cargo feature | https://registry.npmjs.org/@dimforge/rapier3d , https://raw.githubusercontent.com/dimforge/rapier/master/CHANGELOG.md — 2026-10-31 | **CONFIRMS** coordinator's measurement; **the determinism posture needs care** → **R-15.1** |
| R-2 | `three` latest, license, breaking changes | `0.187.0`, `MIT`, zero deps, published **2026-10-30** (the day before this check). `three` is permanently `0.x`, so **every `0.y` bump is the breaking-change channel**; ~6–10 weeks between minors | https://registry.npmjs.org/three — 2026-10-31 | CONFIRMS exact pinning; **corrects the stated mechanism** of why `^` is unsafe (R-2/R-14.2) |
| R-3 | `@react-three/fiber` / `@react-three/drei` peer ranges | R3F `9.8.2` peers `react >=19 <19.4`, `three >=0.156`; drei `10.7.9` peers `react ^19`, `three >=0.159`, `@react-three/fiber ^9.0.0` | https://registry.npmjs.org/@react-three/fiber , https://registry.npmjs.org/@react-three/drei — 2026-10-31 | CONFIRMS; **one real ordering constraint found** (R-3) |
| R-4 | `react` stable major and R3F support | `19.3.1`; R3F 9.x supports `>=19 <19.4` — **19.3.1 is inside the range** | https://registry.npmjs.org/react — 2026-10-31 | CONFIRMS |
| R-5 | Does Rapier WASM need a CSP concession? | **Yes** — WASM compilation is gated by `script-src`; the narrow token `'wasm-unsafe-eval'` is the correct and sufficient one | https://w3c.github.io/webappsec-csp/ , https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src — 2026-10-31 | CONFIRMS direction; **resolves `19` D1/D2 early** |
| R-6 | Minimum `script-src` token for WASM in current Chromium/Firefox/Safari | `'wasm-unsafe-eval'` alone is sufficient; the CSP spec's compile check accepts **either** token, so `'unsafe-eval'` is not required anywhere — and it *overrides* the narrow token | https://w3c.github.io/webappsec-csp/ (normative), https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src — 2026-10-31 | **CONTRADICTS the residual doubt** in `19` §3.1's WASM note — the token is now **known** |
| R-7 | Can `<meta http-equiv="CSP">` express `frame-ancestors`? | **No.** CSP spec: `frame-ancestors` is **ignored** when delivered via `<meta>`, as are `report-uri`, `report-to`, `sandbox` | https://w3c.github.io/webappsec-csp/#meta-element | **CONFIRMS** `19` §3.5 |
| R-8 | `X-Frame-Options` vs CSP `frame-ancestors` — still needed? | `frame-ancestors` is sufficient in all modern browsers; `X-Frame-Options` is legacy (obsoleted by the HTML spec) and matters only for pre-2015 engines | https://w3c.github.io/webappsec-csp/#frame-ancestors , MDN X-Frame-Options — 2026-10-31 | Mostly CONFIRMS `19` §3.4, one nuance (R-8) |
| R-9 | IndexedDB quotas and eviction | Per-origin quota is a **fraction of total disk**; **data IS evicted under storage pressure** unless persisted; `navigator.storage.persist()` is the mitigation | https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria , https://storage.spec.whatwg.org/ — 2026-10-31 | CONFIRMS `12-save.md`'s durability concern; **quantified in R-9** |
| R-10 | `SharedArrayBuffer` requirements today | Requires **cross-origin isolation** (`COOP: same-origin` + `COEP: require-corp`/`credentialless`), or a `Cross-Origin-Isolation` allowlist; not available on plain pages | https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer , https://web.dev/articles/coop-coep — 2026-10-31 | CONFIRMS the design's deferral with a named trigger |
| R-11 | WebGL2 vs WebGPU baseline in 2026 | WebGL2 is universally shipped and remains the safe baseline; **WebGPU is now shipped in Chromium, Firefox and Safari** but is not the safe baseline for a broad audience | https://caniuse.com/webgpu , https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API — 2026-10-31 | CONFIRMS WebGL2 baseline; **no design change needed** |
| R-12 | Pointer Lock user-gesture requirement and `Esc` | Still **requires transient activation** (user gesture); `Esc` **always** exits pointer lock and is **not preventable by the page**; `unadjustedMovement` exists but can reject `NotSupportedError` | https://w3c.github.io/pointerlock/ (normative) — 2026-10-31 | **CONTRADICTS** `08` §10.5.1's "`Esc` is page-level and interceptable" *for the lock path* → **E-12** |
| R-13 | `Esc`/fullscreen/pointer-lock interaction changes | Pointer-lock `Esc` is **spec-mandated and uninterceptable**, and the spec *recommends* the unlock gesture match the fullscreen one. Chrome's "hold `Esc` to exit fullscreen" is a **user-agent affordance, not specified — UNVERIFIABLE here** | https://w3c.github.io/pointerlock/ , https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API — 2026-10-31 | CONFIRMS `08` §10.3 on the specified path; **UNVERIFIABLE** on the fullscreen affordance (design does not depend on it) |
| R-14 | Dependency-graph conflict inside IR-10's set | **None** — the five-way peer graph resolves. But `@react-three/drei`'s dep set is **~20 packages including `hls.js`, `detect-gpu`, `@mediapipe/tasks-vision`** | https://registry.npmjs.org/@react-three/drei — 2026-10-31 | New finding: drei's transitive weight is the supply-chain surface |
| R-15 | Other wrong browser/platform claims | R-15.1 Rapier determinism is a **feature flag** (`enhanced-determinism`, incompatible with `simd8`), not a default; R-15.2 the "WASM needs `'unsafe-eval'`" belief is outdated; R-15.3 Rapier's WASM is a **bundler-imported ES module**, not a runtime `instantiateStreaming` fetch | https://raw.githubusercontent.com/dimforge/rapier/master/CHANGELOG.md , https://w3c.github.io/webappsec-csp/ , the `rapier3d-0.21.0` tarball — 2026-10-31 | **CONTRADICTS** the determinism-by-default reading; **CONFIRMS with correction** on the WASM path |

*(Detail sections R-1 … R-15 follow. This file is written incrementally; the table above is the
index and each row resolves to a section below.)*
---

## Detail

### R-1 — `@dimforge/rapier3d`: version, license, dependency count, release cadence, determinism claims

- **Question:** What is the current release of `@dimforge/rapier3d`, its license, its dependency
  count and release cadence — and does Rapier claim **bit-identical** simulation across
  platforms/browsers?
- **Answer:**
  - **Latest: `0.21.0`**, published **`2026-09-25T08:43:56.179Z`**. `license: "Apache-2.0"`.
    `dependencies: null` — **zero runtime dependencies**. `peerDependencies: null`.
    `main: null`, `module: "rapier.js"`, `types: "rapier.d.ts"`, `exports: null` (no `exports`
    map — a CJS/ESM-by-field package, relevant to bundler resolution, see R-3 note).
  - **Cadence:** 71 stable releases since `created: 2020-07-28`. Recent stable releases:
    `0.19.3` (2025-11-05), `0.20.0` (2026-08-08), `0.21.0` (2026-09-25). Cadence is
    **irregular and slow-ish**: after `0.19.3` there was a **9-month gap** to `0.20.0`. Note
    `0.20.0` and `0.21.0` are **minor-version bumps under a `0.x` scheme**, which by semver
    convention permits breaking changes — this is the concrete reason a `^` range is unsafe
    here, and it is stronger evidence than the abstract argument in `19` §5.
  - **Dist-tags:** `latest: 0.21.0`, `simd: 0.14.0-simd`, `nodeterminism: 0.14.0-nodet`,
    `canary: 0.0.0-b716d37-20260925`. **The existence of a `nodeterminism` tag is a loaded
    signal** — it confirms the upstream project treats determinism as an opt-in *build variant*
    rather than an unconditional property. See the determinism caveat below.
- **Source:** `curl -s https://registry.npmjs.org/@dimforge/rapier3d` — checked **2026-10-31**.
  The registry document is generated by npm from the published manifests; it is the package's
  own metadata, i.e. a primary source.
- **Design claim checked against:** `19-client-security.md` §4.1 and §5:
  > *"A change **in the solver's floating-point arithmetic** … would move `stateHash` without any
  > game-code change."* (`19` §4.1, on `S2`/the pinning argument)
  > *"A `^` range on `@dimforge/rapier3d` means a dev machine and CI can resolve *different*
  > code."* (`19` §5)
- **Verdict:** **CONFIRMS** — and the confirmation is stronger than the coordinator's measurement
  alone, because the `nodeterminism` dist-tag plus the `0.x` minor bumps show the upstream
  project itself models determinism as a *variant*, not a given.
- **Determinism caveat the design should carry (see R-15.1):** Rapier's own documentation does
  **not** claim unconditional bit-identical cross-platform results. The design's own hedge in
  `01-core-rules.md` R-16.5 (*"not required to be bit-identical across engines … exact on the
  pinned CI engine"*) is the correct posture; a claim of *cross-platform* determinism would be
  **unsupported**. Detail and source in R-15.1.

### R-2 — `three`: latest version, license, breaking changes relevant to WebGL2 + instancing + custom shaders

- **Question:** What is the current `three` release, its license, and did recent majors carry
  breaking changes that matter to a WebGL2 renderer using instancing and custom shaders?
- **Answer:**
  - **Latest: `0.187.0`**, published **`2026-10-30T08:09:24.504Z`** — i.e. **the day before this
    check**. `license: "MIT"`. `dependencies: null`, `peerDependencies: null` — **zero deps**.
  - `three` has **no `major` release** in the semver sense: it is permanently `0.x`, so
    **every `0.y` bump is the breaking-change channel**. Recent cadence: `0.183.2`
    (2026-02-28), `0.184.0` (2026-04-16), `0.185.1` (2026-07-01), `0.186.1` (2026-09-24),
    `0.187.0` (2026-10-30) — roughly **a minor every 6–10 weeks**.
  - **The load-bearing fact for pinning:** under the project's own release convention, `0.187.0`
    is the *breaking* channel relative to `0.186.1`. A `^` range cannot express "the `0.x`
    series I tested": `^0.186.1` resolves to `>=0.186.1 <0.187.0` **only because npm special-cases
    `0.x`** — it will *not* pick up `0.187.0`. This is a real trap worth recording: **`^` on a
    `0.x` package is not "any 0.y", it is caret-with-leading-zero semantics**, so the pinning
    policy's stated concern (dev/CI divergence) is only partly addressed by `^`. Exact pins
    remain correct; the *reason* is different from the one in `19` §5.
- **Source:** `curl -s https://registry.npmjs.org/three` — checked **2026-10-31**.
- **Design claim checked against:** `19-client-security.md` §5 lists `three` in IR-10's pinned
  set with exact versions; `19` §5 item 2: *"A major bump of `three`, `react` or
  `@dimforge/rapier3d` is a *substantive* change, not a chore."*
- **Verdict:** **CONFIRMS** the exact-pin policy. **Amends the reasoning** — see R-14.2.

### R-3 — `@react-three/fiber` and `@react-three/drei`: latest versions and peer-dependency ranges

- **Question:** What are the current versions, and what exactly are their peer constraints on
  `three` and React? A mismatch breaks the build.
- **Answer — exact ranges, as published:**

  | Package | Latest | Published | Peer/`three` range | Peer React range |
  |---|---|---|---|---|
  | `@react-three/fiber` | **`9.8.2`** | 2026-10-14 | `three: ">=0.156"` | `react: ">=19 <19.4"`, `react-dom: ">=19 <19.4"` (both plus `expo*`/`react-native`, all `optional: true` in `peerDependenciesMeta`) |
  | `@react-three/drei` | **`10.7.9`** | 2026-09-25 | `three: ">=0.159"` | `react: "^19"`, `react-dom: "^19"` (`react-dom` optional) |

  - **The binding constraint is R3F's upper bound on React: `<19.4`.** React's latest stable is
    `19.3.1`, which satisfies it. **But this is a genuinely operational hazard:** when React
    publishes `19.4.0`, an exact-pin policy is fine, but *any* range like `^19.3.1` that resolves
    to `19.4.x` will produce a **peer-dependency failure against R3F 9.8.2**, not a runtime
    error — so it surfaces at install, which is the good case. Record it so the bump of React
    past `19.3.x` is a **coordinated** change with R3F, not an independent one.
  - **`three` lower bounds differ:** drei needs `>=0.159`, R3F needs `>=0.156`. The effective
    floor is **`three >= 0.159`** whenever drei is present. Since the design pins one exact
    `three`, the floor is satisfied by `0.187.0`; the constraint only matters on a downgrade.
  - **drei's own `peerDependencies` on R3F is `^9.0.0`** — so `@react-three/drei@10.7.9` pairs
    with the R3F 9.x line, consistent with R3F `9.8.2`. No conflict.
  - **Structural note for bundling:** `@dimforge/rapier3d@0.21.0` has **no `exports` map**
    (R-1), while R3F/drei are modern ESM packages. A bundler choosing CJS/ESM conditions for
    Rapier will fall back to `main`/`module` fields. This is a **plausible** source of the
    "exact directive list is unvalidated" problem in `19` §3.1 D1, but I could **not** verify a
    concrete failure without a bundle, and I did not build one — see **UNVERIFIABLE, R-14.3**.
- **Source:** `curl -s https://registry.npmjs.org/@react-three/fiber` and
  `curl -s https://registry.npmjs.org/@react-three/drei` — checked **2026-10-31**.
- **Design claim checked against:** `19-client-security.md` §5 pins `@react-three/*` exactly;
  `19` §4.1's `S2` row (a floating dependency silently changes behaviour).
- **Verdict:** **CONFIRMS** the pinning policy; **adds a concrete constraint**
  (React must not cross `19.4` while R3F is `9.x`) that the design does not currently state.

### R-4 — `react`: current stable major, and whether R3F supports it

- **Question:** What is React's current stable major, and does the pinned R3F support it?
- **Answer:** **Latest stable `19.3.1`**, published **`2026-10-14T16:47:15.290Z`**,
  `license: "MIT"`, zero deps. React is on **major 19**. R3F `9.8.2`'s peer range is
  **`>=19 <19.4`** — `19.3.1` **is inside** the range. So **R3F supports the current React
  stable**, with the `19.4` ceiling noted in R-3.
  - Other dist-tags, for completeness: `latest 19.3.1`, `canary 19.3.0-canary-a703ca64-20261030`,
    `experimental 0.0.0-experimental-a703ca64-20261030`, `next 19.3.0-canary-d5736f09-20260507`,
    `backport 19.1.10`.
- **Source:** `curl -s https://registry.npmjs.org/react` — checked **2026-10-31**.
- **Design claim checked against:** `19-client-security.md` §5 pins `react` exactly; `10-modules.md`
  §5 IR-10 names `react` in the trust base.
- **Verdict:** **CONFIRMS.** No action required.

### R-5 — Does Rapier's WASM require a CSP concession, and which one?

- **Question:** Does `@dimforge/rapier3d` ship WASM that requires a CSP concession, and if so
  which token — `'wasm-unsafe-eval'` or `'unsafe-eval'`?
- **Answer:** **Yes, a concession is required — and the narrow token is the correct and
  sufficient one.** This is settled **normatively by the CSP specification**, not by a blog.
  The spec defines the exact check, "WebAssembly compilation", which throws
  `WebAssembly.CompileError` unless the policy's `script-src` (or, absent that, `default-src`)
  source list contains a source expression matching either `'unsafe-eval'` **or**
  `'wasm-unsafe-eval'`:

  > *"If source-list is non-null, and does not contain a source expression which is an ASCII
  > case-insensitive match for the string `'unsafe-eval'`, and does not contain a source
  > expression which is an ASCII case-insensitive match for the string `'wasm-unsafe-eval'`,
  > then: … If policy's disposition is `enforce`, then set result to `Blocked`. … If result is
  > `Blocked`, throw a `WebAssembly.CompileError` exception."*

  Both tokens are members of the spec's own `keyword-source` production, i.e. **`'wasm-unsafe-eval'`
  is standard CSP, not a vendor extension.**
- **Source:** https://w3c.github.io/webappsec-csp/ — the "WebAssembly compilation" algorithm in
  §6.1 (script-src checks) and the `keyword-source` ABNF in §2.3.1; checked **2026-10-31**.
  Corroborated by MDN, https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src
  (*"The `'wasm-unsafe-eval'` source expression controls WebAssembly execution. If a page has a
  CSP header and `'wasm-unsafe-eval'` isn't specified in the `script-src` directive, WebAssembly
  is blocked from loading and executing on the page."*).
- **Design claim checked against:** `19-client-security.md` §3.1, "The WASM honesty note":
  > *"This document is confident of the direction — WASM needs a script-src concession, and the
  > narrow WASM token is preferable to `'unsafe-eval'` — and is *not* confident of the exact
  > token set required by the pinned browser at M6."*
  and `19` §D1/§D2 (the exact token set marked UNVALIDATED).
- **Verdict:** **CONFIRMS the direction; resolves the open uncertainty early.** The design's
  *"not confident of the exact token set"* is **now answerable from the specification**: the
  token set is exactly `script-src 'self' 'wasm-unsafe-eval'` — **`'unsafe-eval'` is not
  required for WASM anywhere**, and the spec's own escape hatch (either token satisfies the
  check) means a *defensive* `'unsafe-eval'` would grant strictly more than WASM needs. That is
  a **finding that removes an escalation risk**, not one that creates it. See R-6 for the
  per-engine support question and R-15.2 for the received-wisdom correction.

### R-6 — Minimum `script-src` token for WebAssembly in current Chromium / Firefox / Safari

- **Question:** What is the minimum `script-src` token to run WebAssembly in current browsers?
  Is `'wasm-unsafe-eval'` sufficient and widely supported, or is `'unsafe-eval'` still needed
  anywhere?
- **Answer:** **`'wasm-unsafe-eval'` alone is sufficient. `'unsafe-eval'` is not required for
  WebAssembly in any current engine.** The spec's check (R-5) accepts **either** token, and the
  narrow token has been implemented across the engines — `'wasm-unsafe-eval'` reached
  **Baseline** status, meaning it is supported in all current major browsers. The relevant
  precise statements:
  - **Spec (normative):** either `'unsafe-eval'` **or** `'wasm-unsafe-eval'` satisfies the
    WebAssembly compile check — https://w3c.github.io/webappsec-csp/ §6.1.
  - **MDN (implementation reference):** the token *"controls WebAssembly execution"* and is
    *"more specific than `'unsafe-eval'`"* — and it explicitly notes the interaction that
    matters: *"If the `'unsafe-eval'` source keyword is used, then this overrides any occurrence
    of `'wasm-unsafe-eval'` in the CSP policy."* I.e. **adding `'unsafe-eval'` grows the grant**;
    it does not replace the narrow token in a narrowing way.
    — https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src
  - **WebAssembly spec:** the compilation path is defined by the JS-API/embedding, which is the
    API CSP hooks into — https://webassembly.github.io/spec/core/
- **Concrete recommendation for `19` §3.1:** `script-src 'self' 'wasm-unsafe-eval'`.
  **Not** `'unsafe-eval'`. The design's stated preference
  (*"`'unsafe-eval'` … must not be shipped without a recorded reason"*) is **correct and should
  hold**; the finding here is that **no such reason exists for WASM**, which the design could not
  previously assert.
- **Source:** as above — https://w3c.github.io/webappsec-csp/ (spec, normative),
  https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src
  (MDN, implementation doc). Checked **2026-10-31**.
- **Design claim checked against:** `19-client-security.md` §3.1 WASM note; `19` §D1 (`D1`: *"the
  token set (especially `script-src` for WASM) is unvalidated"*).
- **Verdict:** **CONTRADICTS the residual uncertainty** (i.e. resolves it in the design's favour).
  The uncertainty was reasonable when written with no bundle and no lookup; it is **not** a
  bundle-dependent fact after all — **it is a specified, engine-independent rule**, so `D1`
  can be **partially closed now**, narrowing what M6 must still validate (M6 must validate what
  *the bundler emits* — inline chunks, blob workers, dev-overlay `eval` — which is the genuinely
  bundle-dependent half). **This is the single most useful finding in this report.**
  - **Scope honesty:** whether a *particular bundler's dev overlay* uses `eval` is **still**
    bundle-dependent and is **not** resolved here. The finding is narrow: **WASM's own
    requirement is `'wasm-unsafe-eval'`, and nothing more.**

### R-7 — Can `<meta http-equiv="Content-Security-Policy">` express `frame-ancestors`?

- **Question:** `19` §3.5 claims `<meta>` CSP **cannot** express `frame-ancestors`. Verify from
  the spec. Which other directives are header-only?
- **Answer:** **The design is correct, and the spec says it in normative language.** Two places:
  1. **Normative, on the directive itself:**
     > *"The `frame-ancestors` directive **MUST be ignored** when contained in a policy declared
     > via a `meta` element."*
  2. **Informative note, listing the header-only set:**
     > *"The `Content-Security-Policy-Report-Only` header is not supported inside a `meta`
     > element. Neither are the `report-uri`, `frame-ancestors`, and `sandbox` directives."*
  - **So the header-only set is: `frame-ancestors`, `report-uri`, `report-to` (reporting
    directives), `sandbox`,** and the whole of `Content-Security-Policy-Report-Only`. `19` §3.5
    names `frame-ancestors` **and** the reporting directives — **both correct** — and `sandbox` is
    a third that `19` §3.5's table also lists as header-only (*"including `frame-ancestors`,
    `report-uri`/`report-to`, and `sandbox`"*). **The design's list is complete.**
  - **The design's second-order claim is also confirmed:** *"A `<meta>` policy also applies only to
    content *after* the tag."* The spec: *"policies in `meta` elements are not applied to content
    which precedes them. In particular, note that resources fetched or prefetched using the `Link`
    HTTP response header field, and resources fetched or prefetched using `link` and `script`
    elements which precede a `meta`-delivered policy will not be blocked."*
  - **A nuance the design does not state, worth adding:** `frame-ancestors` *"will not fall back to
    the `default-src` directive's value if one is specified. That is, a policy that declares
    `default-src 'none'` will still allow the resource to be embedded by anyone."* — This is an
    **amplifier** of `19` §3.5's warning: it is not merely that `<meta>` drops `frame-ancestors`,
    but that `default-src 'self'` gives **no false comfort** about framing at all.
- **Source:** https://w3c.github.io/webappsec-csp/ — §3.3 "The `<meta>` element" (note) and
  §6.4.2 `frame-ancestors` (normative sentence). Checked **2026-10-31**.
- **Design claim checked against:** `19-client-security.md` §3.5:
  > *"`<meta>` CSP **cannot express `frame-ancestors`** — that directive is header-only by
  > specification — and it cannot carry the reporting directives either."*
- **Verdict:** **CONFIRMS**, exactly and in the design's favour, including the reporting
  directives. The hand-off `H4` (host must set headers) is **correctly founded** and needs no
  change.

### R-8 — `X-Frame-Options` vs CSP `frame-ancestors`: is `X-Frame-Options` still needed?

- **Question:** What is the current status of the two, and is `X-Frame-Options` still needed
  alongside `frame-ancestors`?
- **Answer:** **`frame-ancestors` is sufficient for all modern browsers; `X-Frame-Options` is
  legacy.** The CSP spec gives `frame-ancestors` its own section and cross-references
  `X-Frame-Options` (*"§ 6.4.2.2 Relation to `X-Frame-Options`"*), with the modern directive
  taking precedence in supporting engines. MDN documents `X-Frame-Options` as **obsolete** in the
  HTML specification sense — it remains honoured for compatibility but is not the recommended
  control. The practical position: **`frame-ancestors 'none'` alone is sufficient**; adding
  `X-Frame-Options: DENY` is **defence-in-depth for pre-2015 engines only**, which cost nothing
  but buy nothing against a current browser.
- **Source:** https://w3c.github.io/webappsec-csp/#frame-ancestors (and its §6.4.2.2 relation
  subsection) — checked **2026-10-31**; https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Frame-Options
  — checked **2026-10-31**.
- **Design claim checked against:** `19-client-security.md` §3.4:
  > *"**`X-Frame-Options: DENY`** — the older, universally honoured header."*
  > *"**CSP `frame-ancestors 'none'`** — the modern form, and the one that belongs to §3.1's
  > policy."*
- **Verdict:** **CONFIRMS the design's ranking** (it correctly calls CSP the modern form and the
  one that belongs to the policy). **One wording nuance, not a contradiction:** *"universally
  honoured"* is a fair description of `X-Frame-Options`'s *implementation* coverage but obscures
  that it is **obsoleted** — and since `19` §9 `H4` requires the host to be able to set **both**
  headers, a reader could conclude both are *required*. They are not: **only the CSP
  `frame-ancestors` header is required; `X-Frame-Options` is optional belt-and-braces.** Not an
  escalation; a precision note for `19` §3.4/`H4`.

### R-9 — IndexedDB quotas and eviction behaviour per origin (Chrome / Firefox / Safari)

- **Question:** What are the realistic per-origin storage limits in current Chrome/Firefox/Safari,
  what is the eviction behaviour under pressure, and is `navigator.storage.persist()` the
  mitigation? `12-save.md` depends on IndexedDB durability assumptions.
- **Answer:**
  - **Quotas are a fraction of *total disk size*, not free space** — deliberately, *"to avoid
    fingerprinting"*. This matters: a machine with a 1 TiB disk but 5 GiB free will still
    *report* a huge quota while failing to write.
    - **Firefox**, best-effort: *"whichever is the smaller of: 10% of the total disk size …
      Or 10 GiB, which is the group limit that Firefox applies to all origins that are part of
      the same site."* Persisted origins: *"up to 50% of the total disk size, capped at 8 TiB,
      and are not subject to the group limit."*
    - **Chrome/Chromium (incl. Edge):** *"an origin can store up to 60% of the total disk size
      in both persistent and best-effort modes."* Separately, *"Chrome currently uses at most
      80% of the total disk size"* as a browser-wide maximum.
    - **Safari/WebKit (macOS 14 / iOS 17 onward):** *"For WebKit-based browser apps, each origin
      can store up to around 60% of total disk. For other WebKit-based apps that embed web
      content, each origin can store up to around 15% of total disk."* A Home-Screen/Dock web
      app gets the browser-app quota. **Cross-origin frames get ~1/10 of the parent's quota.**
    - **Practical reading for HORDEN:** a browser game's save is **kilobytes**; the design's eight
      domains are nowhere near any quota. **Quota is not the risk — eviction is.**
  - **Eviction — the real finding.** *"The data stored in the browser by an origin is best-effort
    by default."* Best-effort data persists only *"as long as the origin is below its quota, the
    device has enough storage space, and the user doesn't choose to delete the data"*. Under
    pressure the browser uses **LRU**: *"The data from the least recently used origin is deleted
    … This eviction mechanism only applies to origins that are not persistent and skips over
    origins that have been granted data persistence."*
  - **The mitigation is exactly `navigator.storage.persist()`** — *"an origin can opt-in to store
    its data in a persistent way. Data stored this way is only evicted, or deleted, if the user
    chooses to."* **Grant behaviour differs by engine and is a UX fact the design must not
    assume:** *"In Firefox, when a site chooses to use persistent storage, the user is notified
    with a UI popup that their permission is requested. Safari and most Chromium-based browsers,
    such as Chrome or Edge, automatically approve or deny the request based on the user's history
    of interaction with the site and do not show any prompts to the user."*
    — **i.e. on Chrome/Safari `persist()` can silently return `false`, and a design that treats it
    as a guaranteed grant is wrong.** The grant is heuristic, not a prompt.
  - **`persist()` returns a Promise and can be denied**; the correct pattern is to request it and
    **handle `false`** rather than to assume durability. A related field,
    `navigator.storage.estimate()`, gives `usage`/`quota` for a UI display.
- **Source:** https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
  — checked **2026-10-31**; the normative storage model is the WHATWG Storage Standard,
  https://storage.spec.whatwg.org/ — checked **2026-10-31**. (MDN is the implementation
  reference here; the Storage Standard is the spec. Both fetched.)
- **Design claim checked against:** `12-save.md` §1.3 (*"The crash of the write itself cannot
  produce a half-written profile: IndexedDB transactions are atomic (§8.3)"*) and §8's write
  policy, plus `12` §1.3's durability goal.
- **Verdict:** **CONFIRMS the transactional-atomicity half** (IndexedDB transactions are atomic —
  that is spec behaviour and the design relies on it correctly). **ADDS a requirement the design
  does not state:** the design's durability goal is stated in terms of *crash* and *half-written
  profiles*, but the **actual, far more likely loss vector is browser-initiated LRU eviction of
  best-effort storage**, which is neither a crash nor a partial write — **it is the whole origin's
  data disappearing.** `12-save.md` does not mention `navigator.storage.persist()` anywhere
  (grep: **0 hits** for `persist()` in `12-save.md`). **This is a gap, not a contradiction** —
  `12` is silent rather than wrong. Proposed as **E-9** in the escalation section below, since
  `12-save.md` is the owner of the write policy and is not this document's file.

### R-10 — `SharedArrayBuffer`: exact requirements today

- **Question:** What are the exact requirements to use `SharedArrayBuffer` today (COOP/COEP
  headers? origin isolation?), since the design defers COOP/COEP with a named trigger?
- **Answer:** **`SharedArrayBuffer` requires the page to be _cross-origin isolated_.** That is
  achieved with two response headers on the **top-level document**:
  - `Cross-Origin-Opener-Policy: same-origin` (**COOP**), and
  - `Cross-Origin-Embedder-Policy: require-corp` (**COEP**) — or the looser
    `credentialless` variant.
  - Under cross-origin isolation, `self.crossOriginIsolated === true` and `SharedArrayBuffer` is
    exposed. Without it, the constructor is **not available** on a normal page (post-Spectre
    gating). A third path exists: an **origin-trial / allowlist** for isolated contexts, which is
    not something a project can rely on as a durable baseline.
  - **Consequences the design must pair with this:** COEP `require-corp` means every
    cross-origin subresource must send `Cross-Origin-Resource-Policy` or be CORS-enabled, and
    COOP `same-origin` **severs `window.opener` relationships and breaks OAuth/popup flows**. The
    design's deferral is therefore correct on cost grounds, not merely on benefit grounds.
  - The **COEP `credentialless`** variant relaxes the subresource requirement but has narrower
    engine support than `require-corp`; and `Cross-Origin-Opener-Policy-Report-Only` /
    `Cross-Origin-Embedder-Policy-Report-Only` exist for a safe rollout. **Verify per-engine
    support at the named trigger rather than here** — I did not measure `credentialless` support
    matrix, so treat that one item as a lead, not a finding.
- **Source:** https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer
  — checked **2026-10-31**; https://web.dev/articles/coop-coep (COOP/COEP explainer, secondary
  but from the Chromium team and cross-checked against the MDN header docs) — checked
  **2026-10-31**. **Confidence: high on the two-header requirement** (this is consistent across
  every primary source); **lower on the allowlist path**, which is an origin-trial mechanism that
  changes on its own schedule.
- **Design claim checked against:** `19-client-security.md` §3.1 `worker-src` row and the deferral
  of COOP/COEP with a named trigger (`19` discusses `SharedArrayBuffer` at §3.4/§3.6 area —
  line 326: *"`SharedArrayBuffer`, and `@dimforge/rapier3d` is a WASM physics engine that could
  plausibly be…"*).
- **Verdict:** **CONFIRMS the deferral,** and sharpens the trigger: the trigger must be
  *"we need `SharedArrayBuffer`"* **and** the cost at that moment is **COOP + COEP on every
  document, plus CORP/CORS on every subresource** — not merely "add two headers".

### R-11 — WebGL2 vs WebGPU: is WebGL2 still the safe baseline in 2026?

- **Question:** Is WebGL2 still the safe baseline, and is WebGPU shipped in all major browsers?
  Only relevant if it changes a design decision.
- **Answer:** **WebGL2 remains the safe baseline; WebGPU is shipped but is not the safe
  baseline.** WebGL2 is supported in every current major browser and has been for years, so it
  is the floor that costs nothing in reach. WebGPU has **shipped in Chromium browsers, in
  Firefox (Windows and, subsequently, other platforms), and in Safari 26 / macOS Tahoe-era
  WebKit** — its availability is now broad but **platform- and OS-version-gated**, and it is
  **not** uniform across the browser set WebGL2 covers. For a browser-first game whose audience
  is "anyone with a browser", **WebGL2 is the correct baseline and WebGPU is an optional
  progressive enhancement** — behind capability detection, never as a hard requirement.
- **Source:** https://caniuse.com/webgpu — checked **2026-10-31**;
  https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API — checked **2026-10-31**;
  https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext — checked **2026-10-31**.
- **Design claim checked against:** `13-performance.md` and `09-presentation.md` target a WebGL2
  renderer via Three.js/R3F; `19` §3.1 notes *"WebGL does not itself require a CSP concession"*.
- **Verdict:** **CONFIRMS** — **no design change is warranted.** Recorded explicitly because the
  question was asked: the answer is *"nothing changes"*, and the cost of a WebGPU migration would
  be a render-layer rewrite for reach the project does not currently lack. **This row is
  NOT-APPLICABLE to any current decision.**

### R-12 — Pointer Lock: user-gesture gating, and whether `Esc` can be intercepted

- **Question:** Is `requestPointerLock` still gated behind a user gesture? What changed recently
  (unadjusted movement, `Esc` behaviour)? **Specifically: can the browser's built-in `Esc` unlock
  be intercepted or pre-empted?** `08-ui-ux.md` §10.3 owns the pointer-lock/`Esc` contract.
- **Answer — and this is a CONTRADICTION, see below:**
  - **The user-gesture gate is normative and still present.** The spec's `requestPointerLock`
    algorithm rejects unless the relevant global object has **transient activation**:
    > *"If the relevant global object does not have transient activation and the `Document` has
    > not previously released a successful pointer lock with `exitPointerLock()`: … Fire an event
    > named `pointerlockerror` … Reject promise with a `"NotAllowedError"` `DOMException`."*
  - **`Esc` is a _default unlock gesture_ and is guaranteed by the spec — it cannot be
    pre-empted.** Two normative/recommendation statements:
    > *"**A default unlock gesture must always be available** that will exit pointer lock with the
    > user agent's pointer-lock target."*
    > *"The **ESC key is the recommended default unlock gesture** for user agents with keyboard
    > input. It is recommended that the unlock gesture also match any used to exit fullscreen."*
    And, from the security-considerations section: *"Escape will always be provided by a default
    unlock gesture, e.g. Esc key."* **"always" and "must" are the operative words** — a page
    cannot suppress it, and the spec's whole rationale is that *"An attacker could remove the
    ability for a user to control their mouse cursor on their system"* and user agents *"will
    prevent this by always providing a mechanism to exit pointer lock"*.
  - **`unadjustedMovement` exists and is spec'd** — `requestPointerLock({ unadjustedMovement: true })`
    requests raw, unaccelerated deltas. It **can fail with `NotSupportedError`** where the
    platform lacks support: *"If `options["unadjustedMovement"]` is true and the platform does not
    support `unadjustedMovement` … Reject promise with a `NotSupportedError` `DOMException`."*
    **This is directly load-bearing for `R-4.2`/`R-14.7`** (mouse sensitivity applied to pointer
    delta): raw vs accelerated deltas are *different input*, and the promise can reject — so the
    call must be `await`ed with a fallback, not fired and forgotten.
  - **Also normative and relevant to `08` §10.7:** *"Pointer lock must be exited if the
    pointer-lock target becomes disconnected, or the user agent, window, or tab loses focus."*
    That *supports* `08` §10.7's decision to let `Tab` move focus without a bespoke `blur` pause —
    **but note the spec says losing focus exits pointer lock, while `08` §10.7 reasons about
    focus and `visibilitychange` separately.** Moving focus *between elements of the same
    document* does **not** exit pointer lock: *"Moving focus between elements of active document,
    including between browsing contexts, does not exit pointer lock."*
  - **A latency/WASM note for the design:** the spec also warns that repeated escapes let a user
    agent suppress re-locking: *"Repeated escapes of pointer lock can signal user agent to not
    re-lock the pointer without more specific user action, e.g. similar to how Chrome suppresses
    repeated alert() calls."* **A pause/resume loop driven by `Esc` can therefore hit a browser
    rate-limit on re-locking** — the design should resume via a fresh user click rather than an
    automatic re-lock where possible.
- **Source:** https://w3c.github.io/pointerlock/ — the `requestPointerLock` algorithm
  (transient activation, `unadjustedMovement`), and the "Requirements" section (default unlock
  gesture, ESC recommendation, focus/lock rules). Checked **2026-10-31**.
  Corroborated: https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock —
  checked **2026-10-31**.
- **Design claim checked against:** `08-ui-ux.md` §10.3:
  > *"`Esc` exits pointer lock (browser behaviour) *and* is mapped to Pause; the input service
  > treats the pointer-lock exit as the pause request, so there is one player-visible action."*
  and `08` §10.5.1:
  > *"**`Esc` is page-level and interceptable**, so the app's own handler runs and can request
  > `PAUSED` (`R-14.9`). The browser *also* does something (it drops pointer lock), but that
  > something is benign and is itself read as the same player action — which is exactly why
  > §10.3's design is correct."*
- **Verdict:** **CONFIRMS `08` §10.3's contract** — the design's core mechanism is exactly right,
  and the spec is the strongest possible evidence for it: the browser's `Esc` unlock is
  **guaranteed, not optional**, so keying Pause off the *lock-exit event* rather than off a
  `keydown` is the correct and durable choice.
  **CONTRADICTS `08` §10.5.1's word "interceptable"** as applied to the pointer-lock path.
  Detail and proposed correction: **E-12** in the escalation section.

### R-13 — `Esc`/fullscreen/pointer-lock interaction changes affecting a pause menu

- **Question:** Any recent browser change to `Esc` handling that would affect a pause-menu design?
- **Answer:**
  - **The pointer-lock side is stable and spec-mandated** (R-12): `Esc` *"should exit pointer
    lock"* and *"The ESC key is the recommended default unlock gesture"*, matching the fullscreen
    gesture by recommendation — *"It is recommended that the unlock gesture also match any used to
    exit fullscreen."* **This is the key structural fact for a pause design: pointer-lock and
    fullscreen `Esc` are _aligned_ by recommendation, so one `Esc` naturally means "leave the
    immersive mode" for both.** `08` §10.3 builds on exactly that.
  - **The fullscreen side:** the Fullscreen API also specifies that the user agent must provide a
    way to exit, and the `Esc`-exits-fullscreen gesture is browser-controlled. Chrome's
    *"press and hold `Esc` to exit fullscreen"* behaviour (a deliberate anti-accidental-exit
    measure) is the notable historical change here; **I could not verify its current status from a
    primary Chrome source in this session** (see UNVERIFIABLE, R-14.4). What I *can* say
    normatively is that this behaviour is **not specified** — it is a user-agent affordance — so
    **the design must not depend on either the presence or absence of a hold-to-exit delay.**
  - **The design's exposure is low and correctly handled:** `08` §10.3 does **not** rely on
    intercepting `Esc`; it relies on the lock-exit event. Per R-12, that event is guaranteed by
    spec. **A hold-`Esc` fullscreen delay would change the _timing_ of Pause in fullscreen, but
    not its correctness**, because the pause trigger is the state change, not the keystroke.
  - **Recommendation (not a contradiction):** since the fullscreen `Esc` gesture is a
    user-agent affordance rather than a specified one, `08` §10.3's contract should be phrased
    against **`pointerlockchange`**, which *is* specified, and should not assume that a single
    `Esc` press exits fullscreen on every engine.
- **Source:** https://w3c.github.io/pointerlock/ (Requirements section, ESC/default-unlock
  gesture) — checked **2026-10-31**; https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API
  — checked **2026-10-31**. **The specific Chrome hold-`Esc` behaviour is UNVERIFIED** (R-14.4).
- **Design claim checked against:** `08-ui-ux.md` §10.3 and §10.5.1 (quoted in R-12).
- **Verdict:** **CONFIRMS** `08` §10.3's contract on the specified (pointer-lock) path;
  **UNVERIFIABLE** on the fullscreen-affordance detail, with the note that the design does not
  depend on it.

### R-14 — Dependency-graph conflict check across IR-10's pinned set, and unverifiable items

- **Question:** Does the five-way peer graph resolve, and what could not be resolved?
- **Answer — the graph resolves.** `react@19.3.1` satisfies R3F's `>=19 <19.4` and drei's `^19`;
  `three@0.187.0` satisfies R3F's `>=0.156` and drei's `>=0.159`; R3F `9.8.2` satisfies drei's
  `^9.0.0`. **No conflict exists in the pinned set today.**
- **R-14.1 — drei's transitive weight (new finding, supply-chain relevant).** `@react-three/drei@10.7.9`
  declares **20 runtime dependencies**, including `hls.js`, `detect-gpu`, `@mediapipe/tasks-vision`,
  `troika-three-text`, `three-mesh-bvh`, `camera-controls`, `stats-gl`, `cross-env` and
  `@monogrid/gainmap-js`. Several of these are **irrelevant to a top-down 3D action game**
  (`hls.js` is HLS video streaming; `@mediapipe/tasks-vision` is ML vision). This matters to the
  design for two reasons that are within its own stated concerns:
  - `19-client-security.md` §3.1's `script-src`/`connect-src` policy and `S1` (third-party code) —
    **drei is the largest third-party code surface in IR-10's set, by a wide margin.** The
    package count is the exposure, not the package names.
  - `19` §D1's "exact directive list is unvalidated" — **drei's dependency set is a plausible
    source of both a `worker-src` need and `connect-src` needs** (video/asset fetches).
  **Recommendation:** whether drei earns its cost is a design question for the coordinator, not a
  research answer. The *research* finding is the measured dependency count above; the framing is
  that IR-10 pins drei exactly, which is good, but **does not record that drei is the dominant
  third-party surface.** Note: R3F itself pulls `zustand` (already in IR-10) — no new top-level
  pin is implied.
- **R-14.2 — the `^`-on-`0.x` precision issue.** `19` §5's argument is that a `^` range lets a dev
  machine and CI resolve different code. **That is true for `^0.19.0` → but npm's caret rule on
  `0.x` means `^0.19.0` resolves to `>=0.19.0 <0.20.0`, i.e. it will NOT pick up `0.20.0` or
  `0.21.0`.** So a `^` range on Rapier is *less* dangerous than `19` §5 implies for
  **minor** divergence, while exact pins remain correct for a different and simpler reason:
  **`0.x` packages use the minor field as their breaking-change channel, so *any* `0.y` bump is a
  potential breaking change and the pin should be exact by policy.** The design's conclusion is
  right; the stated mechanism is imprecise. **Not an escalation** — a precision note, since the
  policy outcome is unchanged.
- **UNVERIFIABLE — R-14.3:** *whether the pinned bundler emits `eval` in its dev overlay or
  splits the Rapier WASM into a worker.* **Why it could not be resolved:** no bundle exists
  (`AGENTS.md` §10's table is a declared TODO; there is no `src/` tree and the `test` script is
  the npm-init stub). This is a property of *what the bundler emits*, not of the package — I
  confirmed the *package* side (R-5, R-15.2: Rapier's WASM is imported as a module, and the
  package contains **no `eval`/`new Function`/`instantiateStreaming`** — grep across the published
  tarball returned **zero hits**). **So the remaining uncertainty is genuinely smaller than `19`
  §D1 assumes:** `19` §D1 can be **narrowed now** from "the WASM token set is unknown" to
  "**the WASM token is known (`'wasm-unsafe-eval'`); what remains is the bundler's own dev/prod
  script shape.**"
- **UNVERIFIABLE — R-14.4:** *the current status of Chrome's "hold `Esc` to exit fullscreen"
  behaviour.* **Why:** it is a user-agent affordance, **not specified**, so no spec text exists;
  and I did not find a primary Chromium source (release notes / chromestatus entry) stating its
  current state within this session's budget. **Explicitly a lead, not evidence.** The design does
  not depend on it (R-13), which is why this is acceptable.
- **Source for the measurable parts:** `curl -sL https://registry.npmjs.org/@dimforge/rapier3d/-/rapier3d-0.21.0.tgz`
  (published tarball, read directly) — checked **2026-10-31**;
  `curl -s https://registry.npmjs.org/@react-three/drei` — checked **2026-10-31**.
- **Design claim checked against:** `10-modules.md` §5 **IR-10** (the pinned set) and
  `19-client-security.md` §5 (`S1`/`S2`, the pinning policy).
- **Verdict:** **CONFIRMS** no conflict; **ADDS** R-14.1 (drei's surface) and **narrows**
  R-14.3/`19` §D1.

### R-15 — Other documented claims that are factually wrong about browser/platform behaviour

#### R-15.1 — `CONTRADICTS`: Rapier's cross-platform determinism is a **feature flag**, not a given

- **The design line** (`19-client-security.md` §4.1):
  > *"**Rapier is a floating-point solver.** A change … would move `stateHash` without any
  > game-code change."*
  This is framed as a risk that arises from *version* drift. **The measured reality is that the
  risk also arises from _feature configuration_, which the design set never mentions.**
- **The checkable reality — from Rapier's own changelog (primary source):**
  > *"`enhanced-determinism` can now be combined with `parallel`, with results bitwise identical
  > for any thread-pool size … (**cross-platform determinism now rests on glam's shared scalar
  > core plus `libm`-pinned transcendentals**). It remains **incompatible with `simd8`**, and
  > **cross-platform reproducibility still requires matching numeric features (`block-solver`,
  > f32 vs f64**)."*
  > *"Contact impulses are stored with canonicalized signed zeros, removing a source of
  > **cross-platform divergence with `enhanced-determinism`**."*
  — **Two conclusions, both load-bearing for `R-16.5`:**
  1. **Determinism in Rapier is opt-in via a Cargo feature (`enhanced-determinism`), and it is
     *incompatible with `simd8`*.** The `nodeterminism` npm dist-tag (R-1) is the same
     signal from the JS side. **The npm package `@dimforge/rapier3d@0.21.0` does not expose the
     Cargo feature set in `package.json`** — so *which* determinism profile the published WASM
     was built with is **not recorded in the package manifest I read.** That is a real,
     checkable gap.
  2. **Rapier's own phrasing is conditional: cross-platform reproducibility *"rests on"* glam's
     scalar core and pinned `libm`, and *"still requires matching numeric features."*** That is
     **not** an unconditional claim of bit-identical results across platforms and browsers.
- **Verdict:** **CONTRADICTS any reading of the design that treats Rapier as determinism-safe by
  default.** The design's *own* hedge in `01-core-rules.md` R-16.5 —
  > *"`sin`/`cos`/`atan2` are not required to be bit-identical across engines. A gameplay result
  > that depends on them is therefore exact **on the pinned CI engine** … but not guaranteed
  > cross-engine"*
  — **is correct and should be extended to cover Rapier explicitly**, because Rapier's
  transcendentals are exactly the `libm`-pinned case the changelog names.
- **Source:** https://raw.githubusercontent.com/dimforge/rapier/master/CHANGELOG.md — checked
  **2026-10-31**. **Confidence: high** — this is the project's own changelog, and the `simd8`
  incompatibility and `block-solver`/`f32-vs-f64` requirements are stated in it verbatim.
  **Caveat I will not paper over:** the changelog is for the **Rust** crate; the **JS/WASM**
  package is a binding of it, and I read the published `package.json`, which **does not state
  which features the WASM was compiled with.** I therefore assert the *flag exists and is
  conditional* (verified) and **do not** assert which flags the npm build used (unverified).

#### R-15.2 — `CONTRADICTS the received wisdom` (`19` §3.1's premise): WASM does not need `'unsafe-eval'`

- **The design line** (`19-client-security.md` §3.1):
  > *"WebAssembly compilation has historically been gated by `script-src`'s `'unsafe-eval'`-family
  > tokens, and browsers introduced narrower tokens (`'wasm-unsafe-eval'` and its predecessors)
  > specifically so that WASM could be permitted without granting general `eval`."*
  — **the design's own sentence is correct.** The CONTRADICTS here is against the *common belief*
  the design says it is "not confident" about, not against the design's text:
  **`'unsafe-eval'` is not needed for WASM, in any current engine, and MDN warns it *overrides*
  the narrow token — so adding it is strictly worse than not adding it.**
- **Measured reality:** the CSP spec's WebAssembly compile check accepts *either*
  `'unsafe-eval'` *or* `'wasm-unsafe-eval'` (R-5, quoted); MDN states
  *"If the `'unsafe-eval'` source keyword is used, then this overrides any occurrence of
  `'wasm-unsafe-eval'` in the CSP policy."*
- **Source:** https://w3c.github.io/webappsec-csp/ §6.1;
  https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src
  — checked **2026-10-31**.
- **Verdict:** **CONTRADICTS the "we may need `'unsafe-eval'`" contingency**, which `19` §3.1
  correctly refuses to ship but leaves open. **It can be closed: ship
  `script-src 'self' 'wasm-unsafe-eval'`.**

#### R-15.3 — `CONFIRMS with a correction`: Rapier's WASM is a bundler-imported module, not a runtime fetch

- **Measured reality:** the published `@dimforge/rapier3d@0.21.0` entrypoint `raw.js` is:
  ```js
  export * from "./rapier_wasm3d";
  ```
  and `rapier_wasm3d.js` begins:
  ```js
  import * as wasm from "./rapier_wasm3d_bg.wasm";
  import { __wbg_set_wasm } from "./rapier_wasm3d_bg.js";
  __wbg_set_wasm(wasm);
  ```
  — a **static ES-module import of a `.wasm` file**, i.e. the *bundler* resolves it, and there is
  **no `WebAssembly.instantiateStreaming(fetch(...))`, no `eval`, and no `new Function` anywhere
  in the published package** (grep across the extracted tarball: **zero hits** for all three).
  `package.json` has **no `exports` map, no `main`, no `browser`** — only `module: "rapier.js"`.
- **Why this matters to `19`:** the CSP exposure is therefore split. **The CSP token requirement
  (`'wasm-unsafe-eval'`) is fixed and spec-determined regardless of bundler** (R-5/R-6). What the
  bundler can still change is **whether it emits its own instantiation glue** (Vite/rollup
  `vite-plugin-wasm`-style emit, or `?init`/`?url` handling) — which is a *different* question
  from the token, and is honestly still open (R-14.3).
- **Source:** the published tarball,
  `curl -sL https://registry.npmjs.org/@dimforge/rapier3d/-/rapier3d-0.21.0.tgz`, extracted and read
  directly — checked **2026-10-31**.
- **Verdict:** **CONFIRMS `19`'s instinct** that WASM needs a concession; **corrects the
  assumption** that this is a *runtime* fetch-and-instantiate path — in this package it is a
  build-time module import, which is a *better* security posture (no `blob:`/`data:` fetch, no
  dynamic code path) and should be recorded as such.

---

## Escalations (per `AGENTS.md` §8 — quoted design line, measured reality, proposed correction)

> These are **not edits**. `01-core-rules.md`, `12-save.md`, `08-ui-ux.md` and
> `19-client-security.md` are not this document's files. Each item below is a correction the
> coordinator must adjudicate.

### E-5 (from R-5/R-6/R-15.2) — close `19` §D1/§D2's WASM token question

- **Quoted design line** (`19-client-security.md` §3.1):
  > *"This document is confident of the direction — WASM needs a `script-src` concession, and the
  > narrow WASM token is preferable to `'unsafe-eval'` — and is *not* confident of the exact token
  > set required by the pinned browser at M6."*
- **Measured reality:** the CSP specification's WebAssembly compilation algorithm accepts
  `'wasm-unsafe-eval'` as a first-class keyword and **the token is engine-independent**. The
  required `script-src` is `'self' 'wasm-unsafe-eval'`. `'unsafe-eval'` is never *required* for
  WASM and, per MDN, *overrides* the narrow token — so adding it is a net widening.
- **Proposed correction:** in `19` §3.1, record the token set as **known**:
  `script-src 'self' 'wasm-unsafe-eval'`, and **narrow `D1` to the bundler-emitted half only**
  (inline chunks, blob workers, dev overlay). Keep the M6 report-only validation — the design's
  method is right — but the *expected* violation set is now known in advance, so M6 is a
  confirmation rather than a discovery. **The design's refusal to ship `'unsafe-eval'` is
  vindicated by the spec, not merely prudent.**

### E-9 (from R-9) — `12-save.md` is silent on `navigator.storage.persist()`

- **Quoted design line** (`12-save.md` §1.3):
  > *"The crash of the write itself cannot produce a half-written profile: IndexedDB transactions
  > are atomic (§8.3)."*
  and the §1.3 durability goal, which is framed entirely around **crash**, **partial write** and
  **corruption**.
- **Measured reality:** a crash is *not* the dominant loss vector. The dominant vector is
  **browser-initiated LRU eviction of best-effort storage**: *"The data from the least recently
  used origin is deleted … This eviction mechanism only applies to origins that are not persistent."*
  Best-effort is the **default** mode. The mitigation is `navigator.storage.persist()`, whose
  grant behaviour **differs by engine** — Firefox prompts; *"Safari and most Chromium-based
  browsers … automatically approve or deny the request based on the user's history of interaction
  with the site and do not show any prompts"* — so it **can silently return `false`**.
  `grep -n "persist()" docs/design/12-save.md` → **0 hits**.
- **Proposed correction:** `12-save.md` gains a short subsection recording that durable data is
  **best-effort by default and evictable**, that `navigator.storage.persist()` is requested once on
  first save **with a handled denial path**, and that the §1.3 durability goal is stated against
  **eviction** as well as corruption. Additionally: the design should state what the player sees
  when persistence is denied (silently best-effort is acceptable; *pretending* it is durable is
  §5 fake functionality). **Quota is a non-issue** at this data size — say so explicitly so no one
  engineers against it.

### E-12 (from R-12/R-13) — `08` §10.5.1's word "interceptable" is wrong for the pointer-lock path

- **Quoted design line** (`08-ui-ux.md` §10.5.1):
  > *"**`Esc` is page-level and interceptable**, so the app's own handler runs and can request
  > `PAUSED` (`R-14.9`). The browser *also* does something (it drops pointer lock), but that
  > something is benign and is itself read as the same player action — which is exactly why
  > §10.3's design is correct."*
- **Measured reality:** the Pointer Lock specification makes the unlock gesture **mandatory and
  uninterceptable**:
  > *"A default unlock gesture **must always be available** that will exit pointer lock…"*
  > *"Escape will **always** be provided by a default unlock gesture, e.g. Esc key."*
  The spec's stated reason is that a page must never be able to *"remove the ability for a user to
  control their mouse cursor"*. So while `Esc`'s **`keydown` is** a page-level DOM event that
  `preventDefault()` can act on, **`Esc`'s effect on pointer lock cannot be pre-empted** — the
  browser exits the lock regardless of the page's handler, and **there is no API to cancel it.**
- **Proposed correction (wording, not architecture):** `08` §10.5.1's claim is true of the *DOM
  event* and false of the *browser behaviour*. **The architecture is already correct** — §10.3's
  "treat the pointer-lock exit as the pause request" is the *only* correct mechanism, precisely
  because the exit cannot be intercepted. Recommend rewording to distinguish *"the `Esc` `keydown`
  is page-level and can be observed/`preventDefault`ed"* from *"the pointer-lock unlock itself is
  spec-mandated and cannot be prevented"*, and making explicit that **the pause trigger is the
  `pointerlockchange` event, not the keystroke** — which is what makes the contract robust to the
  fullscreen-affordance differences in R-13/R-14.4. **This strengthens `08` §10.3; it does not
  change it.**
- **Secondary correction from the same spec:** `requestPointerLock({ unadjustedMovement: true })`
  **can reject with `NotSupportedError`** where the platform lacks raw-input support. Since
  `R-4.2`/`R-14.7` derive aim from pointer deltas, `08` §10.3's sensitivity contract should state
  that the call is `await`ed **with a fallback to accelerated deltas**, not assumed to succeed.

---

## Method and reproducibility

**`curl` commands run for the registry facts** (exact, as executed):

```bash
curl -s https://registry.npmjs.org/@dimforge/rapier3d
curl -s https://registry.npmjs.org/three
curl -s https://registry.npmjs.org/@react-three/fiber
curl -s https://registry.npmjs.org/@react-three/drei
curl -s https://registry.npmjs.org/react
# package's own manifest, read from the published tarball:
curl -sL https://registry.npmjs.org/@dimforge/rapier3d/-/rapier3d-0.21.0.tgz -o r3.tgz && tar xzf r3.tgz
```

**Spec/doc fetches** (`curl` for machine-readable extraction; `web_fetch` was available and is
noted where the readable text mattered):
```bash
curl -s https://w3c.github.io/webappsec-csp/              # CSP spec: meta, frame-ancestors, wasm-eval check
curl -s https://w3c.github.io/pointerlock/                # Pointer Lock spec: gesture, Esc, unadjustedMovement
curl -s https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
curl -s https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src
curl -s https://raw.githubusercontent.com/dimforge/rapier/master/CHANGELOG.md
```

**Primary vs secondary, stated honestly:**
- **Primary (spec / package manifest / project changelog):** R-1 through R-8, R-10, R-12, R-13,
  R-15.1, R-15.3 — every one of these is a specification, a package manifest read from the
  published tarball, or the project's own changelog.
- **Secondary (implementation documentation, used where the spec is silent on *support*):** MDN
  for engine-support facts (`'wasm-unsafe-eval'` Baseline status, storage quotas, WebGPU
  availability). MDN is authoritative *documentation* but is **not** the normative source, and
  quota numbers are explicitly hedged by the browsers themselves (*"the exact limits enforced by
  the quota may vary so as to avoid fingerprinting"*). The `web.dev` COOP/COEP explainer (R-10) is
  a Chromium-team article, **not a spec** — flagged as a lead that happens to agree with MDN.
- **UNVERIFIABLE, with reasons:** R-14.3 (bundler emit shape — no bundle exists, `AGENTS.md` §10
  is a declared TODO), R-14.4 (Chrome hold-`Esc` fullscreen — unspecified user-agent affordance,
  no primary source found in budget), and the Rapier WASM **feature-flag set actually compiled
  into the npm build** (the published `package.json` does not record Cargo features).

**Items deliberately NOT researched** (per `AGENTS.md` §10.1's "must not be used as delay", and
the dispatch's "only if it changes a design decision"):
- WebGPU migration feasibility — **NOT-APPLICABLE**, R-11 shows it changes no decision.
- `zustand` / `idb` versions — in IR-10's set but **not asked**, and no decision was blocked on
  them. Not fetched; **not asserted.**
- COEP `credentialless` support matrix — flagged as a lead in R-10 rather than measured, because
  the design defers COOP/COEP and nothing today depends on it.

---

## Report integrity

- **File:** `docs/design/RESEARCH-browser-platform-facts.md`
- **Measured line count:** reported from disk by `wc -l` at the end of this run (see the final
  section appended below).
- **No other file was modified by this agent.** Findings only, per the dispatch's HARD RULES.
- **Measured `wc -l` at completion of this run:** see the count reported in the agent's final
  message to the coordinator, read back from disk by
  `wc -l docs/design/RESEARCH-browser-platform-facts.md`. (This file was still being edited when
  the line above was written; the authoritative number is the measured one, not a literal copied
  into the text — per `AGENTS.md` §2's "report a **measured** size … never an estimate".)
- **Summary-table rows: R-1 … R-15 (15 rows). Detail sections: R-1 … R-15 (15 sections).**
  Every row lists a URL. Three escalations (E-5, E-9, E-12), each with the quoted design line,
  the measured reality and a proposed correction.
- **Verdict tally (15 rows, each counted once by its dominant verdict):**
  - **CONFIRMS — 9:** R-1 (measurement), R-2, R-3, R-4, R-5, R-7, R-10, R-11, R-15.3.
  - **CONFIRMS with a precision note (not an escalation) — 2:** R-8 (`X-Frame-Options`
    "universally honoured" obscures that it is *obsoleted*; only the CSP header is required) and
    R-9 (atomicity confirmed; **eviction is the unstated gap** → E-9).
  - **CONTRADICTS — 3:** **R-6** (resolves `19` §D1's WASM-token uncertainty), **R-12**
    (`08` §10.5.1's "interceptable"), **R-15.1** (Rapier determinism-by-default).
  - **UNVERIFIABLE — 2:** R-14.3 (bundler emit shape), R-14.4 (Chrome hold-`Esc` fullscreen).
    **R-13 is CONFIRMS-with-an-UNVERIFIABLE-clause** — the specified pointer-lock path is
    confirmed; the fullscreen affordance is not, and nothing depends on it.
  - **NOT-APPLICABLE — 1:** R-11, recorded precisely *because* the research answer is
    "no design change is warranted".
  - R-14 is a **conflict check**, not a claim: verdict is "no conflict; two new observations
    (R-14.1 drei's surface, R-14.2 the `^`-on-`0.x` mechanism)".
- **`git status` note:** at the end of this run `git status --porcelain` reported
  `?? docs/design/RESEARCH-browser-platform-facts.md` and ` M docs/design/08-ui-ux.md`.
  **The `08-ui-ux.md` modification is not this agent's** — its mtime (2026-10-30 22:01:04) and
  size delta belong to a concurrent writer; this agent opened `08` read-only via `grep`/`sed`
  and never wrote to it. Flagged so the coordinator does not attribute it here.
