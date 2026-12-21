import { describe, expect, it } from "vitest";
import { parabolaAt, quadrantOf, scoreCellPlacement, trigAt } from "@/lib/lab/simulations";

describe("simülasyon matematiği", () => {
  it.each([
    [0, 1, 0, 0], [90, 0, 1, null], [180, -1, 0, 0], [270, 0, -1, null],
    [360, 1, 0, 0], [-90, 0, -1, null], [450, 0, 1, null],
  ] as const)("%i° eksen üzerindedir, bir bölgeye girmez", (deg, cos, sin, tan) => {
    expect(quadrantOf(deg)).toBeNull();
    expect(trigAt(deg)).toMatchObject({ quadrant: null, cos, sin, tan });
  });

  it("eksene komşu açıların iki tarafını ayırır", () => {
    for (const [deg, left, right] of [[0, 4, 1], [90, 1, 2], [180, 2, 3], [270, 3, 4], [360, 4, 1]] as const) {
      expect(quadrantOf(deg - 0.001)).toBe(left);
      expect(quadrantOf(deg + 0.001)).toBe(right);
    }
    expect(quadrantOf(120)).toBe(2);
  });

  it("parabol tepe ve diskriminant", () => {
    const p = parabolaAt(1, -2, -3);
    expect(p.disc).toBe(16);
    expect(p.rootState).toBe("iki");
    expect(p.vertex).toEqual({ x: 1, y: -4 });
  });

  it("hücre yerleşimini sayar", () => {
    expect(scoreCellPlacement({ center: "nucleus", right: "ribo" })).toMatchObject({
      correct: 1,
      total: 5,
    });
    expect(scoreCellPlacement({ center: "nucleus", right: "mito", left: "ribo", top: "golgi", bottom: "er" }).correct).toBe(5);
  });
});
