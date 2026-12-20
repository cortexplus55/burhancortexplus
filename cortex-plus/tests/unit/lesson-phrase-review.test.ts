import { describe, expect, it } from "vitest";
import { runLessonSanity, type LessonSanityInput } from "@/lib/learning/lesson-sanity";
import { explainEvidence } from "@/lib/learning/response-evidence";

const first = "Işık camdan geçer";
const second = "Bakırdan akım geçebilir";
const opposite = "Işık camın içinden geçemez";
const expectedPoints = ["Cam ışığı geçirir", "Bakır elektrik iletir"];
const acceptedPhrasings = [[first, opposite], [second]];
const input: LessonSanityInput = {
  mode: "topic", topicLabel: "Maddeler", source: "",
  screens: [{ heading: "İki özellik", blocks: [
    { type: "text", text: "İki malzemeyi ayrı değerlendir." },
    { type: "check", check: {
      type: "explain", prompt: "İki maddenin özelliklerini açıkla.",
      expectedPoints, acceptedPhrasings, explanation: expectedPoints.join(". "),
    } },
  ] }],
};

describe("Ders yazılırken alternatif ifade denetimi", () => {
  it("tek çağrıda yalnız o sorunun ilgili ölçütü için aynen onaylanan sözü saklar", async () => {
    let count = 0;
    let seen = "";
    const result = await runLessonSanity(async (system, user) => {
      count++;
      seen = system + user;
      return JSON.stringify({ approvedPhrases: [
        { screen: 0, block: 1, point: 0, phrase: first },
        { screen: 0, block: 1, point: 1, phrase: second },
        { screen: 0, block: 1, point: 1, phrase: opposite },
        { screen: 1, block: 1, point: 0, phrase: opposite },
        { screen: 0, block: 0, point: 0, phrase: opposite },
        { screen: 0, block: 1, point: 0, phrase: "Yeni ve hatalı bir metin" },
      ] });
    }, input, JSON.parse);
    expect(count).toBe(1);
    for (const item of [first, second, opposite, "approvedPhrases", "gerekçesi ayrı iddia sayılmaz", "Gerekçe hatalıysa", ...expectedPoints]) expect(seen).toContain(item);
    const block = result.screens[0].blocks[1];
    if (block.type !== "check") throw Error("Soru korunmadı");
    const alternatives = block.check.acceptedPhrasings;
    expect(alternatives).toEqual([[first], [second]]);
    expect(explainEvidence(first + ". " + second, expectedPoints, "", "", { alternatives }).kind).toBe("correct");
    expect(explainEvidence(opposite + ". " + second, expectedPoints, "", "", { alternatives }).kind).not.toBe("correct");
    expect(acceptedPhrasings[0]).toEqual([first, opposite]);
  });

  it.each(["invalid", "empty", "failed", "timeout", "wrong"])("denetim aksadığında anahtar ve ekran korunur · %s", async mode => {
    const result = await runLessonSanity(async () => {
      if (mode === "timeout") return new Promise<null>(() => {});
      if (mode === "failed") throw Error("offline");
      if (mode === "empty") return null;
      return mode === "invalid" ? "{" : JSON.stringify({ approvedPhrases: [{ screen: "0", block: 1, point: 0, phrase: first }] });
    }, input, JSON.parse, 20);
    expect(result.timedOut).toBe(mode === "timeout");
    expect(result.screens[0].blocks).toHaveLength(2);
    const block = result.screens[0].blocks[1];
    if (block.type !== "check") throw Error("Soru korunmadı");
    expect(block.check.expectedPoints).toEqual(expectedPoints);
    expect(block.check.acceptedPhrasings).toBe(undefined);
  });
});
