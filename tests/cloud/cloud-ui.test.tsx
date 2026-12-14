/** The Cloud save rows and the conflict dialog render from a port. */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CloudConflictDialog,
  CloudRows,
  CloudUnavailableRows,
  CLOUD_CATALOG,
  CLOUD_IDLE_STATE,
} from "@/ui/settings";
import { BuildLabel, readBuildId } from "@/ui/shell/build-label";
import type { CloudPort, CloudUiState } from "@/ui/settings";

const port = (state: CloudUiState): CloudPort => ({
  getState: () => state,
  subscribe: () => () => undefined,
  signIn: () => undefined,
  signOut: () => undefined,
  syncNow: () => undefined,
  deleteData: () => undefined,
  resolveConflict: () => undefined,
});

describe("CloudRows", () => {
  it("offers sign-in when signed out and never offers delete", () => {
    const html = renderToStaticMarkup(<CloudRows port={port(CLOUD_IDLE_STATE)} locale="en-US" />);
    expect(html).toContain('data-testid="cloud-sign-in"');
    expect(html).not.toContain("cloud-delete-control");
    expect(html).toContain("privacy.html?lang=en");
    expect(html).toContain("terms.html?lang=en");
  });

  it("shows status, sync, sign-out and delete when signed in", () => {
    const html = renderToStaticMarkup(
      <CloudRows
        port={port({ ...CLOUD_IDLE_STATE, signedIn: true, status: "offline" })}
        locale="en-US"
      />,
    );
    expect(html).toContain("Offline");
    for (const id of ["cloud-sync-now", "cloud-sign-out", "cloud-delete-control"]) {
      expect(html).toContain(`data-testid="${id}"`);
    }
    expect(html).not.toContain("cloud-delete-confirm");
  });

  it("disables controls while busy", () => {
    const html = renderToStaticMarkup(
      <CloudRows port={port({ ...CLOUD_IDLE_STATE, signedIn: true, busy: true })} locale="en-US" />,
    );
    expect(html.match(/disabled=""/g)?.length).toBeGreaterThanOrEqual(3);
  });
});

describe("CloudConflictDialog", () => {
  it("renders nothing without a conflict", () => {
    expect(
      renderToStaticMarkup(<CloudConflictDialog port={port(CLOUD_IDLE_STATE)} locale="en-US" />),
    ).toBe("");
  });

  it("shows both sides and the three choices, with the harmless one first", () => {
    const html = renderToStaticMarkup(
      <CloudConflictDialog
        locale="en-US"
        port={port({
          ...CLOUD_IDLE_STATE,
          signedIn: true,
          conflict: {
            heroRecord: false,
            local: { updatedAt: 0, facts: [{ key: "essence", value: 1200 }] },
            remote: { updatedAt: 0, facts: [{ key: "essence", value: 3400 }] },
          },
        })}
      />,
    );
    expect(html).toContain("1,200");
    expect(html).toContain("3,400");
    expect(html.indexOf("cloud-conflict-later")).toBeLessThan(
      html.indexOf("cloud-conflict-device"),
    );
    expect(html).toContain('role="dialog"');
    // A pop-up over a scrim, not a block at the end of the page.
    expect(html.startsWith('<div class="hz-overlay hz-cloud-conflict-overlay">')).toBe(true);
  });
});

describe("cloud catalog", () => {
  it("has a zh-Hant-TW string for every English key", () => {
    const zh = CLOUD_CATALOG["zh-Hant-TW"] as Record<string, string>;
    for (const key of Object.keys(CLOUD_CATALOG["en-US"])) expect(zh[key], key).toBeTruthy();
  });
});

describe("SettingsCaption", () => {
  it("says cloud only while signed in", async () => {
    const { SettingsCaption } = await import("@/ui/settings/cloud-panel");
    const render = (state: CloudUiState | undefined) =>
      renderToStaticMarkup(
        <SettingsCaption
          port={state === undefined ? undefined : port(state)}
          locale="en-US"
          fallback="Saved on this device"
        />,
      );
    expect(render(undefined)).toBe("Saved on this device");
    expect(render(CLOUD_IDLE_STATE)).toBe("Saved on this device");
    expect(render({ ...CLOUD_IDLE_STATE, signedIn: true })).toBe(
      "Saved on this device and in the cloud",
    );
  });
});

describe("CloudUnavailableRows", () => {
  it("shows a disabled sign-in and says why, in both languages", () => {
    for (const locale of ["en-US", "zh-Hant-TW"] as const) {
      const html = renderToStaticMarkup(<CloudUnavailableRows locale={locale} />);
      expect(html).toContain('data-testid="cloud-sign-in-unavailable"');
      expect(html).toContain("disabled");
    }
  });
});

describe("build label", () => {
  it("prefers VITE_BUILD_ID, shortened, and renders it", () => {
    expect(readBuildId({ VITE_BUILD_ID: " abcdef1234567890 " })).toBe("abcdef123456");
    expect(renderToStaticMarkup(<BuildLabel id="abc1234" />)).toContain("abc1234");
  });
  it("falls back to a non-empty id", () => {
    expect(readBuildId({}).length).toBeGreaterThan(0);
  });
});
