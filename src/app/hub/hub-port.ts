/**
 * `app/hub/hub-port` — the {@link HubPort} the hub screens hold, implemented over the save
 * service and the settings service (`08` §2.2, §5, §11). L6.
 *
 * The profile half is a read-only model of the durable profile: the Essence balance, the owned
 * creature ids and the best run score. It reads the save service's cache, which is the read
 * path for the loaded profile (`12` §3.4), so a settle that has begun is already visible. The
 * settings half is the settings service itself.
 */

import type { HubPort, ProfileReadModel } from "@/core/contracts";
import type { LoadResult, ProfileDoc } from "@/services/save";
import type { SettingsService } from "@/services/settings";

/** The part of `SaveService` the port reads. */
export interface HubPortSave {
  load(): Promise<LoadResult<ProfileDoc>>;
  peekProfile(): ProfileDoc | null;
}

/** What the port is built from. */
export interface HubPortDeps {
  readonly save: HubPortSave;
  readonly settings: Pick<SettingsService, "read" | "write">;
}

/** The read model of `doc` (`08` §3.1, §5.1). */
export function toProfileReadModel(doc: ProfileDoc): ProfileReadModel {
  return {
    essenceBalance: doc.currency.essenceBalance,
    ownedCreatureIds: doc.unlocks.ownedCreatureIds.slice(),
    bestRunScore: doc.statistics.bestRunScore,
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
  };
}
