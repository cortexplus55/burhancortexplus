import { describe, expect, it } from "vitest";
import { applyCallUpdate, EMPTY_CALL_LINES } from "@/lib/tutor/realtime/call-screen";
import { asksForExplanation, lessonBoard } from "@/lib/tutor/realtime/live-board";
import type { BoardCard } from "@/lib/tutor/realtime/config";

describe("öğretmen tahtası", () => {
  it.each(["Neden gökyüzü mavi", "Dörtte iki kaç eder?", "Mitozu açıkla", "Merhaba, ses dalgası nedir?", "Örnek ver", "3 + 4", "Bana basıncı anlatır mısın"])("%s sorulunca tahtada başlar", (cue) => {
    expect(asksForExplanation(cue)).toBe(true);
  });
  it.each(["Merhaba!", "Mikrofonum çalışıyor mu?", "Beni duyuyor musunuz?", "5 kart oluşturabilir misin?", "Bilge beni duyuyor musun?", "Sesim geliyor mu?", "Sağ ol", "Dur!", "Tamam", "Nasılsın?", "Devam et"])("%s ifadesi için tahta açılmaz", (cue) => {
    expect(asksForExplanation(cue)).toBe(false);
  });

  it("kart ve açıklama sadece doğru soruya bağlanır, araya girince önceki içerik kalkar", () => {
    const card: BoardCard = { id: "k", title: "İlk konu", kind: "concept", body: "Açıklama" };
    const question = { id: "first", text: "Yoğunluk nedir?", role: "user" as const, final: true };
    const first = applyCallUpdate(EMPTY_CALL_LINES, question, []);
    const next = applyCallUpdate({ ...first.lines, currentCard: card }, {
      id: "a", role: "assistant", text: "Kütleyi", upcoming: "hacme böl.", final: false,
    }, first.userIds);
    expect(lessonBoard(next.lines, null)).toMatchObject({ key: "first", spoken: "Kütleyi", automatic: true });
    expect(next.lines.currentCard).toEqual(card);
    const second = applyCallUpdate(next.lines, { ...question, id: "other", text: "Neden?" }, next.userIds);
    expect(second.lines.currentCard).toBeUndefined();
    expect(lessonBoard(second.lines, null)).toMatchObject({ key: "other", spoken: "", card: null });
    const thanks = applyCallUpdate(second.lines, { ...question, id: "thanks", text: "Teşekkürler" }, second.userIds);
    expect(lessonBoard(thanks.lines, null)).toBeNull();
  });
});
