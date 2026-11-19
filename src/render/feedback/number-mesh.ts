/**
 * `render/feedback/number-mesh` — draws a {@link DamageNumberPool}'s layout as one instanced,
 * camera-facing quad per glyph from one atlas texture, so every number is in one draw
 * (`09` §7.2, §15.1). L4, browser: needs a canvas for the atlas.
 *
 * The atlas has two rows of the `GLYPHS` cells: row 0 with the normal outline, row 1 with an
 * outline `DMG_NUM_CRIT_OUTLINE_PX` thicker (R-24.2). Glyphs are white on a dark outline; the
 * instance colour tints the white. Colours stay in sRGB end to end, so the drawn colour is the
 * R-24.7 token. Numbers draw over the world (no depth test) so a crowd never hides them.
 */

import {
  CanvasTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from "three";
import { GLYPH_FLOATS, type DamageNumberPool } from "./damage-numbers";
import {
  ATLAS_COLS,
  DMG_NUM_CRIT_OUTLINE_PX,
  DMG_NUM_OUTLINE_PX,
  GLYPHS,
  MAX_GLYPHS,
} from "./rules";

/** Atlas grid: `ATLAS_COLS` cells across, one row per outline weight. */
const COLS = ATLAS_COLS;
const ROWS = 2;
/** `R-29.8` `NUMBER_ATLAS_CELL_PX`: atlas cell size, pixels. */
export const NUMBER_ATLAS_CELL_PX = 128;
const CELL_PX = NUMBER_ATLAS_CELL_PX;
/** The cell size the R-24.2 outline widths are written for, pixels. */
const OUTLINE_BASE_CELL_PX = 64;
/** The HUD's face (`R-29.8`); `sans-serif` draws until it has loaded. */
const FONT_FAMILY = '"Silkscreen", sans-serif';

/** The mounted number mesh. */
export interface NumberMesh {
  readonly mesh: Mesh;
  /** Upload the pool's current layout. Allocation-free. */
  update(pool: DamageNumberPool, reducedMotion: boolean): void;
  dispose(): void;
}

/** Draw the glyph cells into `canvas` (sized once); called again when the face has loaded. */
function drawAtlas(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("render/feedback: no 2D context for the number atlas.");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = `700 ${Math.round(CELL_PX * 0.7)}px ${FONT_FAMILY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgb(26, 20, 32)";
  ctx.fillStyle = "white";
  for (let row = 0; row < ROWS; row += 1) {
    const outline = DMG_NUM_OUTLINE_PX + row * DMG_NUM_CRIT_OUTLINE_PX;
    ctx.lineWidth = outline * 2 * (CELL_PX / OUTLINE_BASE_CELL_PX);
    for (let c = 0; c < GLYPHS.length; c += 1) {
      const cx = c * CELL_PX + CELL_PX / 2;
      const cy = row * CELL_PX + CELL_PX / 2;
      ctx.strokeText(GLYPHS[c]!, cx, cy);
      ctx.fillText(GLYPHS[c]!, cx, cy);
    }
  }
}

const VERTEX = /* glsl */ `
attribute vec3 iCenter;
attribute vec3 iOffsetSize;
attribute float iCell;
attribute vec4 iColor;
varying vec2 vUv;
varying vec4 vColor;
void main() {
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float size = iOffsetSize.z;
  vec2 p = vec2(position.x * size, position.y * size) + iOffsetSize.xy;
  vec3 world = iCenter + right * p.x + up * p.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  float col = mod(iCell, ${COLS}.0);
  float row = floor(iCell / ${COLS}.0);
  vUv = vec2((col + uv.x) / ${COLS}.0, 1.0 - (row + 1.0 - uv.y) / ${ROWS}.0);
  vColor = iColor;
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec4 vColor;
void main() {
  vec4 t = texture2D(uAtlas, vUv);
  float a = t.a * vColor.a;
  if (a < 0.02) discard;
  gl_FragColor = vec4(t.rgb * vColor.rgb, a);
}
`;

/** Build the mesh for a pool of `capacity` numbers. */
export function createNumberMesh(doc: Document, capacity: number): NumberMesh {
  const instances = capacity * MAX_GLYPHS;
  const layout = new Float32Array(instances * GLYPH_FLOATS);
  const center = new Float32Array(instances * 3);
  const offsetSize = new Float32Array(instances * 3);
  const cell = new Float32Array(instances);
  const rgba = new Float32Array(instances * 4);

  const base = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute("position", base.getAttribute("position"));
  geometry.setAttribute("uv", base.getAttribute("uv"));
  const aCenter = new InstancedBufferAttribute(center, 3).setUsage(DynamicDrawUsage);
  const aOffset = new InstancedBufferAttribute(offsetSize, 3).setUsage(DynamicDrawUsage);
  const aCell = new InstancedBufferAttribute(cell, 1).setUsage(DynamicDrawUsage);
  const aColor = new InstancedBufferAttribute(rgba, 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute("iCenter", aCenter);
  geometry.setAttribute("iOffsetSize", aOffset);
  geometry.setAttribute("iCell", aCell);
  geometry.setAttribute("iColor", aColor);
  geometry.instanceCount = 0;

  const atlas = doc.createElement("canvas");
  atlas.width = COLS * CELL_PX;
  atlas.height = ROWS * CELL_PX;
  drawAtlas(atlas);
  const texture = new CanvasTexture(atlas);
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  const material = new ShaderMaterial({
    uniforms: { uAtlas: { value: texture } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  // R-29.8: the HUD's face may not be loaded yet; draw the atlas again once it is.
  let disposed = false;
  void doc.fonts
    ?.load(`700 ${CELL_PX}px "Silkscreen"`)
    .then(() => {
      if (disposed) return;
      drawAtlas(atlas);
      texture.needsUpdate = true;
    })
    .catch(() => {});
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.visible = false;

  return {
    mesh,
    update(pool, reducedMotion): void {
      const n = pool.layout(layout, reducedMotion);
      for (let i = 0; i < n; i += 1) {
        const o = i * GLYPH_FLOATS;
        center[i * 3] = layout[o]!;
        center[i * 3 + 1] = layout[o + 1]!;
        center[i * 3 + 2] = layout[o + 2]!;
        offsetSize[i * 3] = layout[o + 3]!;
        offsetSize[i * 3 + 1] = layout[o + 4]!;
        offsetSize[i * 3 + 2] = layout[o + 5]!;
        cell[i] = layout[o + 6]!;
        rgba[i * 4] = layout[o + 7]!;
        rgba[i * 4 + 1] = layout[o + 8]!;
        rgba[i * 4 + 2] = layout[o + 9]!;
        rgba[i * 4 + 3] = layout[o + 10]!;
      }
      geometry.instanceCount = n;
      mesh.visible = n > 0;
      if (n > 0) {
        aCenter.needsUpdate = true;
        aOffset.needsUpdate = true;
        aCell.needsUpdate = true;
        aColor.needsUpdate = true;
      }
    },
    dispose(): void {
      disposed = true;
      base.dispose();
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
