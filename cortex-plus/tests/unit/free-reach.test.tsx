// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { readSource } from "./helpers/node-sources";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CreditGate } from "@/components/paywall/credit-gate";
import * as freeReach from "@/lib/billing/free-reach";
import * as freeMeters from "@/lib/billing/free-meters";
import { NODE_KIND_ACTION, actionForNodeKind, creditGateCopy } from "@/lib/billing/free-reach";

/*
  19 Ekim 2026: ücretsiz öğrenci podcast'i kurup "oluştur"a basınca "Bu ders için kullanım hakkın
  doldu" ve yenilenme geri sayımı görüyordu. Hakkını hiç kullanmamış olabilirdi; podcast (12) ücretsiz
  günlük haktan (6) büyük olduğu için beklemek hiçbir şeyi değiştirmiyordu. Şimdi kapı bunu söyler,
  geri sayım göstermez; araç seçicide bu işler ücretsizde "Plus" rozetli.

  24 Ekim 2026: ücretsiz katman sayıya dayalı (haftada 3 ders, günde 3 mesaj, günde 1 fotoğraf). "Plus'ta"
  kararı fiyattan değil açık listeden (`PLUS_ONLY_ACTIONS`); fotoğraf ücretsizde açık, kendi sayacıyla.

  3 Aralık 2026 (Merkezi Kredi): paket bazlı kilit yok; Plus listeleri silindi, her iş kredisi yetene açık.
*/
const read = (path: string) => readSource(path).replace(/\r\n/g, "\n");

afterEach(cleanup);

describe("ücretsiz hakkı aşan işler", () => {
  // Merkezi Kredi (3 Aralık 2026): istemcinin eşlemesi sunucununkiyle (node/shared.ts actionForKind) aynı.
  it("eşleme düğüm rotasıyla aynı", async () => {
    const { actionForKind } = await import("@/lib/learning/node/shared");
    for (const kind of Object.keys(NODE_KIND_ACTION)) {
      expect(actionForNodeKind(kind), kind).toBe(actionForKind(kind as Parameters<typeof actionForKind>[0]));
    }
    expect(actionForNodeKind("quiz")).toBe("QUIZ_GENERATE");
    expect(actionForKind("quiz")).toBe("QUIZ_GENERATE");
  });

  it("Plus'a özel iş listesi yok (Merkezi Kredi): istemci de sunucu gibi yalnız krediye bakar", () => {
    for (const name of ["exceedsFreeDaily", "toolBeyondFreeDaily"]) expect(name in freeReach, name).toBe(false);
    for (const name of ["PLUS_ONLY_ACTIONS", "PLUS_ONLY_NODE_KINDS", "isPlusOnlyAction", "needsPlusOutsideFirstLesson"]) {
      expect(name in freeMeters, name).toBe(false);
    }
    const sources = ["src/lib/billing/free-reach.ts", "src/components/chat/chat-panel.tsx", "src/lib/teacher/auto-speak.ts"].map(read);
    for (const source of sources) expect(source).not.toMatch(/PLUS_ONLY_ACTIONS|isPlusOnlyAction|audioLocked/);
  });

  /*
    Merkezi Kredi (3 Aralık 2026, metin temizliği): kapı cümlesi kilit ("… Plus'ta") değil kredi anlatır: iş kredi
    ister, hoş geldin hediyesiyle her özellik açık, yol paket ya da süresiz Ek Kredi. Hangi işin kapıya düştüğü kilit
    mantığının işi (ayrı iş); burada yalnız cümle tutulur.
  */
  it("kapı cümlesi: 'doldu' demez, 'Plus'ta' demez; iş kredi ister, yol paket ya da Ek Kredi", () => {
    const podcast = creditGateCopy("podcast", false);
    expect(podcast.beyondFreeDaily).toBe(true);
    expect(podcast.message).toBe(
      "Podcast için kredin yetmiyor. 25 Kredi Hediye ile her özellik açık; paket ya da süresiz Ek Kredi alarak devam edebilirsin.",
    );
    expect(creditGateCopy("written_exam", false).beyondFreeDaily).toBe(true);
    const lesson = creditGateCopy("lesson", false);
    expect(lesson.beyondFreeDaily).toBe(true);
    expect(lesson.meter).toBeUndefined();
    expect(lesson.message).toContain("Ders için kredin yetmiyor.");
    expect(lesson.message).not.toMatch(/hafta|Pazartesi|hakkın bitti|Plus'ta/);
    // Her işin cümlesi aynı kalıp: işin adı + kredi; adı bilinmeyen iş "Bu çalışma".
    expect(creditGateCopy("quiz", false).message).toContain("Konu testi için kredin yetmiyor.");
    expect(creditGateCopy("gaps", false).message).toContain("Bu çalışma için kredin yetmiyor.");
    expect(creditGateCopy("podcast", true)).toEqual({
      message: "Bu dönemki Paket Kredin bitti; süresiz Ek Kredi alarak devam edebilirsin.",
      beyondFreeDaily: false,
    });
  });

  // Merkezi Kredi (3 Aralık 2026): bileşen kapısı tek pencereye bağlı ("Yetersiz Kredi"). Paket kilidi yok: kapı
  // "Plus'ta" demez, geri sayım göstermez; verilen eski cümleyi yazmaz, kendi kredi cümlesini yazar.
  it("ders sayacına düşen işin kapısı: tek pencere, 'Plus'ta' ve geri sayım yok", () => {
    render(<CreditGate open onOpenChange={() => undefined} message="Kullanım hakkın doldu." action="QUIZ_GENERATE" />);
    expect(screen.getByRole("dialog", { name: "Yetersiz Kredi" })).toBeTruthy();
    expect(screen.queryByText(/Plus'ta/)).toBeNull();
    expect(screen.queryByText(/hakkın doldu/)).toBeNull();
    expect(screen.queryByText(/yenilenir|yenilenene kadar/)).toBeNull();
    cleanup();
  });

  it("Plus'taki işin (podcast) ve sayaçlı işin (fotoğraf) kapısı da aynı pencere", () => {
    render(
      <CreditGate open onOpenChange={() => undefined} message="Podcast için kullanım hakkın doldu." action="PODCAST_GENERATE" actionLabel="Podcast" />,
    );
    expect(screen.queryByText(/Podcast Plus'ta/)).toBeNull();
    expect(screen.getByText("Bu işlem için yeterli kredin yok.")).toBeTruthy();
    cleanup();
    render(
      <CreditGate open onOpenChange={() => undefined} message="Bugünkü 1 ücretsiz fotoğraftan çözüm hakkın bitti." action="IMAGE_SOLUTION" meter="photo" />,
    );
    expect(screen.getByRole("dialog", { name: "Yetersiz Kredi" })).toBeTruthy();
    expect(screen.queryByText(/hakkın bitti/)).toBeNull();
  });

  it("kapılar iş koduyla bağlı; deneme kurulumu 'Kredin yetersiz' demiyor", () => {
    expect(read("src/components/parity/exam-node-session.tsx")).toContain("gateCopy.message");
    const solver = read("src/components/learning/question-solver.tsx");
    expect(solver).toContain(`action={paywallMeter === "chat" ? "AI_CHAT_STANDARD" : "IMAGE_SOLUTION"}`);
    expect(solver).toContain("meter={paywallMeter}");
    expect(read("src/components/learning/studio/podcast-studio.tsx")).toContain(`action="PODCAST_GENERATE"`);
    expect(read("src/components/learning/studio/oral-studio.tsx")).toContain(`action="ORAL_EXAM_GENERATE"`);
    expect(read("src/components/parity/prep-podcast-session.tsx")).toContain(`action="PODCAST_GENERATE"`);
    const mock = read("src/components/parity/mock-exam-setup.tsx");
    expect(mock).toContain(`action="PRACTICE_EXAM_GENERATE"`);
    expect(mock).not.toContain("Kredin yetersiz");
    // Merkezi Kredi: araç seçicide Plus rozeti yok.
    expect(read("src/components/parity/study-tools-hub.tsx")).not.toContain("toolBeyondFreeDaily(tool.id)");
  });
});
