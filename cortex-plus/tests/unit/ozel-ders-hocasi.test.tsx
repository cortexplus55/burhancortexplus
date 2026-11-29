// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  TEACHING_RUBRIC,
  TUTOR_RHYTHM_RULE,
  TUTOR_VOICE_LINE,
  WRONG_OPTION_COACHING_RULE,
} from "@/lib/learning/teaching-rubric";
import { TEACHER_SYSTEM, TOPIC_TEACHER_SYSTEM, TOPIC_VERIFY_SYSTEM, VERIFY_SYSTEM } from "@/lib/learning/teacher-lesson";
import { quizSystem, quizVerifySystem } from "@/lib/learning/teacher-quiz";
import { REEXPLAIN_RULE } from "@/lib/learning/step-reexplain";
import { COACH_TEACHING_RULE } from "@/lib/learning/coach-sources";
import {
  coldRegisterSentences,
  exampleStepRows,
  forcedSlangSentences,
  lessonRhythm,
  opensWithAnchor,
  wrongPickCoaching,
} from "@/lib/learning/tutor-rhythm";
import { lessonV3Schema, type LessonV3 } from "@/lib/learning/lesson-v3";
import {
  defaultSourceNoteIndex,
  previewKind,
  sourceNoteTargets,
  SOURCE_NOTE_TARGETS_MAX,
} from "@/lib/learning/source-preview";
import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import { ExamQuizPlay } from "@/components/parity/exam-quiz-play";
import { SourceNotesButton } from "@/components/parity/source-page-drawer";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";
import { TUTOR_SAMPLE_LESSON, TUTOR_SAMPLE_SOURCES } from "@/app/e2e/ozel-ders/lesson";

/*
  Özel Ders Hocası Yükseltmesi (29 Kasım 2026): canlı hoca sesi, özel ders ritmi (sezgisel çapa, tahtada çözümlü örnek
  ve her adımın "neden"i, hocanın fısıldadığı tuzak), yanlış şıkta koçluk, "Kaynak notu gör". Kurallar yazar ve
  denetçide aynı metin; kod ölçer, metne dokunmaz. Örnekler farklı derslerden.
*/

Element.prototype.scrollIntoView = vi.fn();
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("1) özel ders hocası istemleri: yazar ve denetçi aynı metni okur", () => {
  it("ders yazarı (belgeli ve belgesiz) ritim ve koçluk kuralını, denetçiler aynısını okur", () => {
    for (const system of [TEACHER_SYSTEM, TOPIC_TEACHER_SYSTEM]) {
      expect(system).toContain(TUTOR_RHYTHM_RULE);
      expect(system).toContain(WRONG_OPTION_COACHING_RULE);
      expect(system).toContain(TEACHING_RUBRIC);
      // Şemada her adımın gerekçesi var.
      expect(system).toContain('"reasons"');
    }
    for (const verifier of [VERIFY_SYSTEM, TOPIC_VERIFY_SYSTEM]) {
      expect(verifier).toContain(TUTOR_RHYTHM_RULE);
      expect(verifier).toContain(WRONG_OPTION_COACHING_RULE);
      expect(verifier).toContain(TEACHING_RUBRIC);
    }
    // Tahta örneğinin girdi değeri yeni bilgi sayılmaz, ama yeni kural / sabit A'dır (yalnız belgeli denetçi).
    expect(VERIFY_SYSTEM).toContain("tahtada çözümlü örneğin kuralı göstermek için seçilmiş girdi değerleri");
  });

  it("test yazarı ve denetçisi koçluk kuralını okur; adımı Farklı anlat ve eğitmen hoca sesini okur", () => {
    for (const mode of ["document", "topic"] as const) {
      expect(quizSystem(mode)).toContain(WRONG_OPTION_COACHING_RULE);
      expect(quizVerifySystem(mode)).toContain(WRONG_OPTION_COACHING_RULE);
    }
    expect(REEXPLAIN_RULE).toContain(TUTOR_VOICE_LINE);
    expect(REEXPLAIN_RULE).toContain("Şöyle düşün:");
    expect(COACH_TEACHING_RULE).toContain(TUTOR_VOICE_LINE);
    expect(COACH_TEACHING_RULE).toContain("neden mantıklı göründüğünü");
  });

  it("ölçütün 11. maddesi soğuk kalıbı, yapmacık argoyu ve yapay zekâ kalıbını yasaklar; kural ders sabiti taşımaz", () => {
    expect(TEACHING_RUBRIC).toContain("11) Canlı hoca sesi");
    expect(TEACHING_RUBRIC).toContain("…mektedir");
    expect(TEACHING_RUBRIC).toContain("yapmacık genç dili");
    expect(TEACHING_RUBRIC).toContain("yapay zekâdan söz etme");
    for (const rule of [TUTOR_RHYTHM_RULE, WRONG_OPTION_COACHING_RULE, TUTOR_VOICE_LINE]) {
      expect(rule).not.toMatch(/₺|TL\b|fiyat/u);
    }
    // Kaynağa sadakat: çapa ve örnek yeni bilgi taşımaz.
    expect(TUTOR_RHYTHM_RULE).toContain("yeni sayı, kural ya da sonuç taşımaz");
    expect(TUTOR_RHYTHM_RULE).toContain("yeni kural, eşik ya da sabit");
  });
});

describe("ritim ölçüsü (modelsiz)", () => {
  it("örnek ders dört vuruşu taşır; soğuk kalıp ve argo yok", () => {
    const rhythm = lessonRhythm(TUTOR_SAMPLE_LESSON);
    expect(rhythm).toEqual({ anchor: true, boardExample: true, reasonedSteps: true, trap: true, coaching: true, cold: 0, slang: 0 });
    expect(lessonV3Schema.safeParse(TUTOR_SAMPLE_LESSON).success).toBe(true);
  });

  it("ders kitabı dili, gerekçesiz adım ve koçluksuz şık ölçülür", () => {
    const cold = {
      screens: [
        {
          heading: "Hukukun kaynakları",
          blocks: [
            { type: "text", text: "Kanunlar asıl kaynak olarak değerlendirilir. Örf ve adet tali kaynak niteliği taşımaktadır." },
            { type: "example", example: { prompt: "Bir olay", solution: "Çözüm metni burada.", steps: ["Birinci adım", "İkinci adım"] } },
            { type: "check", check: { type: "mcq", prompt: "Hangisi asıl kaynaktır?", options: ["Kanun", "Örf"], answerIndex: 0 } },
          ],
        },
      ],
    } as unknown as LessonV3;
    const rhythm = lessonRhythm(cold);
    expect(rhythm.anchor).toBe(false);
    expect(rhythm.trap).toBe(false);
    expect(rhythm.reasonedSteps).toBe(false);
    expect(rhythm.coaching).toBe(false);
    expect(rhythm.cold).toBe(2);
    expect(coldRegisterSentences("X'e kaynak denir. Bunu şöyle ayırırsın.")).toEqual([]);
    expect(forcedSlangSentences("Hadi bakalım şampiyon, başlıyoruz.")).toHaveLength(1);
    expect(opensWithAnchor("Şöyle düşün: bir merdiven …")).toBe(true);
    expect(opensWithAnchor("ŞÖYLE DÜŞÜN: …")).toBe(true);
    expect(opensWithAnchor("Bir merdiven düşün.")).toBe(false);
  });

  it("çözümlü örnekte gerekçe adımın kendi sırasındaki satırdır (soruyu yineleyen adım düşse de kaymaz)", () => {
    const rows = exampleStepRows({
      prompt: "Kenarı 3 cm olan karenin alanı kaç cm²'dir?",
      steps: ["Kenarı 3 cm olan karenin alanı kaç cm²'dir?", "A = a · a", "A = 9 cm²"],
      reasons: ["(soru)", "Karenin alanı kenarın kendisiyle çarpımıdır.", "Çarpımı yazıyoruz."],
    });
    expect(rows).toEqual([
      { text: "A = a · a", reason: "Karenin alanı kenarın kendisiyle çarpımıdır." },
      { text: "A = 9 cm²", reason: "Çarpımı yazıyoruz." },
    ]);
    expect(exampleStepRows({ prompt: "p", steps: ["a", "b"] })).toEqual([
      { text: "a", reason: null },
      { text: "b", reason: null },
    ]);
  });

  it("koçluk satırı 400 karaktere kadar ve gerekçe dizisi şemada korunur", () => {
    const long = "Bu şıkka gitmen çok anlaşılır; ".repeat(9).trim();
    expect(long.length).toBeGreaterThan(200);
    const lesson = structuredClone(TUTOR_SAMPLE_LESSON) as unknown as { screens: { blocks: { type: string; check?: { optionWhy?: string[] } }[] }[] };
    const check = lesson.screens[1]!.blocks.find((block) => block.type === "check")!.check!;
    check.optionWhy![1] = long;
    const parsed = lessonV3Schema.parse(lesson);
    const block = parsed.screens[1]!.blocks.find((item) => item.type === "check");
    expect(block && block.type === "check" && block.check.type === "mcq" ? block.check.optionWhy?.[1] : null).toBe(long);
    const example = parsed.screens[1]!.blocks.find((item) => item.type === "example");
    expect(example && example.type === "example" ? example.example.reasons : null).toHaveLength(3);
  });
});

describe("yanlış şıkta koçluk (ekran)", () => {
  it("seçilen yanlış şıkkın koçluk satırı en başta 'Senin seçimin' diye; aynı satır listede tekrar etmez", () => {
    const question = {
      text: "Kuvvet sabitken temas alanı yarıya inerse basınç ne olur?",
      options: ["İki katına çıkar", "Yarıya iner", "Değişmez"],
      multi: false,
      correct: ["İki katına çıkar"],
      explanation: "P = F / A: alan yarıya inince basınç iki katına çıkar.",
      optionWhy: [
        "Kuvvet aynı, alan yarıya indi; bölmenin sonucu iki katına çıkar.",
        "Bu şıkka gitmen çok anlaşılır, alanla basıncı aynı yönde düşündün; ama alan paydada.",
        "Ağırlık değişmediği için sabit kalacağını düşünmek doğal; ama basınç ağırlığı alana böler.",
      ],
    };
    expect(wrongPickCoaching(question.options, question.optionWhy, ["Yarıya iner"], question.correct)).toEqual([
      { letter: "B", option: "Yarıya iner", why: question.optionWhy[1] },
    ]);
    expect(wrongPickCoaching(question.options, question.optionWhy.slice(0, 2), ["Yarıya iner"], question.correct)).toEqual([]);
    function Harness() {
      const [value, setValue] = useState<string | string[]>("");
      return (
        <ExamQuizPlay questions={[question]} index={0} value={value} onChange={setValue} onContinue={() => undefined} continueLabel="Sonraki soru" />
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /Yarıya iner/ }));
    fireEvent.click(screen.getByRole("button", { name: /Kontrol et/ }));
    const coach = screen.getByTestId("quiz-coach");
    expect(coach.textContent).toContain("Senin seçimin · B");
    expect(coach.textContent).toContain("alanla basıncı aynı yönde düşündün");
    const feedback = screen.getByTestId("quiz-feedback");
    expect(feedback.textContent!.split("alanla basıncı aynı yönde düşündün").length - 1).toBe(1);
    // Koçluk açıklamadan önce gelir.
    expect(feedback.textContent!.indexOf("Senin seçimin")).toBeLessThan(feedback.textContent!.indexOf("P = F / A"));
  });
});

/** Örnek ders ekranında ilerle: giriş kartından sonra adımları geç. */
async function goToScreen(heading: string) {
  for (let guard = 0; guard < 8 && !screen.queryByRole("heading", { name: heading }); guard += 1) {
    const yanlis = screen.queryByRole("button", { name: /^Yanlış$/ });
    if (yanlis) fireEvent.click(yanlis);
    const next = screen
      .queryAllByRole("button")
      .find((button) => /Devam et|Derse başla|Başla/.test(button.textContent ?? "") && !(button as HTMLButtonElement).disabled);
    if (next) {
      await act(async () => {
        fireEvent.click(next);
      });
    }
  }
}

describe("tahtada çözümlü örnek (ekran)", () => {
  it("çözüm açılınca her adımın altında 'Neden?' satırı", async () => {
    const lesson = {
      format: 3,
      title: "Kare alanı",
      screens: [
        {
          heading: "Karenin alanı",
          concept: "Alan",
          blocks: [
            { type: "text", text: "Şöyle düşün: bir karoyu yan yana ve alt alta dizdiğinde kaç karo kullandığın alanı verir." },
            {
              type: "example",
              example: {
                prompt: "Kenarı 3 cm olan karenin alanı kaç cm²'dir?",
                solution: "A = 3 · 3 = 9 cm²",
                steps: ["A = a · a", "A = 3 · 3 = 9 cm²"],
                reasons: ["Karenin alanı kenarın kendisiyle çarpımıdır.", "Değeri koyup çarpıyoruz; birim cm² olur."],
                result: "9 cm²",
              },
            },
          ],
        },
      ],
    } as unknown as PublicLessonV3;
    render(<ExamLessonSteps lesson={lesson} closeHref="/x" />);
    await goToScreen("Karenin alanı");
    fireEvent.click(screen.getByRole("button", { name: /Önce kendin dene, sonra sonucu göster/ }));
    const why = document.querySelectorAll(".als-board-why");
    expect(why).toHaveLength(2);
    expect(why[0]!.textContent).toContain("Neden?");
    expect(why[0]!.textContent).toContain("kenarın kendisiyle çarpımıdır");
  });
});

describe("3) Kaynak notu gör", () => {
  it("hedefler belge sırasıyla, öğrencinin dilinde etiketli; tek fotoğraf yalnız adıyla", () => {
    const targets = sourceNoteTargets(TUTOR_SAMPLE_SOURCES);
    expect(targets.map((target) => target.label)).toEqual([
      "Ders notu.pdf · s.3",
      "Ders notu.pdf · s.4",
      "Basınç slaytları.pptx · Slayt 2",
      "Defter fotoğrafı.jpg",
    ]);
    expect(sourceNoteTargets([])).toEqual([]);
    const many = sourceNoteTargets([{ id: "a", name: "Kitap.pdf", pageList: Array.from({ length: 40 }, (_, i) => i + 1) }]);
    expect(many).toHaveLength(SOURCE_NOTE_TARGETS_MAX);
    expect(defaultSourceNoteIndex(targets, { documentId: TUTOR_SAMPLE_SOURCES[1]!.id, page: 2, fileName: "x" })).toBe(2);
    expect(defaultSourceNoteIndex(targets, null)).toBe(0);
    expect(previewKind("application/pdf")).toBe("pdf");
    expect(previewKind("image/jpeg")).toBe("image");
    expect(previewKind("image/heic")).toBe("text");
    expect(previewKind("application/vnd.openxmlformats-officedocument.presentationml.presentation")).toBe("text");
  });

  it("kaynaksız derste (hazır müfredat, belgesiz) düğme hiç yok", () => {
    const { container } = render(<SourceNotesButton targets={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("öğrencinin kendi fotoğrafı resim olarak, slayt metinle açılır; Esc kapatır ve odak düğmeye döner", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const photo = url.includes(TUTOR_SAMPLE_SOURCES[2]!.id);
      return new Response(
        JSON.stringify(
          photo
            ? { ok: true, page: 1, fileName: "Defter fotoğrafı.jpg", kind: "image", signedUrl: "data:image/png;base64,AAAA", text: "okunan metin" }
            : { ok: true, page: 2, fileName: "Basınç slaytları.pptx", kind: "text", signedUrl: null, text: "Slayt metni: P = F / A" },
        ),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const targets = sourceNoteTargets(TUTOR_SAMPLE_SOURCES);
    render(<SourceNotesButton targets={targets} initialIndex={3} />);
    const button = screen.getByRole("button", { name: "Kaynak notu gör" });
    fireEvent.click(button);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading").textContent).toBe("Defter fotoğrafı.jpg");
    const image = await within(dialog).findByRole("img");
    expect(image.getAttribute("src")).toBe("data:image/png;base64,AAAA");
    expect(image.getAttribute("alt")).toContain("yüklediğin hâliyle");
    fireEvent.click(within(dialog).getByRole("button", { name: "Basınç slaytları.pptx · Slayt 2" }));
    await waitFor(() => expect(within(dialog).getByText(/Slayt metni/)).toBeTruthy());
    expect(within(dialog).getByRole("button", { name: "Basınç slaytları.pptx · Slayt 2" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("ders ekranının araç satırında: kaynaklı derste var, kaynaksız derste yok", async () => {
    const { unmount } = render(
      <ExamLessonSteps lesson={TUTOR_SAMPLE_LESSON as unknown as PublicLessonV3} closeHref="/x" sourceDocs={TUTOR_SAMPLE_SOURCES} />,
    );
    await goToScreen("Basınç neye bağlı?");
    expect(document.querySelector(".als-toolbar .als-source-notes")?.textContent).toContain("Kaynak notu gör");
    unmount();
    render(<ExamLessonSteps lesson={TUTOR_SAMPLE_LESSON as unknown as PublicLessonV3} closeHref="/x" sourceDocs={[]} />);
    await goToScreen("Basınç neye bağlı?");
    expect(document.querySelector(".als-source-notes")).toBeNull();
  });
});
