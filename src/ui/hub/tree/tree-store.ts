/**
 * `ui/hub/tree/tree-store` — the Tree screen's state: the durable profile, the class and node
 * selections, the reset dialog and the last action's outcome. A vanilla Zustand store with no
 * sim and no services; the port is the only way out. After every committed action the profile is
 * re-read, so each figure on screen is the durable one and a refusal leaves everything as it was.
 */

import { createStore, type StoreApi } from "zustand/vanilla";
import type { HubPort, ProfileReadModel, TreeOutcome } from "@/core/contracts";

export type TreeRefusal = Extract<TreeOutcome, { ok: false }>["reason"];

export interface TreeState {
  readonly profile: ProfileReadModel;
  readonly classId: string;
  readonly selectedId: string | null;
  /** The reset dialog is open. */
  readonly confirming: boolean;
  /** What the last committed action did, until its toast is dismissed. */
  readonly done: "allocated" | "reset" | null;
  readonly refusal: TreeRefusal | null;
  /** A request is in flight; every action is inert until it resolves. */
  readonly pending: boolean;
  selectClass(classId: string): void;
  selectNode(nodeId: string | null): void;
  askRespec(): void;
  cancelRespec(): void;
  allocate(nodeId: string): Promise<void>;
  respec(): Promise<void>;
  dismiss(): void;
}

export type TreeStore = StoreApi<TreeState>;

type TreePort = Pick<HubPort, "allocateTreeNode" | "resetSkillTree" | "readProfile">;

export function createTreeStore(
  port: TreePort,
  profile: ProfileReadModel,
  classId: string,
): TreeStore {
  return createStore<TreeState>()((set, get) => {
    async function commit(
      run: () => Promise<TreeOutcome>,
      done: "allocated" | "reset",
    ): Promise<void> {
      if (get().pending) return;
      set({ pending: true });
      let outcome: TreeOutcome;
      try {
        outcome = await run();
      } catch {
        outcome = { ok: false, reason: "WRITE_FAILED" };
      }
      if (!outcome.ok) {
        set({ pending: false, done: null, refusal: outcome.reason, confirming: false });
        return;
      }
      try {
        const fresh = await port.readProfile();
        set({ profile: fresh, pending: false, done, refusal: null, confirming: false });
      } catch {
        set({ pending: false, done: null, refusal: "WRITE_FAILED", confirming: false });
      }
    }
    return {
      profile,
      classId,
      selectedId: null,
      confirming: false,
      done: null,
      refusal: null,
      pending: false,
      selectClass: (next) =>
        set({ classId: next, selectedId: null, confirming: false, refusal: null }),
      selectNode: (nodeId) => set({ selectedId: nodeId, refusal: null }),
      askRespec: () => set({ confirming: true }),
      cancelRespec: () => set({ confirming: false }),
      allocate: (nodeId) => commit(() => port.allocateTreeNode(get().classId, nodeId), "allocated"),
      respec: () => commit(() => port.resetSkillTree(get().classId), "reset"),
      dismiss: () => set({ done: null }),
    };
  });
}
