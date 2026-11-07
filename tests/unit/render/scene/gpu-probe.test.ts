import { describe, expect, it } from "vitest";
import { isSoftwareRendered, isSoftwareRendererName } from "@/render/scene";

/** 13 §9 (degradation): multisampling is off only where the rasteriser is software. */
const INFO = { UNMASKED_RENDERER_WEBGL: 37446 };

interface FakeGl {
  lost: number;
  getExtension(name: string): unknown;
  getParameter(parameter: number): unknown;
}

function docWith(gl: unknown): Document {
  return { createElement: () => ({ getContext: () => gl }) } as unknown as Document;
}

function glNamed(renderer: unknown, withInfo = true): FakeGl {
  const gl: FakeGl = {
    lost: 0,
    getExtension(name: string): unknown {
      if (name === "WEBGL_debug_renderer_info") return withInfo ? INFO : null;
      if (name === "WEBGL_lose_context") {
        return {
          loseContext: (): void => {
            gl.lost += 1;
          },
        };
      }
      return null;
    },
    getParameter: (parameter: number): unknown =>
      parameter === INFO.UNMASKED_RENDERER_WEBGL ? renderer : null,
  };
  return gl;
}

describe("isSoftwareRendererName — 13 §9", () => {
  it("names the CPU rasterisers and not a GPU", () => {
    for (const name of [
      "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
      "llvmpipe (LLVM 15.0.6, 256 bits)",
      "Software Rasterizer",
    ]) {
      expect(isSoftwareRendererName(name), name).toBe(true);
    }
    for (const name of [
      "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)",
      "Apple M2",
      "Mali-G78",
      "",
    ]) {
      expect(isSoftwareRendererName(name), name).toBe(false);
    }
  });
});

describe("isSoftwareRendered — 13 §9", () => {
  it("is true for a software renderer string, and releases the probe context", () => {
    const gl = glNamed("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)");
    expect(isSoftwareRendered(docWith(gl))).toBe(true);
    expect(gl.lost).toBe(1);
  });

  it("is false for a GPU string", () => {
    const gl = glNamed("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060, D3D11)");
    expect(isSoftwareRendered(docWith(gl))).toBe(false);
    expect(gl.lost).toBe(1);
  });

  it("is false whenever the answer cannot be read, so multisampling stays on", () => {
    expect(isSoftwareRendered(docWith(null))).toBe(false);
    expect(isSoftwareRendered(docWith({}))).toBe(false);
    expect(isSoftwareRendered(docWith(glNamed("SwiftShader", false)))).toBe(false);
    expect(isSoftwareRendered(docWith(glNamed(42)))).toBe(false);
    const throwing = {
      createElement: () => {
        throw new Error("no canvas");
      },
    } as unknown as Document;
    expect(isSoftwareRendered(throwing)).toBe(false);
  });
});
