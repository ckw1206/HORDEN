/**
 * The P3 render-counter capture's target-hardware judge (`tests/browser/p3-perf-capture.ts`),
 * checked both ways (`14` §15.4): rows A1 to A4 of `13` §12 must pass a window that meets them
 * and fail a window that misses any one of them, and the frame-time summary they are judged on
 * must compute what it claims.
 */
import { describe, expect, it } from "vitest";
import {
  evaluateTargetRows,
  isSoftwareGl,
  loadMeasuredWindowSeconds,
  loadTargetThresholds,
  summariseFrameTimes,
  type FrameTimeSummary,
} from "../../browser/p3-perf-capture";

const thresholds = loadTargetThresholds();

/** A summary exactly on every A1 to A4 threshold, which passes all four (`>=` / `<=`). */
const onThreshold: FrameTimeSummary = {
  frames: 100,
  windowSeconds: 1,
  meanFps: thresholds.meanFpsMin,
  meanMs: 1000 / thresholds.meanFpsMin,
  p95Ms: thresholds.p95MsMax,
  p99Ms: thresholds.p99MsMax,
  maxMs: thresholds.p99MsMax,
  droppedPercent: thresholds.droppedPercentMax,
  overMs: thresholds.droppedMs,
};

const verdicts = (summary: FrameTimeSummary): Record<string, boolean> =>
  Object.fromEntries(evaluateTargetRows(summary, thresholds).map((row) => [row.id, row.pass]));

describe("13 §12 A1–A4 thresholds and 13 §10 window, parsed from 13-performance.md", () => {
  it("reads finite, positive A1–A4 values with p99 at least p95", () => {
    for (const value of Object.values(thresholds)) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThan(0);
    }
    expect(thresholds.p99MsMax).toBeGreaterThanOrEqual(thresholds.p95MsMax);
    expect(thresholds.droppedPercentMax).toBeLessThan(100);
  });

  it("reads a finite, positive measured window", () => {
    const seconds = loadMeasuredWindowSeconds();
    expect(Number.isFinite(seconds)).toBe(true);
    expect(seconds).toBeGreaterThan(0);
  });
});

describe("summariseFrameTimes (13 §12 A1–A4 inputs)", () => {
  it("is null with no frame time, the first frame's zero included", () => {
    expect(summariseFrameTimes([], 33)).toBeNull();
    expect(summariseFrameTimes([0], 33)).toBeNull();
  });

  it("ignores zero-ms frames and computes mean, nearest-rank p95/p99 and the dropped share", () => {
    // 1..100 ms in a scrambled order, with zeros mixed in that must not count.
    const frames: number[] = [0];
    for (let i = 0; i < 100; i++) frames.push(((i * 37) % 100) + 1, ...(i % 10 === 0 ? [0] : []));
    const summary = summariseFrameTimes(frames, 90)!;
    expect(summary.frames).toBe(100);
    expect(summary.meanMs).toBeCloseTo(50.5, 10);
    expect(summary.meanFps).toBeCloseTo(1000 / 50.5, 10);
    expect(summary.windowSeconds).toBeCloseTo(5.05, 10);
    expect(summary.p95Ms).toBe(95);
    expect(summary.p99Ms).toBe(99);
    expect(summary.maxMs).toBe(100);
    // 91..100 are over 90 ms; 90 itself is not.
    expect(summary.droppedPercent).toBe(10);
    expect(summary.overMs).toBe(90);
  });

  it("takes the nearest rank, ceil(p/100 * n), where it differs from the floor rank", () => {
    // n = 10: ceil(9.5) = ceil(9.9) = 10, while a floor rank would give 9 for both.
    const summary = summariseFrameTimes([3, 10, 1, 7, 5, 2, 9, 4, 8, 6], 90)!;
    expect(summary.p95Ms).toBe(10);
    expect(summary.p99Ms).toBe(10);
  });
});

describe("isSoftwareGl (no A1–A4 verdict on a software renderer)", () => {
  it("counts SwiftShader and Windows' WARP as software, a real GPU as not", () => {
    expect(
      isSoftwareGl(
        "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)",
      ),
    ).toBe(true);
    expect(
      isSoftwareGl(
        "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)",
      ),
    ).toBe(true);
    expect(
      isSoftwareGl("ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11)"),
    ).toBe(false);
  });
});

describe("evaluateTargetRows (13 §12 A1–A4)", () => {
  it("returns exactly A1, A2, A3, A4 and passes a summary on every threshold", () => {
    const rows = evaluateTargetRows(onThreshold, thresholds);
    expect(rows.map((row) => row.id)).toEqual(["A1", "A2", "A3", "A4"]);
    expect(verdicts(onThreshold)).toEqual({ A1: true, A2: true, A3: true, A4: true });
  });

  it("passes a steady window built from frame times well inside A1–A4", () => {
    const ms = Math.min(thresholds.p95MsMax, 1000 / thresholds.meanFpsMin) / 2;
    const summary = summariseFrameTimes(new Array<number>(200).fill(ms), thresholds.droppedMs)!;
    expect(verdicts(summary)).toEqual({ A1: true, A2: true, A3: true, A4: true });
  });

  it("A1 mean frame rate: fails below the minimum, alone", () => {
    expect(verdicts({ ...onThreshold, meanFps: thresholds.meanFpsMin - 0.01 })).toEqual({
      A1: false,
      A2: true,
      A3: true,
      A4: true,
    });
  });

  it("A2 frame-time p95: fails above the maximum, alone", () => {
    expect(verdicts({ ...onThreshold, p95Ms: thresholds.p95MsMax + 0.01 })).toEqual({
      A1: true,
      A2: false,
      A3: true,
      A4: true,
    });
  });

  it("A3 frame-time p99: fails above the maximum, alone", () => {
    expect(verdicts({ ...onThreshold, p99Ms: thresholds.p99MsMax + 0.01 })).toEqual({
      A1: true,
      A2: true,
      A3: false,
      A4: true,
    });
  });

  it("A4 dropped-frame share: fails above the maximum, alone", () => {
    expect(
      verdicts({ ...onThreshold, droppedPercent: thresholds.droppedPercentMax + 0.01 }),
    ).toEqual({ A1: true, A2: true, A3: true, A4: false });
  });

  it("A4 counts frames over A4's own dropped-frame line", () => {
    const over = thresholds.droppedMs + 1;
    // Half the frames dropped: far over any A4 share below 50 %.
    const summary = summariseFrameTimes([1, over, 1, over], thresholds.droppedMs)!;
    expect(summary.droppedPercent).toBe(50);
    expect(verdicts(summary).A4).toBe(false);
  });
});
