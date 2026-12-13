# 19 — Client security

**Status:** policy for a static, single-player, local-only client. Controls marked "not yet enforced" are rules without a check (`AGENTS.md` §3); adding the check is part of the change that needs it.
**Owner:** the repo owner. Owns no layer or module; states constraints the other documents conform to.
**Depends on:** `01-core-rules.md` (`R-16.5`, `R-16.6`), `10-modules.md`, `11-content-schemas.md` §2, `12-save.md` §4 and §7, `AGENTS.md` §3, §4, §10; `DESIGN-CHARTER.md` §6.

## 1. Scope and threat model

The attack surface is small, and the document says so. The shipped artifact is a set of static files. The game makes no network request, takes no player-entered free text, holds no account, and persists one local IndexedDB database. Runtime dependencies are exactly those in `package.json` `dependencies` (`idb`, `react`, `react-dom`, `three`, `zustand`).

In scope: the integrity of what is built and shipped (dependencies), strings rendered into the DOM, data loaded from IndexedDB, and what the production bundle contains.

Out of scope until a feature creates it: server and network security, accounts and authentication, anti-cheat, and player-to-player content. A client cannot keep a secret or enforce honest play, so those belong with a server design (`17-backend-and-services.md`), not with client hardening.

There is no CSP meta tag in `index.html`; on the production host the response headers come from `deploy/nginx/horden.conf` (see §9). CI runs from `.github/workflows/ci.yml` and `browser.yml`.

## 2. Dependency policy: exact pins, a lockfile, an audit

**Rule.** Every dependency in `package.json` is an exact version: no `^`, no `~`, no range, no `latest`, no git or tarball URL. `pnpm-lock.yaml` is committed with integrity hashes, and installs use the lockfile (`pnpm install --frozen-lockfile`). `packageManager` pins the pnpm version.

**Why determinism comes first.** `R-16.5` hashes the full simulation state, and positions and other floats are part of it. Any dependency that influences floating-point results (a physics solver, a math library, a build or WASM variant) can move the state hash with no game-code change when its version floats. A floating range lets a developer machine and a later install resolve different code, and a hash mismatch on a pinned engine is a hard failure, not a flake (`AGENTS.md` §4). The package name matters as much as the version when a library publishes determinism-affecting build variants under different names; pin the variant the design requires. The security benefit (a range is trust granted in advance to unread code) is real but secondary. Exact pins also mean security patches arrive only when a human bumps them: a deliberate trade of patch latency for reproducibility.

**The physics engine is a determinism-bearing pin** (`DECISIONS.md` D-527): `@dimforge/rapier3d-deterministic-compat` 0.21.0, with its wasm SHA-256 recorded in R-16.5 and checked by `tests/architecture/physics-pin.test.ts`.

**Bumping a pin is a reviewed change**, not a routine `pnpm update`:

1. Name the package, the from and to versions, and the size of the change; for a determinism-bearing package, confirm the package name did not change.
2. Review by a session that did not author it (`AGENTS.md` §2).
3. Run the determinism suite (`pnpm run test:determinism`). A changed hash is a gameplay change: update the recorded hash in the same change with the diff explained.
4. Run the browser suite for render-side dependencies.
5. Record the new version in `package.json` and the lockfile together.

**Audit.** Run `pnpm audit` periodically and before shipping. Runtime (`--prod`) findings block shipping. Dev-only transitive findings are assessed by exposure (a lint tool over trusted local files is not attacker-reachable) and recorded rather than silenced.

**Not yet enforced.** No test asserts that every specifier is exact; the repo follows the rule by convention. The check is one assertion over `package.json` (add it beside `tests/architecture/layers.test.ts`). CI installs with `pnpm install --frozen-lockfile` (`ci.yml`, `browser.yml`).

**Known limitation.** `eslint` 8.57.1 is end-of-life upstream. It is a dev-only tool and ships nowhere, but it is the engine behind the layer and determinism lint rules (`AGENTS.md` §3, §4); migrating to a supported major is real work and is not scheduled here.

## 3. No secrets in the client

No value in the bundle, in client memory, in IndexedDB, or readable by application JavaScript may be a credential, a signing key or an API secret. A client can hold a bearer artifact that is useless without its server; it can hold nothing that is itself secret.

This is a property of shipping code to a machine the player controls, not a preference. Consequences:

- No client-side signing of anything that must be trusted; any anti-cheat that depends on a client-held secret is impossible, not merely weak.
- No third-party API key, analytics key or error-reporting token with write authority in the bundle. A feature needing one needs a server.
- Minification and name mangling are not a substitute for secrecy.

The repo was checked for committed secrets and none were found; `.gitignore` excludes `.env` files.

**Cloud save exception (D-664).** The Supabase project URL and anon key (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) ship in the bundle by design: they identify the project and are useless without a user session, and row-level security protects the data. A service-role key, the database password or a Google client secret must never appear in the repo, the bundle or `.env.example`. The user's session token lives in `localStorage` under the provider client's control; the no-HTML-sink rule (§4) is what protects it.

## 4. No HTML-injection sinks

Every displayed string is rendered as text, never as markup.

> No dynamically derived string reaches `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, `dangerouslySetInnerHTML`, `srcdoc`, or any equivalent sink. Dynamic values are React children or `textContent`.

State of the repo: a grep over `src/`, `index.html` and `vite.config.ts` finds none of these sinks (only dynamic `import()` calls). The rule is **not yet lint-enforced**: `.eslintrc.cjs` has no `no-restricted-properties` entry for `innerHTML`/`outerHTML`, nor `no-eval`/`no-new-func`. Adding those rules is the check this rule is owed.

The MVP has no player-entered text; display names are authored content, validated at load. The first feature that introduces a player-authored or externally supplied string (player name, imported save label, shared seed, replay name, an account name) reopens this section. If formatted text is ever needed, render a structured representation with components, not an HTML string.

## 5. Loading saves: JSON and prototype pollution

A save is read from IndexedDB, parsed, validated and migrated by `src/services/save/`. It is untrusted input from the player's own storage, which can be edited or corrupted.

- `JSON.parse` runs in exactly one place (`src/services/save/envelope.ts`), guarded by `try/catch`, and returns a structured failure rather than throwing.
- `JSON.parse` creates `__proto__` as an ordinary own data property; it does not pollute. The danger is later copying. The save code copies keys as own data properties and tests membership with `Object.prototype.hasOwnProperty.call` (`envelope.ts`, `validate.ts`, `canonical.ts`, the migration steps; `storage.ts` handles a character id of `"__proto__"` explicitly). Never assign through `target[key] = value` or spread/merge untrusted objects with a library that does.
- Unknown and out-of-range fields follow the failure classes in `12-save.md` §7.

**Test:** present for the top-level envelope (`tests/save/format/envelope.test.ts` asserts `({}).polluted` stays undefined) and for `__proto__` store keys (`tests/save/storage/records.test.ts`). **Not yet present:** the same check for a `__proto__` key inside a nested domain payload.

## 6. A save is not tamper-proof

The envelope checksum (FNV-1a 64-bit over canonical JSON, `12-save.md` §4.2) detects accidental corruption only. It is not a signature, has no secret key, and anyone can edit a save and recompute it. That is acceptable: the save is local and single-player, and a tampered save harms only its owner. No document may describe the checksum as integrity protection or anti-cheat. A trustworthy result requires a server that re-runs the deterministic sim (`17-backend-and-services.md`), which does not exist.

Content records are validated at load for correctness and determinism, not as a security boundary: content ships in the same build as the code, so it is trusted data that is validated anyway (`AGENTS.md` §4). If any content is ever fetched over the network at runtime, this reasoning no longer applies to it and it needs its own validation and security review.

## 7. Dev surfaces are excluded from the production bundle

The debug overlay, feel and fight labs, and the save lab are reached only through a dynamic `import()` inside an `import.meta.env.DEV` guard in `src/app/main.tsx` (`DECISIONS.md` `D-11`). Vite replaces the flag with `false` in a production build, so the block and its imports are dropped. Dev-only window hooks and lab URL parameters live inside the same guard.

State: a production build was inspected and contains no dev-lab, save-lab or hook markers; the production bundle is the game (the hub UI; no WebGL context until a run begins). The guard rests solely on Vite's constant.

**Test:** `tests/harness/dev-overlay-build.test.ts` builds production and dev and greps the output for the overlay and harness markers in both directions. **Not yet asserted:** `__feel` and the lab names. Whether a shipped build should ever carry a dev surface is an owner decision (`D-11`).

## 8. URL parameters: a closed set

Query parameters are read only through `URLSearchParams(location.search)`, and only inside the dev-gated branch. Each is matched against a closed set (an unknown lab name maps to nothing; flags require an exact `=1`), and no parameter value reaches a DOM sink. Both directions are tested (accepted and rejected forms) in the dev-entry and save-lab tests. A new parameter must follow the same shape: exact match, closed set, no sink.

## 9. Deferred until hosting is decided

The production host (an OCI VM behind Cloudflare, `deploy/README.md`) sets these headers in `deploy/nginx/horden.conf`, which differs from the table below only where the bundle needs it: `'wasm-unsafe-eval'` (the physics engine and the meshopt decoder compile WebAssembly), `style-src 'unsafe-inline'` (the `<style>` blocks in `index.html` and the overlays), `data:` and `blob:` in `img-src`, `connect-src` and `worker-src` (three.js builds textures and the decoder worker from model files), and the Supabase project's `https` and `wss` origins in `connect-src` (cloud save, leaderboards, co-op signalling). The policy was derived from a production build, not yet checked in a browser against the live host.

| Header or control                                             | Intended value                                                                                                                                                                                                                                                                                                           | Trigger                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `Content-Security-Policy` (response header)                   | `default-src 'self'`; `script-src 'self'`; `connect-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'none'`; `frame-ancestors 'none'`; `img-src`/`worker-src` as the bundle requires. Dev and production policies must differ; a policy baked into the HTML would carry dev relaxations to production. | A host is chosen. Validate against a production build.            |
| CSP via `<meta>`                                              | Fallback only, for a host that cannot set headers. It cannot express `frame-ancestors`, `report-uri`/`report-to` or `sandbox`, and it does not police content before the tag. Do not call the policy satisfied on this basis.                                                                                            | Host cannot set headers: escalate.                                |
| `'wasm-unsafe-eval'` in `script-src`                          | Needed: a WASM dependency is adopted (`@dimforge/rapier3d-deterministic-compat`, `DECISIONS.md` D-527; WebAssembly compilation is gated by `script-src`; the narrow token suffices, so do not add `'unsafe-eval'`). Not yet in the bundle: the engine is not imported by `src` in phase 1.                                                                                                                                                                | Met by D-527; applies when a host is chosen and the engine ships.  |
| `frame-ancestors 'none'` (`X-Frame-Options: DENY` optional)   | The game is never framed. `frame-ancestors` is header-only and does not inherit from `default-src`.                                                                                                                                                                                                                      | A host is chosen.                                                 |
| `Cross-Origin-Resource-Policy`                                | `same-origin` on the app's own responses.                                                                                                                                                                                                                                                                                | A host is chosen.                                                 |
| `Cross-Origin-Opener-Policy` + `Cross-Origin-Embedder-Policy` | Not enabled. Together they give cross-origin isolation (required for `SharedArrayBuffer`); COEP breaks cross-origin subresources that lack CORP or CORS.                                                                                                                                                                 | Work begins on threaded sim, WASM threads or `SharedArrayBuffer`. |
| Subresource Integrity                                         | Not needed: no CDN. If any cross-origin runtime resource is ever added, it must carry a build-generated `integrity` hash and `crossorigin`. SRI does not cover same-origin bundles, dynamic `import()` or `fetch`.                                                                                                       | A CDN or cross-origin resource is proposed.                       |
| Trusted Types (`require-trusted-types-for 'script'`)          | Not enabled; the sink rule in §4 is the control today.                                                                                                                                                                                                                                                                   | A sink is unavoidable, or the CSP is being authored.              |
| Header placement                                              | Headers are a property of the host's responses, not of application code.                                                                                                                                                                                                                                                 | A host is chosen (owner decision; live system, `AGENTS.md` §7).   |

Browser behaviour behind these rows is recorded with sources in `RESEARCH-browser-platform-facts.md`.
