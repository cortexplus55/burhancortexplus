// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
  Sor ekranı orkestrasyonu (30 Kasım 2026), arayüz. Model, kredi ve canlı API yok: istekler sahte. Örnekler farklı
  derslerden (matematik, fizik, tarih).
*/

vi.mock("next/navigation", () => ({
  usePathname: () => "/ogretmen",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), message: vi.fn() }) }));
vi.mock("@/lib/solve/solve-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/solve/solve-client")>()),
  requestSolve: vi.fn(async () => undefined),
}));
vi.mock("@/lib/documents/upload-engine", () => ({
  uploadWithRetry: vi.fn(async () => ({ documentId: "22222222-2222-4222-8222-222222222222" })),
}));
vi.mock("@/lib/documents/process-session", () => ({
  postDocumentProcess: vi.fn(),
  requestDocumentProcessing: vi.fn(async () => undefined),
}));

Element.prototype.scrollIntoView = vi.fn();
Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

const { ChatPanel } = await import("@/components/chat/chat-panel");
const { DailyMoodBubble, DAILY_MOOD_ACK_MS } = await import("@/components/companion/daily-mood-bubble");
const { TeacherV3Composer, V3_COMPOSER_PLACEHOLDER } = await import("@/components/chat/teacher-v3/teacher-v3-composer");
const { TeacherV3Bar } = await import("@/components/chat/teacher-v3/teacher-v3-bar");
const { TeacherV3Turn } = await import("@/components/chat/teacher-v3/teacher-v3-turn");
const { MessageActions } = await import("@/components/chat/message-actions");
const { dispatchComposerAttach } = await import("@/lib/student/composer-bridge");
const { requestSolve } = await import("@/lib/solve/solve-client");
const { DAILY_MOOD_CACHE_KEY } = await import("@/lib/companion/daily-mood");

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.mocked(requestSolve).mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

type Call = { url: string; body: Record<string, unknown> | null };

function mockFetch(handlers: Record<string, (body: Record<string, unknown> | null) => Response> = {}) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    let body: Record<string, unknown> | null = null;
    try {
      body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    } catch {
      body = null;
    }
    calls.push({ url, body });
    for (const [key, handler] of Object.entries(handlers)) if (url.includes(key)) return handler(body);
    if (url.includes("/api/ai/chat")) return new Promise<Response>(() => {});
    if (url.includes("/api/teacher/start-cards") || url.includes("/api/profile/me")) return new Response("{}", { status: 404 });
    return new Response("{}", { status: 200 });
  });
  return calls;
}

const plusActions = () => ({
  onUpload: vi.fn(),
  onCamera: vi.fn(),
  onDictate: vi.fn(),
  onTable: vi.fn(),
  onMath: vi.fn(),
  onSketch: vi.fn(),
  style: { value: "tutor_steps" as const, onChange: vi.fn() },
  onCommand: vi.fn(),
});

/* ---------- Günlük ruh hali baloncuğu ---------- */

describe("günlük ruh hali baloncuğu", () => {
  it("bugün sorulmadıysa açılır: başlık adla, dört seçenek ve 'Şimdi değil'; ekranı kilitlemez", () => {
    render(<DailyMoodBubble askedToday={false} firstName="Elif" onChoose={vi.fn()} />);
    const bubble = screen.getByRole("region", { name: "Günlük ruh hali" });
    expect(within(bubble).getByRole("heading", { name: "Merhaba Elif, bugün nasıl hissediyorsun?" })).toBeTruthy();
    // P1 (12 Aralık 2026): satır içi hap; seçenekler simge, adları erişilebilir ad. Katman değil, içeriği örtmez.
    const labels = within(bubble).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? "");
    expect(labels).toEqual(["Stresli / Kafam karışık", "Yorgun / Enerjim düşük", "Normal / Hazırım", "Çok iyi / Motiveyim", "Şimdi değil"]);
    expect(document.querySelector("[aria-modal='true']")).toBeNull();
  });

  it("seçim bir saniye sıcak onay gösterir, sonra kapanır; gün önbelleğe yazılır ve ikinci kez açılmaz", () => {
    vi.useFakeTimers();
    const onChoose = vi.fn();
    const { unmount } = render(<DailyMoodBubble askedToday={false} firstName={null} onChoose={onChoose} />);
    fireEvent.click(screen.getByRole("button", { name: /Stresli/ }));
    expect(onChoose).toHaveBeenCalledWith("stressed");
    expect(screen.getByRole("status").textContent).toBe("Tamam, bugün sakin ve adım adım ilerliyoruz.");
    act(() => {
      vi.advanceTimersByTime(DAILY_MOOD_ACK_MS + 10);
    });
    expect(screen.queryByRole("region", { name: "Günlük ruh hali" })).toBeNull();
    expect(window.localStorage.getItem(DAILY_MOOD_CACHE_KEY)).toContain("stressed");
    unmount();
    render(<DailyMoodBubble askedToday={false} firstName={null} onChoose={onChoose} />);
    expect(screen.queryByRole("region", { name: "Günlük ruh hali" })).toBeNull();
  });

  it("'Şimdi değil' hemen kapatır ve sunucuya da yazılır (başka cihazda yeniden çıkmasın)", () => {
    const onChoose = vi.fn();
    render(<DailyMoodBubble askedToday={false} firstName={null} onChoose={onChoose} />);
    fireEvent.click(screen.getByRole("button", { name: "Şimdi değil" }));
    expect(onChoose).toHaveBeenCalledWith("skip");
    expect(screen.queryByRole("region", { name: "Günlük ruh hali" })).toBeNull();
  });

  it("sunucu bugün kayıt gördüyse hiç açılmaz", () => {
    render(<DailyMoodBubble askedToday firstName="Elif" onChoose={vi.fn()} />);
    expect(screen.queryByRole("region", { name: "Günlük ruh hali" })).toBeNull();
  });
});

/* ---------- Yazma kapsülü ---------- */

describe("yazma kapsülü: tek '+' menüsü, yazı, tek eylem", () => {
  function renderComposer(overrides: Partial<ComponentProps<typeof TeacherV3Composer>> = {}) {
    const plus = plusActions();
    render(
      <TeacherV3Composer
        textareaRef={{ current: null }}
        value=""
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        loading={false}
        hasPayload={false}
        onStop={vi.fn()}
        mic={{ listening: false, transcribing: false, onToggle: vi.fn() }}
        onLiveTalk={vi.fn()}
        plus={plus}
        {...overrides}
      />,
    );
    return plus;
  }

  it("üç parça: '+', yazı alanı, eylem; ruh hali, kamera ve mikrofon ayrı simge değil", () => {
    renderComposer();
    expect(screen.getByPlaceholderText(V3_COMPOSER_PLACEHOLDER)).toBeTruthy();
    expect(V3_COMPOSER_PLACEHOLDER).toBe("Sorunu yaz, fotoğraf veya PDF ekle...");
    const buttons = [...document.querySelectorAll(".cx-v3-capsule button")].map((button) => button.getAttribute("aria-label"));
    expect(buttons).toEqual(["Ekle ve araçlar", "Konuş"]);
  });

  it("'+' menüsü: yükleme, fotoğraf, sesle yaz, araçlar, anlatım tarzı ve hızlı komutlar ikinci sayfada", () => {
    const plus = renderComposer();
    fireEvent.click(screen.getByRole("button", { name: "Ekle ve araçlar" }));
    const menu = screen.getByRole("menu", { name: "Ekle ve araçlar" });
    const names = [...menu.querySelectorAll('[role^="menuitem"]')].map((item) => item.textContent?.trim());
    expect(names).toEqual([
      "Fotoğraf, PDF veya ders notu yükle",
      "Fotoğraf çek",
      "Sesle yaz",
      "Periyodik tablo",
      "Matematik klavyesi",
      "Çizim tahtası",
      "🪜Adım Adım Öğret",
      "⚡Hızlı Özet",
      "Hızlı komutlar",
    ]);
    expect(within(menu).getByRole("menuitemradio", { name: /Adım Adım Öğret/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: /Hızlı Özet/ }));
    expect(plus.style.onChange).toHaveBeenCalledWith("quick_summary");

    fireEvent.click(screen.getByRole("button", { name: "Ekle ve araçlar" }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /Fotoğraf, PDF veya ders notu yükle/ }));
    expect(plus.onUpload).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Ekle ve araçlar" }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /Hızlı komutlar/ }));
    const commands = screen.getByRole("menu");
    expect(within(commands).getAllByRole("menuitem").length).toBeGreaterThan(3);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("dikte sürerken eylem 'Kaydı bitir'; yanıt akarken 'Yanıtı durdur'; yazı varken 'Gönder'", () => {
    const toggle = vi.fn();
    const { rerender } = render(
      <TeacherV3Composer
        textareaRef={{ current: null }}
        value=""
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        loading={false}
        hasPayload={false}
        onStop={vi.fn()}
        mic={{ listening: true, transcribing: false, onToggle: toggle }}
        onLiveTalk={vi.fn()}
        plus={plusActions()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Kaydı bitir" }));
    expect(toggle).toHaveBeenCalled();
    rerender(
      <TeacherV3Composer
        textareaRef={{ current: null }}
        value="x kaç?"
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        loading={false}
        hasPayload
        onStop={vi.fn()}
        mic={{ listening: false, transcribing: false, onToggle: toggle }}
        onLiveTalk={vi.fn()}
        plus={plusActions()}
      />,
    );
    expect(screen.getByRole("button", { name: "Gönder" })).toBeTruthy();
  });
});

/* ---------- Yanıt işlemleri ve şerit ---------- */

describe("yanıt işlemleri ve üst şerit", () => {
  it("görünür yalnız 'Sesli oku' ve 'Kopyala'; beğen, beğenme ve Bildir '···' menüsünde", () => {
    render(<MessageActions layout="v3" content="Sabit hızda net kuvvet sıfırdır." messageId="m1" />);
    const group = screen.getByRole("group", { name: "Yanıt işlemleri" });
    expect(within(group).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
      "Sesli oku",
      "Kopyala",
      "Daha fazla işlem",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Daha fazla işlem" }));
    const menu = screen.getByRole("menu", { name: "Yanıt için" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Faydalı", "Faydalı değil", "Bildir"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Bildir" }));
    expect(screen.getByRole("group", { name: "Yanıtı neden bildiriyorsun?" })).toBeTruthy();
  });

  it("kaydedilmemiş yanıtta oy yok, Bildir var", () => {
    render(<MessageActions layout="v3" content="Kurtuluş Savaşı 1919'da başladı." />);
    fireEvent.click(screen.getByRole("button", { name: "Daha fazla işlem" }));
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Bildir"]);
  });

  it("şerit: saat simgesi yok; yazılı 'Geçmiş' ve 'Yeni soru'", () => {
    render(<TeacherV3Bar onBack={vi.fn()} onHistory={vi.fn()} onNewChat={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Sohbet geçmişi" }).textContent).toBe("Geçmiş");
    expect(screen.getByRole("button", { name: "Sohbet geçmişi" }).querySelector("svg")).toBeNull();
    expect(screen.getByRole("button", { name: /Yeni soru/ })).toBeTruthy();
  });

  it("yanıt bitince 'N sn düşündü' yazmaz; soruyla bitince üç eylem çipi", () => {
    const onFollowUp = vi.fn();
    render(
      <TeacherV3Turn
        content="Sürtünme kuvveti iş yapar. Bu iş hangi enerjiye dönüşür?"
        streaming={false}
        animate={false}
        waitStartedAt={null}
        thoughtMs={4200}
        isLast
        disabled={false}
        onCheckAnswer={vi.fn()}
        onFollowUp={onFollowUp}
        actions={null}
      />,
    );
    expect(document.body.textContent).not.toMatch(/düşündü/);
    const chips = screen.getByRole("group", { name: "Bu adım için" });
    expect(within(chips).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Adımı göster",
      "Daha basit anlat",
      "Tam çözümü ver",
    ]);
    fireEvent.click(within(chips).getByRole("button", { name: "Tam çözümü ver" }));
    expect(onFollowUp).toHaveBeenCalledWith("Cevabı ve tüm adımları göster.");
  });
});

/* ---------- Sohbet içi orkestrasyon ---------- */

const SOLUTION = {
  readable: true,
  subject: "Matematik",
  question: "Bir sayının 3 katının 5 fazlası 26'dır. Bu sayı kaçtır?",
  options: [],
  kind: "open",
  intro: "",
  given: [],
  asked: "sayı",
  steps: [{ title: "Denklem kur", math: "3x + 5 = 26", say: "Sayıya x dersek." }],
  answer: { value: "7", text: "x = 7" },
  optionsWhy: [],
  trap: "",
  tip: "",
  check: "",
};

function renderV3(props: Partial<ComponentProps<typeof ChatPanel>> = {}) {
  return render(
    <ChatPanel
      variant="parity"
      composerMode="parity"
      hasDocuments={false}
      showSubjectPicker={false}
      teacherV2
      initialConversationId="0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b"
      initialMessages={[
        { role: "user", content: "Merhaba" },
        { role: "assistant", content: "Merhaba, bugün ne çalışalım?" },
      ]}
      {...props}
    />,
  );
}

function solveOk() {
  vi.mocked(requestSolve).mockImplementation(async (_request, onEvent) => {
    onEvent({ type: "solution", solution: SOLUTION as never, status: "agreed" as never, ms: 900 });
  });
}

describe("orkestrasyon", () => {
  it("yazılan iki numaralı soru: kredi düşmeden önce '2 soru bulundu · Toplam 4 Kredi'; onayda tek kesinti, sonra iki kart", async () => {
    const calls = mockFetch();
    solveOk();
    renderV3();
    const box = screen.getByPlaceholderText(V3_COMPOSER_PLACEHOLDER);
    fireEvent.change(box, {
      target: { value: "1) Bir sayının 3 katının 5 fazlası 26'dır. Bu sayı kaçtır?\n2) x + 2y = 10 ve x - y = 1 ise x kaçtır?" },
    });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    const offer = screen.getByRole("article", { name: "Sıradaki sorular" });
    expect(offer.textContent).toContain("2 soru bulundu · Toplam 4 Kredi");
    // Onaydan önce kredi çağrısı ve çözüm yok.
    expect(vi.mocked(requestSolve)).not.toHaveBeenCalled();
    expect(calls.some((call) => call.url.includes("/api/ai/solve/confirm"))).toBe(false);
    expect(within(offer).getByRole("button", { name: "Yalnız 1. soruyu çöz (2 Kredi)" })).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(offer).getByRole("button", { name: "Hepsini çöz (4 Kredi)" }));
    });
    await waitFor(() => expect(vi.mocked(requestSolve)).toHaveBeenCalledTimes(2));
    const confirm = calls.filter((call) => call.url.includes("/api/ai/solve/confirm"));
    expect(confirm).toHaveLength(1);
    expect(confirm[0]!.body).toMatchObject({ questions: ["1", "2"], photo: false });
    const batchId = confirm[0]!.body!.batchId as string;
    const requests = vi.mocked(requestSolve).mock.calls.map((call) => call[0]);
    expect(requests[0]!.text).toContain("3 katının 5 fazlası");
    expect(requests[1]!.text).toContain("x + 2y = 10");
    expect(requests.map((request) => [request.batchId, request.question])).toEqual([
      [batchId, "1"],
      [batchId, "2"],
    ]);
    expect(screen.getByText("Soru 1/2 · 1. soru")).toBeTruthy();
    expect(screen.getByText("Soru 2/2 · 2. soru")).toBeTruthy();
  });

  it("onayda kredi yetmezse (402 INSUFFICIENT_CREDITS) çözüm yok, kart yeniden açılır", async () => {
    mockFetch({
      "/api/ai/solve/confirm": () =>
        Response.json(
          { code: "INSUFFICIENT_CREDITS", error: "Kredin yetmiyor: bunun için 4 Kredi gerekiyor, 3 Kredin var.", required: 4, available: 3, deficit: 1 },
          { status: 402 },
        ),
    });
    solveOk();
    renderV3();
    const box = screen.getByPlaceholderText(V3_COMPOSER_PLACEHOLDER);
    fireEvent.change(box, {
      target: { value: "1) Işık yılı neyi ölçer? Açıklayınız.\n2) Güneş'e en yakın gezegen hangisidir?" },
    });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("article", { name: "Sıradaki sorular" })).getByRole("button", { name: "Hepsini çöz (4 Kredi)" }));
    });
    expect(await screen.findByText(/Kredin yetmiyor: bunun için 4 Kredi gerekiyor, 3 Kredin var\./)).toBeTruthy();
    expect(vi.mocked(requestSolve)).not.toHaveBeenCalled();
    const offers = screen.getAllByRole("article", { name: "Sıradaki sorular" });
    expect(within(offers[offers.length - 1]!).getByRole("button", { name: "Hepsini çöz (4 Kredi)" })).toBeTruthy();
  });

  it("çok sorulu fotoğraf: önce kredisiz sayım; KREDİ DÜŞMEDEN ÖNCE teklif; 'Yalnız 2. soruyu çöz (2 Kredi)' aynı fotoğrafı numarayla ister", async () => {
    const calls = mockFetch({
      "/api/ai/solve/detect": () => Response.json({ state: "ready", numbers: ["1", "2", "3"], count: 3 }),
    });
    solveOk();
    renderV3();
    await act(async () => {
      dispatchComposerAttach({ type: "remote", doc: { documentId: "11111111-2222-4333-8444-555555555555", fileName: "sayfa.jpg" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Soruları sırayla çöz" }));
    });
    const offer = await screen.findByRole("article", { name: "Sıradaki sorular" });
    expect(offer.textContent).toContain("3 soru bulundu · Toplam 6 Kredi");
    // Sayım belge kimliğiyle gitti; çözüm ve kredi çağrısı yok.
    expect(calls.filter((call) => call.url.includes("/api/ai/solve/detect"))).toHaveLength(1);
    expect(vi.mocked(requestSolve)).not.toHaveBeenCalled();
    expect(calls.some((call) => call.url.includes("/api/ai/solve/confirm"))).toBe(false);
    await act(async () => {
      fireEvent.click(within(offer).getByRole("button", { name: "Yalnız 2. soruyu çöz (2 Kredi)" }));
    });
    await waitFor(() => expect(vi.mocked(requestSolve)).toHaveBeenCalledTimes(1));
    const first = vi.mocked(requestSolve).mock.calls[0]![0];
    expect(first.text).toBe("2. soruyu çöz");
    expect(first.documentId).toBe("11111111-2222-4333-8444-555555555555");
    expect(first.batchId).toBeUndefined();
    // Kalanlar yeniden teklif edilir (1 ve 3).
    const next = (await screen.findAllByRole("article", { name: "Sıradaki sorular" })).at(-1)!;
    expect(next.textContent).toContain("Bu sayfada 3 soru var · Kalan 2 soru · Toplam 4 Kredi");
    expect(within(next).getByRole("button", { name: "Yalnız 1. soruyu çöz (2 Kredi)" })).toBeTruthy();
    expect(within(next).getByRole("button", { name: "Yalnız 3. soruyu çöz (2 Kredi)" })).toBeTruthy();
  });

  it("tek sorulu fotoğraf: sayım tek soru der, doğrudan çözülür (teklif yok)", async () => {
    mockFetch({ "/api/ai/solve/detect": () => Response.json({ state: "ready", numbers: ["1"], count: 1 }) });
    solveOk();
    renderV3();
    await act(async () => {
      dispatchComposerAttach({ type: "remote", doc: { documentId: "66666666-6666-4666-8666-666666666666", fileName: "tek.jpg" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Soruları sırayla çöz" }));
    });
    await waitFor(() => expect(vi.mocked(requestSolve)).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("article", { name: "Sıradaki sorular" })).toBeNull();
  });

  it("sayım düşerse çözücü 1. soruyu çözer, kalanlar yine önce kredisiyle teklif edilir", async () => {
    mockFetch();
    vi.mocked(requestSolve).mockImplementation(async (_request, onEvent) => {
      onEvent({
        type: "solution",
        solution: { ...SOLUTION, questionNumber: "1", otherQuestions: ["2", "3"] } as never,
        status: "agreed" as never,
        ms: 900,
      });
    });
    renderV3();
    await act(async () => {
      dispatchComposerAttach({ type: "remote", doc: { documentId: "11111111-2222-4333-8444-555555555555", fileName: "sayfa.jpg" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Soruları sırayla çöz" }));
    });
    const offer = await screen.findByRole("article", { name: "Sıradaki sorular" });
    expect(offer.textContent).toContain("Bu sayfada 3 soru var · Kalan 2 soru · Toplam 4 Kredi");
    expect(screen.getByText("Soru 1/3 · 1. soru")).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(offer).getByRole("button", { name: "Yalnız 2. soruyu çöz (2 Kredi)" }));
    });
    await waitFor(() => expect(vi.mocked(requestSolve)).toHaveBeenCalledTimes(2));
    const second = vi.mocked(requestSolve).mock.calls[1]![0];
    expect(second.text).toBe("2. soruyu çöz");
    expect(second.documentId).toBe("11111111-2222-4333-8444-555555555555");
  });

  it("belge eklenince üç niyet; 'Ders yoluna dönüştür' kurulumu dosya ekli açan kartı koyar (model çağrısı yok)", async () => {
    const calls = mockFetch();
    renderV3();
    await act(async () => {
      dispatchComposerAttach({ type: "remote", doc: { documentId: "33333333-3333-4333-8333-333333333333", fileName: "Osmanlı Tarihi.pdf" } });
    });
    const intents = screen.getByRole("group", { name: "Dosyayla ne yapalım?" });
    expect(within(intents).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Soruları sırayla çöz",
      "Ders yoluna dönüştür",
      "Özetle ve test et",
    ]);
    await act(async () => {
      fireEvent.click(within(intents).getByRole("button", { name: "Ders yoluna dönüştür" }));
    });
    const link = screen.getByRole("link", { name: /Bu Dosyadan Ders Yolu Oluştur ve Aç/ });
    expect(link.getAttribute("href")).toBe("/deneme-sinavlari/olustur?documentId=33333333-3333-4333-8333-333333333333");
    expect(calls.some((call) => call.url.includes("/api/ai/"))).toBe(false);
  });

  it("fotoğraf eklenince niyetler: sırayla çöz, çözümümü kontrol et, ders yoluna dönüştür", async () => {
    mockFetch();
    renderV3();
    await act(async () => {
      dispatchComposerAttach({ type: "remote", doc: { documentId: "44444444-4444-4444-8444-444444444444", fileName: "foto.jpg" } });
    });
    expect(within(screen.getByRole("group", { name: "Dosyayla ne yapalım?" })).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Soruları sırayla çöz",
      "Çözümümü kontrol et",
      "Ders yoluna dönüştür",
    ]);
  });

  it("soru PDF'i: sorular okunur, teklif kartı; ayrılamazsa belge sohbete gider", async () => {
    mockFetch({
      "/api/ai/solve/questions": () =>
        Response.json({
          state: "ready",
          questions: [
            { n: "1", text: "Işık yılı neyi ölçer?" },
            { n: "2", text: "Güneş'e en yakın gezegen hangisidir?" },
          ],
        }),
    });
    renderV3();
    await act(async () => {
      dispatchComposerAttach({ type: "remote", doc: { documentId: "55555555-5555-4555-8555-555555555555", fileName: "deneme.pdf" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Soruları sırayla çöz" }));
    });
    const offer = await screen.findByRole("article", { name: "Sıradaki sorular" });
    expect(offer.textContent).toContain("2 soru bulundu · Toplam 4 Kredi");
    expect(within(offer).getByRole("button", { name: "Hepsini çöz (4 Kredi)" })).toBeTruthy();
  });

  it("günlük ruh hali baloncuğu öğretmen ekranında bugün sorulmadıysa çıkar; seçim sunucuya yazılır", async () => {
    const calls = mockFetch();
    renderV3({ dailyMoodAskedToday: false, studentFirstName: "Ece", initialMessages: [], initialConversationId: undefined });
    // P1: ana ekranın üstüne açılmaz; sohbetin başında (öğretmenin ilk sözüyle) satır içi hap.
    expect(screen.queryByRole("region", { name: "Günlük ruh hali" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Başla" }));
    });
    const bubble = await screen.findByRole("region", { name: "Günlük ruh hali" });
    expect(bubble.textContent).toContain("Merhaba Ece");
    await act(async () => {
      fireEvent.click(within(bubble).getByRole("button", { name: /Yorgun/ }));
    });
    const post = calls.find((call) => call.url.includes("/api/student/mood"));
    expect(post?.body).toEqual({ mood: "tired" });
  });

  it("bayrak kapalıyken baloncuk ve yeni kapsül yok", () => {
    mockFetch();
    renderV3({ teacherV2: false, dailyMoodAskedToday: false });
    expect(screen.queryByRole("region", { name: "Günlük ruh hali" })).toBeNull();
    expect(document.querySelector(".cx-v3-capsule")).toBeNull();
  });
});
