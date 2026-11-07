/**
 * `ui/hub/lab/lab-store` — the laboratory's state: the durable profile and the last
 * purchase notice. A vanilla Zustand store with no sim and no services; the port is the
 * only way out. After a purchase the profile is re-read, so every figure on screen is the
 * durable one (`05` §9.4) and a refusal leaves the rows as they were.
 */

import { createStore, type StoreApi } from "zustand/vanilla";
import type { HubPort, MetaUpgradeId, ProfileReadModel, PurchaseOutcome } from "@/core/contracts";
import { LAB_STRINGS, REFUSAL_TEXT } from "./lab-strings";

export interface LabState {
  readonly profile: ProfileReadModel;
  /** The outcome text of the last request, or `null`. */
  readonly notice: string | null;
  readonly noticeKind: "success" | "refusal" | null;
  /** A request is in flight; Buy is inert until it resolves. */
  readonly pending: boolean;
  buy(id: MetaUpgradeId): Promise<void>;
}

export type LabStore = StoreApi<LabState>;

export function createLabStore(
  port: Pick<HubPort, "purchaseUpgrade" | "readProfile">,
  profile: ProfileReadModel,
): LabStore {
  return createStore<LabState>()((set, get) => ({
    profile,
    notice: null,
    noticeKind: null,
    pending: false,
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
        set({ pending: false, notice: REFUSAL_TEXT[outcome.reason], noticeKind: "refusal" });
        return;
      }
      try {
        const fresh = await port.readProfile();
        set({
          profile: fresh,
          pending: false,
          notice: LAB_STRINGS.purchased,
          noticeKind: "success",
        });
      } catch {
        set({ pending: false, notice: REFUSAL_TEXT.WRITE_FAILED, noticeKind: "refusal" });
      }
    },
  }));
}
