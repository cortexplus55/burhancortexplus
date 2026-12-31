// @vitest-environment jsdom
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boardIntentKey, boardRequestTag, readBoardIntent, writeBoardIntent } from "@/lib/board/pending-board";
import TahtaPage from "@/app/tahta/page";
import { BoardLauncher } from "@/components/board/board-launcher";
import { boardSampleModel } from "@/lib/board/samples";
import { BOARD_COPY, BOARD_SOLUTION_KEY } from "@/lib/board/copy";
import { buildCramSheet, CRAM_BOARD_PREFIX } from "@/lib/learning/cram-sheet";
import { BOARD_PLUS_ITEM_ID, plusGroups } from "@/lib/mobile/home";

/*
  "Tahtada anlat" sayfasının başlatıcısı (11 Aralık 2026): yazma → bekleme → tahta; kredi yetmezse demo bağlantısı;
  hata ve iade dürüstçe; düz anlatım yedeği; adresten gelen soru bir kez (StrictMode'da da tek istek). Ayrıca Sınav
  Sabahı Kağıdı'nın tahta notları ve "+" sayfasının satırı.
*/

// next/font birim testinde çalışmaz; tahtanın yazı tipi sınıfı sahte (ilk açılış testleriyle aynı yol).
vi.mock("@/components/board/board-fonts", () => ({ BOARD_FONT_CLASS: "board-fonts" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const lookup = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session", () => ({
  requireStudentArea: async () => {
    const query = { select: () => query, eq: () => query, maybeSingle: lookup };
    return { user: { id: "student" }, supabase: { from: () => query } };
  },
}));
vi.mock("@/lib/student/parity-shell-props", () => ({ loadParityShellProps: async () => ({}) }));
vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: async () => false }));
vi.mock("@/lib/ai/teacher-v2", () => ({ TEACHER_V2_FLAG: "v2" }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/components/parity/sor-shell", () => ({ ParitySorShell: ({ children }: { children: React.ReactNode }) => children }));
const account = vi.hoisted(() => ({ draftScope: undefined as string | undefined }));
const notice = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast: notice }));
vi.mock("@/lib/student/student-shell-context", () => ({ useStudentShellAccount: () => account }));
vi.mock("@/lib/board/export", () => ({ exportBoardImage: vi.fn() }));

beforeEach(() => {
  window.requestAnimationFrame = () => 0;
  window.cancelAnimationFrame = () => undefined;
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  window.sessionStorage.clear();
  window.localStorage.clear();
  account.draftScope = undefined;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Yalnız tahta ucuna giden istekler (oynatıcı açılınca ses ucuna da istek gider). */
function boardCalls(mock: ReturnType<typeof vi.fn>) {
  return mock.mock.calls.filter((call) => (call as unknown[])[0] === "/api/learning/board");
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const BOARD_BODY = { boardId: "b-1", mode: "board", model: boardSampleModel("turev"), token: "t", teacherName: "Aras", saved: true };

describe("tahta başlatıcısı", () => {
  it("eski sunucu yazımı reddettiğinde yenileme sunar, iade veya ikinci işlem göstermez", async () => {
    account.draftScope = "1".repeat(32);
    const send = vi.fn(async () => json({ code: "invalid_input" }, 400));
    vi.stubGlobal("fetch", send);
    await act(async () => {
      render(<BoardLauncher initialQuestion="Hücre nedir?" prepId={null} fromSolution={false} teacherName="Bilge" closeHref="/" />);
    });
    expect(screen.getByRole("button", { name: "Sayfayı yenile" })).toBeTruthy();
    expect(screen.queryByText(BOARD_COPY.refunded)).toBeNull();
    expect(boardCalls(send)).toHaveLength(1);
    expect(JSON.parse(boardCalls(send)[0][1].body)).not.toHaveProperty("question");
  });

  it("yanıt kaybında aynı kimlikle sorgular ve sunucunun bildirdiği bakiyeyi gösterir", async () => {
    account.draftScope = "2".repeat(32);
    const send = vi.fn().mockResolvedValueOnce(json({ code: "operation_in_progress", balance: null }, 409))
      .mockResolvedValueOnce(json({ ...BOARD_BODY, saved: true, restored: true, balance: 0 }));
    vi.stubGlobal("fetch", send);
    await act(async () => {
      render(<BoardLauncher initialQuestion="Hücre nedir?" prepId={null} fromSolution={false} teacherName="Bilge" closeHref="/" />);
    });
    expect(screen.getByText("Bakiye şu an doğrulanamıyor.")).toBeTruthy();
    await act(async () => { fireEvent.click(document.querySelector("[data-board-retry]")!); });
    const ids = boardCalls(send).map(call => JSON.parse(call[1].body).requestId);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
    expect(notice).toHaveBeenCalledWith("Kayıtlı tahta açıldı. Tekrar kredi düşmedi. Bakiyen 0 Kredi.");
  });

  it("yazılan soru tahtaya gider; beklerken soru ve durum görünür; gelince oynatıcı açılır", async () => {
    let resolve: (value: Response) => void = () => undefined;
    const fetchMock = vi.fn(() => new Promise<Response>((r) => (resolve = r)));
    vi.stubGlobal("fetch", fetchMock);
    render(<BoardLauncher initialQuestion="" prepId="p-1" fromSolution={false} teacherName="Bilge" closeHref="/deneme-sinavlari/p-1" />);
    const start = document.querySelector<HTMLButtonElement>("[data-board-start]")!;
    expect(start.textContent).toBe(BOARD_COPY.start());
    expect(start.disabled).toBe(true);
    expect(document.querySelector("[data-board-demo]")?.textContent).toBe(BOARD_COPY.demoLink);
    fireEvent.change(screen.getByLabelText(BOARD_COPY.composeTitle), { target: { value: "Türev nedir?" } });
    fireEvent.click(start);
    expect(screen.getByText("Türev nedir?")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: BOARD_COPY.preparing })).toBeTruthy();
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ boardQuestion: "Türev nedir?", prepId: "p-1" });
    expect(body).not.toHaveProperty("question");
    expect(typeof body.requestId).toBe("string");
    await act(async () => resolve(json(BOARD_BODY)));
    expect(document.querySelector(".cx-board")?.getAttribute("data-status")).toBe("playing");
    expect(screen.getByText("Aras")).toBeTruthy();
  });

  it("fotoğraf çözümü yalnız fiyatı gördükten sonra açık onayla bir kez gönderilir", async () => {
    window.sessionStorage.setItem(BOARD_SOLUTION_KEY, "Soru: x\n1. Adım");
    const fetchMock = vi.fn(async () => json(BOARD_BODY));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => {
      render(
        <StrictMode>
          <BoardLauncher initialQuestion="Limit nedir?" prepId={null} fromSolution teacherName="Bilge" closeHref="/ogretmen" />
        </StrictMode>,
      );
    });
    expect(boardCalls(fetchMock)).toHaveLength(0);
    expect(sessionStorage.getItem(BOARD_SOLUTION_KEY)).toContain("1. Adım");
    const confirm = screen.getByRole("button", { name: "Tahtada anlat · 5 Kredi" });
    await act(async () => { fireEvent.click(confirm); fireEvent.click(confirm); });
    expect(boardCalls(fetchMock)).toHaveLength(1);
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ approvedCredits: 5, boardQuestion: "Limit nedir?", solution: "Soru: x\n1. Adım" });
    expect(body.prepId).toBeUndefined();
    expect(window.sessionStorage.getItem(BOARD_SOLUTION_KEY)).toBeNull();
  });

  it("kredi yetmezse yazma ekranına döner, demo bağlantısı öne çıkar (genel pencereyi gözlemci açar)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ code: "INSUFFICIENT_CREDITS", required: 5, available: 1 }, 402)));
    await act(async () => {
      render(<BoardLauncher initialQuestion="Fotosentez" prepId={null} fromSolution={false} teacherName="Bilge" closeHref="/ogretmen" />);
    });
    expect(screen.getByText(BOARD_COPY.shortfall)).toBeTruthy();
    expect((screen.getByLabelText(BOARD_COPY.composeTitle) as HTMLTextAreaElement).value).toBe("Fotosentez");
    expect(document.querySelector("[data-board-demo]")?.getAttribute("href")).toBe("/tahta/ornek");
  });

  it("sunucu hatası: dürüst cümle, iade notu ve Tekrar dene aynı soruyu yeniden gönderir", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json({ code: "generation_failed", refunded: true }, 503)).mockResolvedValueOnce(json(BOARD_BODY));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => {
      render(<BoardLauncher initialQuestion="Hücre" prepId={null} fromSolution={false} teacherName="Bilge" closeHref="/ogretmen" />);
    });
    expect(screen.getByText(BOARD_COPY.failed)).toBeTruthy();
    expect(screen.getByText(BOARD_COPY.refunded)).toBeTruthy();
    await act(async () => {
      fireEvent.click(document.querySelector("[data-board-retry]")!);
    });
    expect(boardCalls(fetchMock)).toHaveLength(2);
    expect(document.querySelector(".cx-board")?.getAttribute("data-status")).toBe("playing");
  });

  it("ağ kopması, 503 ve bozuk yanıttan sonra aynı işlem izlenir, doğrulanmamış iade gösterilmez", async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(json({ code: "generation_failed" }, 503))
      .mockResolvedValueOnce(json({ refunded: "true" }, 409))
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json(BOARD_BODY));
    vi.stubGlobal("fetch", send);
    await act(async () => {
      render(<BoardLauncher initialQuestion="Türev nedir?" prepId={null} fromSolution={false} teacherName="Bilge" closeHref="/ogretmen" />);
    });
    for (let i = 0; i < 4; i++) {
      expect(screen.queryByText(BOARD_COPY.refunded)).toBeNull();
      expect(screen.getByText(BOARD_COPY.unconfirmed)).toBeTruthy();
      await act(async () => { fireEvent.click(document.querySelector("[data-board-retry]")!); });
    }
    const ids = boardCalls(send).map(call => JSON.parse(call[1].body).requestId);
    expect(ids).toHaveLength(5);
    expect(ids[0]).toBeTruthy();
    expect(new Set(ids).size).toBe(1);
    expect(screen.getByText("Aras")).toBeTruthy();
  });

  it("düz anlatım yedeği: Canlı Defter yazısı ve takip sorusu", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ boardId: "b-2", mode: "notebook", title: "Hücre", text: "Hücre zarı seçicidir.\n\nÇekirdek yönetir.", teacherName: "Bilge", saved: false }))
      .mockResolvedValueOnce(json(BOARD_BODY));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => {
      render(<BoardLauncher initialQuestion="Hücre" prepId={null} fromSolution={false} teacherName="Bilge" closeHref="/ogretmen" />);
    });
    expect(screen.getByText(BOARD_COPY.fallbackNote)).toBeTruthy();
    expect(document.querySelector(".cx-board-notebook-inner")?.textContent).toContain("Çekirdek yönetir");
    fireEvent.change(screen.getByLabelText(BOARD_COPY.endLine), { target: { value: "Mitoz" } });
    await act(async () => {
      fireEvent.click(screen.getByLabelText(BOARD_COPY.followSend()));
    });
    expect(boardCalls(fetchMock)).toHaveLength(2);
    expect(new Set(boardCalls(fetchMock).map(call => JSON.parse(call[1].body).requestId)).size).toBe(2);
  });
});

describe("K066 · 8.5 · Tahta işlemi uygulama kapatıldıktan sonra", () => {
  const owner = "a".repeat(32);
  const prep = "22222222-2222-4222-8222-222222222222";
  const key = boardIntentKey(owner, prep);
  const question = "Bana bu hücreyi anlat";
  const solution = "Öğrencinin özel çözümü";
  const page = (initialQuestion = "", prepId: string | null = prep) =>
    <StrictMode><BoardLauncher initialQuestion={initialQuestion} prepId={prepId} fromSolution teacherName="Bilge" closeHref="/ogretmen" /></StrictMode>;
  const control = () => screen.getByRole("button", { name: BOARD_COPY.checkPrevious });
  const paid = () => document.querySelector<HTMLButtonElement>("[data-board-start]")!;
  function pending() {
    account.draftScope = owner;
    const requestId = crypto.randomUUID();
    const intent = { requestId, tag: boardRequestTag(requestId, question, solution), startedAt: Date.now() };
    expect(writeBoardIntent(key, intent)).toBe(true);
    return intent;
  }

  it("hazırlık okunamazsa eski bağlantı genel tahtada işlem başlatmaz, erişim dönünce aynı işlemi bulur", async () => {
    const original = pending();
    const fetchMock = vi.fn().mockResolvedValue(json({ ...BOARD_BODY, question }));
    vi.stubGlobal("fetch", fetchMock);
    const open = (hazirlik: string) => TahtaPage({ searchParams: Promise.resolve({ hazirlik, soru: question, kaynak: "cozum" }) });
    lookup.mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ data: { id: prep }, error: { message: "unavailable" } })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: { id: prep }, error: null });
    for (const hazirlik of [prep, prep, prep, "bozuk"]) {
      const view = render(await open(hazirlik));
      expect(screen.getByText("Yeni bir tahta başlatılmadı.")).toBeTruthy();
      expect(screen.getByRole("button", { name: BOARD_COPY.retry })).toBeTruthy();
      expect(view.container.textContent).not.toContain(question);
      expect(view.container.querySelector("[data-board-start]")).toBeNull();
      expect(readBoardIntent(boardIntentKey(owner, null))).toBeNull();
      expect(readBoardIntent(key)?.requestId).toBe(original.requestId);
      view.unmount();
    }
    render(await open(prep));
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(control()); });
    const calls = boardCalls(fetchMock);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0][1].body)).toMatchObject({ recoverOnly: true, requestId: original.requestId, prepId: prep });
  });

  it("daha ilk istek çıkmadan kimliği saklar, kapanıştan sonra tek bir ücretsiz sorguyla aynı tahtayı açar", async () => {
    account.draftScope = owner;
    sessionStorage.setItem(BOARD_SOLUTION_KEY, solution);
    let sent: { requestId: string; boardQuestion: string; solution: string };
    const fetchMock = vi.fn().mockImplementationOnce((_url, opts) => {
      sent = JSON.parse(opts.body);
      expect(readBoardIntent(key)?.requestId).toBe(sent.requestId);
      return new Promise(() => {});
    }).mockResolvedValueOnce(json({ ...BOARD_BODY, question }));
    vi.stubGlobal("fetch", fetchMock);
    const first = render(page(question));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(paid());
    expect(sent!).toMatchObject({ boardQuestion: question, solution, account: owner, prepId: prep });
    expect(JSON.stringify(localStorage)).not.toContain(question);
    expect(JSON.stringify(localStorage)).not.toContain(solution);
    first.unmount();
    sessionStorage.clear();
    const second = render(page(question));
    expect(paid().disabled).toBe(true);
    expect(boardCalls(fetchMock)).toHaveLength(1);
    const check = control();
    await act(async () => { fireEvent.click(check); fireEvent.click(check); });
    const calls = boardCalls(fetchMock);
    expect(calls).toHaveLength(2);
    expect(JSON.parse(calls[1][1].body)).toEqual({ requestId: sent!.requestId, account: owner, prepId: prep,
      tag: boardRequestTag(sent!.requestId, question, solution), recoverOnly: true });
    expect(screen.getByText("Aras")).toBeTruthy();
    expect(readBoardIntent(key)?.delivered).toBe(true);
    expect(JSON.stringify(localStorage)).not.toContain("token");
    second.unmount();
    render(page("Başka soru"));
    expect(screen.getByText(BOARD_COPY.openPrevious)).toBeTruthy();
    expect(paid().disabled).toBe(false);
    expect(boardCalls(fetchMock)).toHaveLength(2);
  });

  it("süresi dolan, başka hazırlıktaki, başka hesaptaki veya bozuk kayıtla işlem yapmaz", () => {
    const stored = pending();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const view = render(page());
    expect(control()).toBeTruthy();
    view.rerender(page("", null));
    expect(screen.queryByText(BOARD_COPY.checkPrevious)).toBeNull();
    account.draftScope = "b".repeat(32);
    view.rerender(page());
    expect(screen.queryByText(BOARD_COPY.checkPrevious)).toBeNull();
    expect(readBoardIntent(key)?.requestId).toBe(stored.requestId);
    localStorage.setItem(key, JSON.stringify({ ...stored, startedAt: Date.now() - 86_400_001 }));
    expect(readBoardIntent(key)).toBeNull();
    localStorage.setItem(key, JSON.stringify({ ...stored, requestId: "broken" }));
    expect(readBoardIntent(key)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("belirsiz iade, çevrimdışı durum ve bozuk yanıt yeni üretim başlatmaz, teyitle yeni soruyu öğrenci seçer", async () => {
    const stored = pending();
    const send = vi.fn().mockResolvedValueOnce(json({ refunded: true }, 409))
      .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json({ code: "board_refunded", refunded: true }, 409));
    vi.stubGlobal("fetch", send);
    render(page(question));
    for (let i = 0; i < 3; i++) {
      await act(async () => { fireEvent.click(control()); });
      expect(screen.getByText(BOARD_COPY.pending)).toBeTruthy();
      expect(screen.queryByText(BOARD_COPY.refunded)).toBeNull();
      expect(paid().disabled).toBe(true);
      expect(readBoardIntent(key)?.requestId).toBe(stored.requestId);
    }
    await act(async () => { fireEvent.click(control()); });
    expect(screen.getByText(BOARD_COPY.refunded)).toBeTruthy();
    expect(readBoardIntent(key)).toBeNull();
    expect(paid().disabled).toBe(false);
    expect(send).toHaveBeenCalledTimes(4);
    expect(boardCalls(send).every(call => JSON.parse(call[1].body).recoverOnly === true)).toBe(true);
  });

  it("ilk isteğin sunucuya ulaştığı bilinmiyorsa açık seçimle aynı anahtarı kullanır", async () => {
    const original = pending();
    sessionStorage.setItem(BOARD_SOLUTION_KEY, solution);
    const send = vi.fn().mockResolvedValueOnce(json({ code: "board_not_found" }, 404)).mockResolvedValueOnce(json(BOARD_BODY));
    vi.stubGlobal("fetch", send);
    render(page(question));
    await act(async () => { fireEvent.click(control()); });
    expect(screen.getByText(BOARD_COPY.missing)).toBeTruthy();
    expect(send).toHaveBeenCalledOnce();
    await act(async () => { fireEvent.click(paid()); });
    expect(JSON.parse(boardCalls(send)[1][1].body)).toMatchObject({ boardQuestion: question, solution, requestId: original.requestId });
  });

  it("fotoğraf çözümü kaybolunca erken 404 aynı soru için ikinci ücrete yol açmaz", async () => {
    account.draftScope = owner;
    sessionStorage.setItem(BOARD_SOLUTION_KEY, solution);
    const send = vi.fn().mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce(json({ code: "board_not_found" }, 404))
      .mockResolvedValueOnce(json({ ...BOARD_BODY, question, restored: true }));
    vi.stubGlobal("fetch", send);
    const first = render(page(question));
    fireEvent.click(paid());
    const original = readBoardIntent(key)!;
    expect(original.questionTag).toBe(boardRequestTag(original.requestId, question));
    expect(original.tag).toBe(boardRequestTag(original.requestId, question, solution));
    first.unmount();
    sessionStorage.clear();
    render(page());
    await act(async () => { fireEvent.click(control()); });
    const input = document.querySelector("textarea")!;
    fireEvent.change(input, { target: { value: "  " + question + " " } });
    expect(paid().disabled).toBe(true);
    fireEvent.submit(input.form!);
    expect(boardCalls(send)).toHaveLength(2);
    expect(readBoardIntent(key)).toEqual(original);
    expect(JSON.stringify(localStorage)).not.toContain(question);
    expect(JSON.stringify(localStorage)).not.toContain(solution);
    await act(async () => { fireEvent.click(control()); });
    const requests = boardCalls(send).map(call => JSON.parse(call[1].body));
    expect(requests).toHaveLength(3);
    expect(requests.filter(request => !request.recoverOnly)).toHaveLength(1);
    for (const check of requests.slice(1)) {
      expect(check).toMatchObject({ recoverOnly: true, requestId: original.requestId, tag: original.tag });
    }
    expect(screen.getByText("Aras")).toBeTruthy();
  });

  it("erken 404 sonrasında gerçekten başka soru için ayrı işlem başlatılabilir", async () => {
    const original = pending();
    writeBoardIntent(key, { ...original, questionTag: boardRequestTag(original.requestId, question) });
    const send = vi.fn().mockResolvedValueOnce(json({ code: "board_not_found" }, 404))
      .mockResolvedValueOnce(json(BOARD_BODY));
    vi.stubGlobal("fetch", send);
    render(page(question));
    await act(async () => { fireEvent.click(control()); });
    expect(paid().disabled).toBe(true);
    const other = "Klorofil ne işe yarar?";
    fireEvent.change(document.querySelector("textarea")!, { target: { value: other } });
    expect(paid().disabled).toBe(false);
    await act(async () => { fireEvent.click(paid()); });
    const request = JSON.parse(boardCalls(send)[1][1].body);
    expect(request.requestId).not.toBe(original.requestId);
    expect(request.boardQuestion).toBe(other);
    expect(request.solution).toBeUndefined();
  });

  it("eski etikette çözüm eksikse süre geçse bile yeni bir ücretsiz 404 kontrolü gerekir", async () => {
    const original = pending();
    const now = vi.spyOn(Date, "now").mockReturnValue(original.startedAt + 1_000);
    const send = vi.fn().mockImplementation(() => Promise.resolve(json({ code: "board_not_found" }, 404)));
    vi.stubGlobal("fetch", send);
    render(page(question));
    await act(async () => { fireEvent.click(control()); });
    expect(paid().disabled).toBe(true);
    now.mockReturnValue(original.startedAt + 301_000);
    fireEvent.change(document.querySelector("textarea")!, { target: { value: question + " " } });
    expect(paid().disabled).toBe(true);
    await act(async () => { fireEvent.click(control()); });
    expect(paid().disabled).toBe(false);
    expect(boardCalls(send).every(call => JSON.parse(call[1].body).recoverOnly === true)).toBe(true);
  });

  it("fotoğraftaki soruyu değiştirince eski çözümü göndermez, değişen fiyatı sessizce kabul etmez", async () => {
    account.draftScope = owner;
    sessionStorage.setItem(BOARD_SOLUTION_KEY, solution);
    const send = vi.fn().mockResolvedValueOnce(json({ code: "price_changed" }, 409));
    vi.stubGlobal("fetch", send);
    render(page(question));
    expect(send).not.toHaveBeenCalled();
    const text = "Fotosentezde ışığın görevi nedir?";
    fireEvent.change(document.querySelector("textarea")!, { target: { value: text } });
    await act(async () => { fireEvent.click(paid()); });
    expect(boardCalls(send)).toHaveLength(1);
    const request = JSON.parse(boardCalls(send)[0][1].body);
    expect(request).toMatchObject({ boardQuestion: text, approvedCredits: 5 });
    expect(request.solution).toBeUndefined();
    expect(screen.getByText(/Tahta ücreti değişti/)).toBeTruthy();
    expect(readBoardIntent(key)).toBeNull();
    expect(document.querySelector("textarea")?.value).toBe(text);
    expect(sessionStorage.getItem(BOARD_SOLUTION_KEY)).toBeNull();
  });

  it("kalıcı kayıt yapılamıyorsa ücretli isteği göndermez", () => {
    account.draftScope = owner;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    render(page(question));
    fireEvent.click(paid());
    expect(screen.getByText(BOARD_COPY.storageError)).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });
});

describe("Sınav Sabahı Kağıdı: tahta notları", () => {
  it("eklenen tahtanın maddeleri kendi bölümünde 'Akılda tut' satırı olur", () => {
    const sheet = buildCramSheet({
      topics: [{ key: "t1", label: "Hücre" }],
      lessons: [],
      boardNotes: [{ title: "Hücre organelleri", lines: ["Mitokondri enerji üretir.", "Ribozom protein sentezler."] }],
    });
    const section = sheet.sections.find((row) => row.topic === `${CRAM_BOARD_PREFIX}Hücre organelleri`);
    expect(section?.items.map((row) => [row.kind, row.text])).toEqual([
      ["remember", "Mitokondri enerji üretir."],
      ["remember", "Ribozom protein sentezler."],
    ]);
    expect(sheet.empty).toBe(false);
  });

  it("aynı madde iki tahtada bir kez basılır", () => {
    const sheet = buildCramSheet({
      topics: [],
      lessons: [],
      boardNotes: [
        { title: "A", lines: ["Kuvvet kütle çarpı ivmedir."] },
        { title: "B", lines: ["Kuvvet kütle çarpı ivmedir.", "İvme hızın değişimidir."] },
      ],
    });
    const texts = sheet.sections.flatMap((row) => row.items.map((item) => item.text));
    expect(texts.filter((text) => text === "Kuvvet kütle çarpı ivmedir.")).toHaveLength(1);
  });
});

describe('"+" sayfası', () => {
  it("Ders ve tekrar grubunun başında Tahtada anlat (5 Kredi), son hazırlıkla", () => {
    const groups = plusGroups("p-9");
    const lesson = groups.find((group) => group.id === "ders")!;
    expect(lesson.items[0]).toMatchObject({ id: BOARD_PLUS_ITEM_ID, title: BOARD_COPY.title, href: "/tahta?hazirlik=p-9", cost: "5 Kredi" });
    expect(plusGroups(null).find((group) => group.id === "ders")!.items[0]!.href).toBe("/tahta");
  });
});

describe("K067 / 8.2 · sıfır bakiyede önceki tahta", () => {
  const scope = "d".repeat(32);
  const key = boardIntentKey(scope, null);
  const prompt = "Önceki örneğimi açıkla";
  const follow = "Bir örnek daha gösterir misin?";
  const page = () => <BoardLauncher initialQuestion={prompt} prepId={null} fromSolution={false} teacherName="Bilge" closeHref="/" />;

  it("takip sorusuna 402 gelince kapanıştan sonra ilk tahtayı son adımda açar, yeniden ücret ve ses isteği yok", async () => {
    account.draftScope = scope;
    const send = vi.fn().mockResolvedValueOnce(json({ ...BOARD_BODY, token: null, balance: 0 }))
      .mockResolvedValueOnce(json({ code: "INSUFFICIENT_CREDITS", available: 0, required: 5 }, 402))
      .mockResolvedValueOnce(json({ ...BOARD_BODY, restored: true, question: prompt, balance: 0 }));
    vi.stubGlobal("fetch", send);
    await act(async () => { render(page()); });
    const original = readBoardIntent(key)!;
    expect(original.delivered).toBe(true);
    fireEvent.click(document.querySelector("[data-board-show-all]")!);
    const input = document.querySelector<HTMLInputElement>(".cx-board-follow-input")!;
    fireEvent.change(input, { target: { value: follow } });
    await act(async () => { fireEvent.submit(input.form!); });
    expect(screen.getByText(BOARD_COPY.shortfall)).toBeTruthy();
    expect(readBoardIntent(key)).toMatchObject({ ...original, completed: true });
    expect(localStorage.getItem(key)).not.toContain(follow);
    cleanup();
    await act(async () => { render(page()); });
    expect(send).toHaveBeenCalledTimes(2);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: BOARD_COPY.openPrevious })); });
    expect(send).toHaveBeenCalledTimes(3);
    expect(JSON.parse(send.mock.calls[2][1].body)).toEqual({
      account: scope, recoverOnly: true, requestId: original.requestId, tag: original.tag,
    });
    expect(document.querySelector(".cx-board")?.getAttribute("data-status")).toBe("ended");
    expect(document.querySelector(".cx-board-follow-input")).toBeTruthy();
  });

  it("geç gelen 402 diğer sekmenin tahtasını silmez", async () => {
    account.draftScope = scope;
    let finish!: (r: Response) => void;
    const wait = new Promise<Response>(resolve => { finish = resolve; });
    const send = vi.fn().mockResolvedValueOnce(json({ ...BOARD_BODY, token: null })).mockReturnValueOnce(wait);
    vi.stubGlobal("fetch", send);
    await act(async () => { render(page()); });
    fireEvent.click(document.querySelector("[data-board-show-all]")!);
    const input = document.querySelector<HTMLInputElement>(".cx-board-follow-input")!;
    fireEvent.change(input, { target: { value: follow } });
    fireEvent.submit(input.form!);
    const id = crypto.randomUUID();
    const newer = { requestId: id, tag: boardRequestTag(id, "Yeni soru"), startedAt: Date.now() };
    expect(writeBoardIntent(key, newer)).toBe(true);
    await act(async () => { finish(json({ code: "INSUFFICIENT_CREDITS" }, 402)); });
    expect(readBoardIntent(key)).toMatchObject(newer);
    expect(screen.getByText(BOARD_COPY.checkPrevious)).toBeTruthy();
    expect(send).toHaveBeenCalledTimes(2);
  });
});
