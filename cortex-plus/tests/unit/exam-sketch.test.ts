import { describe, expect, it } from "vitest";
import { MAX_SKETCH, pointCode, readSketches, sketchLines } from "@/lib/learning/mock-exam/sketch";
import { resolveExamResume, splitExamDraftMeta, withExamDraftMeta } from "@/lib/learning/mock-exam/exam-draft";

const id = crypto.randomUUID();
const sketch = "1" + pointCode(80, 60, 320, 160) + pointCode(160, 60, 320, 160) + ".3" + pointCode(100, 100, 320, 160);
describe("Cihazlar arası deneme çizimi", () => {
  it("çizgileri ve silgiyi yeni ekran genişliğine oranlar", () => {
    const lines = sketchLines(sketch, 640, 160);
    expect(lines.map(line => line.pen)).toEqual(["blue", "erase"]);
    expect(lines[0].points[0].x).toBeCloseTo(160, 0);
    expect(lines[0].points[1].x).toBeCloseTo(320, 0);
    expect(lines[0].points[1].y).toBeCloseTo(60, 0);
  });
  it("yalnız sınırlı çizim verisini kabul eder", () => {
    expect(readSketches({ [id]: "data:image/svg+xml,..." })).toEqual({});
    expect(readSketches({ [id]: "0".repeat(MAX_SKETCH + 1) })).toEqual({});
    expect(readSketches({ arbitrary: sketch })).toEqual({});
  });
  it("devralmada çizimi geri getirir, notlandırmaya yönelen yanıttan ayırır", () => {
    const drawings = { [id]: sketch };
    const stored = withExamDraftMeta({ [id]: "A" }, { drawings, cursor: 2, savedAt: new Date().toISOString() });
    const server = splitExamDraftMeta(stored);
    const resumed = resolveExamResume(null, { ...server, flaggedIds: [] });
    expect(resumed.drawings).toEqual(drawings);
    expect(resumed.answers).toEqual({ [id]: "A" });
  });
});
