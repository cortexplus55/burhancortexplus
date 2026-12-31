// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { ChatPanel } from "@/components/chat/chat-panel";
import { loadRealtimeParts } from "@/components/chat/realtime/realtime-lazy";
import { RealtimeVoiceBar } from "@/components/chat/realtime/realtime-voice-bar";
import { HomeSelectionContext } from "@/components/parity/home-selection";
import type { CockpitPrep } from "@/lib/learning/home-cockpit-model";
import { resolveVoiceSource } from "@/lib/mobile/teacher-context";
import { useRealtimeTutor, type UseRealtimeTutorOptions } from "@/lib/tutor/realtime/use-realtime-tutor";
import { VOICE_PREFS_KEY } from "@/lib/tutor/realtime/voice-prefs";
import { HOME_VOICE_EVENT } from "@/lib/ui/home-events";
import { makeVoiceClient } from "./helpers/voice-client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/ogretmen", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/platform/use-native-app", () => ({ useNativeApp: () => true }));

// Yalnız cihaz ve uçlar sahte. Gerçek seçim şeridi → ChatPanel → sesli görüşme → oturum isteği.
let client: ReturnType<typeof makeVoiceClient>;
vi.mock("@/lib/tutor/realtime/use-realtime-tutor", async (original) => {
  const real = await original<typeof import("@/lib/tutor/realtime/use-realtime-tutor")>();
  return { ...real, useRealtimeTutor: (options: UseRealtimeTutorOptions) =>
    real.useRealtimeTutor({ ...options, deps: options.deps ?? client.deps }) };
});

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const PDF = "33333333-3333-4333-8333-333333333333";
const preps = [A, B].map((id, index) => ({
  id, title: index ? "Deney B" : "Deney A", topics: [], currentTopic: 0,
})) as unknown as CockpitPrep[];

function MobileChat({ pdf }: { pdf?: string }) {
  const [prepIndex, selectPrep] = useState(0);
  return (
    <HomeSelectionContext.Provider value={{ preps, prepIndex, topicIndex: 0, selectPrep, selectTopic: vi.fn() }}>
      <ChatPanel variant="parity" composerMode="parity" hasDocuments teacherV2 teacherFace
        startGreeting="Merhaba!" initialDocumentId={pdf} fallbackPrep={{ id: A, title: "Deney A" }} />
    </HomeSelectionContext.Provider>
  );
}

beforeAll(async () => {
  await loadRealtimeParts();
}, 60_000);

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  window.localStorage.clear();
  window.localStorage.setItem(VOICE_PREFS_KEY, JSON.stringify({ voice: "cedar", speed: 1 }));
  vi.spyOn(globalThis, "fetch").mockImplementation(async input =>
    String(input).includes("/api/teacher/character")
      ? Response.json({ character: "bilge" }) : Response.json({}, { status: 404 }));
  client = makeVoiceClient();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

it.each([
  ["Genel", null, "general"],
  ["Deney B", B, "mixed"],
  ["Deney A", A, "mixed"],
] as const)("mobil mikrofon güncel seçimi kullanır • %s", async (label, prepId, sourceMode) => {
  render(<MobileChat />);
  fireEvent.click(screen.getByRole("button", { name: "Başla" }));
  fireEvent.click(await screen.findByRole("button", { name: /Bağlam: Deney A/ }));
  fireEvent.click(screen.getByRole("radio", { name: new RegExp(label) }));
  fireEvent(window, new Event(HOME_VOICE_EVENT, { cancelable: true }));
  await screen.findByText("Bilge ile konuş");
  expect(client.deps.getUserMedia).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Konuşmaya başla" }));
  await waitFor(() => expect(client.calls[0]?.body).toMatchObject({
    prepId, sourceMode, voice: "marin", requireVoiceMatch: true,
  }));
  expect(client.calls[0].body).not.toHaveProperty("documentId");
});

it("doğrudan açılan PDF'ye son çalışılan hazırlık karışmaz", async () => {
  render(<MobileChat pdf={PDF} />);
  fireEvent(window, new Event(HOME_VOICE_EVENT, { cancelable: true }));
  await screen.findByText("Bilge ile konuş");
  fireEvent.click(screen.getByRole("button", { name: "Konuşmaya başla" }));
  await waitFor(() => expect(client.calls[0]?.body).toMatchObject({ prepId: null, documentId: PDF, sourceMode: "mixed" }));
});

it("sabit hazırlığın kendi kaynağı, yalnızca belge kilidi ve genel başlangıç birbirinden ayrılır", () => {
  expect(resolveVoiceSource({ prepId: B, contextPrepId: A, documentId: PDF, documentsOnly: true }))
    .toMatchObject({ prepId: B, documentId: PDF, sourceMode: "only" });
  expect(resolveVoiceSource({ documentsOnly: false })).toEqual({
    prepId: null, documentId: null, sourceMode: "general", sourceLabel: "Genel",
  });
});

it("mikrofon izni beklenirken ses, sohbet ve kaynak değişmez", async () => {
  const permission = Promise.withResolvers<MediaStream>();
  const deps = { ...client.deps, getUserMedia: () => permission.promise };
  const { result, rerender } = renderHook((p: UseRealtimeTutorOptions) => useRealtimeTutor({ ...p, deps }), {
    initialProps: { prepId: A, voice: "marin", conversationId: B, sourceMode: "mixed" } as UseRealtimeTutorOptions,
  });
  let starting!: Promise<void>;
  act(() => { starting = result.current.start(); });
  rerender({ prepId: B, voice: "cedar", conversationId: null, sourceMode: "only", documentId: PDF });
  await act(async () => {
    permission.resolve(await client.deps.getUserMedia!({ audio: true }));
    await starting;
  });
  expect(client.calls[0].body).toMatchObject({ prepId: A, voice: "marin", conversationId: B, sourceMode: "mixed" });
  expect(client.calls[0].body).not.toHaveProperty("documentId");
});

it("hesap seçimi değişmişse mikrofon kapanır, ücret başlamaz, yeni öğretmeni yeniden onaylatır", async () => {
  client = makeVoiceClient({ createStatus: 409, create: { ok: false, code: "voice_changed", voice: "coral" } });
  render(<RealtimeVoiceBar confirmStart fullscreen onTranscript={vi.fn()} onEnded={vi.fn()} />);
  await screen.findByText("Bilge ile konuş");
  fireEvent.click(screen.getByRole("button", { name: "Konuşmaya başla" }));
  await screen.findByText("Duru ile konuş");
  expect(client.calls).toHaveLength(1);
  expect(client.track.stop).toHaveBeenCalledOnce();
  expect(client.captures[0].closed).toBe(true);
  expect(screen.getByText(/Kredi düşmedi/)).toBeTruthy();
});

it.each([
  ["Oran", "6. sınıf", null, "Aras", "cedar"],
  ["Tarih", "11. sınıf", null, "Duru", "coral"],
  ["Fotosentez", "12. sınıf", null, "Bilge", "marin"],
  ["Matematik", "6. sınıf", "bilge", "Bilge", "marin"],
  ["Biyoloji", "10. sınıf", "duru", "Duru", "coral"],
] as const)("K052 • %s, %s, tercih %s → %s, tek onay ve tek oturum", async (topic, gradeLevel, favorite, name, voice) => {
  const get = vi.mocked(globalThis.fetch).mockImplementation(async () =>
    Response.json(favorite ? { character: favorite } : { character: "bilge", automatic: true }));
  const props = { prepId: A, conversationId: B, gradeLevel, sourceMode: "mixed" as const, confirmStart: true,
    fullscreen: true, onTranscript: vi.fn(), onEnded: vi.fn() };
  const view = render(<RealtimeVoiceBar {...props} sourceLabel={topic} />);
  await screen.findByText(name + " ile konuş");
  expect(client.deps.getUserMedia).not.toHaveBeenCalled();
  expect(client.calls).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Konuşmaya başla" }));
  await waitFor(() => expect(client.calls[0]?.body).toMatchObject({
    prepId: A, conversationId: B, sourceMode: "mixed", voice, requireVoiceMatch: true,
  }));
  view.rerender(<RealtimeVoiceBar {...props} sourceLabel="Tarih ve edebiyat" />);
  expect(client.calls.filter(c => c.url.endsWith("/realtime-session"))).toHaveLength(1);
  expect(get.mock.calls.filter(([url]) => String(url).includes("/teacher/character"))).toHaveLength(1);
  if (!favorite) expect(JSON.parse(localStorage.getItem(VOICE_PREFS_KEY)!).voice).toBe("cedar");
});

it("K052 • elle seçimden sonra yazıya dönüşte eski yanıtın yüzü ve kaynağı korunur, yeni öğretmen değişir", async () => {
  vi.mocked(globalThis.fetch).mockImplementation(async (input, init) =>
    String(input).includes("/api/teacher/character")
      ? Response.json(init?.method === "PATCH" ? { ok: true, character: "duru" } : { character: "bilge", automatic: true })
      : Response.json({}, { status: 404 }));
  const view = render(<ChatPanel variant="parity" composerMode="parity" teacherV2 teacherFace
    hasDocuments initialDocumentTitle="Oran.pdf" initialDocumentId={PDF} initialConversationId={B}
    gradeLevel="6. sınıf" initialMessages={[{ role: "user", content: "Önce hangisi?" },
      { role: "assistant", content: "Önce sarı balonları say." }]} />);
  const identity = () => view.container.querySelector(".cx-v3-identity")?.getAttribute("data-teacher");
  expect(identity()).toBe("aras");
  fireEvent(window, new Event(HOME_VOICE_EVENT, { cancelable: true }));
  await screen.findByText("Aras ile konuş");
  fireEvent.click(screen.getByRole("button", { name: "Ses ayarları" }));
  expect(screen.getByRole("dialog", { name: "Ses ayarları" }).textContent).toContain("somut nesnelerle");
  fireEvent.click(screen.getByRole("radio", { name: /^Duru/ }));
  await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith("/api/teacher/character",
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ character: "duru" }) })));
  fireEvent.keyDown(document, { key: "Escape" });
  await screen.findByText("Duru ile konuş");
  expect(screen.getByText(/Kaynak · Oran.pdf/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Yazıyla devam et" }));
  await waitFor(() => expect(identity()).toBe("duru"));
  expect(screen.getByText("Önce hangisi?")).toBeTruthy();
  expect(screen.getByText("Önce sarı balonları say.")).toBeTruthy();
  expect(view.container.querySelector(".cx-v3-turn--teacher .cx-tface")?.getAttribute("data-teacher")).toBe("aras");
  expect(client.calls).toHaveLength(0);
});

it.each([
  [null, "Duru", "coral"],
  ["bilge", "Bilge", "marin"],
] as const)("K052 · dosyasız sohbette son soru sürer, seyahat önerisi favorinin önüne geçmez · %s", async (favorite, name, voice) => {
  vi.mocked(globalThis.fetch).mockImplementation(async () =>
    Response.json(favorite ? { character: favorite } : { character: "bilge", automatic: true }));
  render(<ChatPanel variant="parity" composerMode="parity" teacherV2 teacherFace
    hasDocuments={false} teacherCharacterId={favorite} gradeLevel="6. sınıf" initialConversationId={B}
    initialMessages={[{ role: "user", content: "Seyahat için İngilizce öğrenmek istiyorum." },
      { role: "assistant", content: "Bilet istemeyi deneyelim." }, { role: "user", content: "Ticket ne demek?" },
      { role: "assistant", content: "Ticket bilet demek." }]} />);
  fireEvent(window, new Event(HOME_VOICE_EVENT, { cancelable: true }));
  await screen.findByText(name + " ile konuş");
  fireEvent.click(screen.getByRole("button", { name: "Ses ayarları" }));
  expect(screen.getByRole("dialog", { name: "Ses ayarları" }).textContent).toContain("yolculuktan basit günlük örneklerle");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(client.calls).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Konuşmaya başla" }));
  await waitFor(() => expect(client.calls[0]?.body).toMatchObject({
    conversationId: B, voice, sourceMode: "general", requireVoiceMatch: true,
  }));
  expect(client.calls[0].body).not.toHaveProperty("documentId");
});
