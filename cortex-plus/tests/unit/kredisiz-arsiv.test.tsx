// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Cards from "@/app/flashcardlar/page";
import Podcast from "@/app/studio/podcast/page";
import { POST } from "@/app/api/learning/podcast/audio/route";
import { podcastBufferEnd } from "@/lib/learning/podcast-audio-contract";

// 8.2 / K067. Saklanan kayıtlar oturumlar arasında kalır. Ekranlar, metin
// normalleştirme, ses ucu ve önbellek gerçek, oturum ve dış hizmetler yerel.
const id = "c40120c0-d7fc-57ce-b090-b71b7f824042";
const saved = {
  user_id: "u1", id, title: "Eski yayın", topic: "Basınç",
  // Eski kayıtta lines yok. İlk cümlenin JSON alanında aranması bu kaydı bulamaz.
  chapters: [{ title: "Giriş", script: "Kuvvet artınca basınç artar." }],
};
let episode: Omit<typeof saved, "chapters"> & { chapters: unknown[] } = saved;
function longEpisode(total: number) {
  episode = {
    ...saved,
    chapters: [{ title: "Giriş", lines: Array.from({ length: total }, (_, i) => ({
      speaker: i % 2 ? "kerem" : "ada", text: "Basınç örneği sıra " + (i + 1) + ".",
    })) }],
  };
}
const deck = {
  user_id: "u1", id: "set1", title: "İlk setim",
  flashcards: [{ id: "c1", front_text: "Suyun simgesi?", back_text: "H₂O", sort_order: 0 }],
};
const state = vi.hoisted(() => ({
  user: "u1", balance: 0, readError: false,
  debit: vi.fn(async () => ({ ok: false, reason: "insufficient_credits" })),
  generate: vi.fn(), synth: vi.fn(), usage: vi.fn(),
}));
const tracks = new Map<string, { hash: string; storage_path: string; duration_ms: number }>();
let receipt = false;
function from(table: string) {
  let rows: Record<string, unknown>[] = table === "podcasts" ? [episode] : table === "flashcard_sets" ? [deck] : [];
  if (receipt && table === "credit_ledger") rows = [{ user_id: "u1", entry_type: "debit", action_code: "PODCAST_GENERATE",
    reference_id: "r1", idempotency_key: "k1", amount: 15, delta: -15, "metadata->>podcast_attempt": id }];
  if (receipt && table === "credit_reservations") rows = [{ id: "r1", status: "committed", user_id: "u1",
    action_code: "PODCAST_GENERATE", ledger_key: "k1", amount: 15 }];
  return {
    select() { return this; }, order() { return this; },
    eq(key: string, value: string) {
      rows = rows.filter(row => row[key] === value);
      return this;
    },
    contains: () => ({ limit: async () => ({ data: [] }) }),
    limit: async () => ({ data: rows }),
    maybeSingle: async () => state.readError ? { error: { code: "offline" } } : { data: rows[0] },
    in: async (_: string, keys: string[]) => ({ data: keys.map(key => tracks.get(key)).filter(Boolean) }),
    upsert: async (incoming: { hash: string; storage_path: string; duration_ms: number }[]) => {
      for (const row of incoming) tracks.set(row.hash, row);
      return {};
    },
    update() { return this; },
  };
}
const sign = vi.fn(async (paths: string[]) => ({ data: paths.map(() => ({ signedUrl: "https://example.invalid/arsiv.wav" })) }));
const service = { from, storage: { from: () => ({
  upload: async () => ({}),
  createSignedUrls: sign,
}) } };
const session = async () => ({ supabase: service, user: { id: state.user }, totalCredits: state.balance });
vi.mock("@/lib/auth/session", () => ({ requireUser: () => session(), requireStudentArea: () => session() }));
vi.mock("@/lib/api/guards", () => ({
  withUser: async () => ({ ok: true, ctx: { service, userId: state.user } }),
  errorResponse: (status: number) => new Response(null, { status }),
  creditRefusalResponse: () => new Response(null, { status: 402 }),
}));
vi.mock("@/lib/credits/service", () => ({ reserveCredits: state.debit, recordUsage: state.usage }));
vi.mock("@/lib/credits/rules", () => ({ getCreditCost: async (key: string) => key === "FLASHCARD_GENERATE" ? 3 : 15 }));
vi.mock("@/lib/ai/speech", () => ({
  audioHash: (text: string) => "new:" + text, legacyAudioHash: (text: string) => "old:" + text,
  synthesizeLine: state.synth,
}));
vi.mock("@/lib/content-pool/shared-media", () => ({ isSharedPodcastScript: async () => false }));
vi.mock("@/lib/documents/document-options", () => ({ loadCompletedDocumentOptions: async () => [] }));
vi.mock("@/lib/learning/library-card-reviews", () => ({ libraryPlans: async () => null }));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/ui-kit/empty-state", () => ({ SectionCard: () => null, EmptyState: () => null }));
vi.mock("@/components/native/offline-study", () => ({ OfflineOpen: () => null, OfflineSave: () => null }));
vi.mock("@/components/learning/learning-generate-panels", () => ({ FlashcardGeneratePanel: () => null }));
vi.mock("@/components/learning/practice-vocabulary", () => ({ PracticeVocabulary: () => null }));
vi.mock("@/components/learning/study-print", () => ({ StudyPrint: () => null }));
vi.mock("@/components/parity/lesson-listen", () => ({ Listen: () => null }));
vi.mock("@/components/parity/lesson-rich-text", () => ({ RichBody: ({ text }: { text: string }) => text }));
vi.mock("@/components/paywall/credit-gate", () => ({ CreditGate: ({ open }: { open: boolean }) => open ? "Kredi al" : null }));
vi.mock("@/components/learning/studio/studio-shared", () => ({
  StudioFrame: ({ children }: { children: ReactNode }) => children, StudioLoading: () => null, StudioEntry: () => null,
  StudioResults: ({ title }: { title: string }) => <p>{title}</p>,
  postStudio: state.generate,
}));
vi.mock("@/components/learning/studio/studio-setup", () => ({
  useStudioAutoStart: (start: boolean) => { if (start) state.generate(); },
  autoStartReady: () => true, documentSuggestions: () => [], StudioSetup: () => null,
  StudioSourcePicker: () => null, StudioChoices: () => null,
}));

const request = (body: unknown, signal?: AbortSignal | null) =>
  POST(new Request("https://example.invalid/audio", { method: "POST", body: JSON.stringify(body), signal }));
beforeEach(() => {
  episode = saved;
  state.user = "u1";
  state.readError = false;
  receipt = false;
  state.synth.mockResolvedValue({ audio: Buffer.alloc(1), chars: 12, durationMs: 1200,
    format: { mime: "audio/wav", ext: "wav" }, usage: [{ model: "tts", tokensIn: 12, tokensOut: 0 }] });
});
afterEach(() => {
  cleanup();
  state.synth.mockReset();
  tracks.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("sıfır krediyle kayıtlı içerik", () => {
  it("yeniden açılan kart çevrilir, eski yayın bir kez seslendirilip tekrar önbellekten dinlenir", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const http = vi.fn(async (_path: string, options: RequestInit) => request(JSON.parse(String(options.body))));
    vi.stubGlobal("fetch", http);
    for (let turn = 0; turn < 2; turn++) {
      localStorage.clear();
      sessionStorage.clear();
      render(await Cards());
      fireEvent.click(screen.getByRole("button", { name: "Kartı cevaba çevir" }));
      expect(screen.getByText("H₂O").closest("[aria-hidden]")?.getAttribute("aria-hidden")).toBe("false");
      cleanup();
      render(await Podcast({ searchParams: Promise.resolve({ podcastId: id, baslat: "1" }) }));
      fireEvent.click(await screen.findByRole("button", { name: "Oynat" }, { timeout: 5000 }));
      expect(screen.queryByText("Kredi al")).toBeNull();
      cleanup();
    }
    expect(play).toHaveBeenCalledTimes(2);
    expect(http).toHaveBeenCalledTimes(2);
    for (const [path, options] of http.mock.calls) {
      expect(path).toBe("/api/learning/podcast/audio");
      expect(JSON.parse(String(options.body))).toEqual({ savedPodcastId: id, stream: true });
    }
    expect(state.generate).not.toHaveBeenCalled();
    expect(state.debit).not.toHaveBeenCalled();
    expect(state.synth).toHaveBeenCalledTimes(1);
    expect(state.usage).toHaveBeenCalledTimes(1);
  });

  it("kayıttan bağımsız ses isteği sıfır bakiyeyle ücretsiz üretim başlatmaz", async () => {
    expect((await request({ chapters: [{ title: "Yeni", script: "Farklı bir metin." }] })).status).toBe(402);
    expect(state.debit).toHaveBeenCalledTimes(1);
    expect(state.synth).not.toHaveBeenCalled();
  });

  it.each([true,false])("K094 · podcast sesi asıl işleme bağlı, tekrar oynatınca ek maliyet yok (akış %s)", async stream => {
    receipt = true;
    episode = { ...saved, chapters: [{ ...saved.chapters[0], studioReceipt: true }] };
    for(let i=0;i<2;i++) {
      const response = await request({ savedPodcastId:id, stream, includedReceipt:"sahte" });
      expect(response.status).toBe(200);
      await response.text();
    }
    expect(state.usage).toHaveBeenCalledTimes(1);
    expect(state.usage.mock.calls[0]![1]).toMatchObject({ reservationId: "r1", trace: { stage: "tts", basis: "included" } });
    expect(state.debit).not.toHaveBeenCalled();
  });

  it("teslim kanıtı gereken kayıtta defter yoksa arşiv sesini veya ücretli üretimi başlatmaz", async () => {
    episode = { ...saved, chapters: [{ ...saved.chapters[0], studioReceipt: true }] };
    expect((await request({ savedPodcastId: id })).status).toBe(409);
    expect(state.synth).not.toHaveBeenCalled();
    expect(state.debit).not.toHaveBeenCalled();
  });

  it("başka bir hesabın kaydı, silinen kayıt ve okuma hatası ücretli seslendirmeye düşmez", async () => {
    state.user = "u2";
    expect((await request({ savedPodcastId: id })).status).toBe(404);
    state.user = "u1";
    expect((await request({ savedPodcastId: "898e0d33-4f2a-44ff-bf30-9b5f845461ce" })).status).toBe(404);
    state.readError = true;
    expect((await request({ savedPodcastId: id })).status).toBe(503);
    expect((await request({ savedPodcastId: id, chapters: episode.chapters })).status).toBe(400);
    expect(state.synth).not.toHaveBeenCalled();
    expect(state.debit).not.toHaveBeenCalled();
  });
});

const clip = { audio: Buffer.alloc(1), chars: 12, durationMs: 5000,
  format: { mime: "audio/wav", ext: "wav" }, usage: [{ model: "tts", tokensIn: 12, tokensOut: 0 }] };
const buffered = (bufferFrom: number, signal?: AbortSignal) =>
  request({ savedPodcastId: id, stream: true, bufferFrom }, signal);
const readLast = async (res: Response) => JSON.parse((await res.text()).trim().split("\n").at(-1)!);

describe("K048 · uzun yayının sesi yalnız dinledikçe üretilir", () => {
  it("120 satırda önce 4 satır, tam dinlemede on istek ve tek üretim, arşivde tek istek", async () => {
    longEpisode(120);
    state.synth.mockResolvedValue(clip);
    let from = 0;
    for (let i = 0; i < 10; i++) {
      const event = await readLast(await buffered(from));
      if (i === 0) expect(event.lines).toHaveLength(4);
      expect(event.type).toBe(i === 9 ? "done" : "buffer");
      expect(event.lines.length).toBe(podcastBufferEnd(120, from));
      from = event.lines.length;
      expect(state.synth).toHaveBeenCalledTimes(from);
      if (i === 9) expect(event.measuredMs).toBe(600000);
    }
    expect(from).toBe(120);
    sign.mockClear();
    const replay = await readLast(await buffered(0));
    expect(sign).toHaveBeenCalledOnce();
    expect(replay.type).toBe("done");
    expect(replay.lines).toHaveLength(120);
    expect(state.synth).toHaveBeenCalledTimes(120);
    expect(state.usage).toHaveBeenCalledTimes(120);
    expect(state.debit).not.toHaveBeenCalled();
  });

  it("oynatmadan önce ileri üretmez, duraklatınca bekler, sona kadar doğru sırada çalar", async () => {
    longEpisode(31);
    state.synth.mockResolvedValue(clip);
    const element = document.createElement("audio");
    const play = vi.spyOn(element, "play").mockResolvedValue();
    vi.spyOn(element, "pause").mockImplementation(() => undefined);
    vi.stubGlobal("Audio", function () { return element; });
    const http = vi.fn(async (_path: string, options: RequestInit) => request(JSON.parse(String(options.body)), options.signal));
    vi.stubGlobal("fetch", http);
    render(await Podcast({ searchParams: Promise.resolve({ podcastId: id }) }));
    const start = await screen.findByRole("button", { name: "Oynat" });
    expect(http).toHaveBeenCalledOnce();
    expect(state.synth).toHaveBeenCalledTimes(4);
    fireEvent.click(start);
    await waitFor(() => expect(tracks.size).toBe(16));
    fireEvent.click(screen.getByRole("button", { name: "Duraklat" }));
    expect(http).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Dinlemeye başlayabilirsin. Ses, dinledikçe hazırlanır.")).toBeTruthy();
    expect(screen.queryByText("Dinlemeye başlayabilirsin; sesin geri kalanı hazırlanıyor.")).toBeNull();
    element.currentTime = 2;
    fireEvent.click(screen.getByRole("button", { name: "Oynat" }));
    for (let line = 0; line < 31; line++) {
      await act(async () => { element.dispatchEvent(new Event("ended")); });
    }
    expect(await screen.findByText("Yayın bitti.")).toBeTruthy();
    expect(play).toHaveBeenCalledTimes(32);
    expect(http.mock.calls.map(([, options]) => JSON.parse(String(options.body)).bufferFrom)).toEqual([0, 4, 16, 28]);
    expect(state.synth).toHaveBeenCalledTimes(31);
    expect(state.debit).not.toHaveBeenCalled();
  });

  it.each(["sinyal", "okuyucu", "ikinci oynatıcı"])("%s kapanışında yalnız sahipsiz sırayı keser", async mode => {
    longEpisode(31);
    state.synth.mockResolvedValue(clip);
    await readLast(await buffered(0));
    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    state.synth.mockImplementation(async () => { await blocked; return clip; });
    const controller = new AbortController();
    const a = await buffered(4, controller.signal);
    const b = mode === "ikinci oynatıcı" ? await buffered(4) : null;
    try {
      await waitFor(() => expect(state.synth).toHaveBeenCalledTimes(14));
      if (mode === "sinyal") controller.abort();
      else await a.body!.cancel();
    } finally {
      release();
    }
    if (mode === "sinyal") await a.text();
    if (b) expect((await readLast(b)).lines).toHaveLength(16);
    await waitFor(() => expect(tracks.size).toBe(b ? 16 : 14));
    expect(state.synth).toHaveBeenCalledTimes(b ? 16 : 14);
    const resumed = await readLast(await buffered(4));
    expect(resumed.lines).toHaveLength(16);
    expect(state.synth).toHaveBeenCalledTimes(16);
    expect(state.usage).toHaveBeenCalledTimes(16);
    expect(state.debit).not.toHaveBeenCalled();
  });

  it("ücretli serbest metinde, başka hesapta ve bozuk aralıkta üretim açmaz", async () => {
    longEpisode(31);
    expect((await request({ chapters: episode.chapters, stream: true, bufferFrom: 0 })).status).toBe(400);
    expect((await request({ savedPodcastId: id, bufferFrom: 0 })).status).toBe(400);
    for (const pos of [-1, 2, 3.5, 10, 31, 512]) expect((await buffered(pos)).status).toBe(400);
    state.user = "u2";
    expect((await buffered(0)).status).toBe(404);
    expect(state.synth).not.toHaveBeenCalled();
    expect(state.debit).not.toHaveBeenCalled();
  });

  it("kesilen ikinci parça bitiş göstermez, tekrar denemede aynı satırdan tamamlar", async () => {
    longEpisode(16);
    state.synth.mockResolvedValue(clip);
    const element = document.createElement("audio");
    const play = vi.spyOn(element, "play").mockResolvedValue();
    vi.spyOn(element, "pause").mockImplementation(() => undefined);
    vi.stubGlobal("Audio", function () { return element; });
    let fail = true;
    const http = vi.fn(async (_path: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body));
      if (body.bufferFrom === 4 && fail) {
        fail = false;
        return new Response(null, { status: 503 });
      }
      return request(body, options.signal);
    });
    vi.stubGlobal("fetch", http);
    render(await Podcast({ searchParams: Promise.resolve({ podcastId: id }) }));
    fireEvent.click(await screen.findByRole("button", { name: "Oynat" }));
    const retry = await screen.findByRole("button", { name: "Sesi tekrar yükle" });
    for (let i = 0; i < 4; i++) await act(async () => { element.dispatchEvent(new Event("ended")); });
    expect(screen.queryByText("Yayın bitti.")).toBeNull();
    expect(play).toHaveBeenCalledTimes(4);
    fireEvent.click(retry);
    await waitFor(() => expect(play).toHaveBeenCalledTimes(5));
    expect(http.mock.calls.map(([, options]) => JSON.parse(String(options.body)).bufferFrom)).toEqual([0, 4, 4]);
    expect(state.synth).toHaveBeenCalledTimes(16);
    expect(state.debit).not.toHaveBeenCalled();
    expect(state.generate).not.toHaveBeenCalled();
  });

  it("sayfadan çıkış isteği durdurur, sonraki açılışta hazır sesi ikinci kez üretmez", async () => {
    longEpisode(31);
    state.synth.mockResolvedValue(clip);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const http = vi.fn(async (_path: string, options: RequestInit) => request(JSON.parse(String(options.body)), options.signal));
    vi.stubGlobal("fetch", http);
    const first = render(await Podcast({ searchParams: Promise.resolve({ podcastId: id }) }));
    const start = await screen.findByRole("button", { name: "Oynat" });
    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    state.synth.mockImplementation(async () => { await blocked; return clip; });
    try {
      fireEvent.click(start);
      await waitFor(() => expect(state.synth).toHaveBeenCalledTimes(14));
      first.unmount();
      expect(http.mock.calls[1]?.[1].signal?.aborted).toBe(true);
    } finally {
      release();
    }
    await waitFor(() => expect(tracks.size).toBe(14));
    render(await Podcast({ searchParams: Promise.resolve({ podcastId: id }) }));
    fireEvent.click(await screen.findByRole("button", { name: "Oynat" }));
    await waitFor(() => expect(tracks.size).toBe(16));
    expect(state.synth).toHaveBeenCalledTimes(16);
    expect(state.debit).not.toHaveBeenCalled();
  });

  it("eski oynatıcının tek istekle tam ses sözleşmesini korur", async () => {
    longEpisode(31);
    state.synth.mockResolvedValue(clip);
    const event = await readLast(await request({ savedPodcastId: id, stream: true }));
    expect(event.type).toBe("done");
    expect(event.lines).toHaveLength(31);
    expect(state.synth).toHaveBeenCalledTimes(31);
    expect(state.debit).not.toHaveBeenCalled();
  });

  it.each([false, true])("iptalde başarısız sentezi yalnız başka dinleyici varsa tekrar dener (%s)", async shared => {
    longEpisode(16);
    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    state.synth.mockImplementation(async () => { await blocked; return clip; })
      .mockImplementationOnce(async () => { await blocked; return null; });
    const controller = new AbortController();
    const first = await buffered(0, controller.signal);
    const other = shared ? await buffered(0) : null;
    try {
      await waitFor(() => expect(state.synth).toHaveBeenCalledTimes(4));
      controller.abort();
    } finally {
      release();
    }
    await first.text();
    if (other) expect((await readLast(other)).lines).toHaveLength(4);
    expect(state.synth).toHaveBeenCalledTimes(shared ? 5 : 4);
    expect(tracks.size).toBe(shared ? 4 : 3);
    expect(state.debit).not.toHaveBeenCalled();
  });

  it("bütün izinli bölüm boylarında aralıklar ilerler, eksiksiz ve en çok on adımda biter", () => {
    for (let n = 1; n <= 512; n++) {
      let from = 0;
      for (let step = 0; step < 10 && from < n; step++) {
        const end = podcastBufferEnd(n, from);
        expect(end).toBeGreaterThan(from);
        from = end!;
      }
      expect(from).toBe(n);
    }
  });
});

it("K047 · cihazdan devam için yalnız doğrulanmış hazır sesi imzalar, eksik sesi yeniden üretmez", async()=>{
  const body = {savedPodcastId:id,stream:true,cachedOnly:true};
  expect((await request({...body,stream:false})).status).toBe(400);
  expect((await request({chapters:saved.chapters,stream:true,cachedOnly:true})).status).toBe(400);
  expect((await request(body)).status).toBe(409);
  receipt = true;
  episode = { ...saved, chapters:[{...saved.chapters[0],studioReceipt:true}] };
  expect((await request(body)).status).toBe(503);
  expect(state.synth).not.toHaveBeenCalled();
  expect(state.usage).not.toHaveBeenCalled();
  await (await request({savedPodcastId:id})).text();
  expect(state.synth).toHaveBeenCalledTimes(1);
  const res=await request(body);
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({type:"done",creditsSpent:0,lines:[{url:"https://example.invalid/arsiv.wav"}]});
  expect(state.synth).toHaveBeenCalledTimes(1);
  expect(state.usage).toHaveBeenCalledTimes(1);
  expect(state.debit).not.toHaveBeenCalled();
});
