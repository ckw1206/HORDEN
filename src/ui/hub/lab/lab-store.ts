/**
 * `ui/hub/lab/lab-store` — the laboratory's state: the durable profile and the last
 * purchase outcome. A vanilla Zustand store with no sim and no services; the port is the
 * only way out. After a purchase the profile is re-read, so every figure on screen is the
 * durable one (`05` §9.4) and a refusal leaves the rows as they were. The outcome is held as
 * data (at most one of `purchased` and `refusal` is set); the view words it in the locale.
 */

import { createStore, type StoreApi } from "zustand/vanilla";
import type { HubPort, MetaUpgradeId, ProfileReadModel, PurchaseOutcome } from "@/core/contracts";

export type LabRefusal = Extract<PurchaseOutcome, { ok: false }>["reason"];

export interface LabState {
  readonly profile: ProfileReadModel;
  /** The upgrade the last request bought, until its toast is dismissed. */
  readonly purchased: MetaUpgradeId | null;
  /** Why the last request was refused, or `null`. */
  readonly refusal: LabRefusal | null;
  /** A request is in flight; Purchase is inert until it resolves. */
  readonly pending: boolean;
  buy(id: MetaUpgradeId): Promise<void>;
  /** Clear the purchase toast (it has run its time, UI v2 C13). */
  dismiss(): void;
}

export type LabStore = StoreApi<LabState>;

export function createLabStore(
  port: Pick<HubPort, "purchaseUpgrade" | "readProfile">,
  profile: ProfileReadModel,
): LabStore {
  return createStore<LabState>()((set, get) => ({
    profile,
    purchased: null,
    refusal: null,
    pending: false,
    dismiss: () => set({ purchased: null }),
    async buy(id) {
      if (get().pending) return;
      set({ pending: true });
      let outcome: PurchaseOutcome;
      try {
        outcome = await port.purchaseUpgrade(id);
      } catch {
        outcome = { ok: false, reason: "WRITE_FAILED" };
      }
      if (!outcome.ok) {
        set({ pending: false, purchased: null, refusal: outcome.reason });
        return;
      }
      try {
        const fresh = await port.readProfile();
        set({ profile: fresh, pending: false, purchased: id, refusal: null });
      } catch {
        set({ pending: false, purchased: null, refusal: "WRITE_FAILED" });
      }
    },
  }));
}
