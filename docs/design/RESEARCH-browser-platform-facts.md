# Browser and platform facts

Facts here are external, untrusted data per `AGENTS.md` §10.1: each carries a primary-source URL, and none overrides the rulebook or the design set. A fact that contradicts the design is an escalation, not an edit (`AGENTS.md` §8). Re-check a fact before relying on it for a decision whose wrongness costs a rewrite. Dependency versions are owned by `package.json` and `pnpm-lock.yaml`, not by this file.

## 1. Content Security Policy

**WebAssembly compilation is gated by `script-src`.** The CSP specification's "WebAssembly compilation" check throws `WebAssembly.CompileError` unless the policy's `script-src` source list (or `default-src` if `script-src` is absent) contains `'unsafe-eval'` or `'wasm-unsafe-eval'`. `'wasm-unsafe-eval'` is part of the spec's own `keyword-source` production, not a vendor extension, and it is sufficient on its own. `'unsafe-eval'` is not required for WebAssembly, and MDN states that `'unsafe-eval'` overrides any `'wasm-unsafe-eval'` in the policy, so adding it widens the grant for no gain.
Sources: https://w3c.github.io/webappsec-csp/ ; https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src
Implication: the token is needed only if a WebAssembly dependency is adopted. What a bundler emits (inline chunks, blob workers, `eval` in a dev overlay) is separate, bundle-dependent, and must be validated against a real build.

**`<meta>` CSP cannot express `frame-ancestors`.** The spec says the directive "MUST be ignored when contained in a policy declared via a `meta` element". The informative note lists the header-only set: `Content-Security-Policy-Report-Only`, and the `report-uri`, `frame-ancestors` and `sandbox` directives. Policies in `meta` do not apply to content that precedes the tag, including resources fetched through `Link` headers or earlier `link`/`script` elements.
Source: https://w3c.github.io/webappsec-csp/ (section 3.3 "The `<meta>` element"; section 6.4.2 `frame-ancestors`)

**`frame-ancestors` does not fall back to `default-src`.** A policy with `default-src 'none'` still allows the resource to be embedded by anyone; `frame-ancestors` must be stated by name, and only a response header can state it.
Source: https://w3c.github.io/webappsec-csp/#directive-frame-ancestors

**`X-Frame-Options` is obsolete next to `frame-ancestors`.** The CSP spec's "Relation to `X-Frame-Options`" subsection gives `frame-ancestors` precedence. `frame-ancestors 'none'` alone is sufficient in current browsers; `X-Frame-Options: DENY` is optional belt-and-braces for old engines.
Sources: https://w3c.github.io/webappsec-csp/#frame-ancestors ; https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Frame-Options

## 2. Cross-origin isolation and `SharedArrayBuffer`

`SharedArrayBuffer` requires the page to be cross-origin isolated, which needs two response headers on the top-level document: `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` (or the looser `credentialless`). When isolated, `self.crossOriginIsolated === true`. Without isolation the constructor is not exposed on a normal page. An origin-trial path exists but is not a durable baseline.

Costs: with COEP `require-corp`, every cross-origin subresource must send `Cross-Origin-Resource-Policy` or be CORS-enabled; COOP `same-origin` severs `window.opener` and breaks popup and OAuth flows. Report-only variants of both headers exist for rollout. `credentialless` has narrower engine support than `require-corp`; this was not measured, so verify per engine when it matters.
Sources: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer ; https://web.dev/articles/coop-coep

## 3. Storage: IndexedDB quota, eviction and persistence

**Quotas are a fraction of total disk size, not of free space** (deliberately, to avoid fingerprinting). Documented limits: Firefox best-effort, the smaller of 10% of total disk or 10 GiB per site group, and persisted origins up to 50% of disk (cap 8 TiB); Chrome/Chromium, up to 60% of total disk per origin in both modes (browser-wide maximum 80%); Safari/WebKit browser apps, around 60% of disk per origin, and around 15% for other WebKit-based apps embedding web content, with cross-origin frames getting about one tenth of the parent's quota. A save measured in kilobytes is nowhere near any of these; quota is not the risk.

**Eviction is the risk.** Origin data is best-effort by default: it persists only while the origin is under quota, the device has space and the user does not clear it. Under storage pressure browsers evict least-recently-used origins, skipping origins granted persistence. Eviction removes a whole origin's data; it is neither a crash nor a partial write.

**`navigator.storage.persist()` is the mitigation, but the grant is not guaranteed.** It returns a Promise and may resolve `false`. Firefox asks the user with a prompt; Safari and most Chromium browsers approve or deny automatically from the user's interaction history without any prompt. Code must request persistence and handle a denial, not assume durability. `navigator.storage.estimate()` returns `usage` and `quota` for display.
Sources: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria ; https://storage.spec.whatwg.org/

**IndexedDB transactions are atomic**, so a crash during a write cannot leave a half-written record. The design relies on this (`12-save.md` §8.3). This is specified behaviour (IndexedDB specification, https://w3c.github.io/IndexedDB/); durability against eviction is a separate matter, covered above.

## 4. Graphics

**WebGL2 is the safe baseline.** It is supported in every current major browser. WebGPU has shipped in Chromium browsers, Firefox and Safari 26, but availability is platform- and OS-version-gated and not uniform. WebGPU is therefore an optional enhancement behind capability detection, never a requirement.
Sources: https://caniuse.com/webgpu ; https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API ; https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext

WebGL is a rendering API reached from permitted script, not a code-loading mechanism; no CSP concession for it is known. This was not verified against driver-level fallback paths.

## 5. Pointer Lock, `Esc` and fullscreen

- **User-gesture gate.** `requestPointerLock` rejects with `NotAllowedError` unless the page has transient activation (or the document previously released a lock with `exitPointerLock()`).
- **The default unlock gesture cannot be pre-empted.** The spec requires that "a default unlock gesture must always be available", names Esc as the recommended gesture, and recommends it match the fullscreen exit gesture. A page cannot intercept it. Pause logic should therefore key off the `pointerlockchange` lock-exit event, not off a `keydown` handler.
- **`unadjustedMovement`.** `requestPointerLock({ unadjustedMovement: true })` requests raw, unaccelerated deltas and rejects with `NotSupportedError` where the platform cannot provide them. Raw and accelerated deltas are different input, so the call must be awaited with a fallback.
- **Focus.** Pointer lock exits if the target is disconnected or the user agent, window or tab loses focus. Moving focus between elements of the same document, including between browsing contexts, does not exit it.
- **Re-lock throttling.** The spec warns that repeated escapes may lead a user agent to refuse re-locking without a specific user action, so resume from a pause with a fresh click rather than an automatic re-lock.
- **Fullscreen.** The Fullscreen API requires the user agent to provide an exit, and the Esc behaviour is a user-agent affordance. Any "hold Esc to exit fullscreen" delay is not specified; its current status was not verified, so do not depend on its presence or absence.
  Sources: https://w3c.github.io/pointerlock/ ; https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock ; https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API

## 6. Physics determinism (applies only if Rapier is adopted)

Rapier is locally deterministic by default, but two machines may produce different results. Cross-platform determinism requires the `enhanced-determinism` Cargo feature, which upstream publishes as a separate build variant (`rapier3d-deterministic`) from the plain package. The variant is chosen by package name, so a version pin alone does not fix it. Even then, results are not guaranteed bit-identical across JS engines for `sin`, `cos` and `atan2` (`R-16.6`). Rapier's published package imports its WASM as a static ES-module import and was found to contain no `eval`, `new Function` or `instantiateStreaming`, so the bundler decides how it is instantiated.
Sources: https://rapier.rs/docs/user_guides/rust/determinism ; https://github.com/dimforge/rapier/tree/master/bindings/typescript/builds/prepare_builds

## 7. Not verified

- Per-engine support matrix for COEP `credentialless`.
- The current status of Chrome's hold-Esc fullscreen exit.
- Whether any particular bundler's dev overlay emits `eval`, or places WASM in a worker.
- This file holds no verified facts on Web Audio autoplay, Trusted Types, WebGL context loss, requestAnimationFrame or visibility throttling, or Safari ITP storage rules. Research them from primary sources (`AGENTS.md` §10.1) when a decision depends on them, then add them here.
