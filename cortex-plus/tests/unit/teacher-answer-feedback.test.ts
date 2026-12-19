import { describe, expect, it } from "vitest";
import { CHAT_NATURAL_VOICE, tutorSystemPrompt } from "@/lib/ai/teacher-tutor";
import { PRIVATE_TUTOR_PACING, tutorLadderLine } from "@/lib/teacher/tutor-pacing";
import { ANSWER_FEEDBACK_RULE } from "@/lib/teacher/answer-feedback";
import { LISTENING_REPAIR_RULE } from "@/lib/teacher/listening-repair";
import {
  VOICE_MAIN_INSTRUCTION_LINES,
  buildVoiceInstructions,
  buildVoiceMessages,
} from "@/lib/tutor/realtime-instructions";

describe("Öğrencinin açıklamasına geri bildirim", () => {
  it("sonucu, gerekçeyi ve yardım talebini birbirinden ayırır", () => {
    expect(ANSWER_FEEDBACK_RULE).toContain("özneyi");
    expect(ANSWER_FEEDBACK_RULE).toContain("ilişkinin yönünü");
    expect(ANSWER_FEEDBACK_RULE).toContain("olumsuzluğu");
    expect(ANSWER_FEEDBACK_RULE).toContain("birimi");
    expect(ANSWER_FEEDBACK_RULE).toContain("bir birimin neyi temsil ettiğini");
    expect(ANSWER_FEEDBACK_RULE).toContain("sonucu ve gerekçeyi ayrı");
    expect(ANSWER_FEEDBACK_RULE).toContain("puan verme");
    expect(ANSWER_FEEDBACK_RULE).toContain("tek kısa soru");
    expect(ANSWER_FEEDBACK_RULE).toContain("yanlış gerekçeyi açıkça düzelt");
    expect(ANSWER_FEEDBACK_RULE).toContain("yanıtı açıklamadan");
    expect(ANSWER_FEEDBACK_RULE).toContain("çözümü vermeden derse dönmeyi öner");
    expect(ANSWER_FEEDBACK_RULE).toContain("farklı bir örnekle");
    expect(ANSWER_FEEDBACK_RULE).not.toMatch(/\n|\[\[|\]\]/);
  });

  it("yazılı ve sesli anlatımda miktarı nedenden ayırır, tek parçanın ölçüsünü belirtir", () => {
    const voice = buildVoiceInstructions({ prep: null, moderationV2: true });
    for (const prompt of [CHAT_NATURAL_VOICE, voice]) {
      expect(prompt).toContain("yalnız eksik noktayı sor");
      expect(prompt).toContain("farklı bir örnekle açıkla");
      expect(prompt).toContain("Fark değişimin miktarını verir, tek başına nedeni açıklamaz");
      expect(prompt).toContain("her parçanın ölçüsünü birimiyle ver");
      expect(prompt).toContain("tek parçanın alanını veya hacmini hesapla");
      expect(prompt).toContain("Yalnız karşılaştırma varsa");
      expect(prompt).toContain("İşlem ve birimleri kontrol et");
    }
  });

  it("ana sohbette ve hazırlığın tüm kaynak kiplerinde aynı kuralı bir kez kullanır", () => {
    expect(CHAT_NATURAL_VOICE.split(ANSWER_FEEDBACK_RULE)).toHaveLength(2);
    for (const mode of ["document", "mixed", "curriculum", "general"] as const) {
      const prompt = tutorSystemPrompt({
        mode,
        pendingAnswer: "Beklenen ilişki",
        passages: [{ label: "Ders", text: "Kaynağın açıklaması" }],
      });
      expect(prompt.split(ANSWER_FEEDBACK_RULE)).toHaveLength(2);
      expect(prompt.indexOf(ANSWER_FEEDBACK_RULE)).toBeLessThan(prompt.indexOf("Beklenen ilişki"));
      expect(prompt).toContain("Yalnızca bu soruyu yanıtlama girişimlerini değerlendir");
      expect(prompt).toContain("öğrenci soru istemediğinde");
      expect(prompt).toContain("Kaynağın açıklaması");
    }
  });

  it("açıklamayı otomatik sınava çevirmez ve alıştırma seçimini korur", () => {
    for (const mode of ["document", "mixed", "curriculum", "general"] as const) {
      const prompt = tutorSystemPrompt({ mode, pendingAnswer: "Daha önce sorulan kavram", passages: [] });
      expect(prompt).toContain("Normal anlatımda açıklama ve örnekle dur.");
      expect(prompt).toContain("Öğrenci alıştırma istediğinde");
      expect(prompt).not.toContain("- Cevabı, anladığını yoklayan TEK bir soruyla bitir.");
    }
    expect(tutorLadderLine(1, null)).toContain("İşlem devam ediyorsa");
    expect(PRIVATE_TUTOR_PACING).toContain("Açıklama yeterliyse örnekle dur.");
    expect(PRIVATE_TUTOR_PACING).not.toContain("Her açıklamayı");
    expect(ANSWER_FEEDBACK_RULE).toContain("neden doğru olduğunu kısaca pekiştir ve dur");
  });

  it("sesli görüşmede onarım kuralını, kısa yönergeyi ve belirsiz sözü korur", () => {
    expect(VOICE_MAIN_INSTRUCTION_LINES.join("\n").split("\n").length).toBeLessThanOrEqual(12);
    for (const moderationV2 of [true, false]) {
      const instructions = buildVoiceInstructions({ prep: null, moderationV2 });
      expect(instructions.split(ANSWER_FEEDBACK_RULE)).toHaveLength(2);
      expect(instructions).toContain(LISTENING_REPAIR_RULE);
      expect(instructions.indexOf(ANSWER_FEEDBACK_RULE)).toBeGreaterThan(instructions.indexOf(LISTENING_REPAIR_RULE));
      const messages = buildVoiceMessages({
        instructions,
        seedHistory: [],
        history: [{ role: "assistant", text: "Ne değişti?" }],
        userText: "Arttı galiba.",
        uncertain: ["Arttı"],
      });
      expect(messages).toEqual([
        { role: "system", content: instructions },
        { role: "assistant", content: "Ne değişti?" },
        { role: "user", content: "Arttı galiba.\n[belirsiz: Arttı]" },
      ]);
    }
  });
});
