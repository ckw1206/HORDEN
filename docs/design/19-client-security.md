# 19 — Client Security

**Depends on:** `AGENTS.md` (§3 layering, §4 engineering, §5 scope, §6 honesty, §10 commands),
`DESIGN-CHARTER.md` §2.3 (layer model) and §2.5 (stack), `10-modules.md` §5 (IR-10, the
third-party dependency set) and §6 (enforcement), `11-content-schemas.md` §2 and §6 (the
load-time contract), `12-save.md` §4.2 (what the checksum buys), `14-testing.md` §8 and §15.2
(the exact-version pin precedent), `15-roadmap.md` §5 (M0–M8), `17-backend-and-services.md`
§3, §7.3, §9 and §13.7 (**cite only — this document does not design server security**).

**Owns:** the browser client's security posture — its threat model, its browser-policy
positions (CSP, SRI, Cross-Origin, framing), its dependency-pinning policy, and its rules for
content-as-data, rendered text, and client-side secrets.

**Does not own:** anything server-side (`17` §9), any number (`01-core-rules.md`), any save
format or integrity claim (`12`), any rule ID (this document mints none — see §9).

---

## 1. Scope, and what this document is not

**This document is about the client, and the client ships in the MVP.** The read-across from
`17-backend-and-services.md` §9 does not apply here: §9 is marked **POST-MVP / NOT BUILT**, and
its every sentence is conditional on a server that does not exist. There is no such condition
on the client. From `15-roadmap.md` §5, the browser shell boots at **M0** and the first playable
build is **M7**. A security position deferred on the client is deferred on shipped code.

**The honesty statement, stated plainly and first.**

- **No product code exists.** There is no `src/`, no `package.json`, no bundle, no build output.
  `15-roadmap.md` §5 places all of it at M0 and later.
- **Therefore nothing in this document is tested.** There are no test results, no scan output,
  no penetration-test findings and no measurement of any kind behind any sentence here. Where
  this document would normally cite a run, it cites a design position instead and says so.
- **Therefore nothing here is "exploitable."** A finding in this document is *"this policy is
  unspecified, or unsound on paper"* — never *"this can be attacked."* That framing is
  `07-ARCHITECTURE-REVIEW.md` §Reader's note applied to a document rather than a review, and it
  is the correct frame for a specification.
- **These are specification-level policies.** Their acceptance criterion is that they are
  *decidable and checkable*, not that they have been observed to hold.
- **`AGENTS.md` §6 governs:** evidence over claims, never fabricate output, and a tool call that
  returned success is not a verified effect. Read this document as a set of commitments that
  later milestones are held to, not as a report of something that was done.

### 1.1 The gap this document closes — measured, not asserted

The absence was found by an independent architecture review and confirmed on disk before this
document was written. Reproduced here so the reader does not have to take it on trust; the
commands are re-runnable and the counts are what they returned in this repository, in
`docs/design/`:

**The proof must exclude this document, and it must exclude the review file — otherwise the
measurement counts the thing doing the measuring.** Both exclusions are therefore written into the
probe, using `--exclude` rather than a post-hoc filter:

| Probe (excluding `07-ARCHITECTURE-REVIEW.md` **and** `19-client-security.md`) | Result | Reading |
|---|---|---|
| `grep -rin "CSP\|Content-Security-Policy" docs/design/ --exclude=07-ARCHITECTURE-REVIEW.md --exclude=19-client-security.md` | **0 hits** | No design document states a Content Security Policy. |
| `grep -rin "sandbox" docs/design/ --exclude=…` (same exclusions) | **0 hits** | No design document mentions iframe sandboxing. |
| `grep -rin "subresource" docs/design/ --exclude=…` (same exclusions) | **0 hits** | No design document mentions Subresource Integrity. **Careful: a bare `grep -i "SRI"` returns spurious hits** — it matches the substring inside unrelated words. The probe is `subresource`, spelled out, and it is 0. |
| `grep -rin "cross-origin\|Cross-Origin\|COEP\|COOP\|SharedArrayBuffer" docs/design/ --exclude=…` (same exclusions) | **0 hits** | No design document states a Cross-Origin policy, or names the `SharedArrayBuffer` consequence §3.3 discusses. |
| `grep -rin "frame-ancestors\|X-Frame-Options" docs/design/ --exclude=…` (same exclusions) | **0 hits** | No framing policy. |

**Zero across the board, on every declared lens.** The reading is the point: **the only file in the
set that discussed any of this was the review that reported its absence.** Before this document,
Content Security Policy, iframe sandboxing, Subresource Integrity, Cross-Origin headers, framing
and `SharedArrayBuffer` were all **unmentioned in the design.** For a browser application that
loads third-party runtime code and interprets content files, that is an **unspecified trust base**:
the set of things the client is willing to execute, and the rules under which it executes them, was
simply not written down. This document writes it down.

**A note on the dispatch's numbers, recorded for accuracy rather than disagreement.** The task
stated `grep -rin "CSP\|Content-Security-Policy" docs/design/` → *4 hits* and
`grep -rin "sandbox" docs/design/` → *3 hits*, all in `07-ARCHITECTURE-REVIEW.md`. **Those counts
were correct at the time the probe was run, and the substance is unchanged** — but re-running the
same commands in this session returns **26** and **12**, for two separate reasons that are both
measurement artifacts rather than contradictions:

| Reason | Effect | Resolution |
|---|---|---|
| **This document now matches its own probe.** | 21 of the 26 CSP lines are §3 of this file. | The probe's `--exclude` of `19-client-security.md` removes them. |
| **`07-ARCHITECTURE-REVIEW.md` was modified while this document was being written** (mtime 21:43, after this session began), so the review file itself now contains **5** CSP lines and **4** `sandbox` lines rather than 4 and 3. | The review-file count drifted by one. | Not this document's to change, and not a defect: `07` is another worker's file. |

**Isolating the pre-existing state reproduces the dispatch's claim exactly in the form that
matters: 0 hits in every design document outside the review file.** The gap is confirmed as
stated. The raw totals differ only because a file that reports the gap, and a file that closes it,
both now contain the words. Recorded because `AGENTS.md` §6 makes a self-report a claim rather
than evidence, and because a reader re-running the dispatch's exact command today would otherwise
get 26 and reasonably conclude the original numbers were wrong.

**One correction to the review's phrasing, also recorded.** `07-ARCHITECTURE-REVIEW.md` §3 says
*"`CSP` and `sandbox` return **zero hits across all 22 documents**."* That is true of the
**design** documents, and it is the number that matters — but it is not literally zero across the
set, because the review file's own text contains those words (5 and 4 lines respectively as
measured here). The number is right where it counts (**zero in every design document**) and the
difference is only whether the review counts itself. Recorded because the claim was checkable and
this is what checking it returned.

---

## 2. Threat model

### 2.1 The honest headline: the surface is small, and saying so is part of the job

The MVP is a **single-player, offline-capable browser game with no accounts, no server, and no
network gameplay**. `12-save.md` §4.2 states the scope directly: MVP has *"no accounts, no
leaderboards, no PvP"*. The only durable state is a local profile in IndexedDB. The only
network activity is fetching the application's own static assets.

**The attack surface is therefore small**, and this document will not inflate it. A threat model
that overstates risk is not more careful than one that ignores it — it is *less* useful, because
it spends the reader's attention on the wrong controls and makes the real ones harder to find.
The genuine findings in §1.1 are not "the game is insecure"; they are **"the trust base was never
written down, and two concrete policies are missing."** That is a documentation defect with a
security consequence, and it is fixed by writing the policies, not by adding machinery.

**What is genuinely load-bearing today** is exactly two things:

1. **The trust base** — third-party runtime code the client executes. `10-modules.md` §5 **IR-10**
   names the set: `three`, `@react-three/*`, `react`, `zustand`, `idb`, `@dimforge/rapier3d-deterministic`. A
   bundle is only as trustworthy as the least-trustworthy package in it, and none of these has a
   stated version policy (§5).
2. **Content records interpreted at runtime.** `11-content-schemas.md` §2 defines the load-time
   contract. Content is authored, but it is *data*, and the client executes behaviour selected by
   it (§6).

Everything else in this section is either a consequence of those two, or is named as out of scope
in §2.3 so that it stops being re-litigated.

### 2.2 In scope

| # | Threat | Why it is in scope | Where the position is | Honest severity today |
|---|---|---|---|---|
| **S1** | **Third-party runtime code is an unpinned, unaudited trust base.** A compromised or merely-changed package version executes with full page privileges — it can read the save, the DOM and any in-memory state, and can exfiltrate over any allowed origin. | `10` §5 IR-10 fixes *which* packages may be imported but says nothing about *which versions*. | §5 (pinning), §3.1–§3.3 (CSP/SRI bound what third-party code can reach) | **Highest real finding in this document.** Not because an attack is known, but because the policy that bounds the blast radius does not exist. |
| **S2** | **A floating dependency silently changes behaviour.** An unpinned `three`, or `@dimforge/rapier3d-deterministic` at a floating version, can change floating-point results between a dev machine and CI — and for the physics artifact the *package name* carries the feature configuration, so naming the plain `@dimforge/rapier3d` is the same failure with no version change (§4.1). | Determinism is a *correctness* property here, not just a security one: `01` **R-16.5**'s state hash is computed over sim state including physics-derived positions. | §5 — **this is the argument that leads §5.** | **Highest real finding in this document**, and it is the same row as S1 seen from the other side. |
| **S3** | **Content records are interpreted as instructions.** A record selects a behaviour key; the registry maps it to code. A record that names a key the registry does not resolve is a load failure, not an exploit — but the *boundary* is unstated. | `11` §2 validates content, and §6.6 freezes it. Neither says validation is not a security control. | §6 | **Low, bounded by construction.** Content ships in the build. |
| **S4** | **Save tampering.** A player edits their own IndexedDB profile. | It is a real capability, and the design's answer to it is a deliberate, argued position rather than an oversight. | §2.2a below (cite `12` §4.2; do not restate) | **Acceptable, by explicit design.** |
| **S5** | **Injection through rendered text.** A displayed string containing markup executes if it is ever written as markup. | The *rule* is unstated anywhere, even though the surface is currently empty. | §6 | **Low today; unbounded tomorrow.** Stating the rule is the valuable part — see §6.1. |
| **S6** | **A client-side secret is not a secret.** Anything shipped in the bundle is readable by every player. | It is the reason a whole class of features is impossible, and the reason `12`'s local rank is not trustworthy. | §8 | **No instance exists.** Recorded as a *prohibition*, so the first instance is prevented rather than discovered. |
| **S7** | **The bundle's own provenance.** Assets served from a third party, or an unpinned CDN reference, add an origin nobody controls. | It is the one place where an attacker *outside* the build could enter. | §3.2 (SRI), §3.4 (framing) | **Low, and removable entirely** — §3.2 recommends not using a CDN at all. |

### 2.2a Save tampering — citing the position, not restating it

`12-save.md` **§4.2** is the owning statement, and this document does not restate it, paraphrase
its numbers, or extend it. Its two load-bearing sentences are that **the checksum is not a
signature** and that **a tampered save harms only its owner**, with the conclusion *"This is
acceptable and stated deliberately"*.

> **Citation form, deliberate.** This document cites `12` **§4.2** and never a line number. The
> sentence sat at line 250 when `17` §7.3 first cited it and was at **line 375** when this document
> was written — `grep -n "checksum is not a signature" docs/design/12-save.md` returns `375:` on
> disk today. `12`'s own register already records both stale line-number citations (**E-12.6**)
> and recommends the fix this document adopts: *"or, better, cite by section: `12` §4.2"*. A
> section citation cannot go stale again. **Verified in this session, not assumed.**

The position this document *adds* is only the boundary of that reasoning, and the boundary is
owned elsewhere too:

### 2.2b Where the "harms only its owner" reasoning expires

It expires at a named trigger, and the trigger is owned by `17` §7.3 — quoted here so it is
visible at the point of use, decided here in no respect:

> **T3** — *"A leaderboard, a shared score, or any second participant is wanted."*
> — `17-backend-and-services.md` §7.1 (trigger table)

`17` §7.3 states the consequence in its own words: *"That reasoning is correct today and becomes
false the moment T3 fires."* The moment anything is **compared between players**, the local
position stops being sufficient and the fix is `17`'s server-side authority, designed in `17` §9.

**What this document is obliged to add is only the client-side half of that:** the client must
never *describe* a locally-computed result as trustworthy, and must never be built so that a
future comparison silently inherits a local value. `12` §4.2 already carries the applied form of
this (*"The client-side rank must never be described as an anti-cheat mechanism"*). **No new rule
is minted here (§9); the hand-off is a pointer, and it is recorded in §10.**

### 2.3 Out of scope — named, so they are not re-litigated

Each of these is a real threat class. None is a threat to *this* document's subject *in this
phase*, and each is excluded for a stated reason rather than by omission.

| Out of scope | Why it is not a client-MVP concern | Where it would belong if it became one |
|---|---|---|
| **Server compromise** | There is no server in the MVP. | `17` §9 — owned there, post-MVP, **not designed here**. |
| **Network MITM / transport integrity** | The MVP has no network gameplay and no network state; the only traffic is fetching the app's own static assets, and transport security is a function of the host's TLS, not the client's code. | Hosting decision — `17` §13.7 and its escalation **E9** (owner, live system). |
| **Anti-cheat** | There is no adversary to cheat *against*: a player editing their own offline save harms only themselves (`12` §4.2), and T3 has not fired. | `17` §9, gated on T3. **This document designs none** (§8.2 explains why it *cannot*, on the client). |
| **DRM / IP protection of shipped assets** | `AGENTS.md` §5's constraint is **original IP** — the concern is that content is not derivative of another franchise, which is an authoring rule, not a client runtime control. Obfuscation is not security and would be scope creep. | Not a design-document concern. |
| **Physical access to the device** | A player's own machine is the player's own machine; the local save is already editable by design (`12` §4.2). | — |
| **Supply-chain compromise of the *build* environment** (CI runners, registry accounts) | A real class, but it is infrastructure and credential management for a live system, and it is the owner's, not the client's runtime. | `AGENTS.md` §7 (live-system approval) — **escalated in §10**. |
| **Browser-engine vulnerabilities** | Out of any application's control. | — |

**What remains in scope after this reduction is small — two load-bearing items (S1/S2, which are
the same package set seen twice) and three rules that exist to keep small surfaces from growing
unwatched (S5, S6, S7).** Stating that is the honest result, and it is a *better* result than a
longer table.
---

## 3. Browser policy — the positions

This is the core of the document. Each policy below takes a **defensible position** and then
states **what that position constrains** — because a policy whose cost is unstated is a policy
that will be quietly dropped the first time it is inconvenient.

**A blanket uncertainty statement, stated once and binding on all of §3:** this document was
written with **no bundle in existence**. CSP directive semantics are sensitive to *what the
bundler actually emits* — inline runtime chunks, blob workers, and `eval` in a dev overlay.
Therefore every concrete directive list below is a **starting shape, not a validated policy**,
and each one carries an explicit validation step and the milestone at which it must be performed.
**One thing formerly listed here is no longer uncertain and is deliberately removed from this
list: the WASM compilation token.** That is settled by the specification, not by the bundle (§3.1's
WASM note, verified 2026-10-31); only the bundler-emitted half of the policy remains open. This is
`07-ARCHITECTURE-REVIEW.md` §Reader's note applied literally:
*"If a lens depends on browser behaviour … the reviewer should state what it is confident of and
flag the rest rather than asserting."* Where this document is unsure, it says so and names what
would resolve it — a flagged uncertainty is worth more than a confident error, and a **resolved**
one should stop being flagged.

### 3.1 Content Security Policy

**Position: the client ships a Content Security Policy, delivered as a response header, and the
policy is default-deny on origins.**

**The shape of the policy.** The directives that matter for a Three.js + React + WASM(Rapier)
application, and what each one is *for*:

| Directive | Shape | What it constrains | Confidence |
|---|---|---|---|
| `default-src` | `'self'` | The fallback for every fetch class not named explicitly. Setting it to `'self'` is what makes the rest of the list a *narrowing* rather than the whole defence. | **High.** Foundational; bundler-independent. |
| `script-src` | `'self' 'wasm-unsafe-eval'` | Executable code origin. This is the directive that bounds S1 — third-party code cannot be pulled from an origin that is not listed. The WASM token is required because Rapier compiles WebAssembly and CSP gates that through `script-src` (see the WASM note below). | **High on intent; the WASM token is now specified, not guessed** — see the WASM note below. The bundler-emitted half is what M6 still validates. |
| `connect-src` | `'self'` | `fetch`/`XHR`/`WebSocket` destinations. This is the directive that bounds **exfiltration** if third-party code is ever compromised: even code that runs cannot post the save to an origin not on the list. | **High**, with one exemption to validate: any dev-server HMR socket. |
| `worker-src` | `'self'` | Web Workers and shared workers. Relevant because a future multi-threaded sim or WASM threading would spawn workers; today it should be as narrow as the bundle allows. | **Medium** — depends on whether the bundle emits a worker at all. |
| `img-src` | `'self'` `data:` `blob:` | Textures loaded from the bundle, plus canvas/`data:`/`blob:` sources used by the UI layer. | **Medium.** `blob:` is only needed if the app generates object URLs; validate. |
| `object-src` | `'none'` | Legacy plugin embedding (`<object>`/`<embed>`). Nothing in this stack needs it. | **High.** `'none'` is safe and costs nothing. |
| `frame-ancestors` | `'none'` | Whether *another page* may frame this one. This is the CSP form of §3.4's "never framed" position. | **High.** |
| `base-uri` | `'self'` (or `'none'`) | Prevents a `<base>` tag from re-pointing every relative URL. Cheap, and it closes a real injection amplifier. | **High.** |
| `form-action` | `'none'` | The app submits no forms. | **High.** |

**The WASM token requirement — now known from the specification, no longer a guess.** A Rapier-based
physics engine compiles a WebAssembly module. WebAssembly compilation is governed by **`script-src`**
(falling back to `default-src` when `script-src` is absent), and the CSP specification defines the
exact check. Its algorithm **§4.5.1 `EnsureCSPDoesNotBlockWasmByteCompilation(realm)`** reads:

> *"If source-list is non-null, and does not contain a source expression which is an ASCII
> case-insensitive match for the string `'unsafe-eval'`, and does not contain a source expression
> which is an ASCII case-insensitive match for the string `'wasm-unsafe-eval'`, then: … If policy's
> disposition is `enforce`, then set result to `Blocked`. … If result is `Blocked`, throw a
> `WebAssembly.CompileError` exception."*

**Three conclusions, all normative, all checked 2026-10-31 against
https://w3c.github.io/webappsec-csp/ (Editor's Draft, 27 October 2026):**

1. **The gate is `script-src`.** The algorithm reads `script-src` first and `default-src` only as a
   fallback — WASM compilation is not governed by some separate directive.
2. **`'wasm-unsafe-eval'` is sufficient.** It is a member of the spec's own `keyword-source`
   production (§2.3.1, alongside `'self'`, `'unsafe-inline'`, `'unsafe-eval'`, `'strict-dynamic'`,
   `'unsafe-hashes'`), so it is standard CSP and **not** a vendor extension. Either token satisfies
   the check; the narrow one alone does.
3. **`'unsafe-eval'` is *not* required for WASM** — in any engine that implements this algorithm.
   It is the *broader* grant, and MDN records that it *overrides* the narrow token
   (*"If the `'unsafe-eval'` source keyword is used, then this overrides any occurrence of
   `'wasm-unsafe-eval'` in the CSP policy"* —
   https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src).
   Adding it to satisfy WASM would therefore widen the policy and gain nothing.

**The resulting token set is `script-src 'self' 'wasm-unsafe-eval'`.** This is a **narrowing**, and
it closes what was previously an open uncertainty rather than leaving it to be discovered at M6.
Therefore:

- **`'unsafe-eval'` must not be shipped for WASM.** The earlier position ("not the default choice;
  do not ship without a recorded reason") stands, and is now stronger: **the specification shows no
  such reason exists for WASM**, so the contingency is closed rather than merely deferred.
- **What remains genuinely open is the bundler-emitted half only** — inline runtime chunks, blob
  workers, and any `eval` in a dev overlay. That is a property of what the bundler emits, and it is
  what the M6 validation still measures; it is **not** a question about the WASM token. The token is
  engine-independent and specified; the bundler's output is not.
- **WebGL does not itself require a CSP concession** to this document's knowledge — WebGL is a
  rendering API reached from permitted script, not a code-loading mechanism. Flagged as
  **assumed, not verified**, because a driver-level fallback path has not been observed here.

**Dev-server relaxations must not ship.** A Vite dev server uses HMR, which typically needs a
WebSocket in `connect-src` and may need looser script handling than the production bundle. That
relaxation is a **development-only** artifact. The specific trap to name, because it is the
common one: a policy delivered by `<meta>` tag in the HTML template ships to *every* build and so
carries the dev relaxation into production. **The dev policy and the production policy must be two
different policies, and the difference must be visible in the diff.** The validation step is not
"does dev work" but **"does `pnpm build` output violate the production policy"** — a check that
requires the production policy to exist separately from the dev one.

**What this position constrains, honestly.** A tight `script-src`/`connect-src` will break the
first feature that legitimately wants a new origin — a font CDN, an analytics beacon, a remote
asset. The policy's value is precisely that it forces that to be a *decision* rather than an
accident. Adding an origin to `connect-src` is a security-relevant change and should be reviewed
as one.

### 3.2 Subresource Integrity — and whether to use a CDN at all

**Position: the client does not use a third-party CDN for its runtime code or its assets, and
Subresource Integrity is therefore a defence-in-depth backstop rather than a load-bearing
control.**

The reasoning, in order:

1. **The app is already a self-hosted static bundle.** Every named dependency in `10` §5 IR-10 is
   a build-time package bundled into the output. None of them is loaded from a CDN at runtime
   today. There is no `<script src="https://cdn…">` in the design.
2. **A CDN therefore adds an origin and removes a control.** Serving the same bytes from a third
   party introduces an origin the build does not control, in exchange for a caching benefit the
   host already provides. Against S7 that is a strictly worse trade.
3. **If a CDN is ever used, SRI is mandatory, not optional.** SRI pins the *hash of the fetched
   bytes*, so a CDN (or anyone who compromises it) cannot substitute content. The stated rule:

   > **Any `<script>`, `<link rel="stylesheet">` or other subresource fetched cross-origin at
   > runtime must carry an `integrity` attribute with a cryptographic hash and a `crossorigin`
   > attribute.**

4. **Where SRI does NOT help, stated so it is not over-claimed:** SRI protects *individual
   cross-origin subresources* that carry an `integrity` attribute. It does **not** protect
   same-origin bundled code, does not cover a dynamically constructed `import()`, does not apply
   to `fetch`/XHR payloads, and does not cover anything loaded by a worker. **An SRI tag on one
   asset is not a supply-chain policy** — the supply-chain policy is §5. This document will not
   let SRI be cited as covering S1; it does not.

5. **`integrity` hashes must be generated by the build, never hand-written.** A hand-maintained
   hash is a hash that will be wrong, and a wrong hash fails closed (the asset does not load) —
   which at least fails loudly. If a CDN is adopted, the artifact that must exist is a build step
   emitting the attribute; that is a build decision for the milestone that adopts the CDN.

**Uncertainty, flagged:** this document has not verified any specific host's header-injection or
SRI-generation behaviour, because no host has been chosen. `17` **E9** records that the target
hosting environment is an open owner decision, live-system, `AGENTS.md` §7. **The SRI position
above is independent of which host wins**, because it recommends not needing a CDN; the CSP
delivery mechanism (§3.5) is not independent of it, and that is the hand-off in §10.

### 3.3 Cross-Origin policies — the real tension, and a deferred decision with a trigger

Three headers, and they are not one policy:

| Header | What it does | Position here |
|---|---|---|
| `Cross-Origin-Resource-Policy` (CORP) | Declares who may load *this* resource. `same-origin` blocks other sites from embedding this app's responses (e.g. as an image or script). | **Set `same-origin` on the app's own responses.** Cheap, and it is the correct default for an app with no cross-origin consumers. Confidence: high. |
| `Cross-Origin-Opener-Policy` (COOP) | Severs the `window.opener` relationship with cross-origin documents that open this one. | **Deferred with a trigger — see below.** |
| `Cross-Origin-Embedder-Policy` (COEP) | Requires cross-origin subresources to opt in (via CORP or CORS). | **Deferred with a trigger — see below.** |

**The tension, stated as a real tradeoff rather than a recommendation.**

COOP and COEP are, together, what a browser requires in order to grant a page **cross-origin
isolation** — and cross-origin isolation is the precondition for `SharedArrayBuffer`. That
matters here because a future **multi-threaded simulation** or **WASM threading** would want
`SharedArrayBuffer`, and `@dimforge/rapier3d-deterministic` is a WASM physics engine that could plausibly be
run threaded. So there is a real, forward-looking argument for enabling COOP+COEP now.

Against that: **enabling COEP breaks cross-origin resource loading.** With COEP on, every
cross-origin subresource must itself send CORP or be fetched with CORS — which means an image,
font, or asset from any origin that has not been configured will simply stop loading. Combined
with §3.2's SRI rule, an SRI-tagged cross-origin script also needs CORS headers from the CDN. The
two policies interact, and the interaction is where an afternoon disappears.

**The position taken here is to defer, deliberately, with a named trigger — not to decide now.**
Reasons:

1. **The MVP has one thread.** No design document in the set specifies sim threading or WASM
   threading as an MVP requirement; `AGENTS.md` §4 fixes a deterministic fixed-timestep sim and
   §5 forbids implementing later phases early. Enabling cross-origin isolation now would be
   adding a capability nobody asked for.
2. **The cost is immediate, the benefit is speculative.** COEP's breakage is felt the day it is
   enabled. `SharedArrayBuffer` is wanted on a day that has not been scheduled.
3. **It is trivially reversible in the safe direction.** Enabling COOP+COEP later is a host
   configuration change; a page that never enabled them has lost nothing but time.

**The trigger that forces the decision:**

> **The moment any work begins on multi-threaded simulation, WASM threading, or any feature whose
> design names `SharedArrayBuffer`, the COOP/COEP decision stops being deferred and must be made
> in that change** — including the audit of every cross-origin subresource the app then loads.

**Flagged uncertainty, and what resolves it.** This document is confident of the *direction* of
the tradeoff (isolation ⇒ `SharedArrayBuffer`; COEP ⇒ cross-origin subresource constraints) and
is **not** confident of the exact header value combinations, nor of the precise set of resources
that would break, because **no bundle and no host exist to test against**. What resolves it: a
future milestone adopting threading serves the production build with COOP+COEP enabled, boots it,
and records the exact failures. That recording is the input to the decision. `07`'s Reader's note
applies — state confidence, flag the rest.

### 3.4 Framing — is the game ever embedded?

**Position: the game is never framed, and the policy is "never framed", enforced by header.**

No design document in the set specifies an embedding or widget mode, and `AGENTS.md` §5 forbids
adding capabilities nobody asked for. There is no requirement that the game be embedded in a
third-party page, and no hub page that would want it. The default for a standalone
single-player app is therefore to refuse framing outright.

Named mechanisms, both of which should be set because they are defended at different layers:

**A note on which control is which, because the wording invites a misreading:** the two are **not**
both required. CSP `frame-ancestors 'none'` is the **normative, sufficient** control in every modern
browser; `X-Frame-Options: DENY` is **obsolete** — superseded by `frame-ancestors` — and is
**optional belt-and-braces**, worth setting only because it costs nothing and covers pre-2015
engines. Where both are present, `frame-ancestors` takes precedence. The CSP specification is
explicit: *"In order to allow backwards-compatible deployment, the `frame-ancestors` directive
overrides the `X-Frame-Options` header."* (§6.4.2.2 *Relation to `X-Frame-Options`*,
https://w3c.github.io/webappsec-csp/#frame-ancestors-and-frame-options — checked 2026-10-31.)
`frame-ancestors 'none'` alone satisfies §3.4; `X-Frame-Options` is **not** a second requirement,
and its absence is not a gap.

**What this constrains.** If an embedding feature is ever wanted — a widget, a portal thumbnail, a
streamer overlay — this header is what stands in its way, and the change is *this policy*, not a
host tweak. That is the correct place for the decision to live.

**Adjacent, and worth naming because it is the inverse:** the app itself embeds nothing. There is
no `<iframe>` in the design. **The iframe-`sandbox` attribute is therefore not applicable** — an
application cannot sandbox itself. The `sandbox` hits the review found in `07` are about the
absence of a *policy*, and the correct policy for an app that embeds nothing and is embedded by
nobody is **the two headers above**, not an attribute the app has no use for.

### 3.5 Where the headers are set — and the honest `<meta>` consequence

**The client is static-hosted.** `17` §13.7's verdict, cited and not restated: a container serving
a static directory *"does not earn its place, on its own merits"* in production, and *"the static
output should be hosted rather than containerized"*. That verdict is an **owner decision on a live
system**, and `17` **E9** already carries it.

**The consequence, stated honestly and without softening:** if the client is a directory of static
files on a host, then **CSP is a property of that host's response headers**. It is not something
the application code can assert about itself. Two delivery mechanisms exist, and they are **not
equivalent**:

| Mechanism | Expressiveness | Verdict |
|---|---|---|
| **HTTP response header** (set by the host/CDN) | **Full.** Every directive in §3.1 is expressible, including `frame-ancestors`, `report-uri`/`report-to`, and `sandbox`. | **The required mechanism.** |
| **`<meta http-equiv="Content-Security-Policy">`** | **Partial.** `<meta>` CSP **cannot express `frame-ancestors`** — that directive is header-only by specification — and it cannot carry the reporting directives either. | **A fallback for a host that allows no headers. Never the primary mechanism.** |

**The header-only set, from the specification (checked 2026-10-31, https://w3c.github.io/webappsec-csp/):**
the normative sentence on the directive itself is *"The `frame-ancestors` directive **MUST be
ignored** when contained in a policy declared via a `meta` element."* (§6.4.2), and the informative
note in §3.3 *The `<meta>` element* lists the full header-only set: *"The
`Content-Security-Policy-Report-Only` header is not supported inside a `meta` element. Neither are
the `report-uri`, `frame-ancestors`, and `sandbox` directives."* The table above is therefore
correct and complete.

**Three consequences that must not be discovered later:**

1. **`frame-ancestors` silently disappears under `<meta>`.** §3.4's primary modern control is
   header-only. A `<meta>`-delivered policy therefore **cannot** implement §3.4, and leaving
   `X-Frame-Options` unset in that scenario means the app is frameable while looking policed.
   This is the single most important line in §3.5. **Worse, and worth stating because it removes a
   false comfort:** `frame-ancestors` does **not** inherit from `default-src` — *"a policy that
   declares `default-src 'none'` will still allow the resource to be embedded by anyone"*
   (§6.4.2, https://w3c.github.io/webappsec-csp/#directive-frame-ancestors, checked 2026-10-31).
   A default-deny policy therefore gives **no** framing protection at all: `frame-ancestors` must
   be stated by name, and only a header can state it.
2. **A `<meta>` policy is baked into the HTML at build time**, so it is identical across
   environments. That is exactly the dev-relaxation trap from §3.1: the dev server's relaxation
   would ship, because `<meta>` has no notion of which build it is in. A header can differ per
   environment; a `<meta>` tag cannot, without building twice.
3. **A `<meta>` policy also applies only to content *after* the tag**, so anything earlier in the
   document is unpoliced — a detail that is easy to get wrong and invisible when it is.

**The position:** the client requires **header delivery**, and the requirement is stated as a
hosting requirement in §10's hand-off to `17` §13.7. **If the owner's chosen host cannot set
response headers, that is a finding to escalate, not a reason to fall back to `<meta>` and call
§3.1 satisfied.** The fallback is named above only so that the choice is made knowingly.

---

## 4. Dependency pinning and the trusted base

### 4.1 Lead with determinism, because that is the real argument

The strongest reason to pin the runtime dependency set is **not** supply chain. It is
**correctness**, and the security benefit arrives as a consequence.

`01-core-rules.md` **R-16.5** defines `stateHash` as a 64-bit FNV-1a (or xxHash64) computed over,
in order, the tick counter, every component store in ascending entity-index order, the run state
enum, the player level and XP, and the four gameplay RNG stream states. **Entity positions are
component-store fields.** Positions are produced, in part, by the physics engine.

`10-modules.md` §5 **IR-10** sanctions `@dimforge/rapier3d-deterministic` as the physics dependency, injected
into `sim/physics` rather than imported directly (the artifact name is load-bearing: see §4.2 and **`01` R-16.5**'s
physics artifact constraint). **Rapier is a floating-point solver.** A change
in its solver — a different integration order, a different broadphase threshold, a different
clamp, a change in how a resting contact is resolved — changes floats, which changes positions,
which changes the component store, which changes **the hash**.

**The same failure arrives from build configuration, not only from version drift.** Rapier's determinism is
an **opt-in build variant**, not a property of any package name. Upstream builds its
published WASM in separate variants from one template: `bindings/typescript/builds/prepare_builds/
prepare_all_projects.sh` iterates `features=(non-deterministic deterministic simd)`, and
`.../src/main.rs` maps the **non-deterministic** variant to *no* `enhanced-determinism` feature and
names its package `rapier3d` — i.e. the package a plain `@dimforge/rapier3d` install resolves to —
while the **deterministic** variant enables `enhanced-determinism` and is published as
`rapier3d-deterministic` (https://github.com/dimforge/rapier/tree/master/bindings/typescript/builds/prepare_builds ,
checked 2026-10-31). Rapier's own documentation agrees that determinism is not the default:
*"By default, Rapier is locally deterministic … However, doing this on two different computers may
result in completely different results"*, and cross-platform determinism requires
*"The `enhanced-determinism` feature of Rapier is enabled"*
(https://rapier.rs/docs/user_guides/rust/determinism, checked 2026-10-31).

**Therefore the pin in §4.2 is a pin on `@dimforge/rapier3d-deterministic`, not on
`@dimforge/rapier3d`.** The two are distinct registry artifacts at the same version and ship
**different** WASM binaries — at `0.21.0`, sha256 `17cfa80e…f1dd4b` (3 082 103 B) for the plain
package versus `4e9890fd…e97551` (3 105 893 B) for the deterministic one
(https://registry.npmjs.org/@dimforge/rapier3d , https://registry.npmjs.org/@dimforge/rapier3d-deterministic ,
checked 2026-10-31). **This is the sharpest version of §4.1's argument:** with a plain install, the
solver's floating-point behaviour is a property of which *build variant* the registry served, and
`R-16.5`'s hash can move with no version change and no game-code change at all.

**An honest limit on what this buys.** The deterministic artifact makes Rapier's results
reproducible **on the pinned artifact**. It does **not** make them bit-identical across engines,
and this document does not claim it does: `01` R-16.6's exactness caveat governs, and Rapier's own
transcendentals are pinned to a `libm` implementation rather than the host's `Math`. The
determinism-bearing build removes the *feature-configuration* divergence; it does not repeal
R-16.6.

Now the failure mode, which is the whole argument:

> **An unpinned physics engine can change the state hash without anyone changing a line of game
> code.** A `^` range on `@dimforge/rapier3d-deterministic` means a dev machine and CI can resolve
> *different patch or minor versions of the same declared dependency*. `14-testing.md` §15.2 states
> the consequence of exactly this shape for the browser — *"a green run today and a red run tomorrow
> would report a browser change as a code regression"* — and the physics engine is a strictly
> worse case, because its output is *hashed gameplay state*, not a capability report.

**The risk is not version drift alone — and for this dependency the two are the same thing.**
Stating the pin as "exact versions" is necessary but **not sufficient**, because the *feature
configuration* of the physics build is selected by **which package is depended on**, not by a flag
in this repo's code. A correctly version-pinned `^`-free install of the **wrong** package resolves a
build with no `enhanced-determinism` feature, and `R-16.5`'s hash moves with **no version change at
all**. So the pin has two halves that must both hold, and either alone is inert:

- **(a) the package name** — the dependency must be the determinism-bearing artifact, `@dimforge/rapier3d-deterministic` (§4.2); and
- **(b) the exact version** — no `^`, no `~`, plus a committed lockfile (§4.2).

**Pinning the version alone does not buy determinism if the wrong package is pinned; naming the
right package alone does not buy it if the version floats.** This is why §4.1 states the artifact
constraint rather than leaving the name to a reader's inference: the name *is* the feature
configuration. `01` **R-16.5**'s physics artifact constraint is the rule that makes this
load-bearing, and `10` §5 IR-10 carries the same name and the same warning.

`14` §6 already classifies a hash mismatch on the pinned engine as a **hard failure, not a flake**,
and `AGENTS.md` §4 states the rule this protects: *"any value that differs between two runs of the
same seed is a defect."* An unpinned physics engine is a machine for manufacturing that defect
with an innocent `pnpm install` — and, worse, for manufacturing it *asymmetrically*, so the
failure lands on CI while the developer's machine is green.

**The security reading follows and is genuinely secondary.** A floating version is also an
unreviewed code change executing in the client (`11` §2's "data is validated at load, then
trusted" has a supply-chain analogue here: *a dependency range is trust granted in advance to
code nobody has read*). But the argument that will actually be enforced — because it fails a test
rather than requiring judgement — is the determinism one. **This document leads with it
deliberately.**

### 4.2 The policy

| Element | Policy | Where recorded |
|---|---|---|
| **Runtime dependencies** | **Exact versions** in `package.json` — no `^`, no `~`, for every package in `10` §5 IR-10's set: `three`, `@react-three/*`, `react`, `zustand`, `idb`, and **`@dimforge/rapier3d-deterministic`** — **not** the plain `@dimforge/rapier3d`, which is upstream's *non*-deterministic build (§4.1). | `package.json` |
| **Build/dev dependencies** | Same treatment for anything affecting emitted output: bundler, TypeScript, the physics typings, the WASM loader if separate. | `package.json` |
| **Test dependencies** | Already governed by `14` §15.2's precedent. Not re-specified here. | `14` §15.2 |
| **Lockfile** | `pnpm-lock.yaml` **committed**, with integrity hashes, and CI installing from it (`--frozen-lockfile` or equivalent). An exact `package.json` plus an uncommitted lockfile is not a pin. | repository root |
| **Transitive dependencies** | Bounded by the lockfile, not by policy. The lockfile is what makes transitive resolution identical across machines; that is its job, and it is why committing it is part of the pin rather than a separate concern. | `pnpm-lock.yaml` |
| **Enforcement** | A check that fails the build if a specifier in the dependency set is a range. **Mechanism already exists** — see §4.3. | architecture test |

**Why `14` §15.2 is the model, cited rather than paraphrased.** `14` §15.2 pins an **exact**
Playwright version with **no `^`, no `~`**, records *where* the pin lives (`package.json`), names
the enforcement (*"a check fails the build if `package.json`'s Playwright specifier is a range
rather than an exact version"*), and — the part most worth copying — **distinguishes the pin from
the observation**: *"Pinning is the mechanism; the build number is a recorded observation of that
mechanism, and it is not the pin."* That distinction is exactly right and is adopted here: the
**policy** is "exact specifiers plus a committed lockfile"; the **values** are a snapshot that
changes whenever the pin is bumped, and no downstream document cites them as a requirement.

`14`'s stated rationale for the browser pin is also the rationale for this one, one step stronger:
an unpinned dependency makes a gate nondeterministic and reports a *dependency* change as a *code*
regression. For a browser that corrupts a capability report; for a physics engine it corrupts
**hashed gameplay state**, which is `01` R-16.5's currency.

### 4.3 Enforcement — one mechanism, two assertions

`14` §15.2 records that the browser pin's enforcement is *"a one-line assertion"* in `14` §10's
architecture test, which `10` §6.3 describes as a test that parses the import graph from source
and asserts the rules as executable assertions, so a violation *"fails a named test with a readable
message"*.

**The same test is the right home for this policy**, and the extension is one more assertion of
the same shape: iterate the dependency set, assert every specifier matches an exact-version
pattern. It reads `package.json`, needs no bundle, no browser and no network, and therefore **is
assertable from M0** — the milestone at which `AGENTS.md`, `charter` §2 and `10` are the governing
documents and the tooling lands (`15` §5).

**Two assertions, not one — and the second is the one that would otherwise be missing.** A
specifier regex over the dependency set proves **(a)** the version is exact; it does **not** prove
**(b)** the physics entry names the determinism-bearing package. Since §4.1 establishes that the
package name *is* the feature configuration, a manifest that pins the plain `@dimforge/rapier3d` to
an exact version **passes a version-only assertion and is still a determinism defect**. So the
assertion set is:

1. **Exact-specifier assertion** — every entry in IR-10's dependency set matches an exact-version
   pattern (no `^`, no `~`, no range, no `latest`, no git/tarball URL).
2. **Artifact-name assertion** — the physics dependency's **key** in `package.json` is exactly
   `@dimforge/rapier3d-deterministic`. This is a **manifest** check, not an import-graph check, and
   it must **anchor to the whole key**, not a prefix: `@dimforge/rapier3d` is a **prefix substring**
   of `@dimforge/rapier3d-deterministic`, so an unanchored match is satisfied by the wrong entry.

**Hand-off — where this check is written, and why it is not written here (`10` §6.3, `14` §10).**
`10` §6.3 currently specifies an architecture test over the **import graph** and asserts import
*shape*; that test parses source and **cannot see `package.json` at all** — no import-graph
iteration can observe a manifest key. The manifest assertion therefore needs a home in `10` §6.3's
test file alongside the import-graph assertions (the same file, a different reader), and the
milestone item that requires it is `15` §5's. **This document specifies the requirement and the two
assertions; it does not write the test, and it does not edit `10` §6.3 or `14` §10.** Recorded as
hand-off **H8** (§9) with `10` §6.3 named as the section. The same note applies to IR-10's lint
pattern, whose trailing `/` is load-bearing for exactly the prefix-substring reason above.

### 4.4 What happens on an upgrade — who reviews it and what is re-verified

**The rule: a pin bump is a reviewed change with a stated re-verification, never a routine
`pnpm update`.** Concretely, for a bump to any package in the set:

| Step | What happens | Why |
|---|---|---|
| **1. Scope the bump** | Name the package, the from-version, the to-version, and whether it is patch, minor or major. **For the physics artifact, also confirm the package name is the determinism-bearing one** — a "bump" that silently moves to the plain `@dimforge/rapier3d` is not a version change and would not be caught by a version comparison (§4.1, `01` R-16.5). | An unreviewable "updated deps" change is how S1 goes unnoticed; for physics, a *name* change is a determinism change wearing no version number. |
| **2. Review** | Reviewed like any other change, by a session that did not author it (`AGENTS.md` §2). A major bump of `three`, `react` or `@dimforge/rapier3d-deterministic` is a *substantive* change, not a chore. | `10` §5 IR-10 makes these the trust base; changing the trust base is architecture. |
| **3. Re-run the determinism suite** | The taped replay from `01` R-16.5 / `14` §6 must reproduce its recorded hash, **exact equality on the pinned CI engine**, zero tolerance. | **A physics bump that changes the hash is a gameplay change wearing a version number.** This is the step that earns the policy. |
| **4. If the hash changed** | That is not a flake and not a test to update. It is a deliberate behaviour change: it requires the recorded hash to be updated **as part of the same change, with the diff explained**, and it invalidates old replay tapes by design. | `14` §6's handling rule already governs; `01` R-16.8 does the same thing for content, deliberately rather than silently. |
| **5. Re-run the browser smoke gate** | `pnpm build && pnpm test:browser` (`14` §12 stage 6). | A render-side dependency bump is only observable in a browser. |
| **6. Re-validate the CSP** | If the bump changes what the bundle emits (a new blob worker, a WASM loader change, an inline chunk), §3.1's directive list is re-validated at that moment. | **This is the link between §3.1 and §4: the CSP is validated against a bundle, so a bundle-changing bump invalidates the validation.** A bump is one of the named events that re-opens §3.1. |
| **7. Record the observation** | The new version is recorded; the old recorded value is replaced in the same change. | `14` §15.2's mechanism-vs-observation rule. |

**`AGENTS.md` §5 applies:** *"When a deliberate architectural decision changes, update the design
doc in the same change."* A pin bump that changes determinism, bundle shape, or the trust base is
such a change. The architecture test in §4.3 is what makes step 3 non-optional — the hash gate
fails whether or not anyone remembers this table.

**What this position constrains, honestly.** Exact pins mean security patches do not arrive
automatically; they arrive when a human bumps them. That is a **deliberate trade of patch latency
for determinism**, and it is the same trade `14` §15.2 already made for the browser. The
mitigation is that the bump procedure above is short enough to actually be run — a procedure
nobody runs is worse than no procedure. **Owner escalation:** nothing here needs one, because no
new live-system artifact is created; this is a repo-level engineering rule.

---

## 5. Content as untrusted input — the data boundary

**Position: content records are validated at load because the sim's determinism and the
diagnostics contract depend on it — NOT because content is a security boundary.**

This distinction matters, because "we validate content" can be misread as "content is untrusted
input" and then relied on as a security control it was never designed to be.

**What is true, cited from `11-content-schemas.md` §2 and §6 and not restated:**

- `11` **§2** establishes that content is parsed, validated, cross-referenced and frozen **once**,
  at bootstrap, before any `World` exists and before the first tick; that an invalid record aborts
  the load loudly rather than falling back to a default; and that the sim may then **assume its
  inputs are already valid** rather than re-checking them per tick.
- `11` **§6.6** makes the registry deep-frozen and read-only after load.
- `11` **11.2.5** is the boundary rule that matters most here: **no content is read at runtime that
  was not validated** — a record may not be loaded lazily after the run begins.

**The security reading of those facts, which is what this document adds:**

1. **Validation is for diagnostics and determinism, not for containment.** A validator that
   rejects a malformed enemy record prevents a crash and a hash divergence; it does not prevent an
   *attacker* from doing anything, because the attacker in the MVP content path does not exist —
   content is not a network input.
2. **Content is trusted because it ships in the build.** The bundle and the content are produced by
   the same build from the same repository. A player cannot substitute a content file without
   already controlling the shipped bundle, at which point every client-side control is moot anyway
   (§8.2).
3. **Therefore the honest statement of the trust boundary is: content is *trusted data that is
   validated anyway*, and the validation's value is correctness, not security.** `AGENTS.md` §4
   says it in one line — *"Data is validated at load, then trusted."*

**The trigger that would change this — name it, so it cannot be crossed silently:**

> **The moment any content record is fetched over the network at runtime — a live-ops table, a
> remote catalogue, a downloaded region, a user-authored or shared content pack — it is no longer
> build-shipped content and this section's trust reasoning does not apply to it.** That feature is
> a new mechanism with its own validation, its own versioning and its own security review.

`11` **11.2.5** already says the first half of this in its own words (*"If a future feature needs
runtime-supplied data … it is a different mechanism with its own validation and versioning, and it
must not enter `ContentRegistry` un-validated"*). **This document adds the second half, which is
the security half:** that a runtime-fetched content mechanism also requires a re-evaluation of
this section, of §3.1's `connect-src`, and of §3.2's SRI rule. A network content source without
those three re-examined is an unspecified trust base reintroduced through the back door — which is
precisely the defect §1.1 documents.

**What this constrains.** It forbids the convenient shortcut of "just fetch the new balance table
from somewhere". That shortcut is not forbidden because it is dangerous today; it is forbidden
because it would silently invalidate the argument that makes content safe today.

---

## 6. Text rendering — the injection rule

**Position: every displayed string is rendered as text, never as markup.**

The rule, stated so that it is checkable by grep rather than by judgement:

> **No dynamically-derived string is ever passed to `innerHTML`, `outerHTML`,
> `dangerouslySetInnerHTML`, `insertAdjacentHTML`, or any equivalent markup-injection sink.**
> Dynamic values are rendered as React children (which escape by construction) or assigned to
> `textContent`.

**The React escape hatch, named as the thing to grep for.** React escapes text children by
default; the escape hatch is **`dangerouslySetInnerHTML`** — and it is named `dangerously` for
this reason. It is therefore the single token a reviewer greps for, and the rule above is written
so that the answer is a **zero-hit grep**, not an opinion. The same applies to the narrow set of
direct-DOM APIs above, which are reachable from a `ref` and so are not covered by React's
escaping at all.

### 6.1 Why state the rule when the surface is currently empty

The reviewer's finding is that **the MVP has no player-entered free text.** Display names are
content-authored: `06-enemies-bosses.md` §5.1's `displayName` is described in the schema itself as
*"original-IP name, player-visible"* — a field in an authored record, validated at load like every
other field (`11` §2), and frozen with the registry (`11` §6.6). The same shape appears in the
region, boss and elite records (`08` §H4 reads `RegionDef.displayName`).

**So the risk today is low, and this document says so plainly rather than dressing it up.** But
the *value* of writing the rule down now is not proportional to the risk today — it is
proportional to what happens at the boundary:

> **No document currently states this rule.** The first feature that introduces a player-authored
> string — a player name, an account display name, a chat line, a save-file label, a shared
> build name — would therefore inherit an **unstated** boundary. Whoever implements it would
> reasonably assume that because nothing was written down, nothing was required.

**Stating the rule now is the valuable part, precisely because the surface is currently small.**
A rule written when the surface is empty costs one paragraph and is trivially satisfied; the same
rule written after the first player-name field exists costs an audit of every render site that
touched it. This is the cheapest possible moment to fix it.

### 6.2 The features that would first need this revisited

Named explicitly, so the trigger is concrete rather than abstract — **any of these re-opens this
section**:

1. **Player names or display names authored by the player** (rather than by content). This is the
   first and most likely.
2. **Accounts** — an account name is a network-supplied string, arriving from a source the client
   does not control even if it validates it.
3. **Any shared or imported artifact** — an imported save, a build code, a shared seed label, a
   content pack, a replay name. Anything that arrives from outside the build.
4. **Localisation or a string-table mechanism**, if any entry can be supplied outside the build.
   In-build translation files remain content and remain governed by §5.

**What each of these also re-opens:** a network-supplied string additionally re-opens §5's content
boundary and §3.1's `connect-src`. These sections are deliberately cross-referenced so that the
first feature to cross one boundary is inspected against all of them at once.

### 6.3 What this constrains

It forbids rich text in any dynamic string — no inline markup, no HTML formatting, no
`dangerouslySetInnerHTML` for a "just this one label" convenience. **If a future feature genuinely
needs formatted text, the correct answer is a structured representation rendered by components,
not an HTML string.** That is a design constraint, and it is the intended cost of a rule that
keeps the escape hatch at zero hits.


---

## 7. The client-side secrets rule

**Position: nothing in the client holds a credential, a signing key, or an API secret. Not now,
and not as a future convenience.**

The rule, in its checkable form:

> **No value shipped in the client bundle, held in client memory, written to IndexedDB, cached by
> a service worker, or readable by application JavaScript may be a credential, a signing key, or
> an API secret.** A client can hold a *bearer artifact* that is useless without the server it is
> presented to; it can hold nothing that is itself a secret.

### 7.1 Where this comes from, cited

`17-backend-and-services.md` **§3.2** owns the server half of this and states the constraint in
its own words — *"Credentials never exist in the client"*, naming memory, IndexedDB, service
worker caches, and readable cookies as the places they must not be, and distinguishing the client's
*bearer artifact* from anything that can derive a password or mint a token.

`17` **§13.7** applies the same rule to the deployment artifact, and it is worth citing because it
is the sentence this document most wants visible at the client: the client image **must not** hold
a credential, a signing key, or authoritative state, because *"a server secret inside that bundle
would be a secret given to every player."*

**This document does not design that half.** `17` §3 owns the credential flow, the token issuance
and the storage rules. §7 here owns only the **client-side prohibition**, and it is a prohibition,
not a design.

### 7.2 The honest consequence, which is the useful part

**A client cannot keep a secret.** This is not a policy choice; it is a property of shipping code
to a machine the player controls. Every byte in the bundle is readable, and every in-memory value
is inspectable by whoever is running the browser.

Therefore: **any anti-cheat mechanism that depends on a secret held client-side is impossible.**
Not "weak" — impossible. A signature computed in the client can be recomputed by the client's
owner, because the key is in the same bundle as the code that uses it.

**And that is exactly why two things the design already says are true:**

1. **`12` §4.2's local rank is not trustworthy.** `12` §4.2 (cited by section, per §2.2a) states
   that the checksum *"is not a signature and there is no secret key"*, and that this is why a
   tampered save harms only its owner. **The secret-key impossibility is the reason there is no
   signature.** §7.2 is the general form of `12`'s specific case.
2. **`17`'s server is the fix, not a better client.** `17` §9.1's trust boundary — the server
   consumes only the `InputFrame` and derives everything else by running the same deterministic
   sim — is the only structure in the design that produces a trustworthy result, and it requires a
   server. That is why the answer to T3 (§2.2b) is `17`'s authority and not a client hardening
   pass.

**Cited, not redesigned.** This document adds no anti-cheat mechanism, specifies none, and
corrects `17` in no respect. The point of §7.2 is to prevent a category error: someone reading
§7's rule as an obstacle to be engineered around, when it is in fact the reason the design's
architecture is shaped as it is.

### 7.3 What this constrains

- **No client-side signing or verification of anything that must be trusted.** §5's content
  validation is not signing, and must not be described as integrity *protection*.
- **No third-party API keys embedded in the bundle** — no analytics key, no asset-service token,
  no error-reporting DSN carrying write authority. If a feature needs one, it needs a server, and
  that is a `17` question.
- **No obfuscation as a substitute.** Minification and name-mangling raise the effort of reading a
  bundle; they do not make a secret secret. Treating them as if they did is `AGENTS.md` §5's fake
  functionality in a security costume.

---

## 8. Rulebook gaps and what this document does not mint

**No `R-*` ID is minted here, and no rulebook edit is proposed.** Every rule cited in this
document resolves to a document that owns it:

| Cited | Owner | What this document takes from it |
|---|---|---|
| `10` §5 **IR-10** | `10-modules.md` | The third-party dependency set (the trust base). Not restated, not widened. |
| `01` **R-16.5**, **R-16.8** | `01-core-rules.md` | The state hash and its content-version seed — the determinism argument in §4.1. |
| `12` **§4.2** | `12-save.md` | What the save checksum does and does not buy. Cited by section. |
| `11` **§2**, **§6.6** | `11-content-schemas.md` | The load-time contract and registry immutability. |
| `14` **§15.2**, **§6** | `14-testing.md` | The exact-version pin precedent and its enforcement shape. |
| `17` **§3.2**, **§7.3**, **§9**, **§13.7** | `17-backend-and-services.md` | Credentials, the T3 trigger, server-side security, and the static-hosting verdict. **None of it is designed here.** |
| `AGENTS.md` §3–§6 | repo root | Layering, engineering rules, scope, evidence. |

**Two things this document observed but does not fix, recorded so they are not lost:**

1. **`AGENTS.md` §10's command table is still placeholder.** It reads `<package manager> install`,
   `<command>`, and so on, and its own comment declares the table *"a DECLARED TODO, NOT A
   WORKING SURFACE"*: *"The repo exists — `package.json`, `package-lock.json`, `node_modules/` and
   `tools/webgl-probe.js` are all on disk. What does not exist is any runnable command."* It
   records the measured state as *"`"test": "echo \"Error: no test specified\" && exit 1"` — the
   npm-init default, which deliberately fails"*, and states that *"Until M0 lands this table,
   NOTHING IN THIS REPO CAN BE RUN."* **This document therefore cannot cite a single real
   command**, which is why §3.1's validation steps are described as procedures to be run at M0/M6
   rather than as commands run here. That is an honest limitation, not an omission — and the table
   being a placeholder is correct per `AGENTS.md` §5 (no fake functionality), so it is not a
   defect. It is recorded because **§4.3's enforcement and §3.1's validation both become runnable
   only once that table is real**, and the table's owner should know that two policies are waiting
   on it. *(Quotation refreshed 2026-10-30: §10 was amended after this item was written — it
   previously carried no `The repo exists` sentence, so the premise quoted here then was that the
   table was a TODO "until the repo exists". The amendment does not change this item's conclusion,
   and `AGENTS.md` §10 now names this very item as one of the two policies waiting on it.)*
2. **`charter` §2.5 says exact versions are pinned at Phase 0 and are "not decided in this design
   pass."** That is consistent with §4 above: the **mechanism** (exact specifiers + committed
   lockfile + the enforcement assertion) is decided here, and the **values** are decided at Phase 0
   — which is `14` §15.2's mechanism-versus-observation distinction applied to this set. **No
   conflict, recorded so a reader does not read one in.**

---

## Deferred

Nothing in this list is decided, and each item names what would decide it. A deferral without a
trigger is an omission, so every row has one.

| # | Deferred item | Why deferred | The trigger / what resolves it |
|---|---|---|---|
| **D1** | **The bundler-emitted half of the CSP directive list** — *narrowed from "the exact CSP directive list" 2026-10-31.* §3.1's directive shape is settled and the **WASM token is now known from the specification** (§3.1's WASM note). What remains open is only what the *bundler* emits: inline runtime chunks, blob workers, a dev-overlay `eval`. | The WASM token is a specified, engine-independent rule and is **no longer bundle-dependent**; the bundler's emitted output genuinely is, and no bundle exists. | **M0** for the shell, **M6** for the real Rapier + three bundle. Serve the production build report-only, boot it, record the violations, write the list from the observations. **This is now a confirmation of a known expected set, not a discovery.** |
| **D2** | **CLOSED 2026-10-31 — the WASM `script-src` token.** **Resolved:** the token is **`'wasm-unsafe-eval'`**, and **`'unsafe-eval'` is not required for WASM** in any engine implementing CSP §4.5.1. The policy ships `script-src 'self' 'wasm-unsafe-eval'`. | Was: *"confident of the direction, not of the token set on the pinned browser."* Now settled **normatively by the specification**, which is engine-independent — see §3.1's WASM note. | **Resolved:** https://w3c.github.io/webappsec-csp/ §4.5.1 and §2.3.1 (checked 2026-10-31). **If a future bundle is measured to require `'unsafe-eval'`, that is a new finding to record with the build and the failing narrower token — not a reopening of this item.** |
| **D3** | **The COOP/COEP decision.** §3.3 states the tradeoff and declines to decide. | `SharedArrayBuffer` has no MVP consumer, and COEP breaks cross-origin loading immediately while the benefit is speculative. | **The moment any work begins on multi-threaded simulation, WASM threading, or a feature whose design names `SharedArrayBuffer`.** That change audits every cross-origin subresource and makes the decision. |
| **D4** | **Whether a CDN is used at all.** §3.2 recommends against it. | `17` **E9** records that the target hosting environment is an open owner decision on a live system (`AGENTS.md` §7). | The host decision. **If a CDN is adopted, SRI becomes mandatory per §3.2 rule 3, and the build must emit the `integrity` attributes.** |
| **D5** | **CSP header delivery, and the `<meta>` fallback.** §3.5 asserts header delivery is required. | Whether the chosen host can set response headers is unknown and is exactly what `17` E9 leaves open. | The host decision. **If the host cannot set headers, `frame-ancestors` (§3.4) becomes inexpressible — that is an escalation, not a fallback (see §9, H4).** |
| **D6** | **Any report-only / reporting endpoint for CSP violations** (`report-to`). | It is a network destination and a live-system artifact; adding one is `AGENTS.md` §7 territory. | Not needed before a host exists. Named only so that D1's validation run is understood to produce *console* violations, not collected reports. |
| **D7** | **The exact pinned versions themselves.** §4.2 pins the *mechanism*, not the values. | `charter` §2.5 places the values at Phase 0; no `package.json` exists. | Phase 0 / M0, per `charter` §2.5. The values are an observation of the mechanism, exactly as `14` §15.2 says of the browser pin. |
| **D8** | **A dependency-vulnerability scanning step in CI.** | It is a real practice, and it is **not** in the MVP scope of the init brief. Adding it now is `AGENTS.md` §5 scope creep. Its value is also lower than §4.1's determinism argument, which the pin already serves. | A phase that adds CI tooling beyond `14`'s gates. **Named here so its absence is a decision rather than an oversight.** |
| **D9** | **Any anti-cheat, tamper-resistance or DRM mechanism.** | §7.2 explains why a client-side one is *impossible*, not merely deferred, and `12` §4.2 establishes the current position is acceptable and deliberate. | **T3** (`17` §7.3) — and the fix is server-side authority (`17` §9), not a client control. |

---

## 9. Escalations and hand-offs

**No document other than this one was edited.** These are hand-offs: each names the document, the
section, what is needed, and why this document cannot supply it. Per `AGENTS.md` §1, a shared
artifact has one owner and this document is not taking any of these over.

| # | Hand-off to | Section | What is needed | Why it is not done here |
|---|---|---|---|---|
| **H1** | `AGENTS.md` | **§10** (Running things) | The placeholder command table needs its real values — install, build, test, lint, determinism check. | §8 item 1: **§3.1's CSP validation and §4.3's enforcement assertion cannot be run as commands until this table is real.** This is the hand-off with the longest shadow. |
| **H2** | `AGENTS.md` | **§4** or a new section | The **exact-pin rule** for the runtime dependency set (§4.2), as a repo-level engineering rule, alongside §4's existing non-negotiables. | This document can state the client's policy; only `AGENTS.md` makes it bind every session. `AGENTS.md` §3 already establishes the principle *"A rule with no check is a rule that will be dropped silently"* — §4.3 supplies the check, `AGENTS.md` should supply the rule. |
| **H3** | `AGENTS.md` | **§3** (and `10` §6) | A **text-rendering rule** (§6): no `dangerouslySetInnerHTML` or markup-injection sink on dynamic values. Currently stateable only as a lint rule if the repo chooses to add one. | §6's rule is enforced by review and grep today. If it is to be *mechanically* enforced, that is a lint rule and belongs in `10` §6.2's ESLint surface. **Not edited here (I own only `19`).** |
| **H4** | `17-backend-and-services.md` | **§13.7**, and **E9** in §13.11 | A line recording that **static hosting carries a security requirement, not only a deployment preference:** the host must be able to set **CSP** response headers, because `<meta>` CSP cannot express `frame-ancestors` (§3.5) and only a header can. **`X-Frame-Options` is optional** — it is obsolete and superseded, and `frame-ancestors 'none'` alone satisfies §3.4 (§3.4's note, CSP §6.4.2.2). The requirement is **one header capability, not two headers**. | `17` §13.7 owns the static-hosting verdict and E9 owns the host decision. **`17` is not mine to edit, and E9 is an open owner decision** — this document cannot close it. **This is the most consequential hand-off in this table.** |
| **H5** | `17-backend-and-services.md` | **§13.7 / §3.2** | Confirmation that no credential, signing key or API secret enters the client bundle (§7), and that a third-party API key requirement is a server-side question. | §7 cites `17` §3.2 and §13.7 rather than restating or extending them. The hand-off is a **cross-reference in the other direction**, so a reader arriving at `17` first finds §7. |
| **H6** | `17-backend-and-services.md` | **§7.3** | No change requested. Recorded because §2.2b adopts T3 as its expiry trigger and this document should be discoverable from the trigger's own section. | — |
| **H7** | `12-save.md` | **§4.2**, register **E-12.6** | No change requested to the position. §2.2a confirms **E-12.6's recommendation** (cite by section, not line) is followed here and that the line count moved as recorded (`375:` on disk, verified this session). | `12`'s register already asks for this; this document is a second consumer adopting the fix. Recorded so `12`'s owner knows the recommendation has a taker. |
| **H8** | `10-modules.md` | **§5 IR-10** (and its lint pattern) | **The pin names `@dimforge/rapier3d-deterministic`, not `@dimforge/rapier3d`** (§4.1/§4.2). IR-10 remains correct in *substance* — Rapier is still injected into `sim/physics`, never imported directly — but a reader arriving at the *owner* of the import boundary must find the same name the pin uses, or the two would disagree. **Status: the artifact name is now corrected at `10` §5 IR-10 and its dependency-cruiser pattern gained the load-bearing trailing `/`; this hand-off is discharged and recorded as closed.** | **`10` is not mine to edit** (§1: a shared artifact has one owner). Raised because a stale sanctioned name in the *owner* of the import boundary is exactly the kind of silent divergence the pin exists to prevent. **Re-verified on disk this session; the correction landed.** |
| **H8b** | `10-modules.md` **§6.3**, with `14-testing.md` **§10** | **§6.3** (the architecture test) | **A second assertion, over the *manifest* rather than the import graph.** §4.3 specifies two assertions: (1) every specifier in IR-10's dependency set is an exact version; (2) the physics dependency's **key** in `package.json` is exactly `@dimforge/rapier3d-deterministic`, **anchored to the whole key** because `@dimforge/rapier3d` is a prefix substring of it. §6.3's existing test parses the *import graph from source* and **cannot see `package.json`** — it asserts import **shape** only, so assertion (2) has no home in it today. | **`10` §6.3 and `14` §10 are not mine to edit.** §4.3 supplies the requirement; the test that reads the manifest belongs with the existing architecture test, and the milestone item requiring it is `15` §5's (**H9**). **This is the hand-off the `10`-modules worker asked to be made precisely** — `19` ~§4.3 named the check but no document actually writes it. |
| **H10** | `12-save.md` | **§1.3 durability goal / §8.5** | Research **E-9**: `12` was silent on `navigator.storage.persist()` (`grep -c 'persist()' docs/design/12-save.md` → **0**), while durable data is **best-effort and evictable by default**, and `12` §1.3 framed durability entirely around crash, partial write and corruption. **Status: DISCHARGED — `12` §8.5 now states the request-and-handle rule and the per-outcome durability promise, §1.3.1 scopes the crash guarantee, §8.6 separates eviction from corruption, and §8.7 records the quota non-issue. Re-measured on disk this session: `persist()` → 11 hits.** | **Not a security fix** — recorded here so it was not lost. **`12`'s owner took it; this row can be closed against `12` §8.5.** `12` §15 hand-off **H-12.b** carries the reciprocal note. |
| **H9** | `docs/deploy.md` | **§1.2 / the security-headers section** | The origin must set, at minimum: `Content-Security-Policy` including `script-src 'self' 'wasm-unsafe-eval'` and `frame-ancestors 'none'`. **`X-Frame-Options` is optional** (§3.4). If the deploy doc's header list is expressed as "both framing headers", correct it to the single sufficient one. | This is the **same requirement as H4** seen from the deployment side, and `docs/deploy.md` is where a person actually writes the header. Named separately because H4 only reaches `17` §13.7's hosting verdict, and the header is set by whoever writes the deploy config. |
| **H8** | `14-testing.md` | **§10** / **§15.2** | The exact-pin **enforcement assertion** (§4.3) is an extension of §15.2's existing one-line assertion in the same architecture test. **The manifest half of it (assertion 2, §4.3) is new work, not an extension** — §15.2's existing assertion is version-shaped and cannot see the physics *package key*. | `14` owns the harness and the browser pin's enforcement. `10` §6.3 is the test's home. **Whichever owner extends it, the version assertion is one more iteration over a package list** — but the artifact-name assertion needs a manifest reader, which the import-graph test does not have. |
| **H9** | `15-roadmap.md` | **§5** (M0 and M6 rows) | Two new M0/M6 acceptance items: (a) a production build boots under a **report-only** CSP with the violations recorded; (b) the architecture test asserts exact specifiers for the IR-10 dependency set. | `15` owns the milestone contract format and its acceptance criteria. **A milestone with no gate is not a milestone** (`15` §...). Both items are cheap at M0 and expensive to retrofit. |
| **H10** | **Owner** (escalation, `AGENTS.md` §7) | — | The **build-environment supply-chain** class (§2.3): CI runner and registry-account credential management. Real, but infrastructure, not client design. | Live system / `AGENTS.md` §7. **Named as out of scope with a destination rather than silently excluded.** |

**Explicitly not escalated, so this list does not grow by reflex:** the client security posture
itself (this document is the answer), the SRI position (independent of the host decision — §3.2),
the content trust boundary (§5 states it), and the secrets rule (§7 cites `17` and designs
nothing).

---

## 10. Traceability

**What this document is accountable for, and the state of each.**

| Requirement | Where | Status |
|---|---|---|
| The gap, measured and reproduced | §1.1 | **Verified on disk this session.** Counts reported as returned. |
| Threat model with in-scope/out-of-scope split | §2.1–§2.3 | **Complete.** Seven in-scope rows, six named out-of-scope classes, and an explicit "the surface is small" statement. |
| Save-tampering position, cited by section | §2.2a | **Complete.** `12` §4.2 cited by section; the stale line number reproduced (`375:`) rather than assumed. |
| The expiry trigger for that reasoning | §2.2b | **Complete.** T3 quoted from `17` §7.3; the fix pointed at `17` §9. |
| CSP position | §3.1 | **Shape complete; WASM token resolved from the specification (`script-src 'self' 'wasm-unsafe-eval'`); the bundler-emitted half remains flagged** (D1, D2 closed). |
| SRI position, and the CDN question | §3.2 | **Complete**, including the explicit statement that SRI does not cover S1. |
| Cross-Origin position and the COOP/COEP tension | §3.3 | **Tradeoff stated; decision DEFERRED with a named trigger** (D3). |
| Framing position | §3.4 | **Complete** — never framed; `frame-ancestors 'none'` is the sufficient control, `X-Frame-Options` is named as optional belt-and-braces, and why `sandbox` does not apply. |
| Where headers are set, and the `<meta>` consequence | §3.5 | **Complete and spec-verified**, including the header-only `frame-ancestors` consequence and the no-`default-src`-fallback caveat. |
| Pinning policy, led by determinism | §4.1–§4.4 | **Complete.** `R-16.5` cited by ID (its physics artifact constraint is the rule, not restated here); the **determinism-bearing artifact is named** (`@dimforge/rapier3d-deterministic`, §4.1/§4.2/§4.3); §4.1 now states the risk as **artifact choice *and* version**, because the package name carries the feature configuration; §4.3 specifies **two** enforcement assertions (exact specifier **and** the manifest key, anchored to the whole key); the pin *mechanism* decided, values deferred (D7). |
| Content-as-data boundary and its trigger | §5 | **Complete.** `11` **11.2.5**'s rule cited and extended with the security half. |
| Text-rendering rule, escape hatch named | §6 | **Complete.** `dangerouslySetInnerHTML` named as the grep target; revisit triggers named. |
| Client-side secrets rule | §7 | **Complete.** Cites `17` §3.2/§13.7 and designs none of it. |
| Uncertainties flagged | §3.1, §3.2, §3.3, §3.5, D1–D9 | **Complete.** The inline WASM uncertainty note in §3.1 is **resolved** (2026-10-31); the remaining inline notes stand. Nine deferred items remain listed, each with a trigger — of these **D2 is closed** and **D1 is narrowed** to the bundler-emitted half. |
| Escalations and hand-offs | §9 | **Complete.** Hand-offs to `AGENTS.md`, `17`, `12`, `10`, `14`, `15`, `docs/deploy.md` and the owner; no other document edited. **H8 (artifact name in `10` §5 IR-10) is discharged**; **H8b is new** — the manifest assertion §4.3 specifies has no home in the import-graph test and is handed to `10` §6.3 / `14` §10; **H10 (the `12` `persist()` silence) is discharged** against `12` §8.5. |

**Citations used, and the one discipline applied throughout:** every number, format and rule ID
belongs to another document and is **cited, never restated** — `01` R-16.5/R-16.8, `10` IR-10,
`12` §4.2, `11` §2/§6.6, `14` §6/§15.2, `17` §3.2/§7.3/§9/§13.7. Every citation into `12` and
`17` is **by section, not by line**, so that the E-12.6 class of stale citation cannot recur here.

**A naming hazard, recorded because it bit once during authoring.** Three different documents now
carry a section numbered **§7.1**, and a bare `§7.1` in this set is therefore ambiguous:

| `§7.1` in… | What it is | How this document cites it |
|---|---|---|
| `17-backend-and-services.md` | The trigger table, where **T3** lives (§2.2b). | Always `17` §7.1, never bare. |
| `AGENTS.md` | §7.1, milestone-push authorisation (added after this document was drafted). | `AGENTS.md` §7.1, where relevant. |
| **this document** | **§6.1** — the rationale for the text-rendering rule. It was briefly numbered §7.1 before the section order was settled to read §1…§10 monotonically. | Self-references are written out (`§6.1`), and the stale `§7.1` in the S5 threat-model row was corrected to `§6.1` with the surrounding reorder. |

**No hand-off in §9 is affected by `AGENTS.md` §7.1.** That section authorises the coordinator to
push **at milestone completion**; this document is a design-phase artifact, and `AGENTS.md` §7.1
states in terms that *"a design-phase commit described as a milestone — completing the design set
is not completing M⁻¹…M8"* is **not** push-eligible. This document claims no milestone gate, cites
no passing test, and produces no gate artifact, so §7.1 does not apply to it and nothing in §9
should be read as invoking it. **No commit was made** (`AGENTS.md` §7 default stands).

**What this document cannot claim, restated once at the end because `AGENTS.md` §6 requires it
prominently rather than in a footnote:**

> **No code exists. Nothing in this document has been executed, tested, scanned or measured. There
> are no test results, no scan output and no penetration-test findings behind any sentence here.
> Every position in §3 and §4 is a *specification* — a commitment about what the client will do —
> and the validation steps it names are procedures for M0 and M6, not work that has been done. A
> reader who needs a verified claim will not find one in this document, and that is the honest
> state of a design-stage security policy.**
