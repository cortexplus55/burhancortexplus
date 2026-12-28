import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/learning/podcast/generate/route";
import { readPodcastCommand, resolveDeckTopic } from "@/lib/tutor/deck-intent";
import { makeFakeDb } from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({ guard: vi.fn(), run: vi.fn(), source: vi.fn(), wallet: vi.fn() }));
vi.mock("@/lib/api/guards", () => ({
  withUser: h.guard,
  errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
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

it("kimliksiz fiyat onayını reddeder, eski kaydın teyitli teslimini ücretsiz açar", async () => {
  expect((await post({ clientRequestId: undefined })).status).toBe(400);
  const saved = await (await post()).json();
  db.reservations()[0].idempotency_key = "studio-podcast:" + userId + ":" + saved.podcastId;
  expect(await (await post()).json()).toMatchObject({ cached: true, creditsSpent: 0, podcastId: saved.podcastId });
  expect(h.run).toHaveBeenCalledTimes(1);
});
