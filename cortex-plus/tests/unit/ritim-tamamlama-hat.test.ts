import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import type { LessonV3 } from "@/lib/learning/lesson-v3";
import { RHYTHM_COMPLETION_SYSTEM } from "@/lib/learning/tutor-rhythm-completion";
import { lessonRhythm } from "@/lib/learning/tutor-rhythm";

/*
  29 Kasım 2026 canlı P1: 5 konulu testte giriş derslerinin hiçbirinde "Şöyle düşün:" yoktu, çözümlü örneklerin çoğunda
  "Neden?" satırı yoktu. Ders hattı bitişte eksiği görür, tek küçük çağrıyla ister ve sıkı denetimden geçeni ekler.
*/

const text = (value: string) => ({ type: "text" as const, text: value });

const lesson = {
  format: 3,
  title: "Basınç",
  overview: "Aynı kuvvet küçük yüzeye uygulanınca basınç büyür; neden?",
  objective: "Basıncın kuvvet ve yüzeyle ilişkisini kurmak.",
  screens: [
    {
      heading: "Katı basıncı",
      concept: "Katı basıncı",
      lead: "Kuvvet aynı, yüzey küçülünce basınç artar",
      blocks: [
        {
          type: "check",
          check: {
            type: "trueFalse",
            prompt: "Yüzey küçülünce aynı kuvvetin yaptığı basınç da küçülür.",
            options: ["Doğru", "Yanlış"],
            answerIndex: 1,
            explanation: "Basınç kuvvetin yüzeye oranıdır: yüzey küçülünce basınç büyür.",
            corrected: "Yüzey küçülünce aynı kuvvetin yaptığı basınç büyür.",
          },
        },
        text("**Basınç** birim yüzeye düşen dik kuvvettir: P = F / A. Kuvvet 20 N, yüzey 2 m² ise basınç 10 Pa olur."),
        {
          type: "example",
          example: {
            prompt: "20 N'luk kuvvet 4 m² yüzeye etki ederse basınç kaç Pa olur?",
            solution: "P = F / A = 20 / 4 = 5 Pa.",
            steps: ["Verilenleri yaz: F = 20 N, A = 4 m²", "Böl: P = 20 / 4 = 5 Pa"],
            result: "5 Pa",
          },
        },
      ],
    },
    {
      heading: "Yüzey ve basınç",
      concept: "Yüzey ve basınç",
      lead: "Yüzey iki katına çıkınca basınç yarıya iner",
      blocks: [
        text("Yüzey iki katına çıkarsa aynı kuvvetin yaptığı basınç yarıya iner. 2 m²'de 10 Pa olan basınç 4 m²'de 5 Pa olur."),
        {
          type: "check",
          check: {
            type: "mcq",
            prompt: "Kuvvet sabitken yüzey iki katına çıkarsa basınç ne olur?",
            options: ["Yarıya iner", "İki katına çıkar", "Değişmez", "Dört katına çıkar"],
            answerIndex: 0,
            explanation: "Basınç yüzeyle ters orantılıdır: yüzey iki katı olunca basınç yarıya iner.",
            optionWhy: ["Ters orantı.", "Bu doğru orantı olurdu.", "Yüzey değişti.", "Kare değil."],
          },
        },
      ],
    },
  ],
  summary: ["Basınç kuvvetin yüzeye oranıdır.", "Yüzey büyüyünce basınç küçülür."],
  nextFocus: [],
} as LessonV3;

const input = {
  topicLabel: "Basınç",
  prepTitle: "LGS Fen",
  pages: [{ page: 2, text: "Basınç P = F / A. Kuvvet 20 N, yüzey 2 m² ise 10 Pa. 4 m² yüzeyde 5 Pa." }],
  upcomingTopics: [],
  sanity: false,
  visualScene: false,
};

async function run(rhythmAnswer: string, extra: Record<string, unknown> = {}) {
  const { teacherLessonPipeline } = await import("@/lib/learning/teacher-lesson-run");
  const writes: { system: string; user: string }[] = [];
  let first = true;
  const result = await teacherLessonPipeline(
    {
      write: async (system, user, onDelta) => {
        writes.push({ system, user });
        const body = first ? JSON.stringify(lesson) : system === RHYTHM_COMPLETION_SYSTEM ? rhythmAnswer : "";
        first = false;
        onDelta(body);
        return { text: body, finish: "stop" };
      },
    },
    { ...input, ...extra },
  );
  return { result, writes };
}

afterEach(() => vi.restoreAllMocks());

describe("ders hattı: özel ders ritmi eksikse tamamlanır", () => {
  it("çapa ve gerekçeler derse girer; çağrı bir kez ve yalnız eksiği ister", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const answer = JSON.stringify({
      anchor: { screen: 0, text: "Şöyle düşün: kalın ve ince topuklu ayakkabı gibi. Aynı ağırlık ince topukta daha küçük yere biner, kuma daha çok gömülür." },
      reasons: [{ screen: 0, block: 2, reasons: ["Formülde hangi değerin nereye gireceğini görmek için.", "Basınç kuvvetin yüzeye oranı olduğu için böleriz."] }],
    });
    const { result, writes } = await run(answer);
    const rhythmCalls = writes.filter((write) => write.system === RHYTHM_COMPLETION_SYSTEM);
    expect(rhythmCalls).toHaveLength(1);
    expect(rhythmCalls[0]!.user).toContain("Şöyle düşün çapası");
    const delivered = result.lesson!;
    const rhythm = lessonRhythm(delivered);
    expect(rhythm.anchor).toBe(true);
    expect(rhythm.reasonedSteps).toBe(true);
    expect(delivered.screens.flatMap((screen) => screen.blocks).some((block) => block.type === "text" && block.text.startsWith("Şöyle düşün:"))).toBe(true);
  });

  it("çağrı düşerse ya da çıktı denetimi geçmezse ders olduğu gibi yayımlanır", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const { result } = await run("{ bozuk");
    expect(result.lesson).toBeTruthy();
    expect(lessonRhythm(result.lesson!).anchor).toBe(false);
  });

  it("dersin vuruşları zaten varsa çağrı yapılmaz; rhythm: false kapatır", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const off = await run("{}", { rhythm: false });
    expect(off.writes.some((write) => write.system === RHYTHM_COMPLETION_SYSTEM)).toBe(false);
  });
});
