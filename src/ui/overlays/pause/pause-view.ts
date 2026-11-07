/**
 * `ui/overlays/pause/pause-view` — the pause header's figures (`08` §8.1): the region name
 * and the frozen timer, read from the projection. The projection carries no run seed, so no
 * seed short-id is shown.
 */

import type { UiProjection } from "@/core/contracts";
import { formatRunTimer, regionDisplayName } from "../../hud";

export interface PauseView {
  readonly regionName: string | null;
  readonly timer: string;
}

export function buildPauseView(projection: UiProjection | null): PauseView {
  if (projection === null) return { regionName: null, timer: formatRunTimer(0) };
  return {
    regionName: regionDisplayName(projection.regionNameKey),
    timer: formatRunTimer(projection.runTimeS),
  };
}
