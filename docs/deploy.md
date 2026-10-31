# Deploy

**Status:** NOT YET RUNNABLE — a runbook for a system that does not exist yet.
**Owner layer(s):** ops / deployment (no layer — this document owns no game code).
**Depends on:** `15-roadmap.md` §3.1 (which milestone opens a browser), §5 M0 (the M0 contract), `17-backend-and-services.md` §13 (containers and compose), `19-client-security.md` (browser security policy), `14-testing.md` §15 (browser evidence).
**Referenced by:** — (new document; nothing cites it yet).
**Rule IDs owned:** none. This document mints no `R-*` ID and defines no module path.

---

## 0. Read this first — nothing here has been run

> **NOT YET RUNNABLE.** Every command in this document is a **plan**, not a record. **No
> command in this file has been executed**, by this document's author or by anyone else. There
> is no deployment to describe. `AGENTS.md` §6: *"**Never fabricate output** — no invented test
> results, no synthesised data, no described-but-not-run verification."*

**What exists today, measured on disk at the time of writing:**

| Path | Present? | Command that showed it |
|---|---|---|
| `src/` | **No** | `ls -d src` → *No such file or directory* |
| `dist/` | **No** | `ls -d dist` → *No such file or directory* |
| `build/` | **No** | `ls -d build` → *No such file or directory* |
| `Dockerfile*` | **No** | `ls Dockerfile*` → *No such file or directory* |
| `docker-compose*` | **No** | `ls docker-compose*` → *No such file or directory* |

**What does exist:** the design document set under `docs/design/`, the operating rules in
`AGENTS.md`, and a `package.json` that is still the `npm init` default (§1.2). There is no
source tree, no build output, and no container definition.

**Therefore:** a reader who runs any command below today gets a failure, and the failure is
correct. This document is the plan an implementer follows **at M0** (and later, at the server
phase). It is written now because the decisions it records are cheap to honour at the start and
expensive to retrofit.

**Which milestone makes each section true.** The spine of this document is **§2.2's gate table**,
and every later section is labelled with its milestone. A section labelled **M0** is executable
once M0 lands; a section labelled **post-MVP** is not executable until the server phase exists,
which is after every milestone in `15` §3.1.

**How to read a command in this document.** Every command block states its **precondition** —
the milestone that must be true, or the fact that must hold on your server. A command whose
precondition is unmet is not a command you can run; it is a description of what will be run.

---

## 1. What you are deploying — the shape

Two artifacts, with **different fates** and **different milestones**. Conflating them is the
most likely way to misread this document.

### 1.1 The client — static files, and the only MVP deployable thing

A **Vite + React + Three.js bundle**, built to a directory of static files, served as static
files. The stack is `DESIGN-CHARTER.md` §2.5's (Vite, TypeScript strict, React, three.js,
`@react-three/fiber`, `@react-three/drei`, Zustand, Tailwind, Rapier with bounded scope;
Vitest for unit, Playwright for browser). Exact versions are pinned at M0 per `15` §9 — **not
here**, and not yet.

**This is the MVP deployable artifact.** It has no server component, no credential, and no
authoritative state. Everything in §2 of this document is about this artifact.

**What "deploying the client" means before M7, stated honestly.** `15` §3.1 is the owner of
which milestone shows what, and it is unambiguous: **M0 ships a blank canvas** — *"A page that
boots and paints an empty `<canvas>`, proving the shell and the build work. **No game, no HUD,
no input.**"* A deploy at M0 therefore puts an empty canvas on the internet. That is a valid
thing to do — it proves the pipeline end to end — but it is **not a game deployment**, and
nobody should be told it is. The first milestone a human can actually play is **M7**.

### 1.2 The `package.json` that exists today — measured

This is the whole file's relevant part. It is the `npm init` default, unmodified:

```json
  "scripts": {
    "test": "echo \"Error: no test specified\" && exit 1"
  },
```

**Consequences, and they are all "must be added at M0" rather than "runs today":**

| Thing this document's later sections assume | Present today? |
|---|---|
| A `build` script | **No.** There is no `build` script in `package.json`. `15` §5 M0's write scope includes `package.json`, so adding it is part of M0. **This document does not invent its name** — it cites the script the M0 implementer records, and uses `<pm> run build` as the placeholder until then. |
| A `dev` script | **No.** `15` §5 M0's deliverable is *"Command: `<pm> run dev` (Vite dev server; the exact script is recorded in §9's pinning table at M0, since §10 of `AGENTS.md` is still a TODO placeholder)"* — the author has not chosen the name yet. |
| A real `test` script | **No.** The existing one is a stub that deliberately **fails**: `echo "Error: no test specified" && exit 1`. `AGENTS.md` §10 is a TODO table for exactly this reason: *"Until then this table is a TODO, not a working surface (§5: no fake functionality)."* |
| A package manager | **Undecided in the repo.** The design documents consistently write `pnpm` (`14` §15.5, `15` §11.5), and only `package-lock.json` exists on disk. `15` §9 defers the lockfile to M0: *"Deliverable: a lockfile plus a table in this document naming each dependency, its pinned version…"*. **This document writes `<pm>` where the manager matters and says so** rather than asserting one. |
| Dependencies | Only `@playwright/test` and `playwright` are in `devDependencies` — installed for the browser-verification toolchain. **None of the game stack is installed**, because no code exists to use it. |

**So: §2's build step cannot run today, and this document says so at every step rather than
implying otherwise.** The M0 implementer adds the scripts; this runbook then becomes executable
against them.

### 1.3 The server — post-MVP, and not designed to be built

The authoritative simulation host and its services — auth, session/room management, persistence,
the simulation host itself. **This is POST-MVP and is not designed to be built yet.** `17`'s own
header says so: *"`17` — Backend and services (POST-MVP, NOT BUILT)"*.

**`17-backend-and-services.md` §13 owns the container split and the compose topology. This
document cites it and redesigns nothing** (`AGENTS.md` §1: a shared artifact has exactly one
owner, and the consumer conforms). §4 below is an operations-level reading of §13, not a second
design.

**The verdict worth knowing before you plan any server work** — `17` §13.7, on whether the
*client* earns a container in production:

> **Production** | **Does not earn its place, on its own merits.** … The build output is static
> files. Static files are what a CDN is for. A container serving a static directory adds an
> origin to operate, a process to patch, and a hop between the player and bytes that could be at
> the edge — **and it buys nothing the CDN does not already do better.**

and the disposition:

> the client image is a **development-parity artifact** under O2, and for production **the static
> output should be hosted rather than containerized** — which is a deployment decision, and per
> `AGENTS.md` §7 a hosting decision is the owner's (escalated as **E9** in §13.11).

That sentence is why §2 of this document is a **static-host** runbook and §4 is short.

---

## 2. The milestone gate — which section is executable when

**This table is the spine of the document.** Find your section, read its gate, and if the gate is
not met, the section is a plan. Milestone identities and ordering are owned by
`15-roadmap.md` §3.1 and §5; **this table cites that ownership and restates none of it.**

### 2.1 The M0 criterion, quoted from its owner

`15` §5's M0 exit gate, verbatim:

> Lint + arch test enforce the layer model; `core` **and** `content` compile; negative import
> test fails the build; **the canvas shell boots in a browser** — `<pm> run dev` + captured empty
> canvas

and `15` §3.1's row for it, verbatim:

> | **M0** | **Yes — a blank canvas** | No | A page that boots and paints an empty `<canvas>`, proving the shell and the build work. **No game, no HUD, no input.** |

**Read that carefully: M0 is the first milestone at which a static client exists and can be
deployed.** Before M0 there is nothing to build; the ladder's own row for M⁻¹ is *"Nothing. Docs
only — no source tree exists."* That is the state this repository is in today.

### 2.2 The gate table

| § | Section | Milestone that makes it executable | Why that milestone |
|---|---|---|---|
| **§3.1** | Prerequisites — a working build toolchain | **M0** | `15` §5 M0: *"Project scaffold: Vite + TypeScript strict + the seven layer directories"*, and `15` §9 records the pins and the lockfile at M0. Until M0, `package.json` has no `build`/`dev` script (§1.2). |
| **§3.2** | `build` → `dist/` | **M0** | The `build` script is added at M0 (§1.2). Vite's default output directory is `dist/`, which `.gitignore` already ignores (`dist/`, `dist-ssr/`). |
| **§3.3** | Transfer `dist/` to the server | **M0** | Needs `dist/` to exist. Mechanical from M0 onward. |
| **§3.4** | nginx server block, SPA fallback, cache headers, compression | **M0** | Needs a build to serve. **The cache policy is written for M6+** — see §3.4.4, because M0's payload is one HTML file and a nearly empty bundle, and the policy exists for what M6 adds. |
| **§3.5** | TLS via certbot | **M0** | Needs a host and a name. **This is a live-system step and is owner-gated — see `17` E11 in §5.3.** |
| **§3.6** | Security headers | **M0** for delivery, **M7** for a policy worth enforcing | `19` §3.5: CSP is a property of the host's response headers. `19` §1: *"the client ships in the MVP"*. The dev-relaxation that `19` §3.1 warns about is a live risk from the first build that ships. |
| **§3.7** | Rollback | **M0** | A deploy without rollback is incomplete from the very first deploy, however trivial the payload. |
| **§3.8** | Verification | **M0** (boot), **M6** (counters), **M7** (playable flow) | `14` §15.5's per-milestone rows own the assertion set per milestone. M0's row is the blank-canvas assertion; M6's and M7's rows are stricter. |
| **§4** | The Docker path | **post-MVP** | `17` §13.10: *"§13 is unscheduled, and it becomes real only when the server phase does."* And §13.9: *"a container running nothing is a container running nothing."* |
| **§5.1** | Server service split / compose | **post-MVP** | `17` §13.3, §13.5. Unbuildable until the server phase exists (§13.10: as-yet-unwritten step 3). |
| **§5.2** | Graceful shutdown | **BLOCKED — no milestone** | `17` §13.4 records this as open owner decision **E8**, selecting none of four options. **This runbook cannot specify a shutdown procedure until E8 is answered.** See §5.2. |
| **§5.3** | Live-system escalations (E9/E10/E11) | **Owner-gated, not milestone-gated** | `AGENTS.md` §7. These are not steps; they are approvals. See §5.3. |
| **§6** | What this runbook does not cover | n/a | Deliberate omissions, stated so they are not mistaken for oversights. |
| **§7** | Pre-flight checklist | **M0** | Run before the first deploy. |

### 2.3 The three-way summary

- **Executable at M0:** §3.1–§3.8, §7 — the whole static-client path. This is the MVP deployable
  artifact, and after M0 lands this document is a real runbook.
- **Later (M6/M7), same path, different payload:** §3.4's cache policy and §3.8's verification
  become materially stricter, because M6 adds real assets and M7 adds a real game. **The deploy
  procedure does not change; what you are deploying does.**
- **Post-MVP:** §4, §5. Nothing in either is executable today, and §5.2 is additionally blocked on
  an unanswered owner decision.

---

## 3. The M0 static-client deploy

**Precondition for every command in this section: M0 has landed.** A section that says *"at M0"*
means *"the M0 implementer performs this step as part of making the runbook true."* **None of it
has been run.**

**Placeholders used throughout, and you fill them in.** This document deliberately assumes no
distro, no web server already installed, and no domain:

| Placeholder | Meaning | Example shape (yours to choose) |
|---|---|---|
| `<pm>` | your package manager | `pnpm` or `npm` — `15` §9 records which at M0 |
| `<host>` | your server's address | a hostname or IP you own |
| `<user>` | the deploy account on that server | an unprivileged account, **not** `root` |
| `<static-root>` | the directory nginx serves | e.g. `/var/www/<sitename>/current` |
| `<domain>` | the name players type | you must control its DNS |
| `<releases>` | the parent directory holding builds | e.g. `/var/www/<sitename>/releases` |

**Why the examples stop at "shape".** `AGENTS.md` §7: *"'Live' means any host the owner does not
own, or any shared environment"* — and anything landing on a live system needs the owner's
explicit approval first. This document tells you **what to do and what to verify**; it does not
tell you that your host is configured a particular way, because it has not seen your host.

### 3.1 Prerequisites

**Milestone: M0.**

1. **A Node.js runtime and a package manager on the build machine.** Which versions is `15` §9's
   decision, recorded at M0 — **this document does not pin one**, because `15` §9 owns the pinning
   table: *"Exact versions are pinned in `15-roadmap.md` Phase 0 and are not decided in this design
   pass"* (`DESIGN-CHARTER.md` §2.5). Read the pinning table before installing anything.
2. **The repo at a state where the install and build scripts exist.** Today they do not (§1.2).
   Verify before proceeding:
   ```
   <pm> run build --if-present    # today: no build script exists → nothing runs
   ```
   **This is a check, not a build.** If it reports that no `build` script exists, M0 has not landed
   and the rest of §3 is not executable.
3. **A deploy account on `<host>` that can write to `<static-root>`** and can restart nginx (via
   `sudo`, scoped to the reload command only). **Do not deploy as `root`.**
4. **nginx installed on `<host>`.** This document does not install it and does not assume it is
   present; whether it is, is a fact about your server, not about this repo.
5. **DNS for `<domain>` pointing at `<host>`** — required before §3.5 can work, because certbot's
   HTTP-01 challenge resolves the name. If DNS is not ready, skip §3.5 and serve over plain HTTP
   until it is; **do not** leave a half-issued certificate behind.

### 3.2 Build

**Milestone: M0.**

```
<pm> install
<pm> run build
```

**What this must produce:** a directory of static files — Vite's default output directory is
`dist/`, and `.gitignore` in this repo already ignores `dist/` and `dist-ssr/`, which is the
strongest available evidence that `dist/` is the intended output location. **The exact script name
and output directory are recorded at M0 in `15` §9's pinning table**; until then, `build` and
`dist/` are the placeholders used here, and an implementer who names them differently records it
there and corrects this document in the same change (`AGENTS.md` §5).

**Verify before transferring — do not skip this, because a broken build transferred successfully
looks like a successful deploy:**

| Check | Command | What failure means |
|---|---|---|
| The output directory exists and is non-empty | `ls -l dist/` | The build produced nothing, or wrote elsewhere. |
| There is an entry document | `ls dist/index.html` | No HTML entry — there is nothing for a browser to load. |
| The headless suite passes | `<pm> run test` | `AGENTS.md` §6: this is half one of the two-half rule. **At M0 this script is the stub from §1.2 and will fail** — making it real is part of M0 (`14` §3's harness). |
| The lint and architecture gates pass | `<pm> run lint` | `15` §5's M0 exit gate requires these, including the negative import test. |

> **Honest note on the first build.** `15` §5 M0's exit gate is
> `<pm> install && <pm> run lint && <pm> run typecheck && <pm> run test` **plus** the browser step.
> A deploy is downstream of all of it. **If those do not pass, do not deploy** — you would be
> putting an unverified artifact on a live host, which is the case `AGENTS.md` §6 exists to
> prevent.

**The build the deploy should use is the production build, not the dev server.** `15` §5 M1's
deliverable is explicit that the dev overlay *"is absent from a production build"* (tree-shaken,
not merely hidden — `15` §3.2). A deploy of a dev build would ship a debug surface. **Verify which
build you built** rather than assuming.

### 3.3 Transfer

**Milestone: M0.**

Two shapes; pick one and keep it, because §3.7's rollback depends on which you chose.

**Shape A — timestamped releases, a `current` symlink (recommended, because rollback becomes a
symlink swap):**

```
<pm> run build
rsync -avz --delete dist/ <user>@<host>:<releases>/<timestamp>/
ssh <user>@<host> "ln -sfn <releases>/<timestamp> <static-root>"
```

**Shape B — transfer in place (simpler, slower rollback):**

```
rsync -avz --delete dist/ <user>@<host>:<static-root>/
```

| Flag | Why it is here |
|---|---|
| `-a` | archive: preserves permissions and timestamps. |
| `-v` | verbose — **the transfer log is your evidence that it happened** (`AGENTS.md` §6: evidence over claims). |
| `-z` | compress. Marginal for already-compressed assets, useful for HTML/JS. |
| `--delete` | **read this one carefully.** It removes files in the destination that are absent from the source — which is what makes a rebuild self-cleaning, **and what makes pointing it at the wrong directory destructive.** Always `--dry-run` first on a production path. |

**`scp` is a legitimate alternative** if `rsync` is unavailable on either end (`scp -r dist/ <user>@<host>:<static-root>/`), but it has no `--delete` and no incremental transfer, so a stale file from a previous build survives. **If you use `scp`, clear the destination deliberately.**

**Verify the transfer rather than trusting the exit status** (`AGENTS.md` §6: *"A tool call that
returned success is not a verified effect"*):

```
ssh <user>@<host> "ls -l <static-root>/index.html"
```

**Uncertainty flagged.** Whether `<user>` owns `<static-root>` and whether the symlink swap
requires `sudo` depends on how your server is set up. **This document does not assume.** Check
with `ls -ld <static-root>` on the host and adjust; if the deploy account cannot write there,
that is a permissions decision for you, not a step this runbook can prescribe.

### 3.4 nginx — server block, SPA fallback, cache, compression

**Milestone: M0 for the block; M6+ for the cache policy to matter.**

```nginx
# /etc/nginx/sites-available/<sitename>  — sketch, NOT TESTED (see the warning below)
server {
    listen 80;
    listen [::]:80;
    server_name <domain>;

    root <static-root>;
    index index.html;

    # SPA fallback: a client-side route is not a file on disk.
    location / {
        try_files $uri $uri/ /index.html;
    }

    # NEVER cache the entry document — see 3.4.2.
    location = /index.html {
        add_header Cache-Control "no-cache, must-revalidate" always;
    }

    # Hashed build assets are immutable by construction — see 3.4.1.
    location /assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable" always;
    }

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
    gzip_min_length 1024;
}
```

> **This block is a sketch and has not been parsed, tested, or run** (`AGENTS.md` §6). It is the
> shape the M0 implementer starts from. **Test it with `nginx -t` before reloading**, and re-read
> §3.4.5 for the parts this document is unsure about.

#### 3.4.1 Why the cache policy is the load-bearing part here

**This game ships large binary assets** — `.glb` models and `.ktx2` compressed textures, per
`09-presentation.md` §11.1's folder layout under `public/assets/` (`models/**/*.glb`,
`textures/**/*.ktx2`, `fx/*.ktx2`). `09` §11.8 restricts this deliberately: *"Loading strategy:
preloaded per screen versus streamed"*, with region assets loaded at region entry.

**The consequence for your server, stated plainly: cache policy matters more here than for a
typical site.** Two failure modes, and both are user-visible:

- **Assets cached wrongly (too short, or revalidated every load)** → the player waits on tens of
  megabytes at every region entry, on every session. This is the failure the whole loading design
  in `09` §11.8 is built to hide.
- **`index.html` cached wrongly (too long)** → a player with a warm cache keeps loading an **old
  build's** asset manifest, requests hashed filenames that no longer exist, and gets a broken page
  that no amount of reloading fixes. **This is the worst outcome in this section, and it is the
  one this document flags hardest.**

**The rule that follows is the standard one, and it applies with more force here:** hashed,
content-addressed assets are immutable and cached forever; the entry document is never cached.
**Vite's default production build emits content-hashed filenames for JS/CSS under `assets/`** —
but **verify this against your actual build output rather than assuming it**, because the cache
policy above is only safe if the filenames really are content-addressed. If your build emits
stable filenames, the `immutable` header above is wrong and must be dropped.

#### 3.4.2 SPA fallback

`try_files $uri $uri/ /index.html;` sends any path that is not a file to the entry document, which
is what allows client-side routing to work on a deep link. **Nodes:**

- The fallback must **not** swallow missing *asset* requests. If `/assets/foo-abc123.js` 404s, the
  client should see a 404, not a silent `index.html` delivered with a JavaScript content type.
  The `location /assets/` block above takes precedence for that prefix, which is part of why it is
  there.
- **Whether your SPA needs deep links at all is a product question this document does not answer**
  — `08-ui-ux.md` owns routing. If the game is a single route, the fallback is harmless but
  unnecessary; if it has routes, the fallback is required.

#### 3.4.3 Compression

`gzip` is configured above because it is universally available and safe. **Brotli (`brotli on;`)
compresses text better but requires `ngx_brotli`, which is a third-party module not present in
every nginx build.**

**Flagged uncertainty:** whether your nginx has brotli available is a fact about your server's
build that this document cannot know. **Check it** (`nginx -V 2>&1 | grep -o brotli`, or your
distro's package metadata) **before adding the directives.** Note also that brotli's benefit here
is limited: the largest payloads are `.glb` and `.ktx2`, which are **already compressed binary
formats** — compressing them again costs CPU and buys approximately nothing. **Set
`gzip_types`/brotli types for text only**, as the sketch does, and do not add binaries to the list.

#### 3.4.4 What changes at M6/M7

At M0 the payload is an entry document and a nearly empty bundle, so the above is nearly moot. At
**M6** the replay renders and real assets enter the build; at **M7** the game is playable and a
real player loads real content. **The configuration does not change at M6/M7 — its importance
does.** This is written down so that the M0 implementer does not treat the cache policy as
premature: retrofitting it after M6 means players have already cached the wrong thing.

#### 3.4.5 What this document is unsure about

Stated rather than asserted, per this document's brief:

- **`location = /index.html` precedence.** The exact-match block is intended to win over the
  prefix block. This is standard nginx behaviour, but **the interaction of `add_header` with
  `try_files`' internal redirect is subtle** — `add_header` does not run on internal redirects in
  some configurations. **Verify the header is actually emitted** with
  `curl -sI https://<domain>/ | grep -i cache-control`, rather than trusting the sketch. If the
  header is missing, `add_header ... always` is the usual fix, and the sketch uses `always` for
  this reason.
- **`add_header` inheritance.** `add_header` directives in a nested `location` **replace** those
  inherited from the enclosing `server` block rather than adding to them. This matters for §3.6's
  security headers: if you set them at `server` level and then add a `Cache-Control` inside a
  `location`, **the security headers can silently vanish in that location.** Verify with `curl -sI`
  against a URL that actually hits the nested block, not just the root.
- **The `immutable` directive** is widely supported but its handling by intermediate proxies is not
  something this document can assert for your CDN.

### 3.5 TLS — certbot

**Milestone: M0. Owner-gated: this is E11 (§5.3) — see the warning below.**

> **`17` §13.11's E11 is an owner decision, not a step.** E11 asks *"Is a domain name, and TLS, in
> scope for the first deploy?"* and records that **neither a domain nor a certificate is designed
> there**, and that **both are live-system artifacts** — they exist on infrastructure the owner
> does not own. `AGENTS.md` §7: *"Anything landing on a live system needs the coordinator to get
> the owner's explicit approval first."* **Do not obtain a certificate for a domain you have not
> been told to serve.**

**Preconditions:** DNS for `<domain>` resolves to `<host>`; nginx is installed and serving §3.4's
block on port 80; port 80 is reachable from the internet (the HTTP-01 challenge needs it).

**The invocation most commonly used with the nginx plugin** — *this document has not run it and
does not assert its flags for your certbot version*:

```
sudo certbot --nginx -d <domain>
```

**What this is expected to change, and what you must verify rather than assume:**

| Expectation | Verify with |
|---|---|
| A certificate and key are issued under your certbot installation's live directory | `sudo certbot certificates` |
| The nginx server block is **edited in place** to add a `listen 443 ssl` server and a redirect from 80 | **Read the file.** `certbot --nginx` modifies your config; `diff` it against your backup. |
| An HTTP→HTTPS redirect is added, usually a `return 301 https://$host$request_uri;` | `curl -sI http://<domain>/` should show a 301 |
| A renewal timer or cron job is installed | `systemctl list-timers | grep certbot`, or your distro's equivalent |

**Flagged uncertainties, all of which you must check on your own host:**

- **Whether your certbot build includes the nginx plugin.** Some distributions package it
  separately (e.g. a `python3-certbot-nginx` package). If `--nginx` is unrecognised, that is why.
- **Whether certbot can edit your config at all** — it needs write access to `/etc/nginx/`, and it
  will refuse rather than half-edit. A refusal here is safe; a partial edit is not.
- **That renewal actually works.** The common failure is a certificate that renews successfully and
  a web server that is never reloaded, so it serves the expired one. **Verify the reload hook**,
  and `sudo certbot renew --dry-run` before trusting it.
- **Rate limits.** Certificate authorities rate-limit issuance. **Use `--dry-run` while
  experimenting**, or you can lock yourself out of issuance for a period measured in days. This is
  the single most expensive mistake available in this section.

**Back up `/etc/nginx/` before running certbot.** The plugin rewrites files in place, and a
mistaken `-d` is not undoable by rerunning the command.

### 3.6 Security headers — hand-off to `19-client-security.md`

**Milestone: M0 for delivery; the policy is validated per `19`'s own milestones.**

> **`19-client-security.md` owns browser security policy for the client.** It owns the Content
> Security Policy, Subresource Integrity, and the Cross-Origin policy. **This document cites it as
> the owner and designs none of it** (`AGENTS.md` §1). **Read `19` §3 before setting any header
> here.**

**Why it lands in *this* document at all:** `19` §3.5 is explicit that where the headers are set is
a **hosting** fact, not an application fact —

> if the client is a directory of static files on a host, then **CSP is a property of that host's
> response headers**. It is not something the application code can assert about itself.

and its position is that **header delivery is required**, with `<meta>` as *"a fallback for a host
that allows no headers. **Never the primary mechanism.**"* `19` §3.5 names the sharpest consequence:
`frame-ancestors` **cannot** be expressed in `<meta>` — it is header-only by specification — so a
`<meta>`-delivered policy silently leaves the app frameable while appearing policed.

**The operational consequence for you, and it is the point of this section:** your static host
**must be able to set response headers.** If it cannot, `19` §3.5 says that is *"a finding to
escalate, not a reason to fall back to `<meta>` and call §3.1 satisfied."* **Check this before
choosing a host** — it is a hosting requirement, not a post-deploy tweak.

**Illustrative placement only — the policy itself is `19`'s.** The shape below shows *where* headers
go in an nginx block, not *what* they should say. **Every value here is a placeholder for `19`'s
position, and this document does not choose one:**

```nginx
# ILLUSTRATIVE PLACEMENT ONLY — the policy is owned by 19-client-security.md §3.
# Do not copy these values; take them from 19. None of this has been run.
add_header Content-Security-Policy "<policy from 19 §3.1>" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "<value from 19>" always;
# X-Frame-Options is OPTIONAL belt-and-braces, not a second requirement — see below.
```

**The two framing controls, and which one is required — this is the correction readers most often
get wrong.** `19` §3.4 settles it: **CSP `frame-ancestors 'none'` is the normative, sufficient
control**, and it is the one §3.6 requires. `X-Frame-Options` is **obsolete** — superseded by
`frame-ancestors` — and is **OPTIONAL** belt-and-braces, worth setting only because it costs nothing
and covers pre-2015 engines; where both are present, `frame-ancestors` takes precedence (`19` §3.4
quotes the specification: *"the `frame-ancestors` directive overrides the `X-Frame-Options` header"*).
**Do not treat both as required.** `frame-ancestors 'none'` **alone** satisfies §3.4, and its absence
is **not** a gap to close with `X-Frame-Options`.

**Two consequences you must not rediscover at deploy time, both from `19` §3.5:**

- **`frame-ancestors` cannot be delivered in `<meta>`.** It is header-only by specification, along
  with `report-uri`, `report-to` and `sandbox`. A `<meta>`-delivered policy therefore **cannot**
  satisfy §3.4 at all — and if `X-Frame-Options` is also unset in that scenario, the app is
  frameable while looking policed.
- **`frame-ancestors` does not fall back to `default-src`.** A policy declaring `default-src 'none'`
  still allows the page to be framed by anyone (`19` §3.5). A default-deny policy gives **zero**
  framing protection; the directive must be stated by name, and only a header can state it. **Do not
  assume `default-src` covers it.**

**WebAssembly, because this game compiles a Rapier WASM module (§1.1).** `19` §3.1 specifies that
WASM compilation is governed by **`script-src`**, and that the narrow token
**`'wasm-unsafe-eval'`** is sufficient — `script-src 'self' 'wasm-unsafe-eval'`. **`'unsafe-eval'` is
never required for WASM**, and MDN records that it *overrides* the narrow token, so adding it would
widen the policy and gain nothing. **Do not add `'unsafe-eval'` to make WASM work**; if a header
appears to need it, that is a finding for `19`, not a local edit here.

**Three cautions that come from §3.4.5's inheritance note and apply most sharply here:**

1. **`add_header` in a nested `location` replaces the parent's set.** Setting CSP at `server` level
   and a `Cache-Control` inside `location /assets/` **can drop the CSP for asset responses.** Re-read
   §3.4.5 and verify with `curl -sI` on a URL that hits each block.
2. **CSP is sensitive to what the bundler emits** — `19` §3 states this as a blanket uncertainty
   binding all of §3: *"this document was written with **no bundle in existence**… Therefore every
   concrete directive list below is a **starting shape, not a validated policy**."* **Expect to
   iterate the policy against a real build**, and expect a policy that works in dev to differ from
   the one that works in production.
3. **A wrong CSP fails closed and takes the game down.** Test the policy against the deployed build
   in a staging location before putting it in front of players, and watch the browser console for
   CSP violations rather than assuming silence means success.

### 3.7 Rollback

**Milestone: M0.** A deploy runbook without rollback is incomplete. This section is short at M0
because the artifact is trivial; **it does not become optional later.**

**Precondition: you know which build is currently live, and you have kept the previous one.** If
§3.3's `--delete` overwrote the only copy, rollback is not available to you — **this is why Shape A
(timestamped releases) is recommended.**

**Shape A — symlink swap (fast, the reason to choose Shape A):**

```
ssh <user>@<host> "ls -1 <releases>/"                    # see what you can go back to
ssh <user>@<host> "ln -sfn <releases>/<previous> <static-root>"
```

That is the whole rollback: the symlink moves back and nginx serves the previous tree on the next
request. **No file copying and no downtime.** Note that nginx resolves `root` per request, so a
symlink swap takes effect without a reload — **but verify that on your configuration rather than
assuming it**, because an `open_file_cache` or a resolved-at-startup `root` would change it.

**Shape B — re-transfer:**

```
rsync -avz --delete <local-checkout-at-previous-commit>/dist/ <user>@<host>:<static-root>/
```

Slower, and it requires you to still have the previous source state. **Either way, the previous
build must have been kept somewhere.** Decide where *before* the first deploy, not during the first
incident.

**Then reload nginx only if your configuration requires it:**

```
sudo nginx -t && sudo systemctl reload nginx
```

`nginx -t` first, **always** — a reload with a broken config takes the site down, and the test is
free. **`reload` rather than `restart`** where available: reload drains gracefully, restart drops
connections.

**What rollback does not fix, stated honestly:** if `index.html` was served with a long cache
lifetime (§3.4.2), **players who already have it will keep the broken build** no matter what you do
server-side, until their cache expires. **This is the reason the entry document must never be
cached**, and it is why a rollback plan that omits the cache policy is not a plan. If you are in
this state, changing the asset filenames of the restored build is a workaround; **preventing it is
the fix.**

### 3.8 Verification — the exact command, and what you see on success

**Milestone: M0 for the boot check; M6/M7 for their own rows.**

`14-testing.md` §15 owns the browser-evidence model; **this section cites it and restates none of
its numbers or assertions.** `14` §15.1 states the two-halves rule, and `AGENTS.md` §6 is what it
enforces: the sim's headless suite must pass **and** the user-facing flow must be evidenced by a
**named artifact**.

**The evidence for a deploy is not "the site loads".** `14` §15.1 is explicit: *"A row that has not
produced its artifact is not evidence."* The deploy's verification is the milestone's own §15.5 row,
run **against the deployed URL** rather than against the dev server.

**The M0 row, cited from `14` §15.5** — command, observation, artifact and gate are all owned
there. In outline, and without restating its assertion set: start the app, run the M0-grepped
Playwright spec, and the row's named artifact must exist on disk for the run to count.

**The honest gap, and it is a real one: `14` §15.5's M0 row names `pnpm dev`, which is the dev
server, not the deployed site.** This document does not silently substitute a production URL for
it — that would be inventing a gate. **What a deployer must add at M0 is the same assertion set
pointed at the deployed origin**, and *that is a `14` edit, not a `deploy.md` edit* — raised as a
hand-off in this document's report. Until it exists, the deployed-site check is:

| Step | Command | What a human sees on success |
|---|---|---|
| The site serves | `curl -sI https://<domain>/` | `200`, `content-type: text/html`, and your TLS is valid |
| The entry document is not cached | `curl -sI https://<domain>/ \| grep -i cache-control` | A no-cache directive — **if this is absent, stop and fix §3.4.2** |
| Hashed assets are immutable | `curl -sI https://<domain>/assets/<a-real-hashed-file>` | A long max-age and `immutable` |
| The redirect works | `curl -sI http://<domain>/` | `301` to the `https` URL |
| **It boots in a browser** | open `https://<domain>/` in the pinned browser | **At M0: an empty `<canvas>`, no console errors, and no game UI** — exactly `15` §5 M0's *"no game, no HUD, no input"* |
| The evidence artifact exists | per `14` §15.5's M0 row | A non-empty screenshot at the row's named path — **`AGENTS.md` §6's named-artifact rule** |

> **What a human must *not* see at M0.** `15` §5 M0: *"If a visitor sees more than an empty canvas,
> M0 has built ahead of its milestone and the excess is removed whole (`AGENTS.md` §5)."* **Do not
> deploy a build that shows more than its milestone owns** — and do not tell anyone the site is
> "the game" until **M7**, per `15` §3.1: *"M7 — Yes — the game … **This is the first milestone a
> human can play end to end.**"*

**If the browser check cannot be run** — no display, no headless browser — `AGENTS.md` §6 and
`14` §15.1 both give the same answer: the status is **"complete-sim / unverified-render"**, in
those words, and it is left to the owner to accept. **It is never called done.**

---

## 4. The Docker path — when it becomes relevant, and why not now

**Milestone: post-MVP.** Nothing in this section is executable today.

**The owner asked for "Docker mode in day-1" earlier, and `17-backend-and-services.md` §13 answers
it.** §13 owns the container split, the image layout, and the compose topology. **This section
cites it and redesigns none of it** (`AGENTS.md` §1). Where §13 gives a verdict, that verdict is
the answer; this document does not offer a second opinion.

### 4.1 The ordering constraint, quoted from the owner of the decision

`17` §13.10 is unambiguous about when any of this becomes real:

> **§13 is unscheduled, and it becomes real only when the server phase does.**
> … **So the Docker artifacts of §13.5 and §13.6 are written when the server is written, and not
> before.**

and §13.9 closes the door on doing it early:

> **And the sentence that matters most: a container running nothing is a container running nothing.**
> Today there is no server, so there is no image, no build, no `docker compose up`, and no output
> this document could honestly show. **Nothing in §13 has been run, and no part of it should be read
> as having been run.**

**So the answer to "when do I use the Docker path?" is: when the server phase starts, and not
before.** `AGENTS.md` §5 is the same rule stated as operating discipline: *"Do not create
placeholder modules for the future. Build files when a phase needs them."* **This document creates
no `Dockerfile` and no compose file** — doing so would be exactly that defect, and it would also
produce a file that has never been parsed while looking like verified configuration, which is the
failure `17` §13.2 exists to prevent.

### 4.2 For the M0 static client, Docker adds nothing — and §13.7 says so

**This is the part that saves a reader real time.** For the artifact §3 deploys — a directory of
static files — **the Docker path buys nothing.** `17` §13.7's verdict on the client image:

> | **Production** | **Does not earn its place, on its own merits.** | … A container serving a static directory adds an origin to operate, a process to patch, and a hop between the player and bytes that could be at the edge — **and it buys nothing the CDN does not already do better.** |

§13.7's full disposition is that the client image is a **development-parity artifact** — it *"earns
its place"* for local and developer parity, because *"Serving that directory from a container means
the developer's stack has one entry point and one command"* — and that for production *"the static
output should be hosted rather than containerized."*

**Therefore: if you are deploying the M0 static client, stop reading this section and use §3.** The
Docker path is not a better way to do it; it is a different thing for a later phase.

### 4.3 If you want the client image anyway — illustrative, and `17` owns it

`17` §13.7 explicitly allows building the client image for consistency, while insisting that it not
be *described* as a production requirement: *"Building the image anyway is a legitimate choice for
consistency; **describing it as a production requirement is not.**"*

**This document does not supply that Dockerfile.** `17` §13.6 owns image layout — build stage versus
runtime stage — and §13.3's table names the client image's owner-directed packaging and its single
obligation: it holds *"The static build output of the Vite/Three.js bundle… Nothing else"*, and must
hold **no** secret, credential, or authoritative state, because §9.1 makes it the untrusted side of
the trust boundary: *"A secret in this image is a published secret."*

**A sketch is deliberately omitted rather than included.** A build-stage/runtime-stage nginx image
is a well-known three-line pattern, and writing it here would (a) duplicate `17` §13.6's ownership,
(b) produce untested configuration in a document that promised not to, and (c) invite someone to
treat it as the deployment path when §13.7 says the opposite. **Take it from `17` §13.6 when that
section's phase arrives.**

---

## 5. The server deploy — post-MVP

**Milestone: post-MVP. Not executable today, and §5.2 is additionally blocked on an owner
decision.**

Everything below is an **operations-level reading of `17` §13**, which owns the design. **Where
this section names a service, a port, or a dependency, it is citing §13's table, not restating a
decision made here.** Per `AGENTS.md` §1, if the two ever disagree, **§13 wins and this document is
corrected.**

### 5.1 The service split and compose topology — cite `17` §13.3 and §13.5

**Read `17` §13.3 for the service split** — one container per role, with the verdict for each and
**the honest cost of each boundary**. Its own summary is worth carrying into any operational
discussion, because it names the tension rather than hiding it:

> **A per-service container split is therefore more infrastructure than §2.2 and §2.3 recommend, and
> §13 says so instead of retrofitting an argument that would make the recommendation look
> prescient.**

**Read `17` §13.5 for the compose topology** — the services, their exposed-to-host status, their
declared dependencies, and their restart policies, **described and not pasted**, because §13.2's
rule is that untested YAML would *"read as verified configuration when it is nothing of the kind."*
§13.5 also states what `docker compose up` actually gives a developer, and this document does not
improve on the phrasing: *"That is the whole return: **a reproducible shape.** It gives no netcode,
no players, no evidence that any part of §17 works."*

**Two operational facts from §5.1's owner that a deployer will otherwise get wrong:**

- **`depends_on` does not make a service ready.** §13.5 states it twice, in the table note and in
  §13.4 item 5: it sequences **container start**, not **service availability**. §13.4 calls the
  resulting symptom *"the hardest possible failure to diagnose, because it looks like a flake."*
- **A restart policy is not resilience for the sim host.** §13.5's row: *"**Restarting it destroys
  its live rooms** (§4.4) — the policy must not be read as resilience."* §13.4 item 1 adds that a
  replica count for the sim host is *"a **capacity** knob, not a **resilience** knob."*

### 5.2 Graceful shutdown — BLOCKED on `17` §13.4's open decision E8

> **This runbook cannot specify a shutdown procedure.** `17` §13.4 item 4 states four options and
> **selects none**, and §13.11 records it as **E8** — an open owner decision. §13.4 says why the
> document cannot choose: the deciding facts are *"a rule this document does not own (`R-1.11`'s
> terminal outcomes bound the shutdown window) and a product decision about whether a rolling
> deploy may end a live run."* **Until E8 is answered, there is no shutdown procedure to document,
> and inventing one here would be exactly the fabricated-mechanism failure this repo forbids.**

**What §13.4 *does* decide, and it is the part that matters operationally** — quoted, because it is
the sentence a deployer needs:

> **an abrupt `SIGTERM` with rooms live is a defect, not a default**

§13.11 states the current behaviour plainly: *"Until it is answered, the default behaviour is an
abrupt `SIGTERM` with rooms live."* Its four options, in §13.4's own terms — **refuse to stop**
(which §13.4 calls *"not an option; it is a deferred kill"*), **stop accepting joins and finish the
run**, **signal the room and end it after a bound**, and **reuse §4.3's disconnect policy per
player** (which §13.4 notes *"answers the wrong question"*) — are not restated here beyond naming
them, because the trade-offs are §13.4's table.

**The operational consequence, stated as a warning rather than a procedure: until E8 is answered, a
deploy that stops a sim host kills live runs.** §4.4's position is unchanged and is the reason:
*"a room dies with its host, and the players are told."* **Any deploy process that restarts the sim
host is, today, a process that ends whatever runs are in flight.** Answer E8 before scheduling a
server deploy.

### 5.3 Configuration, readiness, and the owner-gated escalations

**Configuration by environment variable, never baked into an image.** This is `17` §13.4 item 2,
which names the **classes** of configuration and their owners — listen port, log level, peer
service addresses, a future secret source, and content version — and chooses **no values**: *"no
value is chosen here, and no default is invented."* The two lines a deployer must not miss:

> **No durable state on the container filesystem** (§13.4 item 3) — *"A container that writes saves
> to its own filesystem loses them at the next deploy**, and the deploy will look like it worked."*

> **Future secret source** — §13.4 item 2: the contract is only that a secret arrives **by injection
> at run time** and is never copied into a layer, because *"a baked secret is one that cannot be
> rotated without a rebuild."* §3.2 owns credentials; **this document does not design their
> handling.**

**Health and readiness.** `17` §13.4 item 5 owns the distinction and states the trap: liveness is
*"Is this process still making progress?"* and readiness is *"Should traffic be sent here now?"* —
and conflating them is *"the most common way a compose stack starts 'cleanly' and serves nothing."*
The rule a deployer must carry: **"Readiness gates admission; it must never trigger termination"** —
because restarting a sim host *"destroys live runs (§4.4)."* §13.4 deliberately specifies **no
endpoint and no path**: *"Which readiness signal… is a decision for the phase that has something to
probe."* **This document invents none.**

**The live-system escalations — owner-gated, not steps.** `17` §13.11 records **E9**, **E10** and
**E11** as the owner's, and marks all three **live system**, citing `AGENTS.md` §7: *"Anything
landing on a live system needs the coordinator to get the owner's explicit approval first."* §13.11
is explicit that **the owner's approval, not the document's recommendation, is what unblocks them.**
**These are named here so an implementer does not treat them as tasks:**

| # | What it asks | Why it is not a step this runbook can take |
|---|---|---|
| **E9** | **What is the target hosting environment, and does the client get hosted statically?** | §13.11: *"Which host, and whether that is a CDN, an object store, or the compose stack itself, **is a live-system question**"* — §13.5's ports and §13.6's image class follow from it. This is also the decision §3.5's TLS step depends on. |
| **E10** | **Where do the container images live, and does any test run inside a container?** | §13.11: *"A registry is a shared system with its own credentials and retention; a browser-based test runner needs a browser, and §13.6 records that this document does not choose where one comes from."* Part of this is `14`'s owner's question, not this document's. |
| **E11** | **Is a domain name, and TLS, in scope for the first deploy?** | §13.11: §6.2's WebSocket recommendation assumes a `wss` endpoint and §3.2's credential handling assumes the connection is not plaintext, and *"**both are live-system artifacts** — they exist on infrastructure the owner does not own."* **This is the escalation §3.5 sits behind.** |

**E8 belongs on this list too** — it is §5.2 above, and it is the one of the four that blocks a
procedure rather than an approval.

**What §13.11 explicitly does *not* escalate**, so nobody "helpfully" adds it: the service split
itself (the owner already decided it, and §13.3 designed it as instructed) and Redis (§8 answered
it, §13.8 confirmed, and no new trigger fired). §13.11: *"Neither needs an owner decision; both
needed a written position, which is what they now have."*

---

## 6. What this runbook does NOT cover

**Milestone: n/a — these are deliberate omissions, not oversights, and each is listed with its
reason so a reader does not "close the gap" by inventing one.**

| Not covered | Why, and who owns it if it is ever needed |
|---|---|
| **CI/CD pipeline** | **No pipeline is designed anywhere in the design set.** `14` §12 owns the CI stages and gates *within* a run — what must pass — but nothing designs deployment automation. **A deploy is a manual, evidenced procedure today.** If that changes, it is a new design decision, not a step added here. |
| **Monitoring and alerting** | **`AGENTS.md` §5 names alerting as a scope ceiling**: *"Do not add capabilities nobody asked for — no alerting, telemetry, accounts, monetisation, social features…"* This document therefore designs no dashboards, no uptime checks, and no alert routing. **The omission is required, not lazy.** |
| **Backups** | **`12-save.md` owns client-side persistence**, and `17` §7.1/§7.2 own the server-side split. **This document designs no backup procedure** — a backup policy for durable account data belongs to the server phase and to `17` §7, and at M0 there is no durable data on the server at all (§3 deploys static files). |
| **Scaling** | **Not because it is hard, but because `17` §13.9 says a compose file is not a measurement**: *"**A compose file is not a measurement.** Running five containers is not five times the capacity when one of them holds all the live rooms."* `17` §2.4 owns the measurements that would settle it. |
| **Rolling / zero-downtime deploys** | **Blocked by E8 (§5.2).** §13.4's option B notes it *"makes a rolling deploy as long as a run."* There is no zero-downtime story to write until E8 is answered. |
| **A staging environment** | Not designed. **§3.6 and §3.4.5 recommend validating headers and cache behaviour against a real build before players see it** — whether that is a second host, a path, or basic auth is yours to choose and is not designed here. |
| **CDN configuration** | Depends entirely on **E9**. §13.7's verdict pushes the static client toward a CDN or static host, but **which one is a live-system owner decision**, and this document does not pick a vendor or a configuration. |
| **Secrets management** | `17` §3.2 owns credentials; §13.4 item 2 owns only the *contract* that a secret arrives by runtime injection. **No mechanism, no vault, no key rotation is designed here.** |

**Leaving these out is deliberate.** A runbook that quietly grew a monitoring section, an alerting
policy and a scaling plan would be **scope creep by documentation** — `AGENTS.md` §5 calls scope
creep a defect that *"gets removed whole (code, tests, docs)"* — and it would describe systems
nobody has decided to build.

---

## 7. Pre-flight checklist — before the first deploy

**Milestone: M0.** Run this top to bottom before the first deploy, and re-run the first four items
before every subsequent one. **This is the kind of list that prevents a bad first deploy**, and
every item is checkable rather than a matter of judgement.

**Build and test — the two-halves rule, `AGENTS.md` §6:**

- [ ] **`<pm> install` succeeded.**
- [ ] **`<pm> run lint` passes**, including `15` §5 M0's **negative import test** — the deliberately
      added `sim → render` import must **fail the build**. *"A boundary rule whose violation does not
      fail is not enforcing."*
- [ ] **`<pm> run typecheck` passes.**
- [ ] **The headless suite passes** (`<pm> run test`). *"A phase is not complete until the sim's
      headless test suite passes in this session."* **Today this is `package.json`'s stub and it
      fails by design** (§1.2) — making it real is part of M0.
- [ ] **`<pm> run build` produced a non-empty `dist/` with an `index.html`.**
- [ ] **The build you are deploying is the production build**, not the dev server — `15` §5 M1
      requires the dev overlay to be **absent from a production build**.

**Evidence — the artifact, not the claim:**

- [ ] **The milestone's browser-evidence artifact exists on disk**, per `14` §15.5's row for the
      milestone you are deploying. `14` §15.1: *"A row that has not produced its artifact is not
      evidence."* **At M0, that is the row's named screenshot plus its console log.**
- [ ] **`AGENTS.md` §6's named-artifact rule is satisfied** — a screenshot or capture of the flow,
      **with the exact command that produced it.**
- [ ] **If the browser half could not be produced**, the status will be reported as
      **"complete-sim / unverified-render"**, in those words, and left to the owner. **Not "done".**

**Server readiness — facts about your host, which this document cannot check for you:**

- [ ] **`<static-root>`, `<releases>` and `<host>` are decided and written down** — not chosen
      during the deploy.
- [ ] **DNS for `<domain>` resolves to `<host>`**, if you intend to serve a name at all (**E11**).
- [ ] **nginx is installed and `nginx -t` passes** with your server block in place.
- [ ] **A backup of `/etc/nginx/` exists**, before certbot or any header change edits it.
- [ ] **Your host can set response headers** — required by `19` §3.5, and a hosting requirement to
      confirm *before* deploying, not after.
- [ ] **`Content-Security-Policy` is served, carrying `frame-ancestors 'none'`** (§3.6). **One
      header satisfies the framing requirement** — `X-Frame-Options` is optional (`19` §3.4).
- [ ] **The CSP's `script-src` carries `'wasm-unsafe-eval'`**, because Rapier compiles WASM (§3.6,
      `19` §3.1). **Confirm `'unsafe-eval'` is NOT present** — it is never required for WASM and
      overrides the narrow token.
- [ ] **The deploy account can write to `<static-root>` and reload nginx**, and is **not** `root`.

**Rollback — decided before it is needed:**

- [ ] **The rollback path is known**, and it is §3.7's shape A or shape B — **not "we'll work it
      out".**
- [ ] **The currently-live build is preserved** somewhere you can restore it from.
- [ ] **You have run the rollback once, deliberately, before you needed it.** A rollback nobody has
      exercised is a plan, not a capability.

**Approvals — `AGENTS.md` §7:**

- [ ] **The owner has approved this deploy.** *"Anything landing on a live system needs the
      coordinator to get the owner's explicit approval first — installs, cron, config changes, a
      first production run, deploying."* **A first deploy to a host the owner does not own is
      exactly this case**, and **E9/E10/E11** (§5.3) are the open questions it depends on.
- [ ] **Nobody has been told this is "the game"** unless the milestone is **M7** — `15` §3.1 makes
      M7 the first playable milestone, and every milestone before it shows something narrower.

**After the deploy — the same rule as before it, and the one most often skipped:**

- [ ] **§3.8's verification was run against the deployed URL**, and its results were recorded.
- [ ] **The deployed build is the one you think it is** — *"A tool call that returned success is not
      a verified effect"* (`AGENTS.md` §6).

---

## Escalations and deferred items

**Raised by this document, for its owners. None is decided here.**

| # | Item | Owner | Why it is not resolved here |
|---|---|---|---|
| **D1** | **The `build` and `dev` script names, and the output directory.** This document uses `<pm> run build` → `dist/` as placeholders. | **`15` §9** (the M0 pinning table) | `15` §9 records the pins and the lockfile at M0, and `15` §5 M0 states the dev script is *"recorded in §9's pinning table at M0"*. **This document does not invent a script name**; when M0 records it, this document is corrected to match. |
| **D2** | **The package manager (`pnpm` vs `npm`).** The design docs write `pnpm` throughout; only `package-lock.json` exists on disk. | **`15` §9** | Same owner and same reason. This document writes `<pm>` rather than asserting one. |
| **D3** | **The M0 browser-evidence row names `pnpm dev` — the dev server, not a deployed origin.** §3.8 needs the same assertion set pointed at the deployed URL, and **this document deliberately does not substitute a URL for it**, because that would be inventing a gate. | **`14` §15.5's owner** | `14` §15 owns the browser-evidence model and the per-milestone rows. **This is a `14` edit, not a `deploy.md` edit.** |
| **D4** | **Whether the static host can set response headers.** A hosting requirement from `19` §3.5, and the precondition for §3.6 being satisfiable at all. | **Owner**, via **`17` E11 / E9** | It depends on the chosen host, which is a live-system owner decision. `19` §3.5: if the host cannot set headers, *"that is a finding to escalate, not a reason to fall back to `<meta>`."* |
| **D5** | **Whether brotli is available in your nginx build** (§3.4.3). | **Operator** | A fact about your server, which this document has not seen and does not assume. |
| **D6** | **Whether nginx needs a reload after a symlink swap** (§3.7). | **Operator** | Depends on your configuration (`open_file_cache`, resolved `root`). **Flagged as uncertain rather than asserted.** |
| **D7** | **`add_header` inheritance can silently drop §3.6's security headers inside nested `location` blocks** (§3.4.5). | **Operator**, with `19` owning the policy | A real nginx behaviour whose exact interaction with `try_files` and internal redirects **this document flags as unverified**. Check with `curl -sI` on a URL that hits the nested block. |
| **D8** | **Client-side save durability is best-effort and evictable by default.** §3 deploys static files and makes no claim about the browser's storage persistence, but any later statement that a player's run survives storage pressure depends on `navigator.storage.persist()`. | **`12-save.md` §1.3** (durability goal) | **Hand-off H10, raised by `19` §9 and NOT this document's to fix.** `12` is silent on `navigator.storage.persist()` (`grep -c 'persist()' docs/design/12-save.md` → **0**), and measured unchanged on disk this session. **This document therefore makes no durability claim either way** — flagged so the gap is not closed by an assertion made here. |

**Named escalations this document depends on but does not own** — `17` §13.11's **E8** (graceful
shutdown; **blocks §5.2 entirely**), **E9** (hosting environment), **E10** (registry), **E11**
(domain/TLS; **§3.5 sits behind it**). All four are owner decisions per `AGENTS.md` §7. **See §5.3.**

---

## Deferred (needs a decision)

- **E8 — what happens to a room when its container is told to stop.** `17` §13.4/§13.11. **This
  runbook cannot specify a shutdown procedure until it is answered** (§5.2). Until then the default
  is an abrupt `SIGTERM` with rooms live, which `17` §13.4 calls *"a defect, not a default."*
- **E9 — the target hosting environment.** Decides whether §3's static-host path, a CDN, or the
  compose stack is the answer, and therefore what §3.4/§3.5 are configured against.
- **E10 — where container images live, and whether tests run in a container.** Relevant only once
  §5.1 exists.
- **E11 — domain and TLS scope for the first deploy.** **§3.5 is gated on this.**
- **D1–D7 above**, all of which are recorded rather than resolved.

**This document creates no deployable artifact.** No `Dockerfile`, no compose file, no nginx config
file, and no script is added to this repo by it — only this document. `17` §13.10 is the governing
constraint: *"the Docker artifacts of §13.5 and §13.6 are written when the server is written, and not
before"* — and `AGENTS.md` §5 states the same rule as discipline: *"Build files when a phase needs
them."*