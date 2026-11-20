import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ENEMY_MODEL_FILES, MODEL_ENEMY_FILE_BYTES_MAX } from "@/render/models";
import { DEMON_DIMS } from "@/render/models/recipes/demons";
import { VISUALS } from "@/render/scene";
import { createEnemyActors } from "@/render/scene/enemy-actors";
import { MESH_KIND } from "@/core/contracts";

/**
 * R-27.17: the loader checks the file at load. It fetches the real committed files through the
 * real loader and bake, so the byte count, the UV sets, the frame and the collider width are all
 * read from what was fetched; a file that breaks one is refused and its lane keeps its recipe
 * (`09` §11.9).
 */

const DIR = "public/assets/models/enemies";
const BASE = "http://localhost/";

/** Serve each lane's own committed file; `grow` pads one file past the byte budget. */
function serve(grow?: string): void {
  // The loader reports progress with a browser event the test environment lacks.
  vi.stubGlobal("ProgressEvent", class extends Event {});
  vi.stubGlobal("fetch", async (request: Request | string) => {
    const url = typeof request === "string" ? request : request.url;
    const id = /enemies\/([a-z_]+)\.glb$/.exec(url)![1]!;
    const bytes = readFileSync(`${DIR}/${id}.glb`);
    const body = new Uint8Array(id === grow ? MODEL_ENEMY_FILE_BYTES_MAX + 10_000 : bytes.length);
    body.set(bytes);
    return new Response(body, { status: 200 });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function load(grow?: string): Promise<{ bound: number[]; warnings: string[] }> {
  serve(grow);
  const warnings: string[] = [];
  vi.spyOn(console, "warn").mockImplementation((...a: unknown[]) => {
    warnings.push(a.map((v) => (v instanceof Error ? v.message : String(v))).join(" "));
  });
  const bound: number[] = [];
  const actors = createEnemyActors(BASE, VISUALS.length, (lane) => {
    bound.push(lane);
  });
  const lanes = Object.keys(ENEMY_MODEL_FILES).length;
  await vi.waitFor(
    () => {
      expect(bound.length + warnings.length).toBe(lanes);
      for (const key of Object.keys(ENEMY_MODEL_FILES)) {
        expect(actors.awaiting(Number(key))).toBe(false);
      }
    },
    { timeout: 20_000 },
  );
  return { bound, warnings };
}

describe("the enemy loader checks the fetched file (R-27.17)", () => {
  it("binds every lane when each committed file is within its budgets, frame and collider", async () => {
    const { bound, warnings } = await load();
    expect(warnings).toEqual([]);
    expect(bound.sort((a, b) => a - b)).toEqual(
      Object.keys(ENEMY_MODEL_FILES)
        .map(Number)
        .sort((a, b) => a - b),
    );
  }, 30_000);

  it("refuses a file over the byte budget, naming the file, the field and the rule, and binds the others", async () => {
    const { bound, warnings } = await load("basic_crawler");
    expect(bound).not.toContain(MESH_KIND.ENEMY_BASIC);
    expect(bound).toHaveLength(Object.keys(ENEMY_MODEL_FILES).length - 1);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("basic_crawler");
    expect(warnings[0]).toContain(": file:");
    expect(warnings[0]).toContain("R-27.17");
  }, 30_000);

  it("refuses a lane whose collider is wider than its model, naming the width, and binds the others", async () => {
    const dims = DEMON_DIMS as unknown as Record<string, { w: number }>;
    const real = dims.basic_crawler!.w;
    dims.basic_crawler!.w = 50;
    try {
      const { bound, warnings } = await load();
      expect(bound).not.toContain(MESH_KIND.ENEMY_BASIC);
      expect(bound).toHaveLength(Object.keys(ENEMY_MODEL_FILES).length - 1);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain("basic_crawler");
      expect(warnings[0]).toContain(": width:");
      expect(warnings[0]).toContain("R-27.17");
    } finally {
      dims.basic_crawler!.w = real;
    }
  }, 30_000);
});
