/**
 * `ui/shell/build-label` — a small, muted build marker in the bottom-right corner of the Start and
 * hub screens, so a player (and a bug report) can name the exact build. The id is the short git sha
 * stamped at build time (`VITE_BUILD_ID`, else the checkout's own sha), or "dev".
 */

declare const __HORDEN_COMMIT__: string | undefined;

/** The build id: `VITE_BUILD_ID` first, then the checkout's short sha, else "dev". */
export function readBuildId(
  env: { VITE_BUILD_ID?: string } = import.meta.env as { VITE_BUILD_ID?: string },
): string {
  const fromEnv = env.VITE_BUILD_ID?.trim();
  if (fromEnv) return fromEnv.slice(0, 12);
  const commit = typeof __HORDEN_COMMIT__ === "string" ? __HORDEN_COMMIT__ : "unknown";
  return commit === "unknown" || commit === "" ? "dev" : commit;
}

export const BUILD_LABEL_CSS = `
.hz-build-label{position:fixed;right:var(--hz-safe,12px);bottom:2px;margin:0;z-index:1;pointer-events:none;user-select:text;font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);color:var(--hz-ink-soft);letter-spacing:.04em}
`;

export function BuildLabel({ id = readBuildId() }: { readonly id?: string }) {
  return (
    <p className="hz-build-label" data-testid="build-label">
      {id}
    </p>
  );
}
