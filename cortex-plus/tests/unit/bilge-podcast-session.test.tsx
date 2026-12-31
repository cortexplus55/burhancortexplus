// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PodcastOffer, usePodcastSession } from "@/components/chat/realtime/podcast-offer";
import { PodcastQuestion } from "@/components/parity/podcast-question";
import { hydrateCredits, resetCreditStoreForTests } from "@/lib/credits/wallet-store";
import { readPodcastCommand } from "@/lib/tutor/deck-intent";

afterEach(() => { cleanup(); resetCreditStoreForTests(); vi.unstubAllGlobals(); });
const message = "Üslü sayılar hakkında kısa bir podcast hazırla";
const initial = "10000000-0000-4000-a000-000000000123";
const ready = { podcastId: initial, length: "ozet", title: "Üslü sayılar", source: { kind: "topic" },
  chapters: [{ title: "Taban", lines: [{ speaker: "ada", text: "Taban çarpılan sayıyı gösterir." }] }] };
function Panel({ id = initial, voice = false, prompt = message }: { id?: string; voice?: boolean; prompt?: string }) {
  const session = usePodcastSession(id);
  const content = <PodcastOffer request={{ operationId: id, history: [], message: prompt }} command={readPodcastCommand(prompt)!}
    session={session} close={vi.fn()} onStart={vi.fn()} />;
  return voice ? <aside>{content}</aside> : <section>{content}</section>;
}

it("K048 · konuşmadan sohbete taşınan onay, tek istekle kayıtlı bölüme gider", async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>(r => { finish = r; });
  const fetcher = vi.fn(async (_path: string, opts: RequestInit) =>
    opts.method === "POST" ? pending : Response.json({ total: 60, price: 30 }));
  vi.stubGlobal("fetch", fetcher);
  const page = render(<Panel voice />);
  fireEvent.click(await screen.findByText("Podcast hazırla · 30 Kredi"));
  page.rerender(<Panel />);
  expect(screen.getByRole("status").textContent).toContain("hazırlanıyor");
  expect(screen.queryByRole("button")).toBeNull();
  finish(Response.json(ready));
  expect((await screen.findByRole("link")).getAttribute("href")).toContain(ready.podcastId);
  page.rerender(<Panel voice />);
  expect(screen.getByRole("link").textContent).toContain("Kayıtlı");
  expect(fetcher).toHaveBeenCalledTimes(2);
  page.rerender(<Panel id="10000000-0000-4000-a000-000000000456" />);
  await screen.findByText("Podcast hazırla · 30 Kredi");
  expect(screen.queryByRole("link")).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(3);
});

const pdf = "10000000-0000-4000-a000-000000000789";
function FocusOffer() {
  const commandText = "Bu PDF'deki yanlışlarımdan kısa podcast hazırla";
  const session = usePodcastSession(initial);
  return <PodcastOffer request={{ operationId: initial, history: [], message: commandText, documentId: pdf }}
    command={readPodcastCommand(commandText)!} session={session} close={vi.fn()} onStart={vi.fn()} />;
}

it("K048 · konu ve bedel önceden görünür, kapsam değişirse yeni onay ister", async () => {
  let topics = ["Genetik aktarım", "Protein sentezi"];
  const fetcher = vi.fn(async (_path: string, opts: RequestInit) =>
    opts.method === "POST" ? Response.json({ code: "focus_changed" }, { status: 409 })
      : Response.json({ total: 60, price: 30, weakTopics: topics }));
  vi.stubGlobal("fetch", fetcher);
  render(<FocusOffer />);
  await screen.findByText("Genetik aktarım · Protein sentezi");
  expect(fetcher.mock.calls[0][0]).toBe("/api/learning/podcast/generate?weakDocumentId=" + pdf);
  expect(fetcher).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Podcast hazırla · 30 Kredi"));
  await screen.findByText(/Konular değişti/);
  expect(JSON.parse(String(fetcher.mock.calls[1][1].body))).toEqual({
    topic: "Seçili PDF", approvedCredits: 30, length: "ozet", documentId: pdf, weakTopics: topics, clientRequestId: initial,
  });
  topics = ["Protein sentezi"];
  fireEvent.click(screen.getByText("Konuları ve ücreti kontrol et"));
  await screen.findByText("Protein sentezi");
  expect(screen.getByText("Podcast hazırla · 30 Kredi")).toBeTruthy();
  expect(fetcher.mock.calls.filter(([, req]) => req.method === "POST")).toHaveLength(1);
});

it("K048 · PDF'de açık yanlış yokken genel üretim düğmesi sunmaz", async () => {
  const fetcher = vi.fn(async () => Response.json({ total: 60, price: 30, weakTopics: [] }));
  vi.stubGlobal("fetch", fetcher);
  render(<FocusOffer />);
  await screen.findByText(/açık yanlış bulamadım/);
  expect(screen.queryByText(/Podcast hazırla/)).toBeNull();
  fireEvent.click(screen.getByText("Vazgeç"));
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each([15, 30])("K048 / K066 · uzun yayının üst sınırı %i kredi, tekrar dinlemesi ücretsiz", async price => {
  const api = vi.fn(async (_url: string, options: RequestInit) => options.method === "POST"
    ? Response.json({ ...ready, length: "derin" }) : Response.json({ total: 45, price }));
  vi.stubGlobal("fetch", api);
  render(<Panel prompt="Üslü sayılar için derinlemesine podcast hazırlayabilir misin?" />);
  const buy = await screen.findByRole("button", { name: "Podcast hazırla · " + price + " Kredi" });
  const offer = screen.getByRole("group", { name: "Podcast isteği" });
  expect(offer.textContent).toContain("Derinlemesine · ~6-10 dk · Ada ve Kerem");
  expect(offer.textContent).toContain("En fazla " + price + " Kredi");
  expect(offer.textContent).toContain("Bakiye 45 Kredi · İşlem sonrası " + (45 - price) + " Kredi");
  expect(offer.textContent).toContain("Tekrar dinleme 0 Kredi");
  expect(api).toHaveBeenCalledOnce();
  fireEvent.click(buy);
  fireEvent.click(buy);
  const saved = await screen.findByRole("link");
  expect(saved.textContent).toContain("0 Kredi");
  expect(saved.getAttribute("href")).toBe("/studio/podcast?podcastId=" + initial);
  expect(api.mock.calls.filter(([, request]) => request.method === "POST")).toHaveLength(1);
  expect(JSON.parse(String(api.mock.calls[1][1].body))).toMatchObject({ approvedCredits: price, length: "derin" });
});

it("K066 · yetersiz bakiyede gerçekleşmeyecek bir harcamadan sonra sıfır bakiye vaat etmez", async () => {
  const api = vi.fn(async () => Response.json({ total: 12, price: 30 }));
  vi.stubGlobal("fetch", api);
  render(<Panel />);
  const disabled = await screen.findByRole("button", { name: /Kredi yetersiz/ });
  expect(screen.getByText(/18 Kredi eksik/)).toBeTruthy();
  expect(screen.queryByText(/İşlem sonrası/)).toBeNull();
  fireEvent.click(disabled);
  expect(api).toHaveBeenCalledOnce();
});

it("K066 · tek soru için üst sınır ve son bakiye yanıt istenmeden görünür", () => {
  const api = vi.fn();
  vi.stubGlobal("fetch", api);
  hydrateCredits({ periodCredits: 3, periodCreditsTotal: 10, periodExpiresAt: null,
    bonusTopupCredits: 4, totalCredits: 7, unlimited: false });
  render(<PodcastQuestion chapter="Taban" sentence="Çarpılan sayıya taban denir." />);
  expect(screen.getByText(/En fazla 1 Kredi/).textContent).toContain("Bakiye 7 Kredi · İşlem sonrası 6 Kredi");
  expect(api).not.toHaveBeenCalled();
});

it("K048 · iade sonrası konular ve fiyat yeniden okunur, yalnız ikinci onay yeni kimlikle gönderilir", async () => {
  const requests: Record<string, unknown>[] = [];
  let quotes = 0;
  const api = vi.fn(async (_url: string, req: RequestInit) => {
    if (req.method !== "POST") {
      quotes += 1;
      return Response.json({ total: 60, price: quotes === 1 ? 15 : 30,
        weakTopics: [quotes === 1 ? "Fotosentez" : "Solunum"] });
    }
    requests.push(JSON.parse(String(req.body)));
    if (requests.length === 1) return Response.json({ code: "operation_refunded", refunded: true,
      settlement: "refunded", clientRequestId: initial }, { status: 409 });
    return Response.json({ ...ready, source: { kind: "document", documentId: pdf } });
  });
  vi.stubGlobal("fetch", api);
  render(<FocusOffer />);
  fireEvent.click(await screen.findByText("Podcast hazırla · 15 Kredi"));
  expect(await screen.findByText(/Kredin iade edildi/)).toBeTruthy();
  expect(screen.queryByText(/Aynı isteği/)).toBeNull();
  fireEvent.click(screen.getByText("Konuları ve ücreti kontrol et"));
  await screen.findByText("Solunum");
  expect(requests).toHaveLength(1);
  const confirm = screen.getByText("Yeni podcast hazırla · 30 Kredi");
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await screen.findByRole("link");
  expect(requests).toHaveLength(2);
  expect(requests[0]).toMatchObject({ clientRequestId: initial, approvedCredits: 15, weakTopics: ["Fotosentez"] });
  expect(requests[1]).toMatchObject({ clientRequestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    approvedCredits: 30, weakTopics: ["Solunum"], documentId: pdf });
  expect(requests[1].clientRequestId).not.toBe(initial);
});

it("K048 · kayıp yanıt ve başka girişimin iadesi yalnız aynı kimlikle durum sorgular", async () => {
  const posts: RequestInit[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, req: RequestInit) => {
    if (req.method !== "POST") return Response.json({ total: 60, price: 30 });
    posts.push(req);
    if (posts.length === 1) throw new Error("offline");
    if (posts.length === 2) return Response.json({ code: "operation_refunded", refunded: true,
      settlement: "refunded", clientRequestId: pdf }, { status: 409 });
    return Response.json({ ...ready, cached: true, creditsSpent: 0 });
  }));
  const page = render(<Panel />);
  fireEvent.click(await screen.findByText("Podcast hazırla · 30 Kredi"));
  for (let i = 0; i < 2; i++) {
    await screen.findByText(/Kayıt doğrulanamadı/);
    page.rerender(<Panel voice={i === 0} />);
    expect(screen.queryByText(/Kredin iade edildi/)).toBeNull();
    fireEvent.click(screen.getByText("Aynı isteği tekrar dene · 0 Kredi"));
  }
  await screen.findByRole("link");
  expect(posts.map(p => new Headers(p.headers).get("X-Podcast-Check"))).toEqual([null, "1", "1"]);
  expect(new Set(posts.map(p => p.body)).size).toBe(1);
});

it("10.10 · iade doğrulanıp teslim belirsiz kaldığında konuşma ve sohbet yeni üretim sunmaz", async () => {
  const api = vi.fn(async (_url: string, req: RequestInit) => req.method === "POST"
    ? Response.json({ code: "podcast_refund_review", settlement: "refunded", delivery: "unverified",
        clientRequestId: initial }, { status: 409 })
    : Response.json({ total: 60, price: 30 }));
  vi.stubGlobal("fetch", api);
  const page = render(<Panel voice />);
  fireEvent.click(await screen.findByText("Podcast hazırla · 30 Kredi"));
  expect(await screen.findByText(/Kredin iade edildi.*teslimi doğrulanamadı/)).toBeTruthy();
  page.rerender(<Panel />);
  expect(screen.getByRole("button").textContent).toBe("Derse dön");
  expect(screen.queryByRole("link")).toBeNull();
  expect(api).toHaveBeenCalledTimes(2);
});

it("K048 · Bilge’de ayar ve geri dönüş ücretsiz, aynı onay ve durum sorgusu aynı biçimi korur", async () => {
  const posts: RequestInit[] = [];
  const api = vi.fn(async (_path: string, init: RequestInit) => {
    if (init.method !== "POST") return Response.json({ price: 15, total: 80 });
    posts.push(init);
    if (posts.length === 1) throw new Error("yanıt kaybı");
    return Response.json({ ...ready, length: "derin" });
  });
  vi.stubGlobal("fetch", api);
  const page = render(<Panel voice />);
  const confirm = await screen.findByRole("button", { name: "Podcast hazırla · 15 Kredi" });
  expect(screen.queryByRole("combobox")).toBeNull();
  const settings = screen.getByRole("button", { name: "Ayarları değiştir" });
  fireEvent.click(settings);
  const select = screen.getByRole("combobox", { name: "Tür ve süre" });
  expect(screen.getAllByRole("option")).toHaveLength(5);
  fireEvent.change(select, { target: { value: "basit" } });
  fireEvent.click(screen.getByRole("button", { name: "Öneriye dön" }));
  expect((select as HTMLSelectElement).value).toBe("ozet");
  fireEvent.change(select, { target: { value: "derin" } });
  fireEvent.click(settings);
  expect(confirm.isConnected).toBe(true);
  page.rerender(<Panel />);
  expect(screen.getByRole("group", { name: "Podcast isteği" }).textContent)
    .toContain("Derinlemesine · ~6-10 dk · Ada ve Kerem");
  expect(api).toHaveBeenCalledTimes(1);
  expect(posts).toHaveLength(0);
  const buy = screen.getByRole("button", { name: "Podcast hazırla · 15 Kredi" });
  fireEvent.click(buy);
  fireEvent.click(buy);
  await screen.findByText(/Kayıt doğrulanamadı/);
  expect(screen.queryByRole("button", { name: "Ayarları değiştir" })).toBeNull();
  page.rerender(<Panel voice />);
  fireEvent.click(screen.getByText("Aynı isteği tekrar dene · 0 Kredi"));
  await screen.findByRole("link");
  expect(posts.map(req => new Headers(req.headers).get("X-Podcast-Check"))).toEqual([null, "1"]);
  expect(posts[0].body).toBe(posts[1].body);
  expect(JSON.parse(String(posts[0].body))).toMatchObject({
    clientRequestId: initial, approvedCredits: 15, length: "derin", topic: "Üslü sayılar",
  });
});
