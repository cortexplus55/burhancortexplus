import { describe, expect, it } from "vitest";
import {
  computeRefundPlan,
  refundCreditSummary,
  isPaymentRefundLedgerEntry,
  reconcileDeltaRef,
  refundLedgerIdempotencyKey,
  shouldTouchSubscription,
  sumAppliedRefunds,
} from "@/lib/payments/refund";
import { parsePaytrTryToKurus } from "@/lib/payments/paytr";

describe("computeRefundPlan", () => {
  it("T1: 150 kredi, bakiye 150, tam iade → reversed 150, unrecovered 0", () => {
    const plan = computeRefundPlan({
      paidKurus: 15000,
      refundKurus: 15000,
      alreadyRefundedKurus: 0,
      purchasedCredits: 150,
      alreadyReversedCredits: 0,
      availableBalance: 150,
      isSubscription: false,
    });
    expect(plan.isFull).toBe(true);
    expect(plan.toReverse).toBe(150);
    expect(plan.reversed).toBe(150);
    expect(plan.unrecovered).toBe(0);
  });

  it("T2: 150 kredi, bakiye 40 → reversed 40, unrecovered 110", () => {
    const plan = computeRefundPlan({
      paidKurus: 15000,
      refundKurus: 15000,
      alreadyRefundedKurus: 0,
      purchasedCredits: 150,
      alreadyReversedCredits: 0,
      availableBalance: 40,
      isSubscription: false,
    });
    expect(plan.reversed).toBe(40);
    expect(plan.unrecovered).toBe(110);
  });

  it("T3: kısmi %50 ×2 toplam 150'yi aşmaz", () => {
    const first = computeRefundPlan({
      paidKurus: 15000,
      refundKurus: 7500,
      alreadyRefundedKurus: 0,
      purchasedCredits: 150,
      alreadyReversedCredits: 0,
      availableBalance: 150,
      isSubscription: false,
    });
    const second = computeRefundPlan({
      paidKurus: 15000,
      refundKurus: 7500,
      alreadyRefundedKurus: 7500,
      purchasedCredits: 150,
      alreadyReversedCredits: 75,
      availableBalance: 75,
      isSubscription: false,
    });
    expect(first.toReverse + second.toReverse).toBe(150);
    expect(second.isFull).toBe(true);
  });

  it("199 TL için 66 + 133 TL iade 66 + 134 krediye karşılık gelir", () => {
    const base = { paidKurus: 19900, purchasedCredits: 200, availableBalance: 200, isSubscription: false };
    const first = computeRefundPlan({ ...base, refundKurus: 6600, alreadyRefundedKurus: 0, alreadyReversedCredits: 0 });
    expect(first).toMatchObject({ toReverse: 66, reversed: 66, isFull: false });
    const second = computeRefundPlan({ ...base, refundKurus: 13300, alreadyRefundedKurus: 6600, alreadyReversedCredits: first.reversed });
    expect(second).toMatchObject({ toReverse: 134, reversed: 134, isFull: true });
  });

  it("harcanmış olan 46 kredi sonraki yüklemeden tekrar kesilmez", () => {
    const applied = { kind: "payment_refund", state: "applied", ref: "a", reversed: 20 };
    for (const detail of [{ unrecovered: 46 }, { to_reverse: 66 }, {}]) {
      const history = sumAppliedRefunds([{ amount_try: 6600, reason: JSON.stringify({ ...applied, ...detail }) }]);
      const plan = computeRefundPlan({
        ...history, paidKurus: 19900, refundKurus: 13300, purchasedCredits: 200, availableBalance: 200, isSubscription: false,
      });
      expect(plan).toMatchObject({ toReverse: 134, reversed: 134, unrecovered: 0 });
    }
  });

  it("eski kısmi iadelerin yuvarlama farkını kapanışta hesaba katar", () => {
    const history = sumAppliedRefunds(["a", "b"].map((ref) => ({
      amount_try: 5150,
      reason: JSON.stringify({ kind: "payment_refund", state: "applied", ref, reversed: 51, unrecovered: 0 }),
    })));
    const plan = computeRefundPlan({
      ...history, paidKurus: 19900, refundKurus: 9600, purchasedCredits: 200, availableBalance: 98, isSubscription: false,
    });
    expect(plan).toMatchObject({ toReverse: 98, reversed: 98, isFull: true });
  });

  it("T4: floor — 3 kuruş artığı kredi üretmez", () => {
    const plan = computeRefundPlan({
      paidKurus: 10000,
      refundKurus: 3,
      alreadyRefundedKurus: 0,
      purchasedCredits: 100,
      alreadyReversedCredits: 0,
      availableBalance: 100,
      isSubscription: false,
    });
    expect(plan.toReverse).toBe(0);
  });

  it("T5/T6 abonelik tam/kısmi", () => {
    const now = new Date("2026-09-28T12:00:00Z");
    const cancel = computeRefundPlan({
      paidKurus: 59900,
      refundKurus: 59900,
      alreadyRefundedKurus: 0,
      purchasedCredits: 0,
      alreadyReversedCredits: 0,
      availableBalance: 0,
      isSubscription: true,
      periodDays: 30,
      currentPeriodEnd: new Date("2026-10-20T12:00:00Z"),
      now,
    });
    expect(cancel.cancelSubscription).toBe(true);

    const shrink = computeRefundPlan({
      paidKurus: 59900,
      refundKurus: 59900,
      alreadyRefundedKurus: 0,
      purchasedCredits: 0,
      alreadyReversedCredits: 0,
      availableBalance: 0,
      isSubscription: true,
      periodDays: 30,
      currentPeriodEnd: new Date("2026-11-15T12:00:00Z"),
      now,
    });
    expect(shrink.cancelSubscription).toBe(false);
    expect(shrink.shrinkPeriodEnd).toBeTruthy();

    const partial = computeRefundPlan({
      paidKurus: 59900,
      refundKurus: 10000,
      alreadyRefundedKurus: 0,
      purchasedCredits: 0,
      alreadyReversedCredits: 0,
      availableBalance: 0,
      isSubscription: true,
      periodDays: 30,
      currentPeriodEnd: new Date("2026-10-20T12:00:00Z"),
    });
    expect(partial.cancelSubscription).toBe(false);
    expect(partial.shrinkPeriodEnd).toBeNull();
  });

  it("B5: touchSubscription=false iken abonelik planı değişmez", () => {
    const plan = computeRefundPlan({
      paidKurus: 59900,
      refundKurus: 59900,
      alreadyRefundedKurus: 0,
      purchasedCredits: 0,
      alreadyReversedCredits: 0,
      availableBalance: 0,
      isSubscription: true,
      touchSubscription: false,
      periodDays: 30,
      currentPeriodEnd: new Date("2026-10-20T12:00:00Z"),
    });
    expect(plan.skipSubscription).toBe(true);
    expect(plan.cancelSubscription).toBe(false);
    expect(plan.shrinkPeriodEnd).toBeNull();
  });
});

describe("shouldTouchSubscription / B5", () => {
  it("legacy refunded + refunds yok → aboneliğe dokunma", () => {
    expect(
      shouldTouchSubscription({
        paymentStatus: "refunded",
        alreadyRefundedKurus: 0,
        isSubscription: true,
      }),
    ).toBe(false);
  });

  it("paid abonelik ödemesi → dokun", () => {
    expect(
      shouldTouchSubscription({
        paymentStatus: "paid",
        alreadyRefundedKurus: 0,
        isSubscription: true,
      }),
    ).toBe(true);
  });
});

describe("sumAppliedRefunds", () => {
  it("yalnızca applied sayılır; applying/pending tutara girmez (B1)", () => {
    const sum = sumAppliedRefunds([
      {
        id: "1",
        amount_try: 15000,
        reason: JSON.stringify({
          state: "applying",
          ref: "r1",
          kind: "payment_refund",
          merchant_oid: "x",
          payment_id: "p",
          source: "admin",
          reversed: 150,
        }),
        created_at: new Date().toISOString(),
      },
      {
        id: "2",
        amount_try: 5000,
        reason: JSON.stringify({
          state: "applied",
          ref: "r2",
          kind: "payment_refund",
          merchant_oid: "x",
          payment_id: "p",
          source: "admin",
          reversed: 50,
        }),
        created_at: new Date().toISOString(),
      },
    ]);
    expect(sum.alreadyRefundedKurus).toBe(5000);
    expect(sum.alreadyReversedCredits).toBe(50);
    expect(sum.appliedRefs.has("r2")).toBe(true);
    expect(sum.appliedRefs.has("r1")).toBe(false);
    expect(sum.inProgressByRef.has("r1")).toBe(true);
  });
});

describe("reconcileDeltaRef", () => {
  it("aynı toplam → aynı ref (B2 uydurma ref yok)", () => {
    expect(reconcileDeltaRef("cpoid", 5000)).toBe(reconcileDeltaRef("cpoid", 5000));
    expect(reconcileDeltaRef("cpoid", 5000)).not.toBe(reconcileDeltaRef("cpoid", 7500));
  });
});

describe("parsePaytrTryToKurus", () => {
  it("TR binlik ayraçlı tutarı okur (B2)", () => {
    expect(parsePaytrTryToKurus("1.234,56")).toBe(123456);
    expect(parsePaytrTryToKurus("10,8")).toBe(1080);
    expect(parsePaytrTryToKurus("10.80")).toBe(1080);
  });
});

describe("refundLedgerIdempotencyKey / labels", () => {
  it("tam iade :full", () => {
    expect(
      refundLedgerIdempotencyKey({
        merchantOid: "cpabc",
        providerRef: "adm1",
        isFull: true,
        alreadyRefundedKurus: 0,
      }),
    ).toBe("payment_refund:cpabc:full");
  });

  it("payment_refund önekini tanır", () => {
    expect(
      isPaymentRefundLedgerEntry({
        entry_type: "adjustment",
        idempotency_key: "payment_refund:cp:full",
      }),
    ).toBe(true);
  });
});

describe("İade hareketi açıklaması", () => {
  it("eşzamanlı veya daha yeni hak korunduğunda öğrenciye harcama atfetmez", () => {
    const label = refundCreditSummary({state:"applied",reversed:0,unrecovered:600});
    expect(label).toContain("600 kredi geri alınamadı");
    expect(label).toContain("karşılaştırın");
    expect(label).not.toMatch(/harcanmış|0 kredi geri alındı/u);
  });
  it("kısmi geri almayı ayırır, bekleyen siparişi tamamlanmış göstermez", () => {
    expect(refundCreditSummary({state:"applied",reversed:250,unrecovered:50})).toContain("250 kredi geri alındı · 50 kredi geri alınamadı");
    expect(refundCreditSummary({state:"pending",reversed:250})).toBe("");
    expect(refundCreditSummary(null)).toBe("");
  });
});
