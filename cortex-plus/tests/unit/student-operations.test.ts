import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
const { send, push } = vi.hoisted(() => ({ send: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/email/mailer", () => ({ sendEmail: send }));
vi.mock("@/lib/notifications/push", () => ({ sendPushToUser: push }));
import { packageSummary } from "@/lib/admin/package-finance";
import { dailyBalance, readDailyBalance } from "@/lib/admin/daily-operations";
import { digestNeedsAttention, type DailyDigest } from "@/lib/admin/daily-digest";
import { notifyFounderDevice, incidentImpact } from "@/lib/founder-cockpit/incident";
import { dispatchFounderAlerts, resolveAlerts } from "@/lib/founder-cockpit/alert-dispatch";
import type { AlertCandidate } from "@/lib/founder-cockpit/alerts";
const now = new Date("2026-12-27T11:00:00Z");
const notice: AlertCandidate = { key: "health:prep", kind: "health", severity: "critical",
  title: "Ders", summary: "Üretim kesildi", impact: "Dersler etkilenebilir", action: "Sistemi kontrol et" };
afterEach(() => vi.resetAllMocks());
describe("günlük operasyon özeti", () => {
  it.each([[7400, 26, false], [7500, 25, false], [7600, 24, true]] as const)("gider %i kuruşta eşik", (expense, margin, low) => {
    const balance = dailyBalance(10000, expense);
    expect(balance).toMatchObject({ margin, low });
    if (low) expect(digestNeedsAttention({ balance } as DailyDigest)).toBe(true);
  });
  it("pakette tüm kalemleri dahil eder, tahmini gösterir ve eksik giderde marjı gizler", () => {
    expect(packageSummary(10000, [4100,1000,500,1000,900,100], true))
      .toMatchObject({ low:true, margin:24, main:"API", cost:7600, estimated:true });
    expect(packageSummary(10000, [100, 500], false)).toMatchObject({ low:false, margin:null });
    expect(packageSummary(10000, [3900,1000,500,1000,900,100], false))
      .toMatchObject({ low:false, margin:26, estimated:false });
  });
  it("tahsilat değişince önceki doğrulamayı kullanmaz, sıfır geliri oranlamaz", async () => {
    const query = { select: () => query, eq: () => query, order: () => query, limit: () => query,
      maybeSingle: async () => ({ data: { metadata: { cost: 7600, net: 10000 } } }) };
    const client = { from: () => query } as unknown as SupabaseClient;
    expect((await readDailyBalance(client, now, 10000)).low).toBe(true);
    expect(await readDailyBalance(client, now, 20000)).toMatchObject({ cost: null, margin: null, low: false });
    expect(dailyBalance(0, 100).margin).toBeNull();
    expect(dailyBalance(120, -100).profit).toBeNull();
  });
  it("üç öğrencinin dört hatasını üç kişi olarak sayar", async () => {
    const query = { select: () => query, gte: () => query, lte: () => query, not: () => query,
      limit: () => ({ data: ["A","B","B","C"].map(user_id => ({ user_id })), count: 4 }) };
    expect((await incidentImpact({ from: () => query } as unknown as SupabaseClient, notice, now)).impact).toContain("sayısı 3");
  });
  it("kurucu olmayan cihazlara uyarı gitmez", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({data:"x"}).mockResolvedValueOnce({data:false});
    expect(await notifyFounderDevice({ rpc } as unknown as SupabaseClient,"support@example.test")).toBe(false);
    expect(push).not.toHaveBeenCalled();
  });
  it("açık kritik olay tekrarlanmaz, aynı sorunun birden çok eski kaydı yalnız bir kapanış üretir", async () => {
    send.mockResolvedValue({ ok: true }); push.mockResolvedValue({ delivered: 1 });
    const row = { alert_key: notice.key, severity: "critical", title: "Ders", sent_to: "x@example.test", resolved_at: null, created_at: "2026-12-27T06:00:00Z" };
    const read = { select: () => read, in: () => read, not: () => read, order: () => read, limit: () => ({ data: [row] }) };
    const write = { in: () => write, is: () => write, select: () => ({ data: [row,row] }) };
    const client = { from: () => ({ ...read, update: () => write }), rpc: vi.fn().mockResolvedValueOnce({data:"x"}).mockResolvedValueOnce({data:true}) } as unknown as SupabaseClient;
    expect((await dispatchFounderAlerts(client, [notice], row.sent_to, now)).skipped).toBe(1);
    expect(send).not.toHaveBeenCalled();
    await resolveAlerts(client, [notice.key], now, row.sent_to);
    expect(send).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].subject).toContain("Düzeldi");
  });
});

it("9.2 · üç kişinin ses iadeleri tek olaydır, veri yokluğu kapanış sayılmaz", async () => {
  const { audioEvidence, audioIncidentKey } = await import("@/lib/founder-cockpit/audio-incident");
  send.mockResolvedValue({ ok: true });
  push.mockResolvedValue({ delivered: 1 });
  const email = "founder@example.test";
  const row = (id: string, status = "refunded", time = -1000) => ({
    user_id: "private-" + id, status, created_at: new Date(now.getTime() + time).toISOString(),
  });
  const refunds = ["A","A","B","C"].map(v => row(v));
  let sample = refunds;
  let total = refunds.length;
  const audio = { select: () => audio, eq: (column: string, value: string) => {
    expect([column,value]).toEqual(["action_code","AUDIO_SYNTHESIZE"]);
    return audio;
  }, gte: () => audio, lte: () => audio, limit: () => ({ data: sample, count: total }) };
  type Event = { alert_key: string; resolved_at: string | null; created_at: string };
  const events: Event[] = [];
  const read = { select: () => read, in: () => read, not: () => read, order: () => read,
    limit: () => ({ data: events }),
    insert: (event: Event) => events.push({ ...event, created_at: now.toISOString(), resolved_at: null }),
    update: ({ resolved_at }: Event) => {
      const write = { in: () => write, is: () => write, lt: (_key: string, before: string) => ({
        select: () => {
          const open = events.filter(e => e.alert_key === audioIncidentKey && !e.resolved_at && e.created_at < before);
          open.forEach(e => { e.resolved_at = resolved_at; });
          return { data: open };
        },
      }) };
      return write;
    } };
  const client = { from: (table: string) => table === "credit_reservations" ? audio : read,
    rpc: async (fn: string) => ({ data: fn === "is_founder" ? true : "owner" }) } as unknown as SupabaseClient;
  async function observe(data: typeof sample, count = data.length) {
    sample = data; total = count;
    const time = new Date(now.getTime()+2000);
    const { candidate, successAt } = await audioEvidence(client, time);
    if (candidate) await dispatchFounderAlerts(client, [candidate], email, time);
    if (successAt) await resolveAlerts(client, [audioIncidentKey], time, email, successAt);
  }
  await observe(refunds.slice(0,3));
  await observe(refunds, 1001);
  expect(send).not.toHaveBeenCalled();
  await observe(refunds);
  await observe(refunds);
  await observe([]);
  await observe([row("A","committed")]);
  await observe([row("B","pending")]);
  await observe([row("C","committed", 1000),row("A")]);
  expect(events).toHaveLength(1);
  expect(send).toHaveBeenCalledOnce();
  expect(push).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0].text).toContain("sayısı 3");
  await observe([row("A","committed",1000)]);
  await observe([row("A","committed",1000)]);
  expect(send).toHaveBeenCalledTimes(2);
  expect(push).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][0].subject).toContain("Düzeldi");
  expect(JSON.stringify([push.mock.calls, send.mock.calls, events])).not.toContain("private-");
});
