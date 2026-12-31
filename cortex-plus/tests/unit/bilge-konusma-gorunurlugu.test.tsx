// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RealtimeCallScreen, type CallScreenProps } from "@/components/chat/realtime/realtime-call-screen";
import { applyCallUpdate, EMPTY_CALL_LINES } from "@/lib/tutor/realtime/call-screen";
import type { RealtimeTutorController } from "@/lib/tutor/realtime/use-realtime-tutor";

afterEach(cleanup);

const question = "Mitozda kaç hücre oluşur?";
const reply = "İki yavru hücre oluşur.";
const user = { role: "user" as const, id: "s1", text: question, final: true };
const teacher = { role: "assistant" as const, id: "o1", text: reply, upcoming: "Örneğe bakalım.", final: false };
const ask = applyCallUpdate(EMPTY_CALL_LINES, user, []);
const answer = applyCallUpdate(ask.lines, teacher, ask.userIds).lines;
const log = () => screen.getByRole("region", { name: "Konuşma dökümü" });

function call(tutor: Partial<RealtimeTutorController>, props: Partial<CallScreenProps> = {}) {
  const controller = {
    status: "listening", muted: false, reconnecting: false, imagesLeft: 3,
    getListeningState: () => "quiet", readLevels: () => ({ input: 0, output: 0 }), ...tutor,
  } as RealtimeTutorController;
  return <RealtimeCallScreen
    tutor={controller} characterName="Bilge" clockLine="00:25" notice={null} idleWarning={false}
    lines={EMPTY_CALL_LINES} settings={null} card={null}
    onType={vi.fn()} onPhoto={vi.fn()} onEnd={vi.fn()} onMinimize={vi.fn()}
    {...props}
  />;
}

describe("sesli görüşme dökümü", () => {
  it("ilk genel görüşmede örnek soru verir, eski konuşmayı veya seçili kaynağı gölgelemez", () => {
    const preview = {
      selection: "ready" as const, cost: "15 kredi / dk", detail: "Başlamadan kredi düşmez.", onStart: vi.fn(),
    };
    const initial = { preview, sourceLabel: "Genel" };
    const { rerender } = render(call({ status: "idle" }, initial));
    expect(screen.getByText(/Fotosentezi günlük hayattan/)).toBeTruthy();
    rerender(call({ status: "idle" }, { ...initial, previousMessages: [{ role: "user", content: question }] }));
    expect(screen.queryByText(/Fotosentezi günlük hayattan/)).toBeNull();
    expect(screen.getByText(question)).toBeTruthy();
    rerender(call({ status: "idle" }, { ...initial, sourceLabel: "Fizik" }));
    expect(screen.queryByText(/Fotosentezi günlük hayattan/)).toBeNull();
    expect(preview.onStart).not.toHaveBeenCalled();
  });

  it("tahta duyulan adımı izler, öğrenci yukarı kaydırınca okuduğu satırda kalır", () => {
    const { rerender } = render(call({ status: "thinking" }, { lines: ask.lines }));
    const panel = screen.getByRole("complementary", { name: "Ders tahtası" });
    Object.defineProperties(panel, { scrollHeight: { value: 400 }, clientHeight: { value: 100 } });
    rerender(call({ status: "speaking" }, { lines: answer }));
    expect(panel.scrollTop).toBeGreaterThan(0);
    expect(panel.textContent).not.toContain(teacher.upcoming);
    panel.scrollTop = 40;
    fireEvent.scroll(panel);
    const next = applyCallUpdate(answer, { ...teacher, text: reply + " " + teacher.upcoming, upcoming: "" }, ask.userIds);
    rerender(call({ status: "speaking" }, { lines: next.lines }));
    expect(panel.scrollTop).toBe(40);
    expect(panel.textContent).toContain(teacher.upcoming);
  });

  it("kesme tuşunu basılı tutmak yeni sözü bir daha kesmez", () => {
    const interrupt = vi.fn();
    render(call({ status: "speaking", interrupt }));
    const stop = screen.getByRole("button", { name: "Sözünü kes" });
    fireEvent.keyDown(stop, { key: "Enter" });
    fireEvent.keyDown(stop, { key: "Enter", repeat: true });
    expect(interrupt).toHaveBeenCalledOnce();
  });

  it("ses algılama, canlı metin ve kesinleşen söz aynı öğrencinin tek balonunda kalır", () => {
    const speaking = { getListeningState: () => "speech" as const };
    const { rerender } = render(call(speaking));
    expect(within(log()).getByText("Konuşuyorsun…")).toBeTruthy();
    rerender(call({ ...speaking, hearingPreview: question }));
    expect(log().querySelectorAll('[data-speaker="user"]')).toHaveLength(1);
    expect(log().querySelector("[data-live-hearing]")?.textContent).toContain(question);
    expect(log().textContent).not.toContain("Konuşuyorsun");
    expect(log().querySelector(".cx-call-guide")).toBeNull();
    rerender(call({ status: "thinking", hearingPreview: question, answerPreview: reply }, { lines: ask.lines }));
    expect(within(log()).getAllByText(question)).toHaveLength(1);
    expect(log().querySelector("[data-live-hearing]")).toBeNull();
    expect(within(log()).getByText(reply)).toBeTruthy();
  });

  it("söz başında seviye henüz değişmediyse bile canlı metin varken başlangıç ipucu görünmez", () => {
    render(call({ hearingPreview: question }));
    expect(log().querySelector(".cx-call-guide")).toBeNull();
    expect(within(log()).getByText(question)).toBeTruthy();
    expect(screen.getByText("Seni duyuyorum")).toBeTruthy();
  });

  it("ses kapalı veya bağlantı kesilmişse eski taslak yeni söz gibi görünmez", () => {
    const retryMicrophone = vi.fn();
    const { rerender } = render(call({ muted: true, hearingPreview: question }));
    expect(screen.getByText("Mikrofon kapalı")).toBeTruthy();
    expect(within(log()).queryByText(question)).toBeNull();
    rerender(call({ getListeningState: () => "unavailable", hearingPreview: question, pushToTalk: true, retryMicrophone }));
    expect(screen.getByText("Ses alınamıyor")).toBeTruthy();
    expect(within(log()).queryByText(question)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Yeniden bağla" }));
    expect(retryMicrophone).toHaveBeenCalledOnce();
  });

  it("ses parçaları arasında ilk cümle yinelenmez, kesildiğinde okunmayan bölüm kalkar", () => {
    const { rerender } = render(call({ status: "thinking", answerPreview: reply }, { lines: answer }));
    expect(within(log()).getAllByText(reply)).toHaveLength(1);
    expect(log().querySelector("[data-voice-preview]")).toBeNull();
    expect(within(log()).getByText(teacher.upcoming).getAttribute("aria-hidden")).toBe("true");
    const frozen = applyCallUpdate(answer, { ...teacher, final: true, upcoming: "" }, ask.userIds).lines;
    rerender(call({}, { lines: frozen }));
    expect(log().textContent).not.toContain(teacher.upcoming);
    expect(within(log()).getAllByText(reply)).toHaveLength(1);
  });

  it("seçili hazırlığı eşleşen belgeden ayırır, tahta kapanınca kaynak ve yazıya geçiş korunur", () => {
    const onType = vi.fn();
    const sourceLabel = "Biyoloji dersim";
    render(call({ status: "speaking" }, {
      lines: answer, teacherFace: true, sourceLabel, onType,
      card: { kind: "summary", title: "Mitoz", id: "c1", body: "Özet", match: { name: "Notlarım.pdf", page: 2 } },
    }));
    expect(screen.getByRole("dialog").querySelector(".cx-tface")?.getAttribute("data-teacher")).toBe("bilge");
    expect(screen.getByRole("button", { name: "Sohbet · Tahtayı kapat", description: "Eşleşen belge · Notlarım.pdf · s. 2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sohbet · Tahtayı kapat" }));
    expect(screen.getByTitle(sourceLabel)).toBeTruthy();
    expect(screen.queryByText(/Eşleşen belge/)).toBeNull();
    expect(within(log()).getByText(question)).toBeTruthy();
    expect(within(log()).getByText(reply)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yazarak sor" }));
    expect(onType).toHaveBeenCalledOnce();
  });

  it("yeniden onay istenen öğretmeni başlatmadan önce açıklar, bekleme ve hata durumunu ayırır", () => {
    const preview = {
      selectionNote: "Hesabında Bilge seçili. Bilge ile devam edebilirsin.",
      cost: "15 kredi / dk", detail: "Başlamadan kredi düşmez.", onStart: vi.fn(),
    };
    const state = (selection: "failed" | "ready" | "pending") => call({ status: "idle" }, {
      preview: { ...preview, selection }, sourceLabel: "Genel",
    });
    const { rerender } = render(state("pending"));
    expect(screen.queryByText(preview.selectionNote)).toBeNull();
    rerender(state("failed"));
    expect(screen.getByText(/Ses eşleşmezse görüşme başlamaz/)).toBeTruthy();
    rerender(state("ready"));
    expect(screen.getByText(preview.selectionNote)).toBeTruthy();
    expect(screen.getByTitle("Genel")).toBeTruthy();
    expect(preview.onStart).not.toHaveBeenCalled();
  });
});

it("K054 · dil araçları dökümü daralttığında sonda kalır, elle yukarı çıkan öğrenciyi geri çekmez", () => {
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS","on");
  try {
    const start = applyCallUpdate(EMPTY_CALL_LINES,{...user,text:"İngilizce havalimanı diyaloğu yapalım"},[]);
    const lines = applyCallUpdate(start.lines,{...teacher,final:true},start.userIds).lines;
    const view = render(call({}, {lines}));
    const node = log();
    let height = 544;
    let top = 266;
    Object.defineProperties(node,{
      scrollHeight:{value:810}, clientHeight:{get:()=>height},
      scrollTop:{get:()=>top,set:(value:number)=>{top=Math.min(value,810-height);}},
    });
    view.rerender(call({}, {lines:{...lines}}));
    height = 494;
    fireEvent.scroll(node);
    expect(top).toBe(316);
    expect(screen.getByLabelText("Konuşma ortamı")).toBeTruthy();
    top = 64;
    fireEvent.scroll(node);
    view.rerender(call({}, {lines:{...lines}}));
    expect(top).toBe(64);
    height = 514;
    fireEvent.click(screen.getByText("Son mesaja dön"));
    height = 494;
    fireEvent.scroll(node);
    expect(top).toBe(316);
    expect(screen.getByLabelText("Konuşma ortamı")).toBeTruthy();
  } finally { vi.unstubAllEnvs(); }
});
