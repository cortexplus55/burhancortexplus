// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { ChatPanel } from "@/components/chat/chat-panel";
import { loadRealtimeParts } from "@/components/chat/realtime/realtime-lazy";
import { requestSolve } from "@/lib/solve/solve-client";
import { dispatchComposerAttach } from "@/lib/student/composer-bridge";
import { HOME_VOICE_EVENT } from "@/lib/ui/home-events";
import type { UseRealtimeTutorOptions } from "@/lib/tutor/realtime/use-realtime-tutor";
import { makeVoiceClient } from "./helpers/voice-client";

const CHAT = "11111111-1111-4111-8111-111111111111";
const PDF = "22222222-2222-4222-8222-222222222222";
const PREP = "33333333-3333-4333-8333-333333333333";
const NEW = "44444444-4444-4444-8444-444444444444";
let native = false;
let client: ReturnType<typeof makeVoiceClient>;
const typed: Record<string, unknown>[] = [];

vi.mock("@/lib/solve/solve-client", async original => ({
  ...await original<typeof import("@/lib/solve/solve-client")>(), requestSolve: vi.fn(async () => undefined),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/ogretmen", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/platform/use-native-app", () => ({ useNativeApp: () => native }));
vi.mock("@/lib/tutor/realtime/use-realtime-tutor", async (original) => {
  const real = await original<typeof import("@/lib/tutor/realtime/use-realtime-tutor")>();
  return { ...real, useRealtimeTutor: (options: UseRealtimeTutorOptions) =>
    real.useRealtimeTutor({ ...options, deps: client.deps }) };
});

beforeAll(async () => { await loadRealtimeParts(); }, 60_000);
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  window.localStorage.clear();
  native = false;
  typed.length = 0;
  client = makeVoiceClient();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (String(input).includes("/api/ai/chat")) {
      typed.push(JSON.parse(String(init?.body)));
      return new Response("Birlikte bakalım.", { headers: { "X-Conversation-Id": CHAT } });
    }
    if (String(input).includes("/api/teacher/character")) return Response.json({ character: "bilge" });
    return Response.json({}, { status: 404 });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function panel(props: Partial<ComponentProps<typeof ChatPanel>> = {}) {
  return <ChatPanel variant="parity" composerMode="parity" hasDocuments teacherV2 teacherFace
    startGreeting="Merhaba!" initialConversationId={CHAT}
    initialMessages={[{ role: "user", content: "Önceki soru" }, { role: "assistant", content: "Önceki yanıt" }]}
    fallbackPrep={{ id: PREP, title: "Başka bir hazırlık" }} {...props} />;
}

async function sendText() {
  const textbox = screen.getByRole("textbox");
  fireEvent.change(textbox, { target: { value: "Konuyu açıkla." } });
  fireEvent.keyDown(textbox, { key: "Enter" });
  await screen.findByText("Birlikte bakalım.");
}

async function call(label: string) {
  if (native) fireEvent(window, new Event(HOME_VOICE_EVENT, { cancelable: true }));
  else fireEvent.click(screen.getByRole("button", { name: "Konuş" }));
  await screen.findByText("Kaynak · " + label);
  expect(client.deps.getUserMedia).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Konuşmaya başla" }));
  await waitFor(() => expect(client.calls[0]?.body).toBeDefined());
  return client.calls[0].body;
}

it.each([true, false])("geçmişin belge kilidi yazıdan sese geçerken korunur · mobil %s", async mobile => {
  native = mobile;
  render(panel({ initialDocumentId: PDF, initialDocumentTitle: "Ders.pdf", initialDocumentsOnly: true }));
  await sendText();
  expect(typed[0]).toMatchObject({ conversationId: CHAT, imageDocumentId: PDF, documentsOnly: true, useDocuments: true });
  expect(typed[0]).not.toHaveProperty("contextPrepId");
  expect(await call("Ders.pdf")).toMatchObject({ conversationId: CHAT, documentId: PDF, prepId: null, sourceMode: "only" });
});

it("geçmişte belge seçimi yoksa son çalışılan hazırlığı kendiliğinden eklemez", async () => {
  render(panel());
  await sendText();
  expect(typed[0]).not.toHaveProperty("contextPrepId");
  expect(await call("Genel")).toMatchObject({ sourceMode: "general", prepId: null });
});

it("telefonda Genel seçimi hem belgeyi hem hazırlığı kaldırır", async () => {
  native = true;
  render(panel({ initialConversationId: undefined, initialMessages: [], initialDocumentId: PDF, initialDocumentTitle: "Ders.pdf" }));
  fireEvent.click(screen.getByRole("button", { name: "Başla" }));
  fireEvent.click(await screen.findByRole("button", { name: /Bağlam: Ders.pdf/ }));
  fireEvent.click(screen.getByRole("radio", { name: /Genel/ }));
  await sendText();
  expect(typed[0]).not.toHaveProperty("imageDocumentId");
  expect(typed[0]).not.toHaveProperty("contextPrepId");
  const body = await call("Genel");
  expect(body).toMatchObject({ sourceMode: "general", prepId: null });
  expect(body).not.toHaveProperty("documentId");
});

it("başka belgeye aynı sayfadan geçişte eski kilit ve kimlik kalmaz", async () => {
  const { rerender } = render(panel({ initialDocumentId: PDF, initialDocumentsOnly: true }));
  rerender(panel({ initialDocumentId: NEW, initialDocumentTitle: "Yeni.pdf" }));
  expect(await call("Yeni.pdf")).toMatchObject({ documentId: NEW, prepId: null, sourceMode: "mixed" });
});

it.each([true, false])("eksik kaynak için seçim bekler, Genel’e izin verildiğinde başlar · mobil %s", async mobile => {
  native = mobile;
  render(panel({ initialDocumentUnavailable: true }));
  expect(screen.getByText("Önceki soru")).toBeTruthy();
  expect(screen.getByText(/Seçtiğin belgeye erişemedim/)).toBeTruthy();
  fireEvent(window, new Event(HOME_VOICE_EVENT, { cancelable: true }));
  fireEvent.click(screen.getByRole("button", { name: "Konuş" }));
  expect(screen.queryByText("Konuşmaya başla")).toBeNull();
  expect(client.calls).toHaveLength(0);
  expect(client.deps.getUserMedia).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Genel’e geç" }));
  expect(await call("Genel")).toMatchObject({ prepId: null, sourceMode: "general" });
});

it.each([true, false])("yeni yükleme eski kilit veya erişim uyarısını taşımıyor · eksik %s", async missing => {
  render(panel(missing ? { initialDocumentUnavailable: true } :
    { initialDocumentId: PDF, initialDocumentTitle: "Eski.pdf", initialDocumentsOnly: true }));
  act(() => dispatchComposerAttach({ type: "remote", doc: { documentId: NEW, fileName: "Yeni.pdf" } }));
  fireEvent(window, new Event(HOME_VOICE_EVENT, { cancelable: true }));
  expect(screen.queryByText("Konuşmaya başla")).toBeNull();
  await sendText();
  expect(typed[0]).toMatchObject({ imageDocumentId: NEW, useDocuments: true, documentsOnly: false });
  expect(typed[0]).not.toHaveProperty("contextPrepId");
  expect(screen.queryByText(/Seçtiğin belgeye erişemedim/)).toBeNull();
  expect(await call("Seçili belge")).toMatchObject({ documentId: NEW, prepId: null, sourceMode: "mixed" });
});

it("masaüstü kaynak menüsünde Genel sohbet seçilince belge artık yazılı isteğe eklenmez", async () => {
  render(panel({ teacherV2: false, initialDocumentId: PDF, initialDocumentsOnly: true }));
  fireEvent.click(screen.getByRole("button", { name: "Kaynak: Yalnızca belgem" }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: /Genel sohbet/ }));
  await sendText();
  expect(typed[0]).not.toHaveProperty("imageDocumentId");
  expect(typed[0]).not.toHaveProperty("contextPrepId");
  expect(typed[0]).toMatchObject({ useDocuments: false, documentsOnly: false });
});

it("tek seferlik fotoğraf kendi isteğiyle sınırlı kalır, sesli ders önceki belgeyi korur", async () => {
  render(panel({ initialDocumentId: PDF, initialDocumentsOnly: true, initialDocumentTitle: "Ders.pdf" }));
  act(() => dispatchComposerAttach({ type: "remote", doc: { documentId: NEW, fileName: "Kare.jpg" } }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Çözümümü kontrol et" })); });
  expect(requestSolve).toHaveBeenCalledWith(expect.objectContaining({ documentId: NEW, intent: "check" }), expect.any(Function));
  await sendText();
  expect(typed[0]).toMatchObject({ imageDocumentId: PDF, useDocuments: true, documentsOnly: true });
  expect(await call("Ders.pdf")).toMatchObject({ documentId: PDF, sourceMode: "only", prepId: null });
});
