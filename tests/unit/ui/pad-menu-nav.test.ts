import { describe, expect, it } from "vitest";
import { nearestInDirection, type FocusBox } from "@/ui/shell/pad-menu-nav";

const box = (x: number, y: number, width = 100, height = 40): FocusBox => ({ x, y, width, height });

describe("pad menu focus (R-33.10, D-669): nearestInDirection", () => {
  const from = box(200, 200);

  it("picks the nearest control past the focused one in each direction", () => {
    const boxes = [box(200, 100), box(200, 300), box(50, 200), box(350, 200)];
    expect(nearestInDirection(from, boxes, "up")).toBe(0);
    expect(nearestInDirection(from, boxes, "down")).toBe(1);
    expect(nearestInDirection(from, boxes, "left")).toBe(2);
    expect(nearestInDirection(from, boxes, "right")).toBe(3);
  });

  it("prefers a control in line over a nearer one off to the side", () => {
    const boxes = [box(420, 250), box(200, 450)];
    expect(nearestInDirection(from, boxes, "down")).toBe(1);
  });

  it("returns -1 when nothing lies that way", () => {
    expect(nearestInDirection(from, [box(200, 300)], "up")).toBe(-1);
    expect(nearestInDirection(from, [], "left")).toBe(-1);
  });

  it("ignores a control at the same centre line along the move", () => {
    expect(nearestInDirection(from, [box(200, 200)], "down")).toBe(-1);
  });
});
