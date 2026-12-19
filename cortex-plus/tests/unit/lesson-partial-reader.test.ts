import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import records from "../fixtures/lesson-practice.json";
import { advanceWithMeaning, practiceSchema, type Checkpoint } from "@/lib/learning/local-practice/contract";
import { gradeCheckAction } from "@/lib/learning/node/actions/grade-check";
import type { NodeContext } from "@/lib/learning/node/context";

const readers = vi.hoisted(() => ({
  main: vi.fn(async () => ({ correct: true })),
  local: vi.fn(async () => ({ correct: true })),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/learning/node/meaning", () => ({ meaningEnabled: () => true, tryMeaning: readers.main }));
vi.mock("@/lib/learning/local-practice/local-meaning", () => ({ resolveLocalMeaning: readers.local }));
vi.mock("@/lib/learning/local-practice/server", () => ({ localPracticeAction: vi.fn() }));
vi.mock("@/lib/learning/lesson-v3", () => ({ readLessonV2: (value: unknown) => value }));

it("ders kontrolünde doğrulanmış parçayı ve geçme isteğini dış değerlendirmeye göndermez", async () => {
  const check = { type: "explain", prompt: "Talep ve maliyet nasıl değişir?",
    expectedPoints: ["Talep artar", "Maliyet azalır"], explanation: "Kaynakta kayıtlı iki ayrı gözlem." };
  const lesson = { sections: [{ heading: "Değişimler", body: "İki değişkeni karşılaştır.", check }] };
  const service = {
    from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { payload: { lesson } } }),
  };
  for (const text of ["Talep artar", "Maliyet azalır", "Bu soruyu geç"]) {
    const response = await gradeCheckAction({
      kind: "lesson", service, prep: {}, userId: "owner", prepId: "prep", nodeId: "node",
      parsed: { data: { attemptId: "current", sectionIndex: 0, checkAnswer: { text } } },
    } as unknown as NodeContext);
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.unmeasured).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/expectedPoints|retryCheck|explanation|pointMatches/);
  }
  expect(readers.main).not.toHaveBeenCalled();
});

it("PDF uygulamasında kısmi metinler ayrı ayrı puansızdır, açıkça tamamlanan metin bir kez ölçülür", async () => {
  const practice = practiceSchema.parse({
    ...records[0], userId: randomUUID(), prepId: randomUUID(), nodeId: randomUUID(), attemptId: randomUUID(),
    generationId: randomUUID(), topicId: randomUUID(), documentId: randomUUID(),
  });
  const state: Checkpoint = { phase: "apply", revision: 2, answers: {} };
  const submit = (text: string) => advanceWithMeaning(practice, state, {
    revision: 2, action: "submit", requestId: randomUUID(), text,
  }, 1800000000000);
  for (const text of ["Kırmızı ışık soğurulur", "Kırmızı ışık soğurulur", "Az ışık yansır", "Uygulamayı geç"]) {
    expect(await submit(text)).toBe("unclear");
  }
  expect(state.answers).toEqual({});
  expect(await submit("Kırmızı ışık soğurulur ve az ışık yansır.")).toMatchObject({
    revision: 3, phase: "result", answers: { apply: { correct: true } },
  });
  expect(readers.local).not.toHaveBeenCalled();
});
