import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@AtlasBleed` — the sprite atlas drawn heavily minified, once as a flat texture (the layout a plain
 * atlas image has) and once as the array texture the renderer uses (`DECISIONS.md` D-554). Each of the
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
    const SIDE = cols * CELL;
    const REGION = cols * TILE + TILE;
    const canvas = document.createElement("canvas");
    canvas.width = 4 * REGION - TILE;
    canvas.height = cols * TILE;
    const renderer = new three.WebGLRenderer({
      canvas,
      preserveDrawingBuffer: true,
      antialias: false,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(canvas.width, canvas.height, false);
    renderer.setClearColor(0x000000, 1);
    const image = await new three.ImageLoader().loadAsync(pngUrl);
    const flatTexture = (source: HTMLImageElement | HTMLCanvasElement): import("three").Texture => {
      const texture = new three.Texture(source);
      texture.colorSpace = three.NoColorSpace;
      texture.minFilter = three.LinearMipmapLinearFilter;
      texture.generateMipmaps = true;
      texture.needsUpdate = true;
      return texture;
    };
    const flat = flatTexture(image);
    const array = atlasMod.loadSpriteAtlas(pngUrl, atlasMod.FLIPBOOK_LAYOUT);
    await new Promise((r) => setTimeout(r, 1500));
    // The probes: the frames fall into four classes by (column mod 2, row mod 2) of the 8 × 8
    // grid, and each probe is the same atlas with every frame outside one class painted white,
    // so all eight neighbours of a frame of that class, edge and diagonal, are white. In the flat
    // layout the edge neighbours alone would do: the mip texels at the levels this size reads
    // never straddle two cells, and a bilinear footprint that reaches the diagonal cell weighs
    // both edge cells too. In the array the neighbours are layers ±1, ±7, ±8 and ±9, and a
    // read of a wrong layer shows only if that layer is white.
    const classOf = (cell: number): number =>
      ((cell % cols) % 2) + 2 * (Math.floor(cell / cols) % 2);
    const layerBytes = CELL * CELL;
    const arrayData = array.image.data as Uint8Array;
    const arrayProbe = (keep: number): import("three").DataArrayTexture => {
      const texture = atlasMod.createSpriteAtlas(atlasMod.FLIPBOOK_LAYOUT);
      const data = texture.image.data as Uint8Array;
      data.set(arrayData);
      for (let cell = 0; cell < 64; cell += 1) {
        if (classOf(cell) !== keep) data.fill(255, cell * layerBytes, (cell + 1) * layerBytes);
      }
      return texture;
    };
    const flatProbe = (keep: number): import("three").Texture => {
      const c = document.createElement("canvas");
      c.width = SIDE;
      c.height = SIDE;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      ctx.fillStyle = "#fff";
      for (let cell = 0; cell < 64; cell += 1) {
        if (classOf(cell) !== keep)
          ctx.fillRect((cell % cols) * CELL, Math.floor(cell / cols) * CELL, CELL, CELL);
      }
      return flatTexture(c);
    };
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
    const draw = (
      mat: import("three").ShaderMaterial,
      texture: import("three").Texture,
      x0: number,
      only: number,
    ): void => {
      quad.material = mat;
      mat.uniforms.uAtlas!.value = texture;
      for (let cell = 0; cell < 64; cell += 1) {
        if (only >= 0 && classOf(cell) !== only) continue;
        const tx = x0 + (cell % cols) * TILE;
        const ty = (cols - 1 - Math.floor(cell / cols)) * TILE;
        renderer.setViewport(tx, ty, TILE, TILE);
        renderer.setScissor(tx, ty, TILE, TILE);
        renderer.setScissorTest(true);
        mat.uniforms.uCell!.value = cell;
        renderer.render(scene, cam);
      }
    };
    const gl = renderer.getContext();
    const px = new Uint8Array(canvas.width * canvas.height * 4);
    const readBack = (): void => {
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    };
    const tiles = (x0: number, ringOnly: boolean): number[][] => {
      const out: number[][] = [];
      for (let cell = 0; cell < 64; cell += 1) {
        const tx = x0 + (cell % cols) * TILE;
        const ty = (cols - 1 - Math.floor(cell / cols)) * TILE;
        const values: number[] = [];
        for (let y = 0; y < TILE; y += 1) {
          for (let x = 0; x < TILE; x += 1) {
            if (ringOnly && x > 0 && y > 0 && x < TILE - 1 && y < TILE - 1) continue;
            values.push(px[((ty + y) * canvas.width + tx + x) * 4]!);
          }
        }
        out.push(values);
      }
      return out;
    };
    // Dithering may depend on the window position (OpenGL ES 3.0.6 §4.1.9); it is off for these
    // draws, and each probe tile is still compared with its base tile drawn at the same place.
    gl.disable(gl.DITHER);
    draw(flatMat, flat, 0, -1);
    draw(arrayMat, array, REGION, -1);
    const arrayTiles: number[][] = [];
    const arrayProbeTiles: number[][] = [];
    for (const keep of [0, 1, 2, 3]) {
      const probeArray = arrayProbe(keep);
      const probeFlat = flatProbe(keep);
      draw(arrayMat, array, 2 * REGION, keep);
      readBack();
      const base = tiles(2 * REGION, false);
      draw(arrayMat, probeArray, 2 * REGION, keep);
      draw(flatMat, probeFlat, 3 * REGION, keep);
      readBack();
      const probe = tiles(2 * REGION, false);
      for (let cell = 0; cell < 64; cell += 1) {
        if (classOf(cell) !== keep) continue;
        arrayTiles[cell] = base[cell]!;
        arrayProbeTiles[cell] = probe[cell]!;
      }
      probeArray.dispose();
      probeFlat.dispose();
    }
    readBack();
    gl.enable(gl.DITHER);
    const mean = (values: number[]): number => values.reduce((n, v) => n + v, 0) / values.length;
    const big = document.createElement("canvas");
    const Z = 12;
    big.width = canvas.width * Z;
    big.height = canvas.height * Z;
    const ctx = big.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(canvas, 0, 0, big.width, big.height);
    return {
      renderer: gl.getParameter(
        gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER,
      ) as string,
      flat: tiles(0, true).map(mean),
      array: tiles(REGION, true).map(mean),
      flatProbe: tiles(3 * REGION, true).map(mean),
      arrayTiles,
      arrayProbeTiles,
      png: big.toDataURL("image/png"),
    };
  });
  mkdirSync(ARTIFACTS, { recursive: true });
  writeFileSync(
    resolve(ARTIFACTS, "flipbook-minified-flat-left-array-right.png"),
    Buffer.from(result.png.slice(result.png.indexOf(",") + 1), "base64"),
  );
  writeFileSync(
    resolve(ARTIFACTS, "flipbook-minified-ring.json"),
    JSON.stringify(
      {
        renderer: result.renderer,
        flatRingMean: result.flat,
        arrayRingMean: result.array,
        flatProbeRingMean: result.flatProbe,
      },
      null,
      2,
    ),
  );
  const sum = (a: number[]): number => a.reduce((n, v) => n + v, 0);
  // A frame reads only its own layer (R-32.1, D-554): with all its neighbours white, each tile of
  // the array draws exactly the pixels it drew before. The frames are black to their borders, so
  // the flat layout shows no visible bleed at this size either, and each array tile must draw the
  // picture of the flat tile in its place (orientation, gutter crop and layer order right). Flat
  // and array are not compared pixel for pixel: their mip chains are built from different base
  // images, and the reduction filter is the implementation's choice (OpenGL ES 3.0.6 §3.8.10.5).
  // The per-tile bound of 4 (on 0-255 ring means) sits above that legitimate gap, measured at
  // most 1.05 on a GPU and 0.75 on SwiftShader, and well below the 21 that the frame two layers
  // on, drawn in each tile's place, gives on its worst tile. The mean gap below 1 adds what the
  // per-tile bound lets through: the same small offset on every tile.
  expect(
    result.arrayProbeTiles,
    "no array tile changes when its eight neighbours turn white",
  ).toEqual(result.arrayTiles);
  const lit = result.flatProbe.filter((v, i) => v - result.flat[i]! >= 1).length;
  expect(lit, "the probe lets white into every tile of the flat layout").toBe(64);
  const gaps = result.array.map((v, i) => Math.abs(v - result.flat[i]!));
  expect(Math.max(...gaps), "each array tile draws the flat tile's picture").toBeLessThan(4);
  expect(Math.abs(sum(result.array) - sum(result.flat)) / 64, "same pictures").toBeLessThan(1);
  assertNoErrors(diagnostics);
});

/**
 * What this guards, and what it does not: the status sprite draws (lit pixels) and its atlas is a
 * `DataArrayTexture`. The lit-pixel count cannot tell the array from a flat atlas, and a border
 * texel of a minified status sprite cannot either: the shipped status cells are black to their
 * edges, so a flat atlas bleeds nothing visible there. Only the `isDataArrayTexture` assertion
 * guards the layout; the bleed itself is measured on the ring cells above and on the layers in
 * `tests/render/vfx/atlas.test.ts` (`DECISIONS.md` D-554).
 */
test("@AtlasBleed a status sprite draws through the array texture", async ({ page }) => {
  test.setTimeout(120_000);
  const diagnostics = collectErrors(page);
  await blankPage(page);
  const result = await page.evaluate(async () => {
    const threeUrl = "/node_modules/.vite/deps/three.js";
    const three = (await import(/* @vite-ignore */ threeUrl)) as typeof import("three");
    const fxUrl = "/src/render/effects/status-fx.ts";
    const fxMod = (await import(
      /* @vite-ignore */ fxUrl
    )) as typeof import("../../src/render/effects/status-fx");
    const ecsUrl = "/src/core/ecs/index.ts";
    const ecs = (await import(
      /* @vite-ignore */ ecsUrl
    )) as typeof import("../../src/core/ecs/index");
    const canvas = document.createElement("canvas");
    canvas.width = 200;
    canvas.height = 200;
    const renderer = new three.WebGLRenderer({
      canvas,
      preserveDrawingBuffer: true,
      antialias: false,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(200, 200, false);
    renderer.setClearColor(0x000000, 1);
    const fx = fxMod.createStatusFx(
      {
        setStatusTint: () => undefined,
        clearStatusTint: () => undefined,
        setPoseHold: () => undefined,
      },
      () => 1.2,
    );
    const scene = new three.Scene();
    scene.add(fx.root);
    const cam = new three.PerspectiveCamera(40, 1, 0.1, 50);
    cam.position.set(0, 1.5, 7);
    cam.lookAt(0, 1.4, 3);
    cam.updateMatrixWorld();
    const handle = ecs.allocHandle(1, 0);
    const frame = {
      entities: new Float32Array([1, 0, 0, 3, 0, 1, 0]),
      entityHandles: new Float64Array([handle]),
      player: { handle: ecs.allocHandle(9999, 0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
    } as unknown as Parameters<typeof fx.update>[0];
    fx.applied(handle, "Burn");
    const lit = (): number => {
      fx.update(frame, 0.2);
      renderer.render(scene, cam);
      const gl = renderer.getContext();
      const px = new Uint8Array(200 * 200 * 4);
      gl.readPixels(0, 0, 200, 200, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let n = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i]! + px[i + 1]! + px[i + 2]! > 30) n += 1;
      return n;
    };
    const mesh = fx.root.children[0] as import("three").InstancedMesh;
    const atlas = (mesh.material as import("three").ShaderMaterial).uniforms.uAtlas!.value as {
      isDataArrayTexture?: boolean;
    };
    // Until the atlas has loaded the layers are blank, so nothing draws; after it, the sprite does.
    const before = lit();
    await new Promise((r) => setTimeout(r, 1500));
    const after = lit();
    return { isArray: atlas.isDataArrayTexture === true, live: fx.live, before, after };
  });
  expect(result.isArray, "the status atlas is an array texture").toBe(true);
  expect(result.live, "one sprite laid out").toBeGreaterThan(0);
  expect(result.before, "blank until the atlas has loaded").toBe(0);
  expect(result.after, "lit pixels of the drawn status sprite").toBeGreaterThan(40);
  assertNoErrors(diagnostics);
});
