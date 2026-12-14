import { describe, expect, it } from "vitest";
import { createStarFallWatch, type StarFallFrame } from "@/render/world";

/** A frame at `tick` with the given telegraph rows (`[x, z, radius, start, end]`) and keys. */
function frame(tick: number, rows: number[][] = [], keys?: string[]): StarFallFrame {
  return {
    tick,
    telegraphs: new Float32Array(rows.flat()),
    telegraphCount: rows.length,
    telegraphKeys: keys ?? rows.map(() => "starfall"),
  };
}

describe("star fall watch — R-19.7", () => {
  it("reports a star once when its telegraph appears and once when it lands", () => {
    const watch = createStarFallWatch();
    const star = [4, -2, 3, 100, 136];
    watch.step(frame(100, [star]));
    expect(watch.fellCount).toBe(1);
    expect(watch.fell[0]).toMatchObject({ x: 4, z: -2, radiusM: 3, startTick: 100, endTick: 136 });
    watch.step(frame(100, [star]));
    watch.step(frame(120, [star]));
    expect(watch.fellCount).toBe(0);
    expect(watch.landedCount).toBe(0);
    watch.step(frame(136));
    expect(watch.landedCount).toBe(1);
    expect(watch.landed[0]).toMatchObject({ x: 4, z: -2, radiusM: 3 });
    watch.step(frame(137));
    expect(watch.landedCount).toBe(0);
  });

  it("a star gone before its impact was cancelled and lands nowhere; other telegraphs are ignored", () => {
    const watch = createStarFallWatch();
    watch.step(
      frame(
        10,
        [
          [0, 0, 3, 10, 46],
          [1, 1, 2, 5, 30],
        ],
        ["starfall", "slam_zone"],
      ),
    );
    expect(watch.fellCount).toBe(1);
    watch.step(frame(20));
    expect(watch.landedCount).toBe(0);
  });

  it("a tick going backwards (a new run) forgets every star", () => {
    const watch = createStarFallWatch();
    watch.step(frame(500, [[0, 0, 3, 500, 536]]));
    watch.step(frame(0));
    expect(watch.landedCount).toBe(0);
    watch.step(frame(1, [[0, 0, 3, 500, 536]]));
    expect(watch.fellCount).toBe(1);
  });
});
