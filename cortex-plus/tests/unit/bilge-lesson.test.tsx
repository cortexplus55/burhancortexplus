// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LessonNotebook } from "@/components/chat/realtime/lesson-notebook";
import { LessonMemorySettings } from "@/components/chat/realtime/lesson-memory-settings";
import { applyCallUpdate, EMPTY_CALL_LINES, type CallLines } from "@/lib/tutor/realtime/call-screen";
import { currentPhrase, receiveBoardCard, visibleLesson } from "@/lib/tutor/realtime/board-pages";
import { readLessonMemory, MEMORY_FIELD, styleHint } from "@/lib/tutor/realtime/lesson-memory";
import { boardTopic, lessonHints } from "@/lib/tutor/realtime/lesson-resume";
import { lessonNotebook } from "@/lib/tutor/realtime/lesson-notebook";

const formula = { id: "power", kind: "formula", title: "Üslü sayılar", body: "$3^4=81$" } as const;
function ask(lines: CallLines, text: string, id = "q1", uncertain = false) {
  return applyCallUpdate(lines, { role: "user", text, final: true, id, uncertain }, []).lines;
}
const power = receiveBoardCard(ask(EMPTY_CALL_LINES, "Üslü sayıları anlat."), formula);
const lesson = applyCallUpdate(power, { role: "assistant", id: "a", text: "Üç üzeri dört.", final: false, upcoming: "Sonuç seksen bir." }, ["q1"]).lines;
const show = (lines: CallLines) => visibleLesson(lines, lines.currentCard ?? null);
const messages = [
  { role: "user" as const, content: "Üstün sayıları anlat bana." },
  { role: "assistant" as const, content: "Dört tane üçü çarp.\n\n**Üslü sayılar**\n\n$$3^4=3\\\\times3\\\\times3\\\\times3=81$$" },
  { role: "user" as const, content: "Köklü sayıları anlat." },
  { role: "assistant" as const, content: "Dokuzun karekökü üçtür.\n\n==Karekök==: $\\sqrt{9}=3$\n\n==Salt çoğunluk==: TBMM üye tam sayısı" },
];
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Tahta sayfaları", () => {
  it.each(["Neden?", "Burayı anlamadım.", "Şuradaki 9 nereden geldi?", "Yavaş anlat.", "Bu adımı anlamadım."])("%s sözü işlemi korur", text => {
    const next = ask(lesson, text, "q2");
    expect(show(next)).toMatchObject({ card: formula, spoken: "Üç üzeri dört.", complete: false });
    expect(show(next)?.spoken).not.toContain("seksen");
    expect(next.currentCard).toBeUndefined();
  });

  it("yeni konu, geri dönme, kesin ve belirsiz temizleme", () => {
    const next = ask(lesson, "Karekökü anlat.", "q2");
    expect(show(next)?.card).toBeNull();
    const old = ask(next, "Önceki işlemi göster.", "q3");
    expect(show(old)?.card).toEqual(formula);
    expect(show(ask(old, "Tahtayı temizle.", "q4", true))?.card).toEqual(formula);
    expect(show(ask(old, "Karekökü anlat.", "q4", true))?.card).toBeNull();
    const cleared = ask(old, "Tahtayı temizle.", "q4");
    expect(show(cleared)).toBeNull();
    expect(show(ask(cleared, "Önceki işlemi göster.", "q5"))).toBeNull();
  });

  it("oluşan kısa altyazı son cümleyi izler, birim ve sözcükleri bölmez", () => {
    expect(currentPhrase("Üç taban. Dört üs.")).toBe("Dört üs.");
    expect(currentPhrase("Üç çarpı üç eşittir dokuz.", 13)).toBe("dokuz.");
    expect(currentPhrase("Dik üçgende dik kenarların kareleri toplamı hipotenüsün karesine eşittir.")).toBe("hipotenüsün karesine eşittir.");
    expect(currentPhrase("İki dokuzu çarptığımızda seksen bir sonucuna ulaşırız.")).toBe("seksen bir sonucuna ulaşırız.");
    expect(currentPhrase("3,14 × 2 = 6,28")).toBe("3,14 × 2 = 6,28");
  });
});

describe("Ders defteri ve hafıza", () => {
  it("yalnız kaydedilen adımları gösterir, konu dışı kartı taşımaz", () => {
    const notes = lessonNotebook([...messages, {role:"user", content:"Anlamadım."}]);
    expect(notes).toHaveLength(2);
    expect(notes[0].question).toBe("Üslü sayıları anlat bana.");
    expect(notes[0].steps[0]).toContain("3\\times3");
    expect(notes[1].steps).toHaveLength(1);
    expect(notes[1].revisit).toBe(true);
    expect(JSON.stringify(notes)).not.toContain("TBMM");
    const resume = vi.fn();
    render(<LessonNotebook messages={messages} onResume={resume} />);
    fireEvent.click(screen.getByText("Ders defterim"));
    expect(resume).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sesli derse devam et" }));
    expect(resume).toHaveBeenCalledOnce();
  });
  it("kayıt alanı beyaz listede, tercihsiz kullanıcıda dersler arası geçiş yok", () => {
    expect(readLessonMemory({ [MEMORY_FIELD]: { style:"custom", resume:true } })).toBeNull();
    expect(lessonHints(undefined, messages)).toMatchObject({ style:"",title:"" });
    expect(boardTopic(messages.slice(0, 2))).toBe("Üslü sayılar");
    expect(boardTopic([{role:"assistant",content:"==Telefonu 5551234567==: bilgi"}])).toBe("");
    expect(styleHint({ style: "auto", resume: false }, ["Daha basit anlat."])).toContain("adım adım");
    expect(styleHint({ style: "short", resume: false }, ["Daha basit anlat."])).toContain("kısa");
  });
  it("karşılamada son dersle ilgisiz eski kartı veya başka bir konuyu okumaz", () => {
    expect(boardTopic(messages)).toBe("Karekök");
    expect(lessonHints({ style: "auto", resume: true }, messages).title).toBe("Karekök");
    expect(boardTopic([...messages, { role: "user", content: "Hücre nedir?" },
      { role: "assistant", content: "Hücre.\\n\\n==Salt çoğunluk==: TBMM" }])).toBe("");
    expect(boardTopic([...messages, {role: "user", content: "Neden?" },
      { role: "assistant", content: "Bir kare çizelim.\\n\\n==Salt çoğunluk==: TBMM" }])).toBe("Karekök");
  });
  it("hafızayı açık onayla etkinleştirir ve hesap tercihini kalıcı kaldırır", async () => {
    const request = vi.fn(async (_url: string, init: RequestInit) => ({ ok:true, json:async () => ({ memory: JSON.parse(String(init.body ?? "null")) }) }));
    vi.stubGlobal("fetch", request);
    render(<LessonMemorySettings />);
    await screen.findByText("Ders hafızasına izin ver");
    expect(request).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText("Ders hafızasına izin ver"));
    const clear = await screen.findByText("Hafızayı kapat ve tercihimi sil");
    expect(request.mock.calls.at(-1)?.[1].body).toBe('{"style":"auto","resume":true}');
    fireEvent.click(clear);
    await screen.findByText("Ders hafızası kapatıldı.");
    expect(request.mock.calls.at(-1)?.[1].body).toBe("null");
  });
});

it.each([
  ["Kısa anlatma", ""],
  ["Adım adım anlatma.", ""],
  ["Çizerek anlatmadan açıkla.", ""],
  ["Örnek verme.", ""],
  ["Örnek istemiyorum.", ""],
  ["Kısa cevap istemiyorum.", ""],
  ["Kesirleri kısaca anlat.", "kısa"],
  ["Kesirleri özetle.", "kısa"],
  ["Kısa anlatma, örnek ver.", "somut bir örnek"],
  ["Örnek verme, adım adım anlat.", "adım adım"],
  ["Adım adım değil, çizerek anlat.", "şekillere"],
  ["Örnek ver, yok vazgeçtim, örnek verme.", ""],
])("K061 · son anlatım isteği önceki tercihten önceliklidir · %s", (line, expected) => {
  const hint = styleHint({ style: "auto", resume: true }, ["Örnek ver.", line]);
  if (expected) expect(hint).toContain(expected);
  else expect(hint).toBe("");
});
