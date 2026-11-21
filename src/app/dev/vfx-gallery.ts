/**
 * `app/dev/vfx-gallery` — the skill-effect gallery lab (`22` §6, branch B6). L6, dev surface.
 *
 * One grid cell per registered effect set plus one empty cell. Each cell plays its set in
 * isolation: the cast and travel from the left of the cell toward its target on the right, then
 * the impact and the linger. Nothing here reads sim state; it drives the same effect pool and
 * meshes the run renderer draws. `sampleCells` renders each cell alone at its impact time and
 * returns an 8 × 8 downsample, which the browser spec compares (`tests/browser/p4-vfx.spec.ts`).
 */

import {
  AmbientLight,
  Color,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import {
  VFX_SETS,
  createEffectMesh,
  createEffectPool,
  playCast,
  playImpact,
  playLinger,
  type EffectPool,
  type VfxSetDef,
} from "@/render/effects";
import { createWispPool } from "@/render/feedback";

/** Presentation choices (no rule IDs): the grid and the lab's clock. */
const COLUMNS = 6;
const CELL_M = 7;
const STEP_S = 1 / 120;
const LOOP_S = 2.4;
/** The sim lifetime a zone's or buff's linger plays for in the lab. */
const LAB_SIM_LINGER_S = 1.2;
const SAMPLE_PX = 8;
const NO_PLAYER = { x: 0, y: 0, z: 0 };
const TARGET_KEY = 1;

/** One cell of the grid: its set (or none), centre and its rectangle in canvas pixels. */
export interface GalleryCell {
  readonly setId: string;
  readonly rect: { x: number; y: number; w: number; h: number };
}

export interface VfxGallery {
  readonly canvas: HTMLCanvasElement;
  readonly cells: readonly GalleryCell[];
  /** Draw the whole grid at `timeS` of the loop. */
  seek(timeS: number): void;
  /** Render cell `index` alone at its impact time (the lab's closer look). */
  renderCell(index: number): void;
  /** Render cell `index` alone at `timeS` of its loop (the contact sheets crop its cell). */
  renderAt(index: number, timeS: number): void;
  /** Render each cell alone at its impact time; returns its 8 × 8 RGB downsample (192 values). */
  sampleCells(): number[][];
  /** The time each set's impact is sampled at. */
  sampleTimeS(set: VfxSetDef): number;
  /** Play the loop on the page's animation frames until disposed. */
  start(): void;
  dispose(): void;
}

const impactStartS = (d: VfxSetDef): number => d.travelS ?? 0;
const lingerStartS = (d: VfxSetDef): number => d.travelS ?? d.castS ?? 0;

/** The moment a cell's set is shown at its best: mid impact, else early linger, else mid cast. */
function sampleTime(d: VfxSetDef): number {
  if (d.impactS !== undefined) return impactStartS(d) + d.impactS * 0.4;
  if (d.linger !== undefined) return lingerStartS(d) + 0.3;
  return (d.travelS ?? d.castS ?? 0.1) * 0.5;
}

export function createVfxGallery(host: HTMLElement, width = 1280, height = 720): VfxGallery {
  const doc = host.ownerDocument;
  const renderer = new WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.domElement.style.cssText = `display:block;width:${width}px;height:${height}px;`;
  host.appendChild(renderer.domElement);
  const scene = new Scene();
  scene.background = new Color(0x14161f);
  scene.add(new AmbientLight(0xffffff, 1));

  const total = VFX_SETS.length + 1;
  const rowCount = Math.ceil(total / COLUMNS);
  const gridW = COLUMNS * CELL_M;
  const gridH = rowCount * CELL_M;
  // A tilted orthographic camera over the grid: height shows, and cells stay rectangles.
  const camera = new OrthographicCamera(-gridW / 2, gridW / 2, gridH / 2, -gridH / 2, 0.1, 200);
  camera.position.set(0, 40, 26);
  camera.lookAt(0, 0, 0);
  // Squash the view's vertical extent so the tilted grid still fills the canvas.
  camera.top = (gridH / 2) * 1.05;
  camera.bottom = -(gridH / 2) * 1.05;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  const centre = (i: number): { x: number; z: number } => ({
    x: ((i % COLUMNS) - (COLUMNS - 1) / 2) * CELL_M,
    z: (Math.floor(i / COLUMNS) - (rowCount - 1) / 2) * CELL_M,
  });
  const project = (x: number, z: number): { px: number; py: number } => {
    const v = new Vector3(x, 0, z).project(camera);
    return { px: ((v.x + 1) / 2) * width, py: ((1 - v.y) / 2) * height };
  };

  const floor = new PlaneGeometry(CELL_M - 0.3, CELL_M - 0.3).rotateX(-Math.PI / 2);
  const floorMaterial = new MeshBasicMaterial({ color: 0x1f2433 });
  const cells: GalleryCell[] = [];
  for (let i = 0; i < total; i += 1) {
    const c = centre(i);
    const plate = new Mesh(floor, floorMaterial);
    plate.position.set(c.x, -0.02, c.z);
    scene.add(plate);
    const a = project(c.x - CELL_M / 2, c.z - CELL_M / 2);
    const b = project(c.x + CELL_M / 2, c.z + CELL_M / 2);
    cells.push({
      setId: i < VFX_SETS.length ? VFX_SETS[i]!.id : "",
      rect: {
        x: Math.round(Math.min(a.px, b.px)),
        y: Math.round(Math.min(a.py, b.py)),
        w: Math.round(Math.abs(b.px - a.px)),
        h: Math.round(Math.abs(b.py - a.py)),
      },
    });
  }

  const pool: EffectPool = createEffectPool();
  const effects = createEffectMesh(pool.capacity);
  const wisps = createWispPool();
  scene.add(effects.root);

  /** Replay the listed cells from time 0 to `t`, leaving the pool as it stands at `t`. */
  function simulate(indices: readonly number[], t: number): void {
    pool.releaseAll();
    const steps = Math.round(t / STEP_S);
    const heading = Math.PI / 2; // toward +x
    for (let s = 0; s <= steps; s += 1) {
      const now = s * STEP_S;
      for (const i of indices) {
        const def = VFX_SETS[i];
        if (def === undefined) continue;
        const c = centre(i);
        const at = (when: number): boolean => now >= when - 1e-9 && now < when + STEP_S - 1e-9;
        if (at(0)) playCast(pool, def.skillId, c.x - 1.6, 0, c.z, 3.2, 0, heading, true);
        if (at(impactStartS(def)))
          playImpact(pool, def.skillId, TARGET_KEY + i, c.x + 1.6, 0, c.z, heading);
        if (at(lingerStartS(def)))
          playLinger(pool, def.skillId, c.x + 1.6, 0, c.z, LAB_SIM_LINGER_S, heading);
      }
      if (s < steps) pool.update(STEP_S);
    }
    effects.update(pool, false, wisps, NO_PLAYER);
    renderer.render(scene, camera);
  }

  const all = VFX_SETS.map((_d, i) => i);
  const probe = doc.createElement("canvas");
  const ctx = probe.getContext("2d", { willReadFrequently: true })!;
  let frame = 0;
  let disposed = false;

  return {
    canvas: renderer.domElement,
    cells,
    seek(timeS): void {
      simulate(all, timeS % LOOP_S);
    },
    renderCell(index): void {
      const def = VFX_SETS[index];
      if (def !== undefined) simulate([index], sampleTime(def));
    },
    renderAt(index, timeS): void {
      if (VFX_SETS[index] !== undefined) simulate([index], timeS);
    },
    sampleTimeS: sampleTime,
    sampleCells(): number[][] {
      const out: number[][] = [];
      cells.forEach((cell, i) => {
        const def = VFX_SETS[i];
        if (def === undefined) {
          // The empty cell: nothing plays.
          pool.releaseAll();
          effects.update(pool, false, wisps, NO_PLAYER);
          renderer.render(scene, camera);
        } else {
          simulate([i], sampleTime(def));
        }
        // Copy the cell at full size and box-average it: a scaled drawImage skips pixels, and
        // a thin streak would vanish between the samples it keeps.
        probe.width = cell.rect.w;
        probe.height = cell.rect.h;
        ctx.drawImage(
          renderer.domElement,
          cell.rect.x,
          cell.rect.y,
          cell.rect.w,
          cell.rect.h,
          0,
          0,
          cell.rect.w,
          cell.rect.h,
        );
        const data = ctx.getImageData(0, 0, cell.rect.w, cell.rect.h).data;
        const sum = new Float64Array(SAMPLE_PX * SAMPLE_PX * 3);
        const count = new Float64Array(SAMPLE_PX * SAMPLE_PX);
        for (let y = 0; y < cell.rect.h; y += 1) {
          const sy = Math.min(SAMPLE_PX - 1, Math.floor((y * SAMPLE_PX) / cell.rect.h));
          for (let x = 0; x < cell.rect.w; x += 1) {
            const sx = Math.min(SAMPLE_PX - 1, Math.floor((x * SAMPLE_PX) / cell.rect.w));
            const o = (y * cell.rect.w + x) * 4;
            const s = sy * SAMPLE_PX + sx;
            sum[s * 3] = sum[s * 3]! + data[o]!;
            sum[s * 3 + 1] = sum[s * 3 + 1]! + data[o + 1]!;
            sum[s * 3 + 2] = sum[s * 3 + 2]! + data[o + 2]!;
            count[s] = count[s]! + 1;
          }
        }
        const rgb: number[] = [];
        for (let s = 0; s < SAMPLE_PX * SAMPLE_PX; s += 1) {
          for (let k = 0; k < 3; k += 1) rgb.push(sum[s * 3 + k]! / count[s]!);
        }
        out.push(rgb);
      });
      return out;
    },
    start(): void {
      const tick = (nowMs: number): void => {
        if (disposed) return;
        simulate(all, (nowMs / 1000) % LOOP_S);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    },
    dispose(): void {
      disposed = true;
      cancelAnimationFrame(frame);
      effects.dispose();
      floor.dispose();
      floorMaterial.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

/** The URL parameter that asks for the gallery (`?vfx=1`), like the other labs (`D-11`). */
export const VFX_GALLERY_PARAM = "vfx";

export function urlRequestsVfxGallery(search: URLSearchParams): boolean {
  return search.get(VFX_GALLERY_PARAM) === "1";
}

/** Mount the gallery over `root` when the build is a dev build and the URL asks for it. */
export function mountVfxGallery(
  root: HTMLElement,
  isDev: boolean | undefined,
  search: URLSearchParams,
): VfxGallery | null {
  if (isDev !== true || !urlRequestsVfxGallery(search)) return null;
  const host = root.ownerDocument.createElement("div");
  host.style.cssText = "position:fixed;left:0;top:0;z-index:5;";
  root.appendChild(host);
  const gallery = createVfxGallery(host);
  gallery.start();
  return gallery;
}
