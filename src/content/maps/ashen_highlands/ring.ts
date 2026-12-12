/**
 * `content/maps/ashen_highlands/ring` — the authored outer band of the bigger Ashen main arenas
 * (240 m, `docs/design/24-terrain-maps.md`): basalt boulders, scree ridges and the extra spawn
 * anchors. The 140 m arena's content sits unchanged in the middle. L1, data only.
 */

import type { ObstacleDef, Vec3 } from "../verdant_wilds";
import { blocking } from "./shapes";

const boulder = (id: string, x: number, z: number): ObstacleDef =>
  blocking(id, x - 3, x + 3, z - 3, z + 3, 3.2);

export const FOOTHILLS_RING_OBSTACLES: readonly ObstacleDef[] = [
  boulder("basalt_foothills_09", -100, -60),
  boulder("basalt_foothills_10", -104, 20),
  boulder("basalt_foothills_11", -96, 96),
  boulder("basalt_foothills_12", -40, 104),
  boulder("basalt_foothills_13", 30, 100),
  boulder("basalt_foothills_14", 98, 100),
  boulder("basalt_foothills_15", 106, 36),
  boulder("basalt_foothills_16", 100, -30),
  boulder("basalt_foothills_17", 96, -98),
  boulder("basalt_foothills_18", 20, -104),
  boulder("basalt_foothills_19", -50, -100),
  boulder("basalt_foothills_20", -100, -104),
  blocking("basalt_foothills_21", -30, -4, 78, 82, 3.4),
  blocking("basalt_foothills_22", 68, 92, 40, 44, 3.4),
  blocking("basalt_foothills_23", -106, -82, -24, -20, 3.4),
  blocking("basalt_foothills_24", 62, 66, -56, -30, 3.4),
];

export const FOOTHILLS_RING_ANCHORS: readonly Vec3[] = [
  { x: -90, y: 0, z: -90 },
  { x: 90, y: 0, z: -90 },
  { x: -90, y: 0, z: 90 },
  { x: 90, y: 0, z: 90 },
  { x: 0, y: 0, z: -94 },
  { x: 0, y: 0, z: 94 },
];

export const CALDERA_RING_OBSTACLES: readonly ObstacleDef[] = [
  boulder("basalt_caldera_09", -104, -50),
  boulder("basalt_caldera_10", -100, 30),
  boulder("basalt_caldera_11", -106, 100),
  boulder("basalt_caldera_12", -44, 104),
  boulder("basalt_caldera_13", 40, 102),
  boulder("basalt_caldera_14", 104, 96),
  boulder("basalt_caldera_15", 106, 20),
  boulder("basalt_caldera_16", 100, -40),
  boulder("basalt_caldera_17", 92, -100),
  boulder("basalt_caldera_18", 26, -104),
  boulder("basalt_caldera_19", -44, -104),
  boulder("basalt_caldera_20", -102, -102),
  blocking("basalt_caldera_21", 66, 90, -22, -18, 3.4),
  blocking("basalt_caldera_22", -84, -60, 40, 44, 3.4),
  blocking("basalt_caldera_23", 16, 40, 84, 88, 3.4),
];

export const CALDERA_RING_ANCHORS: readonly Vec3[] = [
  { x: -90, y: 0, z: -84 },
  { x: 88, y: 0, z: -80 },
  { x: -88, y: 0, z: 84 },
  { x: 90, y: 0, z: 86 },
  { x: -94, y: 0, z: 4 },
  { x: 94, y: 0, z: 6 },
];
