import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PREP_HOME_COPY,
  WIZARD_COPY,
  WIZARD_STEP_ORDER,
  fileProgressLine,
} from "@/lib/learning/exam-wizard-copy";
import { TUTOR_ANSWER_DISCIPLINE, tutorStylePrompt } from "@/lib/learning/tutor-style";

const wizard = readFileSync("src/components/parity/exam-create-wizard.tsx", "utf8");
const home = readFileSync("src/components/parity/exam-prep-home.tsx", "utf8");
const coach = readFileSync("src/app/api/learning/exam-prep/coach/route.ts", "utf8");

describe("post-PDF wizard order", () => {
  it("asks language, modality and familiarity while the map runs, then topic edits, focus and the create CTA", () => {
    // 31 Ekim 2026: dil, çalışma tarzı ve aşinalık konu listesine bağlı değil; materyalden hemen sonra sorulur ve bu
    // sırada konu haritası arkada çıkar. Konular ve odak (konuları listeler) haritadan sonra.
    const shaping = wizard.indexOf('step === "shaping"');
    const topics = wizard.indexOf('step === "topics"');
    const focus = wizard.indexOf('step === "focus"');
    const plan = wizard.indexOf('step === "plan"');
    expect(shaping).toBeGreaterThan(0);
    expect(topics).toBeGreaterThan(shaping);
    expect(focus).toBeGreaterThan(topics);
    expect(plan).toBeGreaterThan(focus);
    expect([...WIZARD_STEP_ORDER].slice(WIZARD_STEP_ORDER.indexOf("material"))).toEqual([
      "material",
      "language",
      "modality",
      "familiarity",
      "topics",
      "focus",
      "plan",
    ]);
    expect(wizard).toContain("void runIntake({ background: true });");
    expect(wizard).toContain("openTopics();");
    expect(WIZARD_STEP_ORDER.indexOf("focus")).toBeLessThan(
      WIZARD_STEP_ORDER.indexOf("plan"),
    );
    expect(wizard).toContain("WIZARD_COPY");
    expect(wizard).toContain("WIZARD_STEP_ORDER");
    expect(WIZARD_COPY.languageTitle).toBe("Hangi dilde çalışalım?");
    expect(WIZARD_COPY.analyzing).toBe("Dosyaların inceleniyor...");
    expect(WIZARD_COPY.shapingTitle).toBe("Konular hazırlanıyor...");
    expect(WIZARD_COPY.editTopic).toBe("Konuyu değiştir");
    expect(WIZARD_COPY.addTopic).toBe("Konu ekle");
    expect(WIZARD_COPY.save).toBe("Kaydet");
    expect(WIZARD_COPY.cancel).toBe("İptal");
    expect(WIZARD_COPY.modalityTitle).toBe("Nasıl çalışmayı seversin?");
    expect(WIZARD_COPY.focusTitle).toBe("En çok neye odaklanalım?");
    expect(WIZARD_COPY.equalFocus).toBe("Tüm konulara eşit odaklan");
    expect(WIZARD_COPY.planningTitle).toBe("Çalışma planın hazırlanıyor...");
    expect(WIZARD_COPY.planningLead).toBe("Konular günlere yerleştiriliyor.");
    expect(WIZARD_COPY.planReady).toBe("Çalışma planın hazır!");
    expect(wizard).toContain("WIZARD_COPY.planningTitle");
    expect(wizard).toContain("WIZARD_COPY.planningLead");
    expect(wizard).not.toContain("Sıradaki soruyu");
    expect(wizard).not.toContain("soruyu hazırlıyor");
    expect(WIZARD_COPY.createCta).toBe("Sınav hazırlığı oluştur");
    expect(WIZARD_COPY.addMore).toBe("Daha fazla ekle");
    expect(WIZARD_COPY.uploadFromPhone).toBe("Telefonundan yükle");
    expect(wizard).toContain("WIZARD_COPY.addMore");
    expect(wizard).toContain("WIZARD_COPY.uploadFromPhone");
    expect(wizard).toContain("PREP_HOME_COPY.startLearning");
    expect(wizard).toContain("WIZARD_COPY.removeTopic");
    expect(wizard).toContain("exam-prep/ground-topic");
    expect(wizard).toContain("freeMaterialLimitLine");
    expect(wizard).toContain("multiple");
    expect(wizard).toContain('role="status"');
    expect(wizard).toContain("fileProgressLine");
    expect(fileProgressLine(2, 8, "pdf-12-sayfa.pdf")).toBe(
      "2/8 dosya hazır · pdf-12-sayfa.pdf okunuyor",
    );
    expect(fileProgressLine(8, 8, null)).toBe("8/8 dosya hazır");
    expect(wizard).toContain("disabled={checking || (adding ? !addDirty : !changeDirty)}");
    expect(wizard).not.toContain("zorlanıyorsun");
    expect(wizard).not.toContain("günlük planı başlat");
    expect(wizard).not.toContain("ExamSetupChat");
  });

  it("keeps the prep shell on path and progress (kıyas ürünü düzeni)", () => {
    expect(home).toContain("PREP_HOME_COPY");
    expect(PREP_HOME_COPY.path).toBe("Çalışma yolu");
    expect(PREP_HOME_COPY.topics).toBe("Konular");
    expect(PREP_HOME_COPY.materials).toBe("Kaynaklar");
    expect(PREP_HOME_COPY.progress).toBe("İlerleme");
    expect(PREP_HOME_COPY.startLearning).toBe("Hadi öğrenmeye başlayalım");
    expect(PREP_HOME_COPY.skillTree).toBe("Beceri ağacı");
    expect(PREP_HOME_COPY.allQuestions).toBe("Tüm sorular");
    expect(PREP_HOME_COPY.continue).toBe("Devam et");
    expect(PREP_HOME_COPY.masterySuffix).toBe("% hakimiyet");
    expect(PREP_HOME_COPY.noPractice).toBe("Henüz alıştırma yapılmadı.");
    expect(PREP_HOME_COPY.createLesson).toBe("Ders oluştur");
    expect(home).toContain("/ ${topicCount} konu tamamlandı");
    expect(home).toContain("PREP_HOME_COPY.materials");
    // Konular ve kaynaklar ayrı sekme değil: konular İlerleme'de, kaynaklar "⋮" menüsünde.
    expect(home).not.toContain('view === "konular"');
    // 29 Kasım 2026: hazır müfredat hazırlığında Kişisel Program ve Analiz & Pekiştirme sekmeleri de var (prep-view.ts).
    expect(home).toContain('useState<PrepView>("yol")');
    expect(home).toContain("groupNodesByPhase");
    expect(home).not.toContain("Konuyu değiştir");
    expect(home).not.toContain("Planın {topicCount}");
  });

  it("keeps the tutor answer-first on direct questions (P1-5)", () => {
    for (const style of ["step_by_step", "hints_first", "direct_solve"] as const) {
      const prompt = tutorStylePrompt(style);
      expect(prompt).toContain(TUTOR_ANSWER_DISCIPLINE);
      expect(prompt).not.toContain("Cevabı baştan yapıştırma");
      expect(prompt).toContain("ilk cümle tam cevaptır");
      expect(prompt).toContain("Boş alkış");
      expect(prompt).toContain("Tam isabet");
    }
    expect(coach).toContain("TUTOR_ANSWER_DISCIPLINE");
  });
});
