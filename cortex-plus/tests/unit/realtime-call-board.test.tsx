// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RealtimeCallBoard } from "@/components/chat/realtime/realtime-call-board";
import type { LessonBoard } from "@/lib/tutor/realtime/live-board";

afterEach(cleanup);

const spokenBoard: LessonBoard = {
  key: "q",
  question: "Nasıl hesaplarım?",
  automatic: true,
  card: null,
  spoken: "2. adımda karelerini topla. Sonra karekökünü al.",
};

describe("sesli görüşmenin ders tahtası", () => {
  it("sıra sayısını bölmeden adımları numaralar, yalnız konuşulan son adımı vurgular", () => {
    const props = { board: spokenBoard, open: true, toggleRef: null, onToggle: vi.fn() };
    const { rerender } = render(<RealtimeCallBoard {...props} waiting />);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("2. adımda karelerini topla.");
    expect(rows[0]?.getAttribute("aria-current")).toBeNull();
    expect(rows[1]?.getAttribute("aria-current")).toBe("step");
    fireEvent.click(screen.getByRole("button", { name: "Tahtayı büyüt" }));
    expect(screen.getByRole("button", { name: "Tahtayı küçült" })).toBeTruthy();
    rerender(<RealtimeCallBoard {...props} waiting={false} />);
    expect(rows[1]?.getAttribute("aria-current")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sohbet · Tahtayı kapat" }));
    expect(props.onToggle).toHaveBeenCalledOnce();
  });

  it("özet geldiğinde konuşmayı yinelemeden kaynağı ve ilk üç maddeyi gösterir", () => {
    const board: LessonBoard = {
      ...spokenBoard,
      card: { id: "s", kind: "summary", title: "Üç aşama", body: "Hazırla\nHesapla\nKontrol et\nEk", match: { name: "Kitap", page: 3 } },
    };
    render(<RealtimeCallBoard board={board} open waiting={false} toggleRef={null} onToggle={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Üç aşama" })).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual(["1Hazırla", "2Hesapla", "3Kontrol et"]);
    expect(screen.queryByText(/karekökünü/)).toBeNull();
    expect(screen.getByText(/Eşleşen belge/).parentElement?.textContent).toContain("Kitap · s. 3");
  });

  it("yalnızca açıkça okla bağlanmış adımları akış olarak gösterir", () => {
    const renderCard = (body: string) => (
      <RealtimeCallBoard board={{ ...spokenBoard, card: { id: "a", kind: "concept", title: "Su döngüsü", body } }}
        open waiting={false} toggleRef={null} onToggle={vi.fn()} />
    );
    const { rerender } = render(renderCard("Buharlaşma → Yoğuşma → Yağış"));
    expect(screen.getByRole("list", { name: "Akış" })).toBeTruthy();
    expect(screen.getAllByRole("listitem").map(item => item.textContent)).toEqual(["Buharlaşma", "Yoğuşma", "Yağış"]);
    rerender(renderCard("Yağış ve yoğuşma"));
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText("Yağış ve yoğuşma")).toBeTruthy();
  });

  it("uzun tahtadan sohbete geçip döndüğünde aynı satırı korur", () => {
    const show = (open: boolean) => <RealtimeCallBoard board={spokenBoard} open={open} waiting={false} toggleRef={null} onToggle={vi.fn()} />;
    const { rerender } = render(show(true));
    const panel = screen.getByRole("complementary");
    Object.defineProperties(panel, { scrollHeight: { value: 480 }, clientHeight: { value: 140 } });
    panel.scrollTop = 62;
    fireEvent.scroll(panel);
    rerender(show(false));
    rerender(show(true));
    expect(screen.getByRole("complementary").scrollTop).toBe(62);
  });
});
