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
