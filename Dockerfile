# syntax=docker/dockerfile:1

# Node major version: keep in step with .nvmrc. Debian 12 (bookworm) is a
# Playwright-supported distro on both amd64 and arm64.
ARG NODE_VERSION=26

# --- base: Node plus the pnpm version pinned in package.json "packageManager".
FROM node:${NODE_VERSION}-bookworm-slim AS base
ARG PNPM_VERSION=10.33.0
# Node 25+ no longer ships corepack, so pnpm is installed with npm.
RUN npm install -g pnpm@${PNPM_VERSION} \
 && mkdir -p /app /pnpm-store \
 && chown node:node /app /pnpm-store
WORKDIR /app
# uid 1000, so files written through a bind mount belong to the usual host user.
USER node

# --- deps: locked install. Only the manifests and the linked in-repo ESLint
# plugin are copied, so this layer is rebuilt only when dependencies change.
FROM base AS deps
COPY --chown=node:node package.json pnpm-lock.yaml ./
COPY --chown=node:node tools/eslint-plugin-horden ./tools/eslint-plugin-horden
RUN --mount=type=cache,target=/pnpm-store,uid=1000,gid=1000 \
    pnpm install --frozen-lockfile --store-dir /pnpm-store

# --- dev: Vite dev server. Compose bind-mounts the source over /app.
FROM deps AS dev
COPY --chown=node:node . .
ENV HORDEN_HOST=127.0.0.1 \
    HORDEN_DEV_PORT=5173
# Install on every start so a stale node_modules volume cannot break the dev server.
CMD ["sh", "-c", "pnpm install --frozen-lockfile --store-dir /pnpm-store || echo pnpm install failed, starting with the existing node_modules; exec pnpm exec vite --host \"$HORDEN_HOST\" --port \"$HORDEN_DEV_PORT\" --strictPort"]

# --- preview: production bundle built into the image, served by Vite preview.
# This is the released image (`.github/workflows/release.yml`, ghcr.io/ckw1206/horden).
FROM dev AS preview
# Build-time settings baked into the bundle, all optional (`.env.example`). The release workflow
# passes them from repository variables, `compose-dev.yml` from `.env`. Empty leaves cloud save off
# and the build label on its fallback.
ARG VITE_SUPABASE_URL=
ARG VITE_SUPABASE_ANON_KEY=
ARG VITE_BUILD_ID=
RUN pnpm run build
ENV HORDEN_PREVIEW_PORT=4173
CMD ["sh", "-c", "node scripts/write-runtime-config.mjs && exec pnpm exec vite preview --host \"$HORDEN_HOST\" --port \"$HORDEN_PREVIEW_PORT\" --strictPort"]

# --- check: the CI steps, plus headless Chromium and its system libraries for
# the Playwright and feel-harness tests.
FROM dev AS check
USER root
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN pnpm exec playwright install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/* \
 && chown -R node:node /ms-playwright
USER node
ENV CI=true
CMD ["sh", "-c", "pnpm run typecheck && pnpm run lint && pnpm run test && pnpm run test:determinism && pnpm run build"]

# --- verifier: the leaderboard verifier worker (`docs/design/17-backend-and-services.md` §15).
# It replays submitted run tapes with this exact source, so build it from the same commit as the
# live game and pass that commit as BUILD_ID (the client's VITE_BUILD_ID). Secrets come from the
# environment at run time, never from the image.
FROM dev AS verifier
ARG BUILD_ID=dev
ENV BUILD_ID=${BUILD_ID}
CMD ["node", "backend/verifier/worker.mjs"]
