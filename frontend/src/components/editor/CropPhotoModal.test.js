import { describe, expect, it } from "vitest";
import { dragRegion } from "@/components/editor/CropPhotoModal";

const start = { x0: 0.2, y0: 0.2, x1: 0.8, y1: 0.8 };

describe("dragRegion", () => {
  it("a corner moves its two sides", () => {
    const r = dragRegion(start, "se", 0.1, -0.1);
    const want = { x0: 0.2, y0: 0.2, x1: 0.9, y1: 0.7 };
    for (const k of Object.keys(want)) expect(r[k]).toBeCloseTo(want[k]);
  });
  it("stays inside the photo and never closes up", () => {
    const r = dragRegion(start, "nw", -1, 2);
    expect(r.x0).toBe(0);
    expect(r.y1 - r.y0).toBeCloseTo(0.05);
  });
  it("moving keeps its size, inside the photo", () => {
    const r = dragRegion(start, "move", 0.5, -0.5);
    const want = { x0: 0.4, y0: 0, x1: 1, y1: 0.6 };
    for (const k of Object.keys(want)) expect(r[k]).toBeCloseTo(want[k]);
  });
});
