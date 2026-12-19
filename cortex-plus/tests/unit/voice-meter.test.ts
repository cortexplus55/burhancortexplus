import { describe, expect, it } from "vitest";
import { auditExposure, auditVoice, marginScenario } from "../../scripts/review/voice-meter";
import { refundPlan, tickDecision } from "@/lib/tutor/realtime/billing";

type Input = Parameters<typeof auditVoice>[0];
const played = (lo: number, hi: number, turn = 1, session = 1): Input["attempts"][number] => ({
  turn, session, outcome: "played", spans: [[lo, hi]],
});
const paid: Input = {
  balanceBefore: 41, authorization: { mode: "paid", approvedCredits: 45 },
  close: { atMs: 600_000, reason: "user" }, attempts: [], excluded: [], posted: [],
};
const audit = (options: Partial<Input>) => auditVoice({ ...paid, ...options });

describe("gölge hesap • süre ve onay", () => {
  it.each([[0, 0], [1, 15], [59_999, 15], [60_000, 15], [60_001, 30], [120_001, 30]])(
    "konuşma toplamı %i ms → %i kredi", (ms, expected) => {
      const result = audit({ attempts: ms ? [played(0, ms)] : [] });
      expect(result).toMatchObject({ maxCredits: 30, expectedCredits: expected,
        previewBalance: 41 - expected, beyondConsentMs: Math.max(0, ms - 120_000) });
    });

  it("ilk başarılı yanıt, iki sekme, gecikmiş olay, tekrar, çakışma ve kapanış", () => {
    const attempts = [played(100_000, 135_000, 1, 2), played(0, 35_000), played(0, 35_000),
      played(20_000, 40_000, 2, 2), played(80_000, 110_000, 3, 3), played(150_000, 250_000, 4)];
    const close = { reason: "user", atMs: 100_000 } as const;
    const result = audit({ attempts, close });
    expect(result).toMatchObject({ activeMs: 60_000, expectedCredits: 15 });
    expect(audit({ attempts: attempts.reverse(), close })).toEqual(result);
    expect(() => audit({ attempts: [...attempts, played(0, 4)] })).toThrow("conflicting_receipt");
  });

  it("bağlantı ücreti ile başarılı hizmet arasındaki farkı gösterir", () => {
    const charge = { posting: 1, credits: 15 };
    const refund = { posting: 2, credits: -15 };
    expect(audit({ posted: [charge, charge] })).toMatchObject({ observedCredits: 15, differenceCredits: 15 });
    expect(audit({ posted: [charge, refund, refund] }).differenceCredits).toBe(0);
    expect(audit({ posted: [charge, { ...charge, posting: 3 }], attempts: [played(1, 350)] }).differenceCredits).toBe(15);
    expect(() => audit({ posted: [charge, { ...charge, credits: 30 }] })).toThrow("conflicting_posting");
  });

  it.each(["outage", "silence", "background", "denied", "echo", "safety"] as const)(
    "kapsam dışı aralık iki kez düşmez • %s", (reason) => {
      const result = audit({ attempts: [played(0, 100_000)], excluded: [
        { reason, span: [0, 40_000] }, { reason: "silence", span: [10_000, 45_000] },
      ] });
      expect(result).toMatchObject({ activeMs: 55_000, expectedCredits: 15 });
    });

  it("başarısız ve doğrulanmamış ses ile kriz aynı turn kimliğinde de ücretsiz", () => {
    expect(audit({ attempts: [played(0, 15_000),
      { ...played(0, 15_000, 1, 2), outcome: "safety" },
      { ...played(20_000, 30_000, 2), outcome: "failed" },
      { ...played(30_000, 40_000, 3), outcome: "unconfirmed" }] }).expectedCredits).toBe(0);
  });

  it.each([[4999, 0], [5000, 15]])("teknik kopma eşiği (%i ms) ve mevcut iade", (atMs, expected) => {
    const minutes = [{ minute: 1, key: "synthetic-1", charged: 15, settle: "charged" as const }];
    const refunds = refundPlan({ minutes, connectedAt: 0, endedAt: atMs, reason: "error" });
    expect(audit({ close: { atMs, reason: "technical" }, attempts: [played(0, atMs)] }).expectedCredits).toBe(expected);
    expect(refunds.length).toBe(expected ? 0 : 1);
  });

  it("hediye sonrası otomatik kesinti yok, kalan süre yeni bağlantıda yenilenmez", () => {
    const gift = audit({ authorization: { mode: "trial", remainingMs: 300_000 }, attempts: [played(0, 205_500)] });
    expect(gift.remainingTrialMs).toBe(94_500);
    const next = audit({ authorization: { mode: "trial", remainingMs: gift.remainingTrialMs! }, attempts: [played(0, 100_000)] });
    expect(next).toMatchObject({ remainingTrialMs: 0, beyondConsentMs: 5500, expectedCredits: 0, requiresNewConsent: true });
    expect(audit({ authorization: { mode: "unapproved" }, attempts: [played(0, 5)] }).expectedCredits).toBe(0);
    expect(audit({ authorization: { mode: "paid", approvedCredits: 15 }, attempts: [played(0, 70_000)] }))
      .toMatchObject({ expectedCredits: 15, maxCredits: 15, beyondConsentMs: 10_000 });
  });

  it("reddedilmiş izin, düşük bakiye, pasif kapanış ve geçersiz veri", () => {
    expect(audit({ close: { reason: "denied", atMs: 20_000 }, attempts: [played(0, 1_000)] }).expectedCredits).toBe(0);
    expect(audit({ balanceBefore: 14, attempts: [played(0, 10_000)] }).expectedCredits).toBe(0);
    expect(audit({ close: { reason: "idle", atMs: 60_000 } }).expectedCredits).toBe(0);
    expect(() => audit({ attempts: [played(90, 2)] })).toThrow("invalid_interval");
    expect(() => audit({ balanceBefore: NaN })).toThrow("invalid_quantity");
  });

  it("mevcut dakika sırası tekrar ve erken isteği ayırır", () => {
    const input = { connectedAt: 0, requested: 2, paidMinutes: 1, now: 58_000 };
    expect(tickDecision(input).kind).toBe("charge");
    expect(tickDecision({ ...input, now: 57_999 }).kind).toBe("early");
    expect(tickDecision({ ...input, paidMinutes: 2 }).kind).toBe("already");
    expect(tickDecision({ ...input, requested: 3 }).kind).toBe("invalid");
  });
});

describe("gölge hesap • sentetik maliyet sınırı", () => {
  const limits = {
    stt: { requests: 2, maxMicros: 500 }, llm: { requests: 2, maxMicros: 2500 },
    tts: { requests: 6, maxMicros: 1000 }, search: { requests: 1, maxMicros: 10_000 },
  };
  const receipt = { request: 1, stage: "stt", micros: 400 } as const;

  it("başarısız sağlayıcı denemesi gider olabilir, aynı fiş iki kez sayılmaz", () => {
    const receipts = [receipt, receipt, { ...receipt, request: 2 },
      { request: 3, stage: "llm", micros: 2200 }, { request: 4, stage: "tts", micros: 550 },
      { request: 5, stage: "search", micros: 9000 }] as const;
    expect(auditExposure(limits, receipts, true)).toEqual({
      modeledMaxMicros: 22_000, knownMicros: 12_550, unknown: 0, exceeded: false, withinModel: true,
      counts: { stt: 2, llm: 1, tts: 1, search: 1 },
    });
    expect(auditExposure(limits, [...receipts, { ...receipt, request: 6 }], true).exceeded).toBe(true);
    expect(auditExposure(limits, [{ ...receipt, micros: 501 }], true).withinModel).toBe(false);
  });

  it("eksik fiş, sıfır veri, çelişki veya eksik fiyat güvenli ilan edilmez", () => {
    expect(auditExposure(limits, [], true).withinModel).toBe(false);
    expect(auditExposure(limits, [receipt], false).withinModel).toBe(false);
    expect(auditExposure(limits, [{ ...receipt, micros: null }], true).withinModel).toBe(false);
    expect(() => auditExposure(limits, [receipt, { ...receipt, micros: 0 }], true)).toThrow("conflicting_cost");
  });

  it("P95 ve stresin büyüğü ile %25 hedefi, ücretsiz dakika dönüşüm maliyeti dahil", () => {
    const data = { netReceipts: 300, nonVoiceCost: 90, trialCostPerPayer: 45,
      minuteP95: 2, stressedMinuteCost: 3, minutes: 30 };
    expect(marginScenario(data)).toEqual({ maxMinutes: 30, maxMinuteCost: 3, margin: 0.25 });
    expect(marginScenario({ ...data, minutes: 40 }).margin).toBeLessThan(0.25);
    expect(marginScenario({ ...data, minuteP95: 5 }).maxMinutes).toBe(18);
    expect(() => marginScenario({ ...data, minuteP95: 0 })).toThrow("missing_economics");
  });
});
