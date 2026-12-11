import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gradeOfLabel, topicOnlyLabel } from "@/lib/learning/path-labels";

describe("O3 path labels", () => {
  it("drops the grade part from item labels", () => {
    expect(topicOnlyLabel("9. Sınıf · Örüntü")).toBe("Örüntü");
    expect(topicOnlyLabel("10. SINIF · Kümeler · Alt")).toBe("Kümeler · Alt");
    expect(topicOnlyLabel("9. Sınıf")).toBe("9. Sınıf");
    expect(gradeOfLabel("9. Sınıf · Örüntü")).toBe("9. Sınıf");
    expect(gradeOfLabel("Örüntü")).toBeNull();
  });
  it("week headers and next-step headings use topic-only labels", () => {
    const src = readFileSync("src/components/parity/exam-prep-home.tsx", "utf8");
    expect(src).toMatch(/<strong>\s*<EmojiLabel text=\{topicOnlyLabel\(section\.title\)\} \/>\s*<\/strong>/);
    expect(readFileSync("src/lib/learning/node-heading.ts", "utf8")).toContain("topicOnlyLabel(topic)");
  });
});

describe("O9 plan ready step", () => {
  it("shows a compact summary instead of a second topic editor", () => {
    const src = readFileSync("src/components/parity/exam-create-wizard.tsx", "utf8");
    const plan = src.slice(src.indexOf('step === "plan"'), src.indexOf("<CreditGate"));
    expect(plan).not.toContain("<TopicEditor");
    expect(plan).toContain("plan-summary");
    expect(src.match(/<TopicEditor/g)?.length).toBe(1);
  });
});
