/**
 * `ui/hub/armory/armory-store` — the Armory's state: the durable profile, the class and item
 * selections, the filters and the last action's outcome. A vanilla Zustand store with no sim
 * and no services; the port is the only way out. After every committed action the profile is
 * re-read, so each figure on screen is the durable one and a refusal leaves everything as it
 * was. The outcome is held as data; the view words it in the locale.
 */

import { createStore, type StoreApi } from "zustand/vanilla";
import { classById } from "@/content/classes";
import { baseItemById } from "@/content/gear";
import type { GearRarity, GearSlot } from "@/content/keys";
import type {
  CampOutcome,
  GearItemView,
  HubPort,
  ProfileReadModel,
  UpgradeAttemptOutcome,
} from "@/core/contracts";
import { refundOf, type Amounts } from "./armory-model";

export type ArmoryRefusal = Extract<CampOutcome, { ok: false }>["reason"];

/** What the last committed action did, until its toast is dismissed. */
export type ArmoryDone =
  | { readonly kind: "equipped"; readonly baseId: string }
  | { readonly kind: "unequipped"; readonly baseId: string }
  | {
      readonly kind: "upgraded";
      readonly baseId: string;
      readonly level: number;
      /** `R-23.24` — what the attempt did. */
      readonly outcome: UpgradeAttemptOutcome;
    }
  | {
      readonly kind: "awakened";
      readonly baseId: string;
      /** `R-23.35` — the stars after the awakening. */
      readonly stars: number;
    }
  | { readonly kind: "repaired"; readonly baseId: string }
  | {
      readonly kind: "rerolled";
      readonly baseId: string;
      readonly from: string;
      readonly to: string;
    }
  | { readonly kind: "salvaged"; readonly baseId: string; readonly refund: Amounts };

export interface ArmoryState {
  readonly profile: ProfileReadModel;
  readonly classId: string;
  /** The uid the item card shows, or `null`. */
  readonly selectedUid: number | null;
  readonly slotFilter: GearSlot | null;
  readonly rarityFilter: GearRarity | null;
  /** The affix index the next reroll replaces, or `null` until one is picked. */
  readonly rerollIndex: number | null;
  /** The salvage confirm dialog is open for the selected item. */
  readonly confirming: boolean;
  readonly done: ArmoryDone | null;
  readonly refusal: ArmoryRefusal | null;
  /** A request is in flight; every action is inert until it resolves. */
  readonly pending: boolean;
  selectClass(classId: string): void;
  selectItem(uid: number | null): void;
  setSlotFilter(slot: GearSlot | null): void;
  setRarityFilter(rarity: GearRarity | null): void;
  selectAffix(index: number | null): void;
  askSalvage(): void;
  cancelSalvage(): void;
  equip(uid: number): Promise<void>;
  unequip(slot: GearSlot): Promise<void>;
  upgrade(uid: number): Promise<void>;
  awaken(uid: number): Promise<void>;
  repair(uid: number): Promise<void>;
  reroll(uid: number): Promise<void>;
  salvage(uid: number): Promise<void>;
  dismiss(): void;
}

export type ArmoryStore = StoreApi<ArmoryState>;

type ArmoryPort = Pick<
  HubPort,
  | "equipItem"
  | "upgradeItem"
  | "awakenItem"
  | "repairItem"
  | "rerollAffix"
  | "salvageItem"
  | "readProfile"
>;

function itemOf(profile: ProfileReadModel, uid: number): GearItemView | undefined {
  return profile.inventory.items.find((item) => item.uid === uid);
}

function baseIdOf(profile: ProfileReadModel, uid: number): string {
  return itemOf(profile, uid)?.baseId ?? "";
}

export function createArmoryStore(
  port: ArmoryPort,
  profile: ProfileReadModel,
  classId: string,
): ArmoryStore {
  return createStore<ArmoryState>()((set, get) => {
    /** Run one port call; on a commit re-read the profile and set the outcome `done` returns. */
    async function act(
      call: () => Promise<CampOutcome>,
      done: (
        before: ProfileReadModel,
        after: ProfileReadModel,
        upgrade: UpgradeAttemptOutcome | undefined,
      ) => Partial<ArmoryState>,
    ): Promise<void> {
      if (get().pending) return;
      set({ pending: true });
      const before = get().profile;
      let outcome: CampOutcome;
      try {
        outcome = await call();
      } catch {
        outcome = { ok: false, reason: "WRITE_FAILED" };
      }
      if (!outcome.ok) {
        set({ pending: false, done: null, refusal: outcome.reason });
        return;
      }
      try {
        const after = await port.readProfile();
        set({
          profile: after,
          pending: false,
          refusal: null,
          ...done(before, after, outcome.upgrade),
        });
      } catch {
        set({ pending: false, done: null, refusal: "WRITE_FAILED" });
      }
    }

    return {
      profile,
      classId,
      selectedUid: null,
      slotFilter: null,
      rarityFilter: null,
      rerollIndex: null,
      confirming: false,
      done: null,
      refusal: null,
      pending: false,
      selectClass: (next) => {
        if (classById(next) === undefined) return;
        set({
          classId: next,
          selectedUid: null,
          rerollIndex: null,
          confirming: false,
          slotFilter: null,
        });
      },
      selectItem: (uid) => set({ selectedUid: uid, rerollIndex: null, confirming: false }),
      setSlotFilter: (slotFilter) => set({ slotFilter }),
      setRarityFilter: (rarityFilter) => set({ rarityFilter }),
      selectAffix: (rerollIndex) => set({ rerollIndex }),
      askSalvage: () => set({ confirming: true }),
      cancelSalvage: () => set({ confirming: false }),
      dismiss: () => set({ done: null }),
      equip: (uid) => {
        const baseId = baseIdOf(get().profile, uid);
        return act(
          () => port.equipItem(get().classId, baseItemById(baseId)?.slot ?? "", uid),
          () => ({ done: { kind: "equipped", baseId } }),
        );
      },
      unequip: (slot) => {
        const uid = get().profile.inventory.equipped[get().classId]?.[slot];
        return act(
          () => port.equipItem(get().classId, slot, null),
          (before) => ({
            done: { kind: "unequipped", baseId: uid === undefined ? "" : baseIdOf(before, uid) },
          }),
        );
      },
      upgrade: (uid) =>
        act(
          () => port.upgradeItem(uid),
          (before, after, outcome) => ({
            done: {
              kind: "upgraded",
              baseId: baseIdOf(before, uid),
              level: itemOf(after, uid)?.upgradeLevel ?? 0,
              outcome: outcome ?? "success",
            },
          }),
        ),
      awaken: (uid) =>
        act(
          () => port.awakenItem(uid),
          (before, after) => ({
            done: {
              kind: "awakened",
              baseId: baseIdOf(before, uid),
              stars: itemOf(after, uid)?.awakening ?? 0,
            },
          }),
        ),
      repair: (uid) =>
        act(
          () => port.repairItem(uid),
          (before) => ({ done: { kind: "repaired", baseId: baseIdOf(before, uid) } }),
        ),
      reroll: (uid) => {
        const index = get().rerollIndex;
        if (index === null) return Promise.resolve();
        return act(
          () => port.rerollAffix(uid, index),
          (before, after) => ({
            done: {
              kind: "rerolled",
              baseId: baseIdOf(before, uid),
              from: itemOf(before, uid)?.affixes[index]?.affixId ?? "",
              to: itemOf(after, uid)?.affixes[index]?.affixId ?? "",
            },
          }),
        );
      },
      salvage: (uid) => {
        const item = itemOf(get().profile, uid);
        set({ confirming: false });
        return act(
          () => port.salvageItem(uid),
          () => ({
            selectedUid: null,
            rerollIndex: null,
            done:
              item === undefined
                ? null
                : { kind: "salvaged", baseId: item.baseId, refund: refundOf(item) },
          }),
        );
      },
    };
  });
}
