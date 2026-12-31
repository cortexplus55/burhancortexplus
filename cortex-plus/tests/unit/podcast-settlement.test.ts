import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refundCredits } from "@/lib/credits/service";
import { releasePodcastCredits } from "@/lib/learning/podcast-settlement";
import { makeFakeDb } from "./helpers/fake-supabase";
import { podcastFailureJob, podcastJobView, verifiedPodcastJobView, PODCAST_JOB_STALE_MS } from "@/lib/learning/podcast-job";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/credits/service", () => ({ refundCredits: vi.fn(async () => undefined) }));
vi.mock("@/lib/rate-limit", () => ({ redisPipeline: async () => null }));

function db(status: string, delta: number | null = 15, amount = 15) {
  const filters: Record<string, Record<string, string>> = {};
  const service = {
    from(table: string) {
      filters[table] = {};
      return {
        select() { return this; },
        eq(key: string, value: string) { filters[table][key] = value; return this; },
        async maybeSingle() {
          return { data: table === "credit_reservations"
            ? { id: "res", status, amount, ledger_key: "entry" }
            : filters[table].entry_type === "debit" ? { id: "d" }
              : delta === Number(filters[table].delta) ? { id: "refund" } : null };
        },
      };
    },
  } as unknown as SupabaseClient;
  return { service, filters };
}

describe("Podcast kredi sonucu", () => {
  it("RPC yanıtı kaybolsa bile ilgili öğrencinin aynı tutardaki iade hareketini doğrular", async () => {
    vi.mocked(refundCredits).mockRejectedValueOnce(new Error("network"));
    const { service, filters } = db("refunded");
    expect(await releasePodcastCredits(service, "student", "res")).toBe("refunded");
    expect(filters).toEqual({
      credit_reservations: { user_id: "student", id: "res", action_code: "PODCAST_GENERATE" },
      credit_ledger: { user_id: "student", entry_type: "refund", idempotency_key: "refund:entry",
        action_code: "PODCAST_GENERATE", reference_id: "d", amount: 15, delta: 15 },
    });
  });

  it.each([["committed", 15], ["reserved", 15], ["refunded", 14], ["refunded", null]] as const)(
    "doğrulanmayan iade bekler (%s, %s)", async (status, delta) => {
      const { service } = db(status, delta);
      expect(await releasePodcastCredits(service, "student", "res")).toBe("pending");
    });

  it("ücretsiz işlerde iade iddiası oluşturmaz", async () => {
    const { service, filters } = db("refunded", null, 0);
    expect(await releasePodcastCredits(service, "student", null)).toBe("not_charged");
    expect(filters).toEqual({});
    expect(await releasePodcastCredits(service, "student", "res")).toBe("not_charged");
    expect(filters.credit_ledger).toBeUndefined();
  });

  it.each(["running", "failed"] as const)("aynı işin geç gelen iadesini yeni bir ödeme başlatmadan doğrular (%s)", async (status) => {
    const stored = {
      ...(status === "running" ? { status, startedAt: 0 } : podcastFailureJob(null, 0, 1)),
      creditAttempt: "attempt-1",
    };
    const { client, db } = makeFakeDb({
      credit_reservations: [{ id: "r", user_id: "u", action_code: "PODCAST_GENERATE", amount: 15, status: "pending", ledger_key: "mk:episode" }],
      credit_ledger: [{
        user_id: "u", entry_type: "debit", action_code: "PODCAST_GENERATE",
        id: "debit", amount: 15, delta: -15, idempotency_key: "mk:episode", metadata: { podcast_attempt: "attempt-1" },
        "metadata->>podcast_attempt": "attempt-1", reference_id: "r",
      }],
    });
    const check = (user = "u", job = stored) => verifiedPodcastJobView(client, user, job, PODCAST_JOB_STALE_MS);
    expect(await check()).toMatchObject({ status: "failed", refunded: false, settlement: "pending" });
    db.tables.credit_reservations[0].status = "refunded";
    expect(await check()).toMatchObject({ refunded: false, settlement: "pending" });
    db.tables.credit_ledger.push({ id: "refund", user_id: "u", entry_type: "refund", idempotency_key: "refund:mk:episode",
      reference_id: "different", action_code: "PODCAST_GENERATE", amount: 15, delta: 15 });
    const claimed = { ...podcastFailureJob({ settlement: "refunded" }, 0, 1), creditAttempt: "attempt-1" };
    expect(await verifiedPodcastJobView(client, "u", claimed)).toMatchObject({ refunded: false, settlement: "pending" });
    db.tables.credit_ledger[1].reference_id = "debit";
    const verified = await check();
    expect(verified).toMatchObject({ refunded: true, settlement: "refunded" });
    expect(verified).not.toHaveProperty("creditAttempt");
    expect(await check("other")).toMatchObject({ refunded: false, settlement: "pending" });
    expect(await check("u", { ...stored, creditAttempt: "attempt-2" })).toMatchObject({ refunded: false, settlement: "pending" });
    expect(db.log.every(item => item.op === "select")).toBe(true);
  });

  it("kayıp yanıt, süresi dolan ve eski işlerin iadesini varsaymaz", () => {
    for (const job of [
      podcastFailureJob(null, 0, 1),
      podcastFailureJob({ code: "generation_busy" }, 0, 1),
      podcastJobView({ status: "failed", refunded: true, error: "generation_failed", startedAt: 0, finishedAt: 1 }),
      podcastJobView({ status: "running", startedAt: 0 }, PODCAST_JOB_STALE_MS),
    ]) expect(job).toMatchObject({ status: "failed", refunded: false, settlement: "pending" });
    expect(podcastFailureJob({ settlement: "refunded" }, 0, 1)).toMatchObject({ refunded: true });
    expect(podcastFailureJob({ settlement: "not_charged" }, 0, 1)).toMatchObject({ refunded: false });
  });
});

it("işlem geçmişi yeni rezervasyon ile iadesi doğrulanmamış eski işi ayırır", async () => {
  const { studentLedger } = await import("@/lib/credits/ledger-status");
  const debit = { id: "1", reference_id: "res", amount: 15, action_code: "PODCAST_GENERATE", idempotency_key: "k", entry_type: "debit",
    created_at: "2026-01-02T02:00:00Z", delta: -15 };
  const now = Date.parse(debit.created_at);
  const {client: service, db} = makeFakeDb({
    credit_reservations: [{ user_id: "u", action_code: "PODCAST_GENERATE", id: "res", amount: 15, ledger_key: "k", status: "pending" }],
    credit_ledger: [],
  });
  const state = db.tables.credit_reservations[0];
  expect((await studentLedger(service, "u", [debit], now))[0].label).toContain("Kredi ayrıldı");
  expect((await studentLedger(service, "u", [debit], now + 400_000))[0].label).toContain("İade doğrulanıyor");
  state.status = "refunded";
  expect((await studentLedger(service, "u", [debit], now))[0].label).toContain("İade doğrulanıyor");
  const refund = { ...debit, id: "2", entry_type: "refund", delta: 15, idempotency_key: "refund:k" };
  db.tables.credit_ledger.push({ ...refund, user_id: "u", reference_id: "other" });
  expect((await studentLedger(service, "u", [refund, debit], now))[1].label).toContain("İade doğrulanıyor");
  db.tables.credit_ledger[0].reference_id = "1";
  expect((await studentLedger(service, "u", [debit], now))[0].podcast).toEqual({state: "refunded"});
  const confirmed = await studentLedger(service, "u", [refund, debit], now);
  expect(confirmed[0]).toMatchObject({ tone: "refund", delta: 15 });
  expect(confirmed[1].label).not.toContain("doğrulanıyor");
});

it("8.5 • eski tahsilat, aynı tarihli başka kayıt ve gerçek bölüm tek işlemde ayrılır", async () => {
  const { readPodcastMovement, studentLedger } = await import("@/lib/credits/ledger-status");
  const user = crypto.randomUUID(), id = crypto.randomUUID(), episodeId = crypto.randomUUID();
  const base = { user_id: user, action_code: "PODCAST_GENERATE", amount: 15 };
  const debit = { ...base, id, reference_id: "r", entry_type: "debit", delta: -15, created_at: "2026-12-30T12:00:00Z",
    metadata: {}, idempotency_key: "mk:original" };
  const reservation = { ...base, id: "r", status: "committed", ledger_key: "mk:original", idempotency_key: "studio-podcast:" + user + ":" + episodeId };
  const chapters = [{ studioReceipt: true, title: "Fotosentez", lines: [{ speaker: "ada", text: "Işık enerjisi." }] }];
  const {client, db} = makeFakeDb({ credit_ledger: [debit], credit_reservations: [reservation],
    podcasts: [{ user_id: user, id: episodeId, created_at: debit.created_at, chapters }] });
  const read = () => readPodcastMovement(client, user, id);
  const unknown = { label: "Podcast · Teslim doğrulanamadı", delta: -15, podcast: {state: "unconfirmed"} };
  expect(await read()).toMatchObject(unknown);
  expect(await readPodcastMovement(client, "other", id)).toBeNull();
  expect(await readPodcastMovement(client, user, [id])).toBeNull();
  db.tables.credit_reservations[0].idempotency_key = "studio-podcast:request:" + user + ":" + crypto.randomUUID();
  expect(await read()).toMatchObject(unknown);
  db.tables.credit_ledger[0].metadata = { podcast_attempt: episodeId };
  db.tables.credit_ledger[0]["metadata->>podcast_attempt"] = episodeId;
  db.tables.podcasts[0].user_id = "other";
  expect(await read()).toMatchObject(unknown);
  db.tables.podcasts[0].user_id = user;
  for (const broken of [[], [{ studioReceipt: true, lines: [] }], [{ lines: chapters[0].lines }]]) {
    db.tables.podcasts[0].chapters = broken;
    expect(await read()).toMatchObject(unknown);
  }
  db.tables.podcasts[0].chapters = chapters;
  for (const view of await Promise.all([read(), read()])) {
    expect(view?.podcast).toEqual({ state: "delivered", episodeId });
    expect(view).not.toHaveProperty("metadata");
  }
  db.tables.credit_ledger.push({ ...db.tables.credit_ledger[0], id: "second" });
  expect(await read()).toMatchObject(unknown);
  db.tables.credit_ledger.pop();
  db.tables.credit_reservations[0].amount = 30;
  expect(await read()).toMatchObject(unknown);
  db.tables.credit_reservations[0].amount = 15;
  db.tables.credit_reservations[0].status = "refunded";
  expect((await read())?.podcast).toEqual({ state: "checking" });
  db.tables.credit_ledger.push({ ...base, id: "refund", reference_id: id, entry_type: "refund", delta: 15, idempotency_key: "refund:mk:original" });
  expect((await read())?.podcast).toEqual({ state: "review" });
  expect(db.log.every(item => item.op === "select")).toBe(true);
  const offline = { from: () => { throw Error("offline"); } } as unknown as SupabaseClient;
  expect((await studentLedger(offline, user, [debit]))[0]).toMatchObject(unknown);
  expect((await studentLedger(client, user, [{ ...debit, idempotency_key: null }]))[0]).toMatchObject(unknown);
});

it("K094 • kullanım olayı bulunmayan p15 hareketini iade ya da teslim saymaz", async () => {
  // tests/local/k094-reconciliation.sql ile aynı, eski yazıcı provasından bağımsız kesinti.
  const { studentLedger } = await import("@/lib/credits/ledger-status");
  const base = { action_code: "PODCAST_GENERATE", amount: 15, user_id: "a" };
  const debit = { ...base, id: "episode-debit", entry_type: "debit", idempotency_key: "episode15",
    reference_id: "p15", delta: -15, created_at: "2026-12-31T06:00:00Z" };
  const { client, db } = makeFakeDb({
    credit_ledger: [debit, { ...base, id: "other-refund", user_id: "b", entry_type: "refund",
      idempotency_key: "refund:episode15", reference_id: debit.id, delta: 15 }],
    credit_reservations: [{ ...base, id: "p15", status: "committed", ledger_key: "episode15" }],
  });
  for (const rows of await Promise.all([1, 2].map(() => studentLedger(client, "a", [debit])))) {
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ delta: -15, label: "Podcast · Teslim doğrulanamadı", podcast: {state: "unconfirmed"} });
  }
  expect(db.log.every(item => item.op === "select")).toBe(true);
});
