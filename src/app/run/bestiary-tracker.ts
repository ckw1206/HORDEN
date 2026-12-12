/**
 * `app/run/bestiary-tracker` — notes which Bestiary entries a run's snapshot shows (D-667). Each
 * frame it reads the `meshKind` lane of every published row; a lane that stands for an entry not
 * yet known is reported once. Nothing is allocated per frame: a lane already checked this run is a
 * byte in a table. Presentation only; the sim never sees it.
 */

import { BESTIARY_ENTRIES, type RenderSnapshot } from "@/core/contracts";

/** Values per published entity row: `[index, x, y, z, rotY, meshKind, tint]`. */
const ROW_STRIDE = 7;
const LANE_OFFSET = 5;
/** Highest lane the table covers. */
const LANE_COUNT = 32;

/** The id each lane stands for, or `undefined` for a lane that is not a Bestiary entry. */
const ID_BY_LANE: readonly (string | undefined)[] = (() => {
  const table: (string | undefined)[] = new Array<string | undefined>(LANE_COUNT).fill(undefined);
  for (const entry of BESTIARY_ENTRIES) table[entry.lane] = entry.id;
  return table;
})();

/** Reads snapshots and reports new sightings. */
export interface BestiaryTracker {
  /** Look at one published frame. */
  observe(snapshot: RenderSnapshot): void;
}

/**
 * Build a tracker. `known` lists the ids already saved (read on each new lane, so a change made
 * elsewhere is respected); `onSeen` is called with each newly seen id, once.
 */
export function createBestiaryTracker(
  known: () => readonly string[],
  onSeen: (id: string) => void,
): BestiaryTracker {
  const checked = new Uint8Array(LANE_COUNT);
  return {
    observe(snapshot: RenderSnapshot): void {
      const rows = snapshot.entities;
      for (let at = LANE_OFFSET; at < rows.length; at += ROW_STRIDE) {
        const lane = rows[at]!;
        if (lane < 0 || lane >= LANE_COUNT || checked[lane] === 1) continue;
        checked[lane] = 1;
        const id = ID_BY_LANE[lane];
        if (id !== undefined && !known().includes(id)) onSeen(id);
      }
    },
  };
}
