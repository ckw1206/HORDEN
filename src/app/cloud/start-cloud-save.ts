/**
 * `app/cloud/start-cloud-save` — builds the cloud controller for the real browser, or returns
 * `undefined` when cloud save is not configured or the save seam cannot sync (a test double).
 */

import { createSupabaseClient, readCloudConfig, type CloudSaveStore } from "@/services/cloud";
import { CHARACTER_DEFS } from "@/content/creatures";
import { CONTENT_VERSION } from "@/content/registry";
import type { Locale } from "@/ui/root/kit";
import { createCloudController, type CloudController } from "./cloud-controller";
import { createCoopController } from "../coop";
import { createChatController } from "../chat";
import { createSocialController } from "../social";
import { boardHeroes, createLeaderboardController } from "./leaderboard-controller";
import { claimSave, isNewAccount, releaseSave, saveOwner, settleSignedOut } from "./save-owner";

const DEVICE_KEY = "horden-device-id";

function deviceId(storage: Storage): string {
  try {
    const existing = storage.getItem(DEVICE_KEY);
    if (existing) return existing;
    const fresh = crypto.randomUUID();
    storage.setItem(DEVICE_KEY, fresh);
    return fresh;
  } catch {
    return "unknown";
  }
}

export interface StartCloudSaveDeps {
  readonly save: unknown;
  readonly isRunLive: () => boolean;
  readonly refreshProfile: () => Promise<void>;
  readonly refreshSettings: () => Promise<void>;
  /** The hero selected in the Camp, for the co-op lobby; empty when unknown. */
  readonly selectedCreatureId?: () => string;
  /** The player's language, for the leaderboard's notices. */
  readonly locale: () => Locale;
  /** A one-line, non-blocking message for the player. */
  readonly notify: (text: string) => void;
  readonly env?: { VITE_SUPABASE_URL?: string; VITE_SUPABASE_ANON_KEY?: string };
}

function isSyncable(save: unknown): save is CloudSaveStore & {
  subscribeProfileChange?: (listener: () => void) => () => void;
} {
  const s = save as Partial<CloudSaveStore> | null;
  return (
    typeof s?.exportRecord === "function" &&
    typeof s.listCharacterIds === "function" &&
    typeof s.applyRemote === "function"
  );
}

/** Container settings from `runtime-config.js` win over the values baked in at build time. */
function readEnv(): Record<string, string | undefined> {
  const runtime = (globalThis as { __HORDEN_ENV__?: Record<string, string | undefined> })
    .__HORDEN_ENV__;
  const built = import.meta.env as Record<string, string | undefined>;
  return {
    VITE_SUPABASE_URL: runtime?.VITE_SUPABASE_URL || built.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: runtime?.VITE_SUPABASE_ANON_KEY || built.VITE_SUPABASE_ANON_KEY,
  };
}

/** Whether cloud save is configured, from the same settings sign-in reads (`17` §8, §15). */
export function cloudConfigured(): boolean {
  return readCloudConfig(readEnv()) !== undefined;
}

export function startCloudSave(deps: StartCloudSaveDeps): CloudController | undefined {
  const config = readCloudConfig(deps.env ?? readEnv());
  if (config === undefined || !isSyncable(deps.save)) return undefined;
  const save = deps.save;
  const client = createSupabaseClient(config);
  const leaderboard = createLeaderboardController({
    client,
    contentVersion: CONTENT_VERSION,
    heroes: boardHeroes(CHARACTER_DEFS),
    locale: deps.locale,
    notify: deps.notify,
    log: (entry) => console.warn("[leaderboard]", entry),
  });
  const coop =
    client.coop === undefined
      ? undefined
      : createCoopController({
          backend: client.coop,
          userId: async () => (await client.getSession())?.userId ?? null,
          contentVersion: CONTENT_VERSION,
          displayName: () => leaderboard.getState().displayName ?? "Player",
          creatureId: () => deps.selectedCreatureId?.() ?? "",
          ...(client.social === undefined ? {} : { social: client.social }),
          log: (entry) => console.warn("[coop]", entry),
        });
  const social =
    client.social === undefined
      ? undefined
      : createSocialController({
          client: client.social,
          ...(coop === undefined ? {} : { joinLobby: (code: string) => coop.join(code) }),
          userId: async () => (await client.getSession())?.userId ?? null,
          status: () =>
            deps.isRunLive()
              ? "in-run"
              : coop !== undefined && coop.getState().phase !== "idle"
                ? "in-lobby"
                : "online",
          onPageHide: (fn) => {
            window.addEventListener("pagehide", fn);
            return () => window.removeEventListener("pagehide", fn);
          },
        });
  const chat =
    client.chat === undefined || coop === undefined || social === undefined
      ? undefined
      : createChatController({
          client: client.chat,
          lobbyId: () => coop.getState().lobbyId,
          subscribeLobby: (fn) => coop.subscribe(fn),
          userId: async () => (await client.getSession())?.userId ?? null,
          blockedIds: () => new Set(social.getState().blocked.map((b) => b.id)),
          blockUser: (id) => social.block(id),
          storage: localStorage,
        });
  const controller = createCloudController({
    client,
    leaderboard,
    ...(chat === undefined ? {} : { chat }),
    ...(social === undefined ? {} : { social }),
    ...(coop === undefined ? {} : { coop }),
    save,
    storage: localStorage,
    deviceId: deviceId(localStorage),
    saveOwner: {
      // Read in the same boot task as `browserShellDeps` picks the database from it.
      current: saveOwner(localStorage),
      async claim(userId, cloudHasProfile) {
        const hasProfile = isNewAccount(localStorage, userId) ? await cloudHasProfile() : true;
        const fresh = `horden-save-guest-${crypto.randomUUID()}`;
        if (!claimSave(localStorage, userId, hasProfile, fresh)) {
          throw new Error("the save owner could not be stored");
        }
        window.location.reload();
      },
      settleSignedOut: () => settleSignedOut(localStorage),
      release() {
        const owned = saveOwner(localStorage) !== null;
        releaseSave(localStorage);
        if (owned) window.location.reload();
      },
    },
    isRunLive: deps.isRunLive,
    refreshProfile: deps.refreshProfile,
    refreshSettings: deps.refreshSettings,
    ...(save.subscribeProfileChange === undefined
      ? {}
      : { onLocalChange: (l: () => void) => save.subscribeProfileChange!(() => l()) }),
    log: (entry) => console.warn("[cloud]", entry),
  });
  void controller.start();
  return controller;
}
