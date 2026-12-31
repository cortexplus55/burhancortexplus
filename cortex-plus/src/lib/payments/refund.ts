import "server-only";
import { invalidateSessionUserContext } from "@/lib/auth/session-context";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revertReferralPayment } from "@/lib/credits/referral-v2";

/** refunds.reason JSON — makine-okunur durum + defter özeti. */
export type RefundReasonState = "pending" | "applying" | "applied" | "failed";

export type RefundReasonPayload = {
  state: RefundReasonState;
  ref: string;
  source: "admin" | "reconcile";
  kind: "payment_refund";
  merchant_oid: string;
  payment_id: string;
  actor_id?: string | null;
  note?: string | null;
  to_reverse?: number;
  reversed?: number;
  unrecovered?: number;
  is_full?: boolean;
  cancel_subscription?: boolean;
  shrink_period_end?: string | null;
  skip_subscription?: boolean;
  paytr_err?: string | null;
  error_step?: string | null;
};

// Geri alınamayan tutar, daha yeni veya eşzamanlı bir hakka da ait olabilir.
// Yalnız kesinleşen hareketleri bildir. Bu metin cüzdana yazmaz.
export function refundCreditSummary(reason: Pick<RefundReasonPayload, "state" | "reversed" | "unrecovered"> | null) {
  if (reason?.state !== "applied") return "";
  const parts: string[] = [];
  if (reason.reversed != null && reason.reversed > 0) parts.push(reason.reversed + " kredi geri alındı");
  if (reason.unrecovered != null && reason.unrecovered > 0) {
    parts.push(reason.unrecovered + " kredi geri alınamadı. Siparişle kredi hareketlerini karşılaştırın.");
  }
  return parts.join(" · ");
}

export type ComputeRefundPlanInput = {
  paidKurus: number;
  refundKurus: number;
  alreadyRefundedKurus: number;
  purchasedCredits: number;
  alreadyReversedCredits: number;
  /** Eski kayıtlarda ayrıntı yoksa önceki iadenin kredi payı tutardan hesaplanır. */
  alreadyUnrecoveredCredits?: number;
  /** Yalnızca bu siparişle ilişkilendirilen havuzdan geri alınabilecek bakiye. */
  availableBalance: number;
  isSubscription: boolean;
  /** B5: legacy/refunded ödemede aboneliğe dokunma. */
  touchSubscription?: boolean;
  currentPeriodEnd?: Date | string | null;
  periodDays?: number | null;
  now?: Date;
};

export type ComputeRefundPlanResult = {
  refundKurus: number;
  toReverse: number;
  reversed: number;
  unrecovered: number;
  cancelSubscription: boolean;
  shrinkPeriodEnd: string | null;
  isFull: boolean;
  remainingRefundableKurus: number;
  skipSubscription: boolean;
};

/** Süre aşımı yalnız uyarı içindir. Ödeme sağlayıcısı sonucu doğrulanmadan kilit kalkmaz. */
export const PENDING_LOCK_TTL_MS = 10 * 60 * 1000;

export function parseRefundReason(raw: string | null | undefined): RefundReasonPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RefundReasonPayload>;
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.kind !== "payment_refund") return null;
    if (!parsed.ref || !parsed.state) return null;
    return parsed as RefundReasonPayload;
  } catch {
    return null;
  }
}

export function refundLedgerIdempotencyKey(opts: {
  merchantOid: string;
  providerRef: string;
  isFull: boolean;
  alreadyRefundedKurus: number;
}): string {
  if (opts.isFull && opts.alreadyRefundedKurus === 0) {
    return `payment_refund:${opts.merchantOid}:full`;
  }
  return `payment_refund:${opts.merchantOid}:${opts.providerRef}`;
}

/**
 * Mutabakat için deterministik ref: PayTR toplam iade kuruşuna bağlı.
 * reference_no olmasa da aynı toplam → aynı ref → tekrar işlenmez.
 */
export function reconcileDeltaRef(merchantOid: string, paytrTotalKurus: number): string {
  const digest = crypto
    .createHash("sha256")
    .update(`${merchantOid}|${paytrTotalKurus}`)
    .digest("hex")
    .slice(0, 40);
  return `rec${digest}`.slice(0, 64);
}

export function computeRefundPlan(
  input: ComputeRefundPlanInput,
): ComputeRefundPlanResult {
  const paid = Math.max(0, Math.floor(input.paidKurus));
  const already = Math.max(0, Math.floor(input.alreadyRefundedKurus));
  const remainingRefundableKurus = Math.max(0, paid - already);
  const refundKurus = Math.min(
    Math.max(0, Math.floor(input.refundKurus)),
    remainingRefundableKurus,
  );
  const isFull = paid > 0 && already + refundKurus >= paid;

  const purchased = Math.max(0, Math.floor(input.purchasedCredits));
  const alreadyReversed = Math.max(0, Math.floor(input.alreadyReversedCredits));
  const available = input.isSubscription && input.touchSubscription === false
    ? 0 : Math.max(0, Math.floor(input.availableBalance));

  // Kısmi iadelerde yalnız toplamı aşağı yuvarla. Önceki işlemde harcanmış olan
  // kredi sonradan yüklenen bakiyeden ikinci kez istenmez.
  const creditShare = (kurus: number) =>
    paid > 0 ? Number((BigInt(purchased) * BigInt(kurus)) / BigInt(paid)) : 0;
  const accounted = input.alreadyUnrecoveredCredits == null
    ? Math.max(alreadyReversed, creditShare(already))
    : alreadyReversed + Math.max(0, Math.floor(input.alreadyUnrecoveredCredits));
  const toReverse = refundKurus > 0 ? Math.max(0, creditShare(already + refundKurus) - accounted) : 0;

  const reversed = Math.min(toReverse, available);
  const unrecovered = toReverse - reversed;

  const skipSubscription = input.touchSubscription === false;
  let cancelSubscription = false;
  let shrinkPeriodEnd: string | null = null;

  if (input.isSubscription && isFull && !skipSubscription) {
    const now = input.now ?? new Date();
    const periodDays =
      input.periodDays && input.periodDays > 0 ? input.periodDays : 30;
    const currentEnd = input.currentPeriodEnd
      ? new Date(input.currentPeriodEnd)
      : now;
    const newEnd = new Date(
      currentEnd.getTime() - periodDays * 24 * 60 * 60 * 1000,
    );
    if (newEnd.getTime() <= now.getTime()) {
      cancelSubscription = true;
    } else {
      shrinkPeriodEnd = newEnd.toISOString();
    }
  }

  return {
    refundKurus,
    toReverse,
    reversed,
    unrecovered,
    cancelSubscription,
    shrinkPeriodEnd,
    isFull,
    remainingRefundableKurus,
    skipSubscription,
  };
}

export type RefundPaymentRow = {
  id: string;
  status: string;
  user_id: string;
  beneficiary_user_id: string | null;
  plan_id: string | null;
  merchant_oid: string | null;
  amount_try: number;
};

export type RefundPlanRow = {
  id: string;
  slug: string;
  credit_amount: number | null;
  is_premium: boolean | null;
  tier: string | null;
  period_days: number | null;
  name: string | null;
};

export type InProgressRefund = {
  id: string;
  reason: RefundReasonPayload;
  amountKurus: number | null;
  createdAt: string | null;
};

export type RefundContext = {
  payment: RefundPaymentRow;
  plan: RefundPlanRow | null;
  beneficiaryId: string;
  merchantOid: string;
  paidKurus: number;
  purchasedCredits: number;
  alreadyRefundedKurus: number;
  alreadyReversedCredits: number;
  alreadyUnrecoveredCredits?: number;
  availableBalance: number;
  /**
   * Merkezi Kredi (3 Aralık 2026): ödemenin yazdığı kredinin havuzu. Geri alma yalnız bu havuzdan (SQL
   * `apply_payment_refund` ile aynı kural): abonelik Paket Kredisi'nden (süresi dolmamışsa), Ek Kredi kendi havuzundan.
   */
  creditPool: "period" | "bonus";
  isSubscription: boolean;
  periodDays: number;
  /** B5: ödemenin aktif dönemi finanse edip etmediği. */
  touchSubscription: boolean;
  legacyRefundedCleanup: boolean;
  activeSubscription: {
    id: string;
    plan_id: string | null;
    status: string;
    current_period_end: string | null;
  } | null;
  pendingRefund: InProgressRefund | null;
  inProgressByRef: Map<string, InProgressRefund>;
  appliedRefs: Set<string>;
};

export function sumAppliedRefunds(
  rows: {
    id?: string;
    amount_try: number | null;
    reason: string | null;
    created_at?: string | null;
  }[],
  now = new Date(),
): {
  alreadyRefundedKurus: number;
  alreadyReversedCredits: number;
  alreadyUnrecoveredCredits?: number;
  appliedRefs: Set<string>;
  pending: InProgressRefund | null;
  inProgressByRef: Map<string, InProgressRefund>;
  stalePendingIds: string[];
} {
  let alreadyRefundedKurus = 0;
  let alreadyReversedCredits = 0;
  let alreadyUnrecoveredCredits: number | undefined = 0;
  const appliedRefs = new Set<string>();
  const inProgressByRef = new Map<string, InProgressRefund>();
  let pending: InProgressRefund | null = null;
  const stalePendingIds: string[] = [];

  for (const row of rows) {
    const reason = parseRefundReason(row.reason);
    if (!reason) {
      alreadyRefundedKurus += Math.max(0, row.amount_try ?? 0);
      alreadyUnrecoveredCredits = undefined;
      continue;
    }
    if (reason.state === "failed") continue;

    if (reason.state === "pending" || reason.state === "applying") {
      const createdMs = row.created_at ? Date.parse(row.created_at) : NaN;
      const ageMs = Number.isFinite(createdMs) ? now.getTime() - createdMs : 0;
      if (ageMs > PENDING_LOCK_TTL_MS) {
        if (row.id) stalePendingIds.push(row.id);
      }
      const entry: InProgressRefund = {
        id: row.id ?? "",
        reason,
        amountKurus: row.amount_try,
        createdAt: row.created_at ?? null,
      };
      if (reason.ref) inProgressByRef.set(reason.ref, entry);
      if (!pending || (entry.createdAt && pending.createdAt && entry.createdAt < pending.createdAt)) {
        pending = entry;
      }
      continue;
    }

    if (reason.state === "applied") {
      alreadyRefundedKurus += Math.max(0, row.amount_try ?? 0);
      const reversed = Math.max(0, reason.reversed ?? 0);
      alreadyReversedCredits += reversed;
      if (reason.unrecovered == null && reason.to_reverse == null) {
        alreadyUnrecoveredCredits = undefined;
      } else if (alreadyUnrecoveredCredits != null) {
        alreadyUnrecoveredCredits += Math.max(0, reason.unrecovered ?? 0, (reason.to_reverse ?? 0) - reversed);
      }
      if (reason.ref) appliedRefs.add(reason.ref);
    }
  }

  return {
    alreadyRefundedKurus,
    alreadyReversedCredits,
    alreadyUnrecoveredCredits,
    appliedRefs,
    pending,
    inProgressByRef,
    stalePendingIds,
  };
}

/**
 * B5: Eski akışta payments.status=refunded yazılmış ama refunds satırı yoksa
 * abonelik o zaman zaten iptal edilmişti. Yeni aboneliğe dokunma.
 */
export function shouldTouchSubscription(opts: {
  paymentStatus: string;
  alreadyRefundedKurus: number;
  isSubscription: boolean;
}): boolean {
  return opts.isSubscription && opts.paymentStatus === "paid";
}

const READ_FAILED = { ok: false, error: "İade bilgileri doğrulanamadı. Lütfen yeniden deneyin." } as const;
const GUARD_MISSING = {
  ok: false, error: "İade için gerekli dönem kontrolü doğrulanamadı. İade kaydını kontrol edin.", errorStep: "refund_guard",
} as const;

// Eski SQL de aynı imzaya sahip. Gerçek ödemenin kimliğini vermeden önce sürümü denetle.
// Boş argümanlarla işlev ilk adımda döner, tek bir kaydı bile değiştirmez.
async function hasRefundGuard(service: SupabaseClient): Promise<boolean> {
  try {
    const { data, error } = await service.rpc("apply_payment_refund", {
      p_payment_id: null, p_refund_kurus: null, p_provider_ref: null, p_source: "schema_probe",
    });
    return !error && data?.period_guard === true && data.ok === false && data.error === "missing_args";
  } catch {
    return false;
  }
}

export async function loadRefundContext(
  service: SupabaseClient,
  paymentId: string,
): Promise<{ ok: true; context: RefundContext } | { ok: false; error: string }> {
  const { data: payment, error: paymentError } = await service
    .from("payments")
    .select(
      "id, status, user_id, beneficiary_user_id, plan_id, merchant_oid, amount_try",
    )
    .eq("id", paymentId)
    .maybeSingle();

  if (paymentError || !payment) {
    return { ok: false, error: "Ödeme bulunamadı." };
  }

  const merchantOid = payment.merchant_oid as string | null;
  const paidKurus = payment.amount_try as number;
  if (!merchantOid || !(paidKurus > 0)) {
    return {
      ok: false,
      error: "Ödeme kaydında PayTR sipariş no veya tutar eksik.",
    };
  }

  const beneficiaryId =
    (payment.beneficiary_user_id as string | null) ??
    (payment.user_id as string);

  let plan: RefundPlanRow | null = null;
  if (payment.plan_id) {
    const { data, error } = await service
      .from("plans")
      .select("id, slug, credit_amount, is_premium, tier, period_days, name")
      .eq("id", payment.plan_id)
      .maybeSingle();
    if (error || !data) return READ_FAILED;
    plan = data as RefundPlanRow;
  }

  const isSubscription = Boolean(
    plan?.is_premium ||
      ["plus", "sigma"].includes(String(plan?.tier ?? "").toLowerCase()),
  );

  // Merkezi Kredi (3 Aralık 2026): ödemenin yazdığı kredi `paytr:<sipariş>` anahtarlı hak satırından (Paket ya da Ek
  // Kredi); göçten önceki ödemelerde `pay_<sipariş>` satın alma satırı (havuz planın türünden). SQL ile aynı kural.
  const { data: grantLedger, error: grantError } = await service
    .from("credit_ledger")
    .select("id, amount, delta, entry_type, metadata, created_at")
    .eq("user_id", beneficiaryId)
    .eq("idempotency_key", `paytr:${merchantOid}`)
    .in("entry_type", ["period_grant", "topup_grant"])
    .maybeSingle();
  if (grantError) return READ_FAILED;
  let purchasedCredits: number;
  let creditPool: "period" | "bonus";
  if (grantLedger) {
    purchasedCredits = Math.max(0, Number(grantLedger.amount ?? grantLedger.delta ?? 0));
    creditPool = grantLedger.entry_type === "period_grant" ? "period" : "bonus";
  } else {
    const { data: purchaseLedger, error } = await service
      .from("credit_ledger")
      .select("delta")
      .eq("user_id", beneficiaryId)
      .eq("idempotency_key", `pay_${merchantOid}`)
      .eq("entry_type", "purchase")
      .maybeSingle();
    if (error) return READ_FAILED;
    purchasedCredits = Math.max(0, Number(purchaseLedger?.delta ?? 0));
    creditPool = isSubscription ? "period" : "bonus";
  }

  const { data: refundRows, error: refundsError } = await service
    .from("refunds")
    .select("id, amount_try, reason, created_at")
    .eq("payment_id", paymentId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (refundsError || !refundRows) return READ_FAILED;
  const summed = sumAppliedRefunds(
    (refundRows ?? []).map((r) => ({
      id: r.id as string,
      amount_try: r.amount_try as number,
      reason: r.reason as string | null,
      created_at: r.created_at as string | null,
    })),
  );

  const { data: wallet, error: walletError } = await service
    .from("credit_wallets")
    .select("period_credits, period_expires_at, bonus_topup_credits")
    .eq("user_id", beneficiaryId)
    .maybeSingle();

  if (walletError) return READ_FAILED;
  const { data: activeSub, error: subError } = await service
    .from("subscriptions")
    .select("id, plan_id, status, current_period_end")
    .eq("user_id", beneficiaryId)
    .eq("status", "active")
    .order("current_period_end", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (subError) return READ_FAILED;

  // Bir abonelik satırı her yenilemede yeniden kullanılabilir. Dönem kimliği,
  // ödeme ve cüzdan birlikte eşleşmeli. SQL de yazmadan önce kilit altında denetler.
  const legacyRefundedCleanup = isSubscription && payment.status === "refunded" && summed.alreadyRefundedKurus === 0;
  const meta = grantLedger?.metadata;
  const end = typeof meta?.expires_at === "string" ? Date.parse(meta.expires_at) : NaN;
  let touchSubscription = false;
  if (shouldTouchSubscription({ paymentStatus: payment.status, alreadyRefundedKurus: summed.alreadyRefundedKurus, isSubscription })
      && grantLedger?.entry_type === "period_grant" && grantLedger.created_at && plan?.slug
      && meta?.payment_id === payment.id && meta.merchant_oid === merchantOid && meta.beneficiary === beneficiaryId
      && meta.plan === plan.slug && activeSub?.plan_id === plan.id && end > Date.now()
      && Date.parse(activeSub.current_period_end) === end && Date.parse(wallet?.period_expires_at) === end) {
    const { data: grants, error } = await service.from("credit_ledger").select("id")
      .eq("user_id", beneficiaryId).eq("entry_type", "period_grant")
      .gte("created_at", grantLedger.created_at).limit(2);
    if (error || !grants) return READ_FAILED;
    touchSubscription = grants.length === 1 && grants[0].id === grantLedger.id;
  }
  const availableBalance = isSubscription || creditPool === "period"
    ? touchSubscription ? Math.max(0, Number(wallet?.period_credits ?? 0)) : 0
    : Math.max(0, Number(wallet?.bonus_topup_credits ?? 0));
  return {
    ok: true,
    context: {
      payment: payment as RefundPaymentRow,
      plan,
      beneficiaryId,
      merchantOid,
      paidKurus,
      purchasedCredits,
      alreadyRefundedKurus: summed.alreadyRefundedKurus,
      alreadyReversedCredits: summed.alreadyReversedCredits,
      alreadyUnrecoveredCredits: summed.alreadyUnrecoveredCredits,
      availableBalance,
      creditPool,
      isSubscription,
      periodDays: plan?.period_days && plan.period_days > 0 ? plan.period_days : 30,
      touchSubscription,
      legacyRefundedCleanup,
      activeSubscription: activeSub
        ? {
            id: activeSub.id as string,
            plan_id: (activeSub.plan_id as string | null) ?? null,
            status: activeSub.status as string,
            current_period_end:
              (activeSub.current_period_end as string | null) ?? null,
          }
        : null,
      pendingRefund: summed.pending?.id ? summed.pending : null,
      inProgressByRef: summed.inProgressByRef,
      appliedRefs: summed.appliedRefs,
    },
  };
}

export type PreviewPaymentRefundResult = {
  ok: true;
  plan: ComputeRefundPlanResult;
  purchasedCredits: number;
  availableBalance: number;
  alreadyRefundedKurus: number;
  isSubscription: boolean;
  paymentStatus: string;
  previewText: string;
  touchSubscription: boolean;
};

export async function previewPaymentRefund(
  service: SupabaseClient,
  paymentId: string,
  refundKurus?: number,
): Promise<PreviewPaymentRefundResult | { ok: false; error: string }> {
  const loaded = await loadRefundContext(service, paymentId);
  if (!loaded.ok) return loaded;

  const ctx = loaded.context;
  if (ctx.payment.status !== "paid" && ctx.payment.status !== "refunded") {
    return { ok: false, error: "Yalnızca ödenmiş işlemler iade edilebilir." };
  }

  const amount =
    refundKurus == null ? ctx.paidKurus - ctx.alreadyRefundedKurus : refundKurus;

  if (!(amount > 0) || !Number.isFinite(amount)) {
    return { ok: false, error: "İade tutarı geçersiz." };
  }

  const plan = computeRefundPlan({
    paidKurus: ctx.paidKurus,
    refundKurus: amount,
    alreadyRefundedKurus: ctx.alreadyRefundedKurus,
    purchasedCredits: ctx.purchasedCredits,
    alreadyReversedCredits: ctx.alreadyReversedCredits,
    alreadyUnrecoveredCredits: ctx.alreadyUnrecoveredCredits,
    availableBalance: ctx.availableBalance,
    isSubscription: ctx.isSubscription,
    touchSubscription: ctx.touchSubscription,
    currentPeriodEnd: ctx.activeSubscription?.current_period_end ?? null,
    periodDays: ctx.periodDays,
  });

  if (plan.refundKurus <= 0) {
    return { ok: false, error: "İade edilecek kalan tutar yok." };
  }

  const parts: string[] = [];
  if (ctx.legacyRefundedCleanup) {
    parts.push("Ödeme daha önce iade edilmiş. Üyelik süresi ve Paket Kredisi değişmeyecek.");
  } else if (ctx.isSubscription && !ctx.touchSubscription) {
    parts.push("Bu ödemenin etkin döneme ait olduğu doğrulanamadı. Üyelik süresi ve Paket Kredisi değişmeyecek.");
  } else if (ctx.purchasedCredits > 0) {
    parts.push(
      `Satın alınan ${ctx.purchasedCredits} kredi · şu an bakiye ${ctx.availableBalance} · geri alınacak ${plan.reversed} · geri alınamayan ${plan.unrecovered}`,
    );
  }
  if (ctx.touchSubscription) {
    if (plan.cancelSubscription) {
      parts.push("Abonelik tam iade ile sonlandırılacak; dönem hakkı sıfırlanacak.");
    } else if (plan.shrinkPeriodEnd) {
      parts.push(
        "Abonelik aktif kalacak; bu ödemenin eklediği süre geri alınacak (önceki dönem sürüyor).",
      );
    } else if (!plan.isFull) {
      parts.push("Kısmi iade: abonelik / plan değişmez.");
    }
  } else if (!ctx.isSubscription && ctx.purchasedCredits === 0) {
    parts.push("Bu ödemede geri alınacak satın alma kredisi yok.");
  }

  return {
    ok: true,
    plan,
    purchasedCredits: ctx.purchasedCredits,
    availableBalance: ctx.availableBalance,
    alreadyRefundedKurus: ctx.alreadyRefundedKurus,
    isSubscription: ctx.isSubscription,
    paymentStatus: ctx.payment.status,
    previewText: parts.join(" "),
    touchSubscription: ctx.touchSubscription,
  };
}

export type ApplyPaymentRefundInput = {
  paymentId: string;
  refundKurus: number;
  source: "admin" | "reconcile";
  providerRef: string;
  actorId?: string | null;
  note?: string | null;
  pendingRefundId?: string | null;
};

export type ApplyPaymentRefundResult = {
  ok: boolean;
  error?: string;
  message?: string;
  noop?: boolean;
  reversed?: number;
  unrecovered?: number;
  toReverse?: number;
  isFull?: boolean;
  cancelSubscription?: boolean;
  shrinkPeriodEnd?: string | null;
  refundId?: string;
  partialFailure?: boolean;
  errorStep?: string;
};

async function applyPaymentRefundRpc(
  service: SupabaseClient,
  input: ApplyPaymentRefundInput & {
    context: RefundContext;
  },
): Promise<ApplyPaymentRefundResult> {
  const { data, error } = await service.rpc("apply_payment_refund", {
    p_payment_id: input.paymentId,
    p_refund_kurus: input.refundKurus,
    p_provider_ref: input.providerRef,
    p_source: input.source,
    p_actor_id: input.actorId ?? null,
    p_note: input.note ?? null,
    p_pending_refund_id: input.pendingRefundId ?? null,
  });

  if (error) {
    return {
      ok: false,
      error: `İade RPC hatası: ${error.message}`,
      errorStep: "rpc",
    };
  }
  const payload = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  if (payload.ok !== true) {
    return { ok: false, error: typeof payload.error === "string" ? payload.error : "İade doğrulanamadı.", errorStep: "rpc" };
  }
  // Yalnız doğrulanmış iadede kazanımlar geri alınabilir.
  await invalidateSessionUserContext(input.context.beneficiaryId);
  // K3: bu siparişten verilmiş davet ödülü geri alınır (ödül yoksa hiçbir şey olmaz; asla atmaz).
  await revertReferralPayment(service, input.context.merchantOid);

  if (payload.result === "already_applied" || payload.noop === true) {
    return {
      ok: true,
      noop: true,
      message: "Bu iade zaten işlenmiş.",
      reversed: Number(payload.reversed ?? 0),
      unrecovered: Number(payload.unrecovered ?? 0),
      isFull: Boolean(payload.is_full),
    };
  }

  return {
    ok: true,
    message: typeof payload.message === "string" ? payload.message : undefined,
    error: typeof payload.error === "string" ? payload.error : undefined,
    reversed: Number(payload.reversed ?? 0),
    unrecovered: Number(payload.unrecovered ?? 0),
    toReverse: Number(payload.to_reverse ?? 0),
    isFull: payload.is_full === true,
    cancelSubscription: payload.cancel_subscription === true,
    shrinkPeriodEnd: typeof payload.shrink_period_end === "string" ? payload.shrink_period_end : null,
    refundId: typeof payload.refund_id === "string" ? payload.refund_id : undefined,
    partialFailure: Boolean(payload.partial_failure),
    errorStep:
      typeof payload.error_step === "string" ? payload.error_step : undefined,
  };
}

function revalidateAfterRefund() {
  revalidatePath("/krediler");
  revalidatePath("/odemeler");
  revalidatePath("/profil");
  revalidatePath("/admin/odemeler");
  revalidatePath("/admin");
  revalidatePath("/", "layout");
}

export async function applyPaymentRefund(
  service: SupabaseClient,
  input: ApplyPaymentRefundInput,
): Promise<ApplyPaymentRefundResult> {
  if (
    !Number.isFinite(input.refundKurus) ||
    !Number.isInteger(input.refundKurus) ||
    input.refundKurus <= 0
  ) {
    return { ok: false, error: "İade tutarı geçersiz." };
  }

  const loaded = await loadRefundContext(service, input.paymentId);
  if (!loaded.ok) return loaded;

  const ctx = loaded.context;
  if (ctx.payment.status !== "paid" && ctx.payment.status !== "refunded") {
    return { ok: false, error: "Yalnızca ödenmiş işlemler iade edilebilir." };
  }

  // Applied → noop. Applying/pending → resume (noop değil).
  if (ctx.appliedRefs.has(input.providerRef)) {
    return {
      ok: true,
      noop: true,
      message: "Bu iade zaten işlenmiş.",
      reversed: 0,
      unrecovered: 0,
    };
  }

  const inProgress = ctx.inProgressByRef.get(input.providerRef);
  const pendingRefundId = input.pendingRefundId ?? inProgress?.id ?? null;
  if (pendingRefundId && (
    !inProgress || pendingRefundId !== inProgress.id || input.refundKurus !== inProgress.amountKurus ||
    ctx.merchantOid !== inProgress.reason.merchant_oid || ctx.payment.id !== inProgress.reason.payment_id
  )) {
    return { ok: false, error: "İade kaydı bu ödeme, referans ve tutarla eşleşmiyor." };
  }
  if (ctx.paidKurus <= ctx.alreadyRefundedKurus) {
    return { ok: false, error: "İade edilecek kalan tutar yok." };
  }

  // PayTR dönüşü gecikmiş olabilir. Önizlemeye güvenme, kilitli SQL'de tekrar doğrula.
  if (!(await hasRefundGuard(service))) return GUARD_MISSING;
  const result = await applyPaymentRefundRpc(service, { ...input, pendingRefundId, context: ctx });
  if (result.ok && !result.partialFailure) revalidateAfterRefund();
  return result;
}

export async function insertPendingRefundLock(
  service: SupabaseClient,
  opts: {
    paymentId: string;
    refundKurus: number;
    providerRef: string;
    actorId: string;
    merchantOid: string;
  },
): Promise<{ ok: true; refundId: string } | { ok: false; error: string }> {
  const loaded = await loadRefundContext(service, opts.paymentId);
  if (!loaded.ok) return loaded;

  if (loaded.context.pendingRefund) {
    return {
      ok: false,
      error:
        "Bu ödeme için devam eden bir iade var. Bitmesini bekleyin veya 'PayTR'den kontrol et' kullanın.",
    };
  }

  const ctx = loaded.context;
  if ((ctx.payment.status !== "paid" && !ctx.legacyRefundedCleanup) || ctx.merchantOid !== opts.merchantOid ||
      !Number.isSafeInteger(opts.refundKurus) || opts.refundKurus <= 0 ||
      opts.refundKurus > ctx.paidKurus - ctx.alreadyRefundedKurus || ctx.appliedRefs.has(opts.providerRef)) {
    return { ok: false, error: "Ödeme ya da kalan iade tutarı değişti. Yeniden kontrol edin." };
  }
  // Bu adım PayTR'ye para iadesi gönderilmeden önce çağrılır.
  if (!(await hasRefundGuard(service))) return GUARD_MISSING;

  const reason: RefundReasonPayload = {
    state: "pending",
    ref: opts.providerRef,
    source: "admin",
    kind: "payment_refund",
    merchant_oid: opts.merchantOid,
    payment_id: opts.paymentId,
    actor_id: opts.actorId,
  };

  const { data, error } = await service
    .from("refunds")
    .insert({
      payment_id: opts.paymentId,
      amount_try: opts.refundKurus,
      reason: JSON.stringify(reason),
    })
    .select("id, created_at, reason")
    .maybeSingle();

  if (error || !data?.id) {
    const again = await loadRefundContext(service, opts.paymentId);
    if (again.ok && again.context.pendingRefund) {
      return {
        ok: false,
        error:
          "Bu ödeme için devam eden bir iade var (eşzamanlı istek). Bitmesini bekleyin.",
      };
    }
    return {
      ok: false,
      error: error?.message ?? "İade kilidi alınamadı.",
    };
  }

  // Eşzamanlı insert yarışı: en eski pending kazansın; diğerleri failed + abort.
  const after = await loadRefundContext(service, opts.paymentId);
  if (!after.ok || !after.context.pendingRefund) return READ_FAILED;
  const fresh = after.context;
  if (after.context.pendingRefund.id !== data.id) {
    await markPendingRefundFailed(service, data.id as string, "lost_pending_race");
    return {
      ok: false,
      error: "Bu ödeme için devam eden bir iade var (eşzamanlı istek). Bitmesini bekleyin.",
    };
  }

  if (fresh.payment.status !== ctx.payment.status || fresh.merchantOid !== ctx.merchantOid ||
      fresh.beneficiaryId !== ctx.beneficiaryId || opts.refundKurus > fresh.paidKurus - fresh.alreadyRefundedKurus ||
      fresh.appliedRefs.has(opts.providerRef)) {
    await markPendingRefundFailed(service, data.id as string, "payment_changed");
    return { ok: false, error: "Ödeme ya da kalan iade tutarı değişti. Yeniden kontrol edin." };
  }
  return { ok: true, refundId: data.id as string };
}

export async function markPendingRefundFailed(
  service: SupabaseClient,
  refundId: string,
  paytrErr: string,
): Promise<void> {
  const { data } = await service
    .from("refunds")
    .select("reason")
    .eq("id", refundId)
    .maybeSingle();
  const previous = parseRefundReason(data?.reason as string | null);
  if (!previous || previous.state !== "pending") return;
  const next: RefundReasonPayload = { ...previous, state: "failed", paytr_err: paytrErr };
  await service
    .from("refunds")
    .update({ reason: JSON.stringify(next) })
    .eq("id", refundId)
    .eq("reason", data?.reason);
}

export function generateRefundProviderRef(prefix = "admin"): string {
  const rand = crypto.randomBytes(6).toString("hex");
  return `${prefix}${Date.now().toString(36)}${rand}`.slice(0, 64);
}

export function isPaymentRefundLedgerEntry(entry: {
  entry_type?: string | null;
  idempotency_key?: string | null;
  metadata?: { reason?: unknown } | null;
}): boolean {
  if (entry.entry_type !== "adjustment") return false;
  if (
    typeof entry.idempotency_key === "string" &&
    entry.idempotency_key.startsWith("payment_refund:")
  ) {
    return true;
  }
  const reason = entry.metadata?.reason;
  return typeof reason === "string" && reason.startsWith("payment_refund:");
}
