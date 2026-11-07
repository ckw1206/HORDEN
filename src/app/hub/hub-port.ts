/**
 * `app/hub/hub-port` — the {@link HubPort} the hub screens hold, implemented over the save
 * service and the settings service (`08` §2.2, §5, §11). L6.
 *
 * The profile half is a read-only model of the durable profile: the Essence balance, the owned
 * creature ids, the best run score, the meta levels and the statistics counters. A purchase
 * goes through `SaveService.purchase` and is refused while a run is live (`R-18.15`). It reads the save service's cache, which is the read
 * path for the loaded profile (`12` §3.4), so a settle that has begun is already visible. The
 * settings half is the settings service itself.
 */

import type { HubPort, MetaUpgradeId, ProfileReadModel, PurchaseOutcome } from "@/core/contracts";
import type { LoadResult, ProfileDoc, PurchaseResult } from "@/services/save";
import type { SettingsService } from "@/services/settings";

/** The part of `SaveService` the port reads. */
export interface HubPortSave {
  load(): Promise<LoadResult<ProfileDoc>>;
  peekProfile(): ProfileDoc | null;
  /** `R-15.5` purchase over the durable profile; rejects when the write fails. */
  purchase(upgradeId: MetaUpgradeId): Promise<PurchaseResult>;
}

/** What the port is built from. */
export interface HubPortDeps {
  readonly save: HubPortSave;
  readonly settings: Pick<SettingsService, "read" | "write">;
  /** Whether a run exists; a purchase is refused while it does (`R-18.15`). */
  readonly isRunLive: () => boolean;
  /** Called with the durable profile after a purchase committed, so the hub shows the new levels (`08` §4.6). */
  readonly onProfileChanged?: (profile: ProfileReadModel) => void;
}

/** The read model of `doc` (`08` §3.1, §5.1). */
export function toProfileReadModel(doc: ProfileDoc): ProfileReadModel {
  return {
    essenceBalance: doc.currency.essenceBalance,
    ownedCreatureIds: doc.unlocks.ownedCreatureIds.slice(),
    bestRunScore: doc.statistics.bestRunScore,
    metaLevels: { ...doc.metaUpgrades.levels },
    statistics: { ...doc.statistics },
  };
}

/** Build the port over `deps`. */
export function createHubPort(deps: HubPortDeps): HubPort {
  return {
    async readProfile(): Promise<ProfileReadModel> {
      const cached = deps.save.peekProfile();
      return toProfileReadModel(cached ?? (await deps.save.load()).doc);
    },
    readSettings: () => deps.settings.read(),
    writeSettings: (patch) => deps.settings.write(patch),
    async purchaseUpgrade(id: MetaUpgradeId): Promise<PurchaseOutcome> {
      if (deps.isRunLive()) return { ok: false, reason: "RUN_LIVE" };
      let result: PurchaseResult;
      try {
        result = await deps.save.purchase(id);
      } catch {
        return { ok: false, reason: "WRITE_FAILED" };
      }
      if (result.outcome === "ok") {
        deps.onProfileChanged?.(toProfileReadModel(result.doc));
        return { ok: true };
      }
      return {
        ok: false,
        reason: result.outcome === "maxed" ? "MAX_LEVEL" : "INSUFFICIENT_ESSENCE",
      };
    },
  };
}
