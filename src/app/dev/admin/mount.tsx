/**
 * `app/dev/admin/mount` — install the dev admin overlay on a page (`DECISIONS.md` D-541).
 *
 * `installAdminOverlay` builds the host, installs its tap on the run driver, listens for the
 * toggle key and mounts the panel's React root. While the panel is closed the page carries one
 * `keydown` listener and a pointer-transparent container, so the game keeps its pointer lock and
 * its input. The whole module is reached only through a dynamic import behind
 * `import.meta.env.DEV` in `app/main.tsx`, so a production bundle never contains it.
 */

import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { installRunDevTap } from "@/app/run/run-dev-tap";
import { setRunModified } from "@/app/run/run-modified";
import { AdminOverlay, ADMIN_TOGGLE_CODE } from "@/ui/admin";
import { createAdminHost, type AdminHost, type AdminTestState } from "./host";

/** The handle `installAdminOverlay` returns. */
export interface AdminInstall {
  readonly host: AdminHost;
  dispose(): void;
}

function downloadText(doc: Document, filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = doc.createElement("a");
  a.href = url;
  a.download = filename;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Whether a key event is aimed at a text field, where the toggle key is just a character. */
function typingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (el === null || typeof el.tagName !== "string") return false;
  const inputKind = el.getAttribute("type");
  return (
    el.tagName === "TEXTAREA" ||
    (el.tagName === "INPUT" && inputKind !== "button") ||
    el.isContentEditable
  );
}

/** Install the overlay. Returns a handle that removes it. */
export function installAdminOverlay(
  doc: Document,
  win: Window & typeof globalThis = window,
): AdminInstall {
  const host = createAdminHost({
    releasePointerLock: () => doc.exitPointerLock?.(),
    download: (name, text) => downloadText(doc, name, text),
  });
  installRunDevTap(host.tap);

  const container = doc.createElement("div");
  container.setAttribute("data-admin-overlay", "");
  doc.body.appendChild(container);
  const root = createRoot(container);
  root.render(createElement(AdminOverlay, { source: host, actions: host.actions }));

  const onKey = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (event.code === ADMIN_TOGGLE_CODE && !typingTarget(event.target)) {
      event.preventDefault();
      host.actions.setOpen(!host.isOpen());
    }
  };
  doc.addEventListener("keydown", onKey, true);

  // The browser spec reads the run through this, never through the panel.
  (win as unknown as { __hordenAdmin?: unknown }).__hordenAdmin = {
    state: (): AdminTestState => host.testState(),
    actions: host.actions,
  };

  return {
    host,
    dispose() {
      doc.removeEventListener("keydown", onKey, true);
      installRunDevTap(null);
      host.dispose();
      setRunModified(false);
      root.unmount();
      container.remove();
      delete (win as unknown as { __hordenAdmin?: unknown }).__hordenAdmin;
    },
  };
}
