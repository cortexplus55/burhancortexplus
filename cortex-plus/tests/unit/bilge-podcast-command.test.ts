import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/learning/podcast/generate/route";
import { readPodcastCommand, resolveDeckTopic } from "@/lib/tutor/deck-intent";
import { makeFakeDb } from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({ guard: vi.fn(), run: vi.fn(), source: vi.fn(), wallet: vi.fn() }));
vi.mock("@/lib/api/guards", () => ({
  withUser: h.guard,
  errorResponse: (status: number, code: string, extra = {}) => Response.json({ code, ...extra }, { status }),
}));
vi.mock("@/lib/credits/service", () => ({ readCreditWallet: h.wallet }));
vi.mock("@/lib/credits/tariff", () => ({ creditTariff: async () => "v2" }));
vi.mock("@/lib/learning/teacher-podcast-run", () => ({ runTeacherPodcast: h.run }));
vi.mock("@/lib/learning/studio-teacher-source", () => ({ studioTeacherSource: h.source }));

const url = "http://localhost/api/learning/podcast/generate";
const input = { topic: "Üslü sayılar", length: "ozet", clientRequestId: randomUUID(), approvedCredits: 30 };
const post = (update = {}) => POST(new Request(url, { method: "POST", body: JSON.stringify({ ...input, ...update }) }));
let db: ReturnType<typeof makeFakeDb>;
const userId = randomUUID();
beforeEach(() => {
  vi.resetAllMocks();
  db = makeFakeDb({ credit_reservations: [], podcasts: [] });
  h.guard.mockResolvedValue({ ok: true, ctx: { userId, service: db.client } });
  h.wallet.mockResolvedValue({ totalCredits: 55 });
  h.source.mockResolvedValue({ mode: "topic", pages: [] });
  h.run.mockImplementation(async (_, opts) => {
    const episode = { title: "Kuvvetler", chapters: [{ title: "Üs", lines: [{ speaker: "ada", text: "İkinin karesi dörttür." }] }] };
    await opts.saveEpisode(episode);
    db.db.tables.credit_reservations.push({ user_id: userId, idempotency_key: opts.idempotencyKey,
      status: "committed", action_code: opts.actionCode });
    return { ok: true, episode };
  });
});

it("teklif güncel tarifeyi okur, onaydan önce kayıt ve rezervasyon yok", async () => {
  expect(await (await GET(new Request(url))).json()).toEqual({ total: 55, price: 30 });
  expect(db.db.tables.podcasts).toHaveLength(0);
  expect(db.reservations()).toHaveLength(0);
  expect(h.run).not.toHaveBeenCalled();
});
it("kayıp yanıtta kesinleşen bölüm tek kimlikle geri gelir, bekleyen ücret başarı değildir", async () => {
  const original = await (await post()).json();
  expect(original).toMatchObject({ title: "Kuvvetler", length: "ozet", podcastId: expect.any(String) });
  expect(h.run.mock.calls[0][1]).toMatchObject({ approvedCredits: 30, actionCode: "PODCAST_GENERATE" });
  expect(await (await post()).json()).toMatchObject({ ...original, cached: true, creditsSpent: 0 });
  db.reservations()[0].status = "pending";
  expect((await post()).status).toBe(409);
  db.reservations()[0].status = "refunded";
  expect((await post()).status).toBe(409);
  expect(h.run).toHaveBeenCalledTimes(1);
  expect(db.db.tables.podcasts).toHaveLength(1);
});
it("erişilemeyen PDF yerine genel konuya geçmez", async () => {
  expect((await post({ documentId: randomUUID() })).status).toBe(409);
  expect(h.run).not.toHaveBeenCalled();
  expect(h.source).not.toHaveBeenCalled();
});
it.each([
  ["Bu PDF’den kısa bir podcast oluştur", "ozet", true],
  ["Bana bu konudan soru cevap podcast hazırla", "soru_cevap", false],
  ["Bilge, üslü sayılar hakkında basit bir podcast yap", "basit", false],
  ["Üslü sayılar için derinlemesine podcast hazırlayabilir misin?", "derin", false],
  ["Bu konudan podcast hazırla", "diyalog", false],
] as const)("tek komut · %s", (text, length, pdf) => {
  expect(readPodcastCommand(text)).toMatchObject({ kind: "podcast", length, pdf });
});
it("eski komutu ders konusu olarak seçmez", () => {
  const command = readPodcastCommand("Bu konudan bir podcast oluştur")!;
  expect(resolveDeckTopic(command, [{ role: "user", text: "Üslü sayılar" },
    { role: "user", text: "Bir podcast oluştur" }])).toBe("Üslü sayılar");
});
it.each(["podcast yapma", "‘Bu konudan podcast hazırla’ dedi", "PDF'den podcast hazırla", "Şimdi değil, podcast hazırla",
  "Bir podcast ve beş kart hazırla", "Üç podcast yap", "Ders sesini 5 dakikalık podcast yap"])("yetkisiz işlem üretmez · %s",
  text => expect(readPodcastCommand(text)).toBeNull());

it("değişmiş konu, süre veya kaynağa aynı onayla ikinci kez ücret ayırmaz", async () => {
  expect((await post()).status).toBe(200);
  for (const update of [{ length: "derin" }, { topic: "Fonksiyonlar" }, { documentId: randomUUID() },
    { topic: "Fonksiyonlar", clientRequestId: input.clientRequestId.toUpperCase() }]) {
    const response = await post(update);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "operation_conflict" });
  }
  expect(h.run).toHaveBeenCalledTimes(1);
  expect(h.source).toHaveBeenCalledTimes(1);
  expect(db.reservations()).toHaveLength(1);
  expect(db.db.tables.podcasts).toHaveLength(1);
  expect((await post({ clientRequestId: randomUUID(), topic: "Fonksiyonlar" })).status).toBe(200);
  expect(h.run).toHaveBeenCalledTimes(2);
});

it("10.10 · eski stüdyonun kimliksiz üretimi ve kayıp yanıt tekrarı yeni ücret doğurmaz", async () => {
  const legacy = { topic: "Fotosentez", length: "diyalog", documentId: randomUUID() };
  for (const checkOnly of [false, false, true]) {
    const res = await POST(new Request(url, {
      method: "POST", headers: checkOnly ? { "X-Podcast-Check": "1" } : {}, body: JSON.stringify(legacy),
    }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "missing_operation" });
  }
  expect(h.source).not.toHaveBeenCalled();
  expect(h.run).not.toHaveBeenCalled();
  expect(db.reservations()).toHaveLength(0);
  expect(db.db.tables.podcasts).toHaveLength(0);
});

it("kimliksiz fiyat onayını reddeder, eski kaydın teyitli teslimini ücretsiz açar", async () => {
  expect((await post({ clientRequestId: undefined })).status).toBe(400);
  const saved = await (await post()).json();
  db.reservations()[0].idempotency_key = "studio-podcast:" + userId + ":" + saved.podcastId;
  expect(await (await post()).json()).toMatchObject({ cached: true, creditsSpent: 0, podcastId: saved.podcastId });
  expect(h.run).toHaveBeenCalledTimes(1);
});

it("K048 · kapalı girişim ancak sahibinin defterinde tam iade varsa yeni onaya döner", async () => {
  const id = randomUUID();
  const key = "studio-podcast:request:" + userId + ":" + input.clientRequestId;
  const row = { user_id: userId, action_code: "PODCAST_GENERATE", id, status: "pending",
    idempotency_key: key, ledger_key: "deneme", amount: 30 };
  db.db.tables.credit_reservations.push(row);
  const entry = { user_id: userId, idempotency_key: "refund:deneme", entry_type: "refund", delta: 30 };
  const pending = async () => {
    const response = await post();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: "operation_pending" });
  };
  db.db.tables.credit_ledger = [entry];
  await pending();
  row.status = "refunded";
  for (const invalid of [[], [{ ...entry, delta: 29 }], [{ ...entry, user_id: randomUUID() }],
    [{ ...entry, entry_type: "gift" }], [{ ...entry, idempotency_key: "refund:farklı" }]]) {
    db.db.tables.credit_ledger = invalid;
    await pending();
  }
  db.db.tables.credit_ledger = [entry];
  for (let i = 0; i < 2; i++) {
    const response = await post();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "operation_refunded", settlement: "refunded",
      refunded: true, clientRequestId: input.clientRequestId });
  }
  expect(h.run).not.toHaveBeenCalled();
  expect(h.source).not.toHaveBeenCalled();
  expect((await post({ clientRequestId: randomUUID() })).status).toBe(200);
  expect(h.run).toHaveBeenCalledOnce();
  expect(db.reservations()[0]).toEqual(row);
});

it("K048 · yanıt kaybından sonraki kontrol kayıt bulamazsa üretim veya tahsilat başlatmaz", async () => {
  const response = await POST(new Request(url, { method: "POST", headers: { "X-Podcast-Check": "1" },
    body: JSON.stringify(input) }));
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ code: "operation_pending" });
  expect(h.run).not.toHaveBeenCalled();
  expect(h.source).not.toHaveBeenCalled();
});

it("K048 · kesinleşmesi kesilen yazılı bölümü iade sonrasında teslim etmez veya yeniden ücretlendirmez", async () => {
  h.run.mockImplementationOnce(async (_, opts) => {
    await opts.saveEpisode({ title: "Kuvvetler", chapters: [{ title: "Üs", lines: [] }] });
    return { ok: false, status: 503, error: "generation_failed", settlement: "refunded" };
  });
  for (let i = 0; i < 2; i++) {
    const response = await post();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: "operation_pending" });
  }
  expect(h.run).toHaveBeenCalledOnce();
  expect(db.db.tables.podcasts).toHaveLength(1);
});
