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

function orderCards(message = "Bu PDF’den 5 kart hazırla") {
  const textbox = screen.getByRole("textbox");
  fireEvent.change(textbox, { target: { value: message } });
  fireEvent.keyDown(textbox, { key: "Enter" });
}

const orders = () => vi.mocked(globalThis.fetch).mock.calls
  .filter(([path]) => path === "/api/tutor/study-deck")
  .map(([, init]) => JSON.parse(String(init?.body)));

it.each([
  ["Mitozdan 5 kart hazırla", "Kart üretimi onayı", "Vazgeçtim."],
  ["Mitozdan 5 kart hazırla", "Kart üretimi onayı", "İptal"],
  ["Mitozdan podcast hazırla", "Podcast isteği", "Hayır, teşekkürler."],
])("bekleyen tekliften yazıyla vazgeçmek sohbet veya üretim başlatmaz · %s / %s / %s", async (message, group, refusal) => {
  render(panel());
  await act(async () => orderCards(message));
  expect(screen.getByRole("group", { name: group })).toBeTruthy();
  await act(async () => orderCards(refusal));
  expect(screen.queryByRole("group", { name: group })).toBeNull();
  expect(typed).toHaveLength(0);
  expect(orders()).toHaveLength(0);
  expect(vi.mocked(globalThis.fetch).mock.calls.some(([path, init]) =>
    path === "/api/learning/podcast/generate" && init?.method === "POST")).toBe(false);
  await sendText();
  expect(typed).toHaveLength(1);
});

it("açık yeni talebi veya teklif yokken yazılan sözü iptal saymaz", async () => {
  render(panel());
  await act(async () => orderCards("İptal"));
  await screen.findByText("Birlikte bakalım.");
  expect(typed).toHaveLength(1);
  await act(async () => orderCards("Mayozdan 5 kart hazırla"));
  await act(async () => orderCards("Boş ver, mitozdan beş kart hazırla"));
  expect(screen.getByRole("group", { name: "Kart üretimi onayı" }).textContent).toContain("mitoz");
  expect(typed).toHaveLength(1);
  expect(orders()).toHaveLength(0);
});

async function confirmOrder() {
  const before = orders().length;
  const button = await screen.findByRole("button", { name: /5 kart hazırla · 3 Kredi/ });
  expect(orders()).toHaveLength(before);
  fireEvent.click(button);
  fireEvent.click(button);
}

it.each([true, false])("seçili PDF'den kart isteği ayrı bir sohbet ücreti veya eski bağlam taşımaz · yalnız %s", async only => {
  render(panel({ initialDocumentId: PDF, initialDocumentsOnly: only }));
  orderCards();
  await confirmOrder();
  await waitFor(() => expect(orders()).toHaveLength(1));
  expect(orders()[0]).toEqual({
    message: "Bu PDF’den 5 kart hazırla", history: [], documentId: PDF, operationId: expect.any(String), approvedCredits: 3,
  });
  expect(typed).toHaveLength(0);
  await screen.findByText(/Sonuç doğrulanamadı/);
  orderCards();
  await confirmOrder();
  await waitFor(() => expect(orders()).toHaveLength(2));
  expect(orders()[1]).toEqual(orders()[0]);
});

it("aynı mesaj yeni ekle gönderilince eski PDF ve işlem kullanılmaz", async () => {
  render(panel({ initialDocumentId: PDF }));
  orderCards();
  await confirmOrder();
  await screen.findByText(/Sonuç doğrulanamadı/);
  act(() => dispatchComposerAttach({ type: "remote", doc: { documentId: NEW, fileName: "Yeni.pdf" } }));
  orderCards();
  await confirmOrder();
  await waitFor(() => expect(orders()).toHaveLength(2));
  expect(orders()[1]).toMatchObject({ documentId: NEW, history: [] });
  expect(orders()[1].operationId).not.toBe(orders()[0].operationId);
  expect(typed).toHaveLength(0);
});

it("hazırlığın seçili PDF'si ile çift Enter tek istek ve ekranda beş kart verir", async () => {
  const original = vi.mocked(globalThis.fetch).getMockImplementation()!;
  vi.mocked(globalThis.fetch).mockImplementation((path, init) => path === "/api/tutor/study-deck"
    ? Promise.resolve(Response.json({
        kind: "flashcards", setId: NEW, topic: "Ders.pdf", credits: 3,
        cards: Array.from({ length: 5 }, (_, i) => ({ front: "Deney " + (i + 1), back: "Ölçüm " + i })),
      }))
    : original(path, init));
  render(panel({ initialDocumentId: PDF, initialDocumentTitle: "Ders.pdf", prepId: PREP }));
  const box = screen.getByRole("textbox");
  fireEvent.change(box, { target: { value: "Bu PDF’den 5 kart hazırla" } });
  expect(screen.getByText(/5 kartlık set/).textContent).toContain("Ders.pdf · 5 kartlık set");
  fireEvent.keyDown(box, { key: "Enter" });
  fireEvent.keyDown(box, { key: "Enter" });
  await confirmOrder();
  await screen.findByText("5 bilgi kartın hazır.");
  expect(screen.getByText("Deney 1")).toBeTruthy();
  expect(orders()).toEqual([{ message: "Bu PDF’den 5 kart hazırla", documentId: PDF, prepId: PREP,
    operationId: expect.any(String), history: [], approvedCredits: 3 }]);
  expect(typed).toHaveLength(0);
});

it.each(["Bu PDF’den 5 kart hazırla", "Bu PDF’den 5 veya 7 kart hazırla", "A.pdf’den 5 kart hazırla"])(
  "açık PDF veya tek bir sayı yoksa soru sorar, sohbete ücretli geçiş yok · %s", async text => {
    render(panel());
    orderCards(text);
    await screen.findByText(text === "Bu PDF’den 5 kart hazırla" ? "5 kart için bir PDF seçer misin?" : /PDF.*seç.*\?/);
    expect(typed).toHaveLength(0);
    expect(orders()).toHaveLength(0);
  },
);

it.each([true, false])("K051 · telefonda PDF onayı doğrudan düzenlenebilir öğretmen taslağını açar · v2 %s", async teacherV2 => {
  native = true;
  const initialStudyPrompt = "Bu PDF’yi sınavsız öğrenmek istiyorum.";
  const { container } = render(panel({
    teacherV2, initialConversationId: undefined, initialMessages: [],
    initialDocumentId: PDF, initialDocumentTitle: "Ders.pdf", initialPdfIntro: true, initialStudyPrompt,
    mobileHome: <div>İlk notunu yükle</div>, homeCockpit: <div>Başka bir hazırlık</div>,
  }));
  expect(container.querySelector(".cxm-home-stage, .cx-home-stage")).toBeNull();
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(initialStudyPrompt);
  if (teacherV2) expect(screen.getByRole("button", { name: /Bağlam: Ders.pdf/ })).toBeTruthy();
  expect(typed).toHaveLength(0);
  expect(client.deps.getUserMedia).not.toHaveBeenCalled();
  await sendText();
  expect(typed).toHaveLength(1);
  expect(typed[0]).toMatchObject({ message: "Konuyu açıkla.", imageDocumentId: PDF, pdfIntro: true, useDocuments: true });
  expect(typed[0]).not.toHaveProperty("contextPrepId");
  expect(typed[0]).not.toHaveProperty("welcomeAnswer");
});

it("K005/K008 · ilk plandan eklenen hazır PDF onaylanınca taslak gizlenmez, diğer sınava bağlanmaz", async () => {
  native = true;
  const { samplePrompt } = await import("@/lib/platform/guest-plan-transfer");
  const request = samplePrompt("sample-v1:genel::rank");
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
  const previous = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation((url, options) =>
    String(url) === "/api/documents/preflight" ? Promise.resolve(Response.json({completedPdf:true})) : previous(url, options));
  const {container} = render(panel({
    generalUpload:"teacher", initialMessages:[], initialConversationId:undefined, initialStudyPrompt:request,
    mobileHome:<div>Önceki sınav</div>, homeCockpit:<div>Başka bir hazırlık</div>,
  }));
  await act(async () => dispatchComposerAttach({type:"remote",doc:{documentId:PDF,fileName:"Matris.pdf"}}));
  const box = container.querySelector("textarea")!;
  expect(box.value).toBe(request);
  fireEvent.keyDown(box,{key:"Enter"});
  fireEvent.click(await screen.findByText("Sınavsız öğren"));
  fireEvent.click(await screen.findByText("PDF’yi kontrol et"));
  await waitFor(() => expect(screen.queryByRole("dialog",{name:"Ders yolunu seç"})).toBeNull());
  expect(container.querySelector(".cxm-home-stage, .cx-home-stage")).toBeNull();
  expect(typed).toHaveLength(0);
  const draft = screen.getByRole("textbox") as HTMLTextAreaElement;
  expect(draft.value).toBe(request);
  await act(async () => { fireEvent.keyDown(draft,{key:"Enter"}); });
  expect(typed).toHaveLength(1);
  expect(typed[0]).toMatchObject({message:request,imageDocumentId:PDF,pdfIntro:true,useDocuments:true});
  expect(typed[0]).not.toHaveProperty("contextPrepId");
  expect(typed[0]).not.toHaveProperty("welcomeAnswer");
});

it("9.6 · tarayıcı geri dönüşünde silinen sesli satır geri gelmez, yazılı not ve taslak kalır",async () => {
  const check = vi.fn();
  vi.mocked(fetch).mockImplementation(async (url,init) => {
    if (String(url).endsWith("/lesson-memory/history")) {
      check(JSON.parse(String(init?.body)));
      return Response.json({voice:false});
    }
    return new Response(null,{status:404});
  });
  render(panel({initialMessages:[
    {role:"user",content:"Yazılı not"},
    {role:"assistant",content:"Silinmiş sesli satır",voiceHistory:true,id:NEW},
  ]}));
  fireEvent.change(screen.getByRole("textbox"),{target:{value:"Göndermediğim taslak"}});
  expect(screen.getByText("Silinmiş sesli satır")).toBeTruthy();
  fireEvent(window,new PageTransitionEvent("pagehide",{persisted:true}));
  expect(screen.queryByText("Silinmiş sesli satır")).toBeNull();
  fireEvent(window,new PageTransitionEvent("pageshow",{persisted:true}));
  await screen.findByText("Yazılı not");
  expect(check).toHaveBeenCalledExactlyOnceWith({conversation:CHAT,voice:NEW});
  expect(screen.queryByText("Silinmiş sesli satır")).toBeNull();
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Göndermediğim taslak");
  expect(typed).toHaveLength(0);
});

it("K082 · çevrimdışı ve kapatılan oturum eski metni göstermez",async () => {
  const response = vi.fn().mockRejectedValueOnce(Error("offline")).mockResolvedValue(new Response(null,{status:403}));
  vi.mocked(fetch).mockImplementation(async (url) => String(url).endsWith("/lesson-memory/history")
    ? response() : new Response(null,{status:404}));
  render(panel());
  fireEvent(window,new PageTransitionEvent("pageshow",{persisted:true}));
  await screen.findByText(/Sohbet doğrulanamadı/);
  expect(screen.queryByText("Önceki soru")).toBeNull();
  fireEvent.click(screen.getByText("Tekrar dene"));
  await waitFor(() => expect(response).toHaveBeenCalledTimes(2));
  await screen.findByText(/Sohbet doğrulanamadı/);
  expect(screen.queryByText("Önceki yanıt")).toBeNull();
  expect(typed).toHaveLength(0);
});
