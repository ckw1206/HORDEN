/**
 * `app/cloud/start-cloud-save` — builds the cloud controller for the real browser, or returns
 * `undefined` when cloud save is not configured or the save seam cannot sync (a test double).
 */

import { createSupabaseClient, readCloudConfig, type CloudSaveStore } from "@/services/cloud";
import { createCloudController, type CloudController } from "./cloud-controller";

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

export function startCloudSave(deps: StartCloudSaveDeps): CloudController | undefined {
  const config = readCloudConfig(
    deps.env ?? (import.meta.env as Record<string, string | undefined>),
  );
  if (config === undefined || !isSyncable(deps.save)) return undefined;
  const save = deps.save;
  const controller = createCloudController({
    client: createSupabaseClient(config),
    save,
    storage: localStorage,
    deviceId: deviceId(localStorage),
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
