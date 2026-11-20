import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@AtlasBleed` — the sprite atlas drawn heavily minified, once as a flat texture (the layout
 * before `DECISIONS.md` D-554) and once as the array texture the renderer uses now. Each of the
 * sixteen cells is a 10-px tile of the same cell, side by side; the flat layout lets the
 * neighbouring cell's edge into a tile at that size, the array does not. The tiles are enlarged
 * 12 times (nearest) for the pictures in `artifacts/world-pass/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/world-pass");

async function blankPage(page: Page): Promise<void> {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.route("**/", (route) => {
    void route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>atlas</title><body style='margin:0;background:#000'>",
    });
  });
  await page.goto("/");
}

test("@AtlasBleed a minified sprite tile reads only its own cell", async ({ page }) => {
  test.setTimeout(120_000);
  const diagnostics = collectErrors(page);
  await blankPage(page);
  const result = await page.evaluate(async () => {
    const threeUrl = "/node_modules/.vite/deps/three.js";
    const three = (await import(/* @vite-ignore */ threeUrl)) as typeof import("three");
    const atlasUrl = "/src/render/effects/atlas.ts";
    const atlasMod = (await import(
      /* @vite-ignore */ atlasUrl
    )) as typeof import("../../src/render/effects/atlas");
    const pngUrl = "/src/render/effects/assets/kenney/atlas.png";
    const TILE = 10;
    const cols = 4;
    const canvas = document.createElement("canvas");
    canvas.width = cols * TILE * 2 + TILE;
    canvas.height = cols * TILE;
    const renderer = new three.WebGLRenderer({
      canvas,
      preserveDrawingBuffer: true,
      antialias: false,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(canvas.width, canvas.height, false);
    renderer.setClearColor(0x000000, 1);
    const flat = await new three.TextureLoader().loadAsync(pngUrl);
    flat.colorSpace = three.NoColorSpace;
    flat.minFilter = three.LinearMipmapLinearFilter;
    flat.generateMipmaps = true;
    const array = atlasMod.loadSpriteAtlas(pngUrl);
    await new Promise((r) => setTimeout(r, 800));
    const common = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
    const flatMat = new three.ShaderMaterial({
      uniforms: { uAtlas: { value: flat }, uCell: { value: 0 } },
      vertexShader: common,
      fragmentShader: `varying vec2 vUv; uniform sampler2D uAtlas; uniform float uCell;
        void main(){ vec2 o = vec2(mod(uCell, 4.0), 3.0 - floor(uCell / 4.0));
          gl_FragColor = vec4(vec3(texture2D(uAtlas, (o + vUv) * 0.25).r), 1.0); }`,
    });
    const arrayMat = new three.ShaderMaterial({
      uniforms: { uAtlas: { value: array }, uCell: { value: 0 } },
      vertexShader: common,
      fragmentShader: `varying vec2 vUv; uniform sampler2DArray uAtlas; uniform float uCell;
        void main(){ gl_FragColor = vec4(vec3(texture(uAtlas, vec3(vUv, uCell)).r), 1.0); }`,
    });
    const quad = new three.Mesh(new three.PlaneGeometry(2, 2), flatMat);
    const scene = new three.Scene();
    scene.add(quad);
    const cam = new three.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    renderer.autoClear = false;
    renderer.clear();
    const draw = (mat: import("three").ShaderMaterial, x0: number): void => {
      quad.material = mat;
      for (let cell = 0; cell < 16; cell += 1) {
        const tx = x0 + (cell % cols) * TILE;
        const ty = (cols - 1 - Math.floor(cell / cols)) * TILE;
        renderer.setViewport(tx, ty, TILE, TILE);
        renderer.setScissor(tx, ty, TILE, TILE);
        renderer.setScissorTest(true);
        mat.uniforms.uCell!.value = cell;
        renderer.render(scene, cam);
      }
    };
    draw(flatMat, 0);
    draw(arrayMat, cols * TILE + TILE);
    const gl = renderer.getContext();
    const px = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    // Mean coverage of each tile's outermost ring, for the flat and the array half.
    const ring = (x0: number): number[] => {
      const out: number[] = [];
      for (let cell = 0; cell < 16; cell += 1) {
        const tx = x0 + (cell % cols) * TILE;
        const ty = (cols - 1 - Math.floor(cell / cols)) * TILE;
        let sum = 0;
        let n = 0;
        for (let y = 0; y < TILE; y += 1) {
          for (let x = 0; x < TILE; x += 1) {
            if (x > 0 && y > 0 && x < TILE - 1 && y < TILE - 1) continue;
            sum += px[((ty + y) * canvas.width + tx + x) * 4]!;
            n += 1;
          }
        }
        out.push(sum / n);
      }
      return out;
    };
    const big = document.createElement("canvas");
    const Z = 12;
    big.width = canvas.width * Z;
    big.height = canvas.height * Z;
    const ctx = big.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(canvas, 0, 0, big.width, big.height);
    const png = big.toDataURL("image/png");
    return { flat: ring(0), array: ring(cols * TILE + TILE), png };
  });
  mkdirSync(ARTIFACTS, { recursive: true });
  writeFileSync(
    resolve(ARTIFACTS, "atlas-minified-flat-left-array-right.png"),
    Buffer.from(result.png.slice(result.png.indexOf(",") + 1), "base64"),
  );
  writeFileSync(
    resolve(ARTIFACTS, "atlas-minified-ring.json"),
    JSON.stringify({ flatRingMean: result.flat, arrayRingMean: result.array }, null, 2),
  );
  // Cells 3, 6, 14 and 15 (star, flame, sparkle, flare) have a black border of their own, so any
  // light on their tile's outer ring came from a neighbour.
  const blackBorder = [3, 6, 14, 15];
  for (const cell of blackBorder) {
    expect(result.array[cell], `array tile ${cell} ring`).toBe(0);
  }
  expect(
    blackBorder.filter((cell) => result.flat[cell]! > 0).length,
    "the flat layout lets a neighbour into at least three of those tiles",
  ).toBeGreaterThanOrEqual(3);
  assertNoErrors(diagnostics);
});

test("@AtlasBleed a minified flipbook frame reads only its own cell", async ({ page }) => {
  test.setTimeout(120_000);
  const diagnostics = collectErrors(page);
  await blankPage(page);
  const result = await page.evaluate(async () => {
    const threeUrl = "/node_modules/.vite/deps/three.js";
    const three = (await import(/* @vite-ignore */ threeUrl)) as typeof import("three");
    const atlasUrl = "/src/render/effects/atlas.ts";
    const atlasMod = (await import(
      /* @vite-ignore */ atlasUrl
    )) as typeof import("../../src/render/effects/atlas");
    const pngUrl = "/src/render/effects/assets/flipbook/flipbook.png";
    const TILE = 6;
    const cols = 8;
    const PAD = 2;
    const CELL = 256;
    const canvas = document.createElement("canvas");
    canvas.width = cols * TILE * 2 + TILE;
    canvas.height = cols * TILE;
    const renderer = new three.WebGLRenderer({
      canvas,
      preserveDrawingBuffer: true,
      antialias: false,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(canvas.width, canvas.height, false);
    renderer.setClearColor(0x000000, 1);
    const flat = await new three.TextureLoader().loadAsync(pngUrl);
    flat.colorSpace = three.NoColorSpace;
    flat.minFilter = three.LinearMipmapLinearFilter;
    flat.generateMipmaps = true;
    const array = atlasMod.loadSpriteAtlas(pngUrl, atlasMod.FLIPBOOK_LAYOUT);
    await new Promise((r) => setTimeout(r, 1500));
    const common = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
    const inner = `vec2 inner = (vec2(${PAD}.0) + vUv * (${CELL}.0 - 2.0 * ${PAD}.0)) / ${CELL}.0;`;
    const flatMat = new three.ShaderMaterial({
      uniforms: { uAtlas: { value: flat }, uCell: { value: 0 } },
      vertexShader: common,
      fragmentShader: `varying vec2 vUv; uniform sampler2D uAtlas; uniform float uCell;
        void main(){ ${inner} vec2 o = vec2(mod(uCell, 8.0), 7.0 - floor(uCell / 8.0));
          gl_FragColor = vec4(vec3(texture2D(uAtlas, (o + inner) * 0.125).r), 1.0); }`,
    });
    const arrayMat = new three.ShaderMaterial({
      uniforms: { uAtlas: { value: array }, uCell: { value: 0 } },
      vertexShader: common,
      fragmentShader: `varying vec2 vUv; uniform sampler2DArray uAtlas; uniform float uCell;
        void main(){ ${inner} gl_FragColor = vec4(vec3(texture(uAtlas, vec3(inner, uCell)).r), 1.0); }`,
    });
    const quad = new three.Mesh(new three.PlaneGeometry(2, 2), flatMat);
    const scene = new three.Scene();
    scene.add(quad);
    const cam = new three.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    renderer.autoClear = false;
    renderer.clear();
    const draw = (mat: import("three").ShaderMaterial, x0: number): void => {
      quad.material = mat;
      for (let cell = 0; cell < 64; cell += 1) {
        const tx = x0 + (cell % cols) * TILE;
        const ty = (cols - 1 - Math.floor(cell / cols)) * TILE;
        renderer.setViewport(tx, ty, TILE, TILE);
        renderer.setScissor(tx, ty, TILE, TILE);
        renderer.setScissorTest(true);
        mat.uniforms.uCell!.value = cell;
        renderer.render(scene, cam);
      }
    };
    draw(flatMat, 0);
    draw(arrayMat, cols * TILE + TILE);
    const gl = renderer.getContext();
    const px = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const ring = (x0: number): number[] => {
      const out: number[] = [];
      for (let cell = 0; cell < 64; cell += 1) {
        const tx = x0 + (cell % cols) * TILE;
        const ty = (cols - 1 - Math.floor(cell / cols)) * TILE;
        let sum = 0;
        let n = 0;
        for (let y = 0; y < TILE; y += 1) {
          for (let x = 0; x < TILE; x += 1) {
            if (x > 0 && y > 0 && x < TILE - 1 && y < TILE - 1) continue;
            sum += px[((ty + y) * canvas.width + tx + x) * 4]!;
            n += 1;
          }
        }
        out.push(sum / n);
      }
      return out;
    };
    const big = document.createElement("canvas");
    const Z = 12;
    big.width = canvas.width * Z;
    big.height = canvas.height * Z;
    const ctx = big.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(canvas, 0, 0, big.width, big.height);
    return { flat: ring(0), array: ring(cols * TILE + TILE), png: big.toDataURL("image/png") };
  });
  mkdirSync(ARTIFACTS, { recursive: true });
  writeFileSync(
    resolve(ARTIFACTS, "flipbook-minified-flat-left-array-right.png"),
    Buffer.from(result.png.slice(result.png.indexOf(",") + 1), "base64"),
  );
  writeFileSync(
    resolve(ARTIFACTS, "flipbook-minified-ring.json"),
    JSON.stringify({ flatRingMean: result.flat, arrayRingMean: result.array }, null, 2),
  );
  const sum = (a: number[]): number => a.reduce((n, v) => n + v, 0);
  // The frames are drawn black to their borders, so the old layout shows no visible bleed at this
  // size either; the array must draw the same pictures (orientation, gutter crop and layer order
  // right) and must never be the brighter of the two by more than rounding.
  const worst = Math.max(...result.array.map((v, i) => v - result.flat[i]!));
  expect(worst, "no array tile is lit beyond the flat one").toBeLessThan(1);
  expect(Math.abs(sum(result.array) - sum(result.flat)) / 64, "same pictures").toBeLessThan(1);
  assertNoErrors(diagnostics);
});
