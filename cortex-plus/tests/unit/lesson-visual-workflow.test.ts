import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// GitHub prepends success() unless an explicit status function is present.
// Require the entire guard so another gate's failure cannot hide this one.
const workflow = readFileSync("../.github/workflows/lesson-v3.yml", "utf8");
const steps = workflow.split(/^      - name:/m).slice(1);
function step(id: string) {
  const result = steps.filter(s => s.includes("\n        id: " + id + "\n"));
  expect(result).toHaveLength(1);
  return result[0]!;
}

test("a pixel mismatch fails the job but does not block a verified PDF", () => {
  expect(workflow).not.toContain("continue-on-error");
  expect(step("pdf")).toContain("--upload --release-check --notebook-source");
  expect(step("notebook")).toContain("\n        if: ${{ !cancelled() && steps.pdf.outcome == 'success' }}\n");
  expect(step("notebook")).toContain("student-route.mjs --notebook");
});

test("pixel comparison requires only the two renders and respects cancellation", () => {
  expect(step("render")).toContain("--lesson-control");
  expect(step("pixels")).toContain("\n        if: ${{ !cancelled() && steps.render.outcome == 'success' }}\n");
  expect(step("pixels")).toContain("node tests/local/lesson-pixels.mjs");
});
