// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LessonVisual, hasLessonVisual } from "@/components/chat/realtime/lesson-visual";
import { lessonDiagram } from "@/lib/tutor/realtime/lesson-visual";
import type { LessonBoard } from "@/lib/tutor/realtime/live-board";
import type { BoardCardKind } from "@/lib/tutor/realtime/config";

afterEach(cleanup);

function lesson(body: string, kind: BoardCardKind = "formula", title = "Tahta"): LessonBoard {
  return { key: "q", automatic: true, spoken: "", complete: true, question: "Üslü sayılar nedir?", card: { id: "step", title, kind, body } };
}

describe("Bilge’nin sesle ilerleyen çizimleri", () => {
  it("sesle ilerler, görünmeyen sonucu veya sorudaki sayıyı erken yazmaz, dokunulan adımı bildirir", () => {
    const update = vi.fn();
    const board = lesson(String.raw`$3^4=3\\times3\\times3\\times3=81$`);
    const view = (spoken: string, complete = false) => <LessonVisual board={{ ...board, spoken, complete }} onPoint={update} />;
    const { rerender } = render(view("Üç üzeri dört."));
    expect(screen.getByRole("img", { name: "Taban 3, üs 4" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /3 × 3/ })).toBeNull();
    rerender(view("Dört tane üç yazalım."));
    expect(screen.getByRole("button", { name: /3 × 3 × 3 × 3/ })).toBeTruthy();
    expect(screen.queryByText("9 × 9")).toBeNull();
    rerender(view("Şimdi ikişer gruplayalım."));
    fireEvent.click(screen.getByText("9 × 9"));
    expect(update).toHaveBeenCalledWith("9 × 9");
    expect(screen.getByRole("button", { name: /9 × 9/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("button", { name: /81/ })).toBeNull();
    rerender(view("Sonuç seksen bir.", true));
    expect(screen.getByRole("button", { name: /3 üzeri 4 = 81/ })).toBeTruthy();
  });

  it.each(["$2^{5}=32$", "5³=125", "9^2=9·9", "12^2=144"])("küçük tam sayıların üslerini doğrular, %s", eq => {
    expect(lessonDiagram(lesson(eq))?.kind).toBe("power");
  });
  it.each(["2^3=6", "2^3=2×2=8", "1^4=1×1", "0^0", "-3^2", "3^{17}", "√8=2", "√9=-3", "√9=±3", "√10000", "$a^2+b^2=c^2$", "y=2x^2+5x", "y=x/2", "y=x^3"])("çelişkili veya desteklenmeyen %s ifadesinden şekil uydurmaz", eq => {
    expect(hasLessonVisual(lesson(eq))).toBe(false);
  });

  it("öğrencinin sorusundan şekil çıkarmaz, kart gelmeden öğretmenin söylediği üs gösterimini başlatır", () => {
    const noCard = { ...lesson(""), complete: false, question: "3^4 kaç?", card: null };
    expect(lessonDiagram(noCard)).toBeNull();
    expect(lessonDiagram({ ...noCard, spoken: "Mesela üç üzeri dört." })).toEqual({ kind: "power", base: 3, exponent: 4 });
    expect(lessonDiagram({ ...noCard, spoken: "Eksi üç üzeri dört." })).toBeNull();
    expect(lessonDiagram({ ...noCard, spoken: "On iki üzeri üç." })).toBeNull();
    expect(lessonDiagram({ ...noCard, spoken: "Karekök dokuz." })).toEqual({ kind: "root", side: 3, area: 9 });
  });

  it("ipucunda ve kavrama sorusunda sonucu erkenden göstermez", () => {
    const board = { ...lesson("3^4=81"), question: "Sadece ipucu ver." };
    const { rerender } = render(<LessonVisual board={board} />);
    expect(screen.queryByText(/81/)).toBeNull();
    rerender(<LessonVisual board={{ ...board, question: "Beni yokla", card: null, spoken: "Üç üzeri dört kaç eder?" }} />);
    expect(screen.queryByText(/81/)).toBeNull();
  });

  it("işaretli karekök adımını temizleyince vurguyu kaldırır", () => {
    const show = (selected: string | null) => <LessonVisual board={lesson("√9=3")} onPoint={() => {}} selected={selected} />;
    const { rerender } = render(show("3 × 3 = 9"));
    expect(screen.getByRole("button", { pressed: true }).getAttribute("aria-label")).toContain("3 × 3 = 9");
    rerender(show(null));
    expect(screen.queryByRole("button", { pressed: true })).toBeNull();
  });

  it("karekökün alanını birim karelere ayırır, kare sayısını sınırlar", () => {
    const { container } = render(<LessonVisual board={lesson(String.raw`$\sqrt{16}=4$`)} />);
    expect(container.querySelectorAll("rect")).toHaveLength(16);
    expect(screen.getByText("√16 = 4")).toBeTruthy();
  });

  it.each([["$y=2x+1$", "(-2, -3)", "(2, 5)"], ["$f(x)=-x^{2}+1$", "(-2, -3)", "(2, -3)"]])("fonksiyonun işaretlerini ve koordinatlarını korur, %s", (eq, left, right) => {
    render(<LessonVisual board={lesson(eq)} />);
    expect(screen.getByRole("img", { name: /grafiği/u })).toBeTruthy();
    expect(screen.getByText(left)).toBeTruthy();
    expect(screen.getByText(right)).toBeTruthy();
  });

  it("net kuvveti ivmeyle aynı yönde işaretler", () => {
    render(<LessonVisual board={lesson("$F=ma$")} />);
    expect(screen.getByRole("img", { name: /Net kuvvet ve ivme/u })).toBeTruthy();
  });

  it.each([
    ["Nöron", "Dendrit: Girdi\nAkson: İletim", "neuron"],
    ["Hayvan hücresi", "Çekirdek: DNA\nMitokondri: ATP", "animal"],
    ["Bitki hücresi", "Kloroplast: Fotosentez\nKoful: Depolama", "plant"],
    ["Türkiye’nin iklimleri", "Karadeniz: Yağışlı\nAkdeniz: Yazları kurak", "turkey"],
    ["Fotosentez", "Karbondioksit: Girdi\nOksijen: Ürün", "leaf"],
  ])("özet satırlarını yerel çizimle eşler, %s", (title, body, asset) => {
    const board = lesson(body, "summary", title);
    expect(lessonDiagram(board)).toMatchObject({ kind: "terms", asset });
    const { container } = render(<LessonVisual board={board} />);
    expect(container.querySelectorAll("svg circle")).toHaveLength(2);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("zaman, terim, çeviri ve adımları güvenilir işaretlerle ayırır", () => {
    expect(lessonDiagram(lesson("1519: Yolculuk\n1522: Dönüş", "summary"))?.kind).toBe("timeline");
    expect(lessonDiagram(lesson("Hak: Yetki\nÖdev: Yükümlülük", "summary"))?.kind).toBe("terms");
    expect(lessonDiagram(lesson("I like tea = Çayı severim", "concept", "İngilizce"))?.kind).toBe("translation");
    expect(lessonDiagram(lesson("a = b", "concept", "Denklem"))).toBeNull();
    const board = lesson("Buharlaşma → Yoğuşma → Yağış", "concept", "Su döngüsü");
    const { rerender } = render(<LessonVisual board={{ ...board, complete: false, spoken: "Buharlaşma ve yoğuşma." }} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    rerender(<LessonVisual board={board} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(lessonDiagram(lesson("<script> → Örnek", "concept"))).toBeNull();
  });
});
