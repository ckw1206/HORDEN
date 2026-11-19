/**
 * The damage-number atlas (`R-29.8`): 128 px cells in the HUD's Silkscreen Bold, outlines scaled
 * from their 64 px authoring size, drawn at mount and once more when the font has loaded.
 */
import { describe, expect, it } from "vitest";
import { ATLAS_COLS, GLYPHS, createNumberMesh } from "@/render/feedback";
import { fake2dContext, type Fake2dContext } from "./fake-2d-context";

interface Canvas {
  width: number;
  height: number;
  getContext(): Fake2dContext;
}

function mount(fonts: { load(face: string): Promise<unknown> } | undefined): {
  canvas: Canvas;
  ctx: Fake2dContext;
  loads: string[];
  dispose(): void;
} {
  const ctx = fake2dContext();
  const canvas: Canvas = { width: 0, height: 0, getContext: () => ctx };
  const loads: string[] = [];
  const doc = {
    createElement: () => canvas,
    fonts:
      fonts === undefined
        ? undefined
        : {
            load: (face: string) => {
              loads.push(face);
              return fonts.load(face);
            },
          },
  } as unknown as Document;
  const mesh = createNumberMesh(doc, 4);
  return { canvas, ctx, loads, dispose: () => mesh.dispose() };
}

describe("the damage-number atlas — R-29.8", () => {
  it("R-29.8: is 128 px cells in Silkscreen Bold, with the outline scaled by the cell size", () => {
    const { canvas, ctx, dispose } = mount(undefined);
    expect(canvas.width).toBe(ATLAS_COLS * 128);
    expect(canvas.height).toBe(2 * 128);
    expect(ctx.font).toMatch(/^700 \d+px "Silkscreen"/);
    // The last outline set is the thicker (crit) row; its width is the authored px × 2 × scale.
    expect(ctx.lineWidth).toBe((3 + 2) * 2 * 2);
    expect(ctx.filled).toHaveLength(2 * GLYPHS.length);
    dispose();
  });

  it("R-29.8: asks for the face and draws the atlas once more when it has loaded", async () => {
    const { ctx, loads, dispose } = mount({ load: () => Promise.resolve([]) });
    expect(loads).toEqual(['700 128px "Silkscreen"']);
    expect(ctx.filled).toHaveLength(2 * GLYPHS.length);
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.filled).toHaveLength(4 * GLYPHS.length);
    dispose();
  });

  it("R-29.8: keeps the fallback atlas when the face fails to load, and never draws after dispose", async () => {
    const failing = mount({ load: () => Promise.reject(new Error("no font")) });
    await Promise.resolve();
    await Promise.resolve();
    expect(failing.ctx.filled).toHaveLength(2 * GLYPHS.length);
    failing.dispose();
    let release: () => void = () => undefined;
    const late = mount({ load: () => new Promise((done) => (release = () => done([]))) });
    late.dispose();
    release();
    await Promise.resolve();
    await Promise.resolve();
    expect(late.ctx.filled).toHaveLength(2 * GLYPHS.length);
  });
});
