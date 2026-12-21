"use server";

import { invalidateSessionUserContext } from "@/lib/auth/session-context";
import { notifyInApp } from "@/lib/notifications/in-app";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/server";
import { checkFounderActor, currentAdminActor, requireAdminActor } from "@/lib/auth/admin-actor";
import { activeRolesOf, adminTeamChangeProblem } from "@/lib/admin/admin-team";
import { auditLog } from "@/lib/audit";
import { adminCreditMove } from "@/lib/credits/admin-adjust";
import { verifySmtpConnection } from "@/lib/email/smtp";
import { isVerifiedPaytrPayment, parsePaytrTryToKurus, requestPaytrRefund, queryPaytrStatus } from "@/lib/payments/paytr";
import {
  applyPaymentRefund,
  generateRefundProviderRef,
  insertPendingRefundLock,
  loadRefundContext,
  markPendingRefundFailed,
  previewPaymentRefund,
  reconcileDeltaRef,
} from "@/lib/payments/refund";
import { formatTry } from "@/lib/format";

const decisionSchema = z.object({
  applicationId: z.string().uuid(),
  decision: z.enum(["approved", "rejected"]),
  notes: z.string().max(500).optional(),
});

export async function reviewTeacherApplication(input: {
  applicationId: string;
  decision: "approved" | "rejected";
  notes?: string;
}) {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };

  const service = createServiceClient();
  const { data: application } = await service
    .from("teacher_applications")
    .select("id, user_id, status")
    .eq("id", parsed.data.applicationId)
    .maybeSingle();

  if (!application) return { ok: false, error: "Başvuru bulunamadı." };
  if (application.status !== "pending") {
    return { ok: false, error: "Başvuru zaten sonuçlanmış." };
  }

  await service
    .from("teacher_applications")
    .update({
      status: parsed.data.decision,
      reviewed_by: actorId,
      reviewed_at: new Date().toISOString(),
      notes: parsed.data.notes ?? null,
    })
    .eq("id", application.id);

  await service
    .from("profiles")
    .update({ teacher_application_status: parsed.data.decision })
    .eq("id", application.user_id);

  if (parsed.data.decision === "approved") {
    await service
      .from("user_roles")
      .upsert(
        {
          user_id: application.user_id,
          role: "verified_teacher",
          granted_by: actorId,
          revoked_at: null,
        },
        { onConflict: "user_id,role" },
      );
    await service.from("teacher_verifications").insert({
      user_id: application.user_id,
      verified_by: actorId,
    });
  }

  await notifyInApp(service, {
    kind: "account",
    userId: application.user_id,
    title:
      parsed.data.decision === "approved"
        ? "Öğretmen başvurun onaylandı"
        : "Öğretmen başvurun sonuçlandı",
    body:
      parsed.data.decision === "approved"
        ? "Öğretmen paneline artık erişebilirsin."
        : "Başvurun bu kez onaylanmadı. Belgelerini güncelleyerek tekrar deneyebilirsin.",
  });

  await auditLog(service, {
    actorId,
    action: `teacher.application.${parsed.data.decision}`,
    entityType: "teacher_application",
    entityId: application.id,
  });

  revalidatePath("/admin/ogretmen-basvurulari");
  return { ok: true };
}

// Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): kredi bedelleri koddan (`src/lib/credits/config.ts`, tek kaynak);
// yönetimden düzenlenmez. /admin/kredi-kurallari salt okunur tablodur.

export async function toggleFeatureFlag(key: string, enabled: boolean) {
  // Özellik anahtarı herkesi anında etkiler: yalnız kurucu (6 Kasım 2026).
  const founder = await checkFounderActor();
  if (!founder.ok) return { ok: false, error: founder.error };
  const actorId = founder.userId;

  const service = createServiceClient();
  const { error } = await service
    .from("feature_flags")
    .upsert(
      { key, enabled, updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );

  await auditLog(service, {
    actorId,
    action: "feature_flag.toggled",
    entityType: "feature_flag",
    entityId: key,
    metadata: { enabled },
  });

  revalidatePath("/admin/feature-flags");
  return { ok: !error };
}

/** Kişi bazlı (pilot) açılabilen anahtarlar. Liste dar tutulur: yalnız buradakiler panelden kurucuya açılır. */
const SELF_PILOT_FLAGS = ["duel.v2", "teacher.v2"] as const;

/**
 * Anahtarı genel olarak açmadan yalnız kurucunun hesabında açar ya da kaldırır (`metadata.pilot_user_ids`; okuyucu
 * `isFeatureEnabled` bunu zaten tanıyor). Satır yoksa **kapalı** (`enabled = false`) oluşturulur: "Aç → Kapat" ile satır
 * kurmak arada herkese açardı. Genel `enabled` değerine dokunmaz. Düello 9B (15 Kasım 2026): "önce yalnız Burhan".
 */
export async function setSelfFlagPilot(
  key: string,
  on: boolean,
): Promise<{ ok: true; pilotCount: number } | { ok: false; error: string }> {
  const founder = await checkFounderActor();
  if (!founder.ok) return { ok: false, error: founder.error };
  const actorId = founder.userId;
  const parsed = z.object({ key: z.enum(SELF_PILOT_FLAGS), on: z.boolean() }).safeParse({ key, on });
  if (!parsed.success) return { ok: false, error: "Bu anahtar kişi bazlı açılmıyor." };

  const service = createServiceClient();
  const { data: row, error: readError } = await service
    .from("feature_flags")
    .select("key, metadata")
    .eq("key", parsed.data.key)
    .maybeSingle();
  if (readError) return { ok: false, error: "Anahtar okunamadı." };

  const meta =
    row?.metadata && typeof row.metadata === "object" ? { ...(row.metadata as Record<string, unknown>) } : {};
  const existing = Array.isArray(meta.pilot_user_ids)
    ? meta.pilot_user_ids.filter((id): id is string => typeof id === "string")
    : [];
  const next = parsed.data.on
    ? existing.includes(actorId)
      ? existing
      : [...existing, actorId]
    : existing.filter((id) => id !== actorId);

  const write = row
    ? await service
        .from("feature_flags")
        .update({ metadata: { ...meta, pilot_user_ids: next }, updated_at: new Date().toISOString() })
        .eq("key", parsed.data.key)
    : await service.from("feature_flags").insert({
        key: parsed.data.key,
        enabled: false,
        metadata: { pilot_user_ids: next },
        updated_at: new Date().toISOString(),
      });
  if (write.error) return { ok: false, error: "Güncellenemedi." };

  await auditLog(service, {
    actorId,
    action: "feature_flag.pilot_self",
    entityType: "feature_flag",
    entityId: parsed.data.key,
    metadata: { on: parsed.data.on, pilot_count: next.length },
  });

  revalidatePath("/admin/feature-flags");
  return { ok: true, pilotCount: next.length };
}

export async function grantCredits(userId: string, amount: number) {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const parsed = z
    .object({ userId: z.string().uuid(), amount: z.number().int().min(1).max(10000) })
    .safeParse({ userId, amount });
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };

  const service = createServiceClient();
  // Merkezi Kredi (3 Aralık 2026): yönetimden verilen kredi Ek Kredi havuzuna.
  const moved = await adminCreditMove(service, {
    userId: parsed.data.userId,
    delta: parsed.data.amount,
    key: `grant_${actorId}_${parsed.data.userId}_${parsed.data.amount}_${Date.now()}`,
    reason: `admin:${actorId}`,
  });
  if (!moved.ok) return { ok: false, error: "Kredi verilemedi." };
  await invalidateSessionUserContext(parsed.data.userId);
  const data = moved.balance;

  await auditLog(service, {
    actorId,
    action: "credits.granted",
    entityType: "profile",
    entityId: parsed.data.userId,
    metadata: { amount: parsed.data.amount, balance_after: data },
  });

  revalidatePath("/admin/kullanicilar");
  return { ok: true };
}

export async function testWorkspaceSmtp() {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const result = await verifySmtpConnection();
  if (!result.ok) {
    const hint =
      result.reason === "smtp_not_configured"
        ? "SMTP_PASS veya EMAIL_FROM tanımlı değil."
        : result.reason.includes("535")
          ? "535: Uygulama şifresi gerekir (hesap şifresi değil)."
          : result.reason;
    return { ok: false, error: hint };
  }

  const service = createServiceClient();
  await auditLog(service, {
    actorId,
    action: "smtp.verify_ok",
    entityType: "system",
    entityId: "workspace_smtp",
  });

  revalidatePath("/admin/sistem");
  return { ok: true };
}

/* ---------------------------------------------------------------------------
   Aşağıdakiler panelin salt okunur olmaktan çıkması için eklendi. Her biri
   audit_logs tablosuna yazıyor: yönetici işlemlerinin izi kalmalı.
   --------------------------------------------------------------------------- */

const ROLE_LABELS: Record<string, string> = {
  admin: "yönetici",
  teacher: "öğretmen",
  verified_teacher: "onaylı öğretmen",
};

/**
 * Bir hesaba yetki verir ya da geri alır.
 *
 * Kendi yöneticiliğini geri almak engelleniyor: tek yönetici kendini
 * çıkarırsa panele kimse giremez ve geri dönüş yalnızca veritabanından olur.
 */
export async function setUserRole(input: {
  userId: string;
  role: "admin" | "teacher" | "verified_teacher";
  grant: boolean;
}) {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const parsed = z
    .object({
      userId: z.string().uuid(),
      role: z.enum(["admin", "teacher", "verified_teacher"]),
      grant: z.boolean(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };

  // Yönetici ekleme/çıkarma yalnız kurucunun işi (6 Kasım 2026); kurucu kendini ya da başka kurucuyu
  // çıkaramaz. Kurallar /admin/yoneticiler ile ortak (`adminTeamChangeProblem`).
  const founder = parsed.data.role === "admin" ? await checkFounderActor() : null;
  if (founder && !founder.ok) return { ok: false, error: founder.error };

  const service = createServiceClient();

  if (parsed.data.role === "admin") {
    const targetRoles = await activeRolesOf(service, parsed.data.userId);
    if (!targetRoles) return { ok: false, error: "Yetki okunamadı." };
    const problem = adminTeamChangeProblem({
      op: parsed.data.grant ? "grant" : "revoke",
      actorId,
      targetId: parsed.data.userId,
      targetRoles,
    });
    if (problem) return { ok: false, error: problem };
  }
  const { data: existing } = await service
    .from("user_roles")
    .select("id, revoked_at")
    .eq("user_id", parsed.data.userId)
    .eq("role", parsed.data.role)
    .maybeSingle();

  let error = null;
  if (parsed.data.grant) {
    // UNIQUE (user_id, role) var: daha önce verilip geri alınmışsa satır
    // duruyor, yenisini eklemek yerine iptali kaldırıyoruz.
    ({ error } = existing
      ? await service.from("user_roles").update({ revoked_at: null }).eq("id", existing.id)
      : await service
          .from("user_roles")
          .insert({ user_id: parsed.data.userId, role: parsed.data.role, granted_by: actorId }));
  } else if (existing) {
    ({ error } = await service
      .from("user_roles")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", existing.id));
  }

  if (error) return { ok: false, error: "Yetki değiştirilemedi." };
  // Yeni yönetici API kapısının 45 sn'lik "yönetici değil" kaydını beklemesin.
  await invalidateSessionUserContext(parsed.data.userId);

  await auditLog(service, {
    actorId,
    action: parsed.data.grant ? "role.granted" : "role.revoked",
    entityType: "profile",
    entityId: parsed.data.userId,
    metadata: { role: parsed.data.role },
  });

  revalidatePath("/admin/kullanicilar");
  return {
    ok: true,
    message: `${ROLE_LABELS[parsed.data.role]} yetkisi ${parsed.data.grant ? "verildi" : "geri alındı"}.`,
  };
}

/**
 * Krediyi artırır ya da azaltır.
 *
 * grantCredits yalnızca ekleyebiliyordu; yanlışlıkla fazla verilen krediyi
 * geri almanın yolu yoktu. Bakiye eksiye düşürülmüyor.
 */
export async function adjustCredits(input: {
  userId: string;
  delta: number;
  /** G2 (17 Aralık 2026): zorunlu not (en az 3 karakter); denetim kaydına ve deftere yazılır. */
  reason: string;
  /** G2: istemcinin ürettiği UUID; aynı istek iki kez basılsa da kredi bir kez yazılır. */
  requestId: string;
}) {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, status: 403, error: "Yetkisiz işlem." };

  const parsed = z
    .object({
      userId: z.string().uuid(),
      delta: z
        .number()
        .int()
        .min(-10000)
        .max(10000)
        .refine((v) => v !== 0, { message: "sıfır olamaz" }),
      reason: z.string().trim().min(3).max(200),
      requestId: z.string().uuid(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Miktar ve en az 3 karakterlik not gerekli." };

  const service = createServiceClient();
  // Merkezi Kredi (3 Aralık 2026): eklenen Ek Kredi'ye; düşülen önce Paket Kredisi'nden, sonra Ek Kredi'den.
  const moved = await adminCreditMove(service, {
    userId: parsed.data.userId,
    delta: parsed.data.delta,
    key: `adm_${parsed.data.requestId}`,
    reason: `${parsed.data.reason} (admin:${actorId})`,
  });
  if (!moved.ok) {
    return { ok: false, error: moved.error === "insufficient" ? "Bakiye sıfırın altına inemez." : "Kredi güncellenemedi." };
  }
  await invalidateSessionUserContext(parsed.data.userId);

  const newBalance = moved.balance ?? "?";

  await auditLog(service, {
    actorId,
    action: "credits.adjusted",
    entityType: "profile",
    entityId: parsed.data.userId,
    metadata: { delta: parsed.data.delta, reason: parsed.data.reason, request_id: parsed.data.requestId },
  });

  revalidatePath("/admin/kullanicilar");
  return {
    ok: true,
    message: `Kredi ${parsed.data.delta > 0 ? "eklendi" : "düşüldü"}. Yeni bakiye: ${newBalance}.`,
  };
}

/**
 * PayTR üzerinden para iadesi yapar; yalnızca PayTR başarı dönerse DB'yi
 * refunded yapar ve abonelik/cüzdan tezgâhını söker.
 *
 * Cayma hakkı (m.15/1-ğ) zaten doğmaz — bu akış yalnızca hatalı/yetkisiz
 * tahsilat incelemeleri için admin tarafında kullanılır. Kullanıcıya
 * self-serve para iadesi açmaz.
 *
 * Aboneliği de kapatıyor. Eskiden kapatmıyordu ve şöyle bir açık kalıyordu:
 * Plus al, aylık hakkı bir günde yak, sonra iade iste. Para geri gider,
 * abonelik ve kalan hak yerinde kalırdı. Artık iade, satın alınan şeyi de
 * geri alıyor.
 */
/**
 * Admin iadesi: PayTR'ye iade ister, sonra deftere işler (kredi + abonelik).
 * amountKurus verilmezse kalan tutarın tamamı iade edilir.
 */
export async function markPaymentRefunded(
  paymentId: string,
  amountKurus?: number,
) {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const parsed = z
    .object({
      paymentId: z.string().uuid(),
      amountKurus: z.number().int().positive().max(10_000_000).optional(),
    })
    .safeParse({ paymentId, amountKurus });
  if (!parsed.success) return { ok: false, error: "Geçersiz kayıt veya tutar." };

  const service = createServiceClient();
  const preview = await previewPaymentRefund(
    service,
    parsed.data.paymentId,
    parsed.data.amountKurus,
  );
  if (!preview.ok) return preview;

  const loaded = await loadRefundContext(service, parsed.data.paymentId);
  if (!loaded.ok) return loaded;
  const ctx = loaded.context;

  if (ctx.payment.status !== "paid") {
    return { ok: false, error: "Yalnızca ödenmiş işlemler iade edilebilir." };
  }

  const refundKurus = preview.plan.refundKurus;
  if (!(refundKurus > 0) || refundKurus > ctx.paidKurus - ctx.alreadyRefundedKurus) {
    return { ok: false, error: "İade tutarı kalan iade edilebilir tutarı aşıyor." };
  }

  const providerRef = generateRefundProviderRef(
    `adm${parsed.data.paymentId.replace(/-/g, "").slice(0, 8)}`,
  );

  const lock = await insertPendingRefundLock(service, {
    paymentId: parsed.data.paymentId,
    refundKurus,
    providerRef,
    actorId,
    merchantOid: ctx.merchantOid,
  });
  if (!lock.ok) return lock;

  const paytr = await requestPaytrRefund({
    merchantOid: ctx.merchantOid,
    returnAmountTry: refundKurus / 100,
    referenceNo: providerRef,
  }).catch(() => null);

  if (!paytr || !paytr.ok) {
    if (paytr?.failure !== "rejected" && paytr?.failure !== "not_sent") {
      return {
        ok: false,
        error: "İadenin sonucu henüz doğrulanamadı. Yeniden iade göndermeyin. Mutabakat için “PayTR'den kontrol et” seçeneğini kullanın.",
        errorStep: "paytr_uncertain",
        partialFailure: true,
      };
    }
    await markPendingRefundFailed(
      service,
      lock.refundId,
      paytr.errMsg ?? "PayTR iade reddedildi.",
    );
    return {
      ok: false,
      error: paytr.errMsg
        ? `PayTR iade başarısız: ${paytr.errMsg}`
        : "PayTR iade başarısız; defter değişmedi.",
    };
  }

  const applied = await applyPaymentRefund(service, {
    paymentId: parsed.data.paymentId,
    refundKurus,
    source: "admin",
    providerRef,
    actorId,
    pendingRefundId: lock.refundId,
  });

  if (!applied.ok) {
    return {
      ok: false,
      error: applied.error ?? "İade PayTR'de alındı ama defter tamamlanamadı.",
      partialFailure: applied.partialFailure,
      errorStep: applied.errorStep,
    };
  }

  return {
    ok: true,
    message:
      applied.message ??
      `PayTR iadesi alındı (${formatTry(refundKurus)}).`,
    reversed: applied.reversed,
    unrecovered: applied.unrecovered,
    isFull: applied.isFull,
    previewText: preview.previewText,
  };
}

/** PayTR panelinden zaten yapılmış iadeyi PayTR'yi tekrar çağırmadan deftere işler. */
export async function recordExternalRefund(input: {
  paymentId: string;
  amountKurus: number;
  providerRef?: string;
  note?: string;
}) {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const schema = z.object({
    paymentId: z.string().uuid(),
    amountKurus: z.number().int().positive().max(10_000_000),
    providerRef: z.string().min(1).max(64).optional(),
    note: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };

  const service = createServiceClient();
  const loaded = await loadRefundContext(service, parsed.data.paymentId);
  if (!loaded.ok) return loaded;
  const ctx = loaded.context;

  // B5: tam iade edilmiş satırlarda yalnızca legacy kredi temizliği; UI gizler ama sunucu da korur.
  if (ctx.payment.status === "refunded" && !ctx.legacyRefundedCleanup) {
    return {
      ok: false,
      error: "Bu ödeme zaten iade edilmiş; yeni kayıt gerekmiyor.",
    };
  }

  const remaining = ctx.paidKurus - ctx.alreadyRefundedKurus;
  if (parsed.data.amountKurus > remaining && remaining > 0) {
    return {
      ok: false,
      error: `İade tutarı kalanı (${formatTry(remaining)}) aşıyor.`,
    };
  }

  const providerRef =
    parsed.data.providerRef?.trim() ||
    generateRefundProviderRef("ext");

  // Eşzamanlı "kaydet" çift yazımını pending kilit ile daralt.
  const lock = await insertPendingRefundLock(service, {
    paymentId: parsed.data.paymentId,
    refundKurus: parsed.data.amountKurus,
    providerRef,
    actorId,
    merchantOid: ctx.merchantOid,
  });
  if (!lock.ok) return lock;

  const applied = await applyPaymentRefund(service, {
    paymentId: parsed.data.paymentId,
    refundKurus: parsed.data.amountKurus,
    source: "admin",
    providerRef,
    actorId,
    pendingRefundId: lock.refundId,
    note: parsed.data.note ?? "PayTR panelinden yapıldı, admin kaydetti",
  });

  if (!applied.ok) {
    if (!applied.partialFailure) {
      await markPendingRefundFailed(
        service,
        lock.refundId,
        applied.error ?? "record_failed",
      );
    }
    return {
      ok: false,
      error: applied.error ?? "İade kaydedilemedi.",
      partialFailure: applied.partialFailure,
      errorStep: applied.errorStep,
    };
  }

  return {
    ok: true,
    message: applied.noop
      ? "Bu iade zaten kayıtlıydı."
      : applied.message ?? "İade deftere işlendi (PayTR çağrılmadı).",
    reversed: applied.reversed,
    unrecovered: applied.unrecovered,
    isFull: applied.isFull,
  };
}

/**
 * PayTR Durum Sorgu ile iadeleri çekip deftere işler.
 * B2/B3: satır satır uydurma ref YOK — PayTR toplamı − kayıtlı toplam = delta.
 */
export async function reconcilePaymentWithPaytr(paymentId: string) {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const parsed = z.string().uuid().safeParse(paymentId);
  if (!parsed.success) return { ok: false, error: "Geçersiz kayıt." };

  const service = createServiceClient();
  const loaded = await loadRefundContext(service, parsed.data);
  if (!loaded.ok) return loaded;
  const ctx = loaded.context;

  // B5: legacy refunded satırda mutabakat aboneliği bozmasın; kredi temizliği ayrı.
  if (ctx.payment.status === "refunded" && !ctx.legacyRefundedCleanup) {
    return {
      ok: true,
      message: "Ödeme zaten iade edilmiş; PayTR mutabakatı gerekmiyor.",
      appliedCount: 0,
      paytrTotalKurus: 0,
      alreadyRefundedKurus: ctx.alreadyRefundedKurus,
    };
  }

  const status = await queryPaytrStatus(ctx.merchantOid);
  if (!status.ok) {
    return {
      ok: false,
      error: status.errMsg ?? "PayTR durum sorgu başarısız.",
    };
  }

  const unverified = {
    ok: false,
    error: "PayTR siparişi veya iadesi kayıtla eşleşmedi. İade kaydı değiştirilmedi. PayTR panelinden kontrol edin.",
  };
  if (!isVerifiedPaytrPayment(status, ctx.paidKurus)) return unverified;

  const paytrTotalKurus = status.returns.reduce(
    (sum, row) => sum + parsePaytrTryToKurus(row.returnAmountTry),
    0,
  );

  // Durum sorgusu sürerken ilk istek tamamlanmış veya yeni iade açılmış olabilir.
  const fresh = await loadRefundContext(service, parsed.data);
  if (!fresh.ok) return fresh;
  const already = fresh.context.alreadyRefundedKurus;
  const delta = paytrTotalKurus - already;

  const pending = fresh.context.pendingRefund;
  if (fresh.context.merchantOid !== ctx.merchantOid || fresh.context.paidKurus !== ctx.paidKurus ||
      fresh.context.beneficiaryId !== ctx.beneficiaryId || paytrTotalKurus > ctx.paidKurus || delta < 0) {
    return unverified;
  }
  // Açık iade yalnız aynı siparişin tek, birebir doğrulanan satırıyla kapatılır.
  // Toplam farkı tek başına hangi talebin sonuçlandığını kanıtlamaz.
  if (pending) {
    const matching = status.returns.filter(row => row.referenceNo === pending.reason.ref);
    if (ctx.pendingRefund?.id !== pending.id || fresh.context.inProgressByRef.size !== 1 ||
        fresh.context.appliedRefs.has(pending.reason.ref) || matching.length !== 1 ||
        pending.amountKurus !== delta || parsePaytrTryToKurus(matching[0].returnAmountTry) !== delta) {
      return unverified;
    }
  } else if (ctx.pendingRefund && delta > 0) {
    return unverified;
  }
  if (delta === 0) {
    return {
      ok: true,
      message:
        paytrTotalKurus === 0
          ? "PayTR'de bu sipariş için iade kaydı yok."
          : `PayTR toplam iadesi (${formatTry(paytrTotalKurus)}) zaten kayıtlı (${formatTry(already)}).`,
      appliedCount: 0,
      paytrTotalKurus,
      alreadyRefundedKurus: already,
      deltaKurus: 0,
    };
  }

  const providerRef = pending?.reason.ref ?? reconcileDeltaRef(ctx.merchantOid, paytrTotalKurus);
  const applied = await applyPaymentRefund(service, {
    paymentId: parsed.data,
    refundKurus: delta,
    source: "reconcile",
    providerRef,
    pendingRefundId: pending?.id,
    actorId,
    note: `PayTR mutabakatı: toplam ${paytrTotalKurus} kuruş, delta ${delta}`,
  });

  if (!applied.ok) {
    return {
      ok: false,
      error: applied.error ?? "Mutabakat iadesi işlenemedi.",
      partialFailure: applied.partialFailure,
      errorStep: applied.errorStep,
      paytrTotalKurus,
      alreadyRefundedKurus: already,
      deltaKurus: delta,
    };
  }

  return {
    ok: true,
    message: applied.noop
      ? "PayTR iadeleri zaten kayıtlıydı; yeni işlem yok."
      : `PayTR'den ${formatTry(delta)} iade deftere işlendi (toplam ${formatTry(paytrTotalKurus)}).`,
    appliedCount: applied.noop ? 0 : 1,
    paytrTotalKurus,
    alreadyRefundedKurus: already,
    deltaKurus: delta,
    reversed: applied.reversed,
    unrecovered: applied.unrecovered,
  };
}

/** Admin önizleme — yazma yok. */
export async function previewAdminPaymentRefund(
  paymentId: string,
  amountKurus?: number,
) {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false as const, error: "Yetkisiz işlem." };

  const parsed = z.string().uuid().safeParse(paymentId);
  if (!parsed.success) return { ok: false as const, error: "Geçersiz kayıt." };

  const service = createServiceClient();
  return previewPaymentRefund(service, parsed.data, amountKurus);
}

/** Paketin fiyatını, kredi miktarını ve satışta olup olmadığını günceller. */
export async function updatePlan(input: {
  planId: string;
  priceTry: number;
  creditAmount: number;
  active: boolean;
}) {
  // Paket fiyatı: yalnız kurucu (6 Kasım 2026).
  const founder = await checkFounderActor();
  if (!founder.ok) return { ok: false, error: founder.error };
  const actorId = founder.userId;

  const parsed = z
    .object({
      planId: z.string().uuid(),
      priceTry: z.number().int().min(0).max(1_000_000),
      creditAmount: z.number().int().min(0).max(1_000_000),
      active: z.boolean(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };

  const service = createServiceClient();
  const { error } = await service
    .from("plans")
    .update({
      price_try: parsed.data.priceTry,
      credit_amount: parsed.data.creditAmount,
      active: parsed.data.active,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.planId);

  if (error) return { ok: false, error: "Paket güncellenemedi." };

  await auditLog(service, {
    actorId,
    action: "plan.updated",
    entityType: "plan",
    entityId: parsed.data.planId,
    metadata: {
      price_try: parsed.data.priceTry,
      credit_amount: parsed.data.creditAmount,
      active: parsed.data.active,
    },
  });

  revalidatePath("/admin/paketler");
  revalidatePath("/fiyatlandirma");
  return { ok: true, message: "Paket güncellendi." };
}

// Promosyon kodu oluşturma ve Aktif/Pasif: `promo-actions.ts` (6 Kasım 2026).

/** Bir AI talimatının yayındaki sürümünü değiştirir. */
export async function activatePromptVersion(promptId: string) {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const parsed = z.string().uuid().safeParse(promptId);
  if (!parsed.success) return { ok: false, error: "Geçersiz kayıt." };

  const service = createServiceClient();
  const { data: target } = await service
    .from("prompt_versions")
    .select("id, key, version")
    .eq("id", parsed.data)
    .maybeSingle();

  if (!target) return { ok: false, error: "Sürüm bulunamadı." };

  // Aynı anahtarda tek bir sürüm yayında olabilir.
  await service.from("prompt_versions").update({ active: false }).eq("key", target.key);

  const { error } = await service
    .from("prompt_versions")
    .update({ active: true })
    .eq("id", target.id);

  if (error) return { ok: false, error: "Sürüm etkinleştirilemedi." };

  await auditLog(service, {
    actorId,
    action: "prompt.activated",
    entityType: "prompt_version",
    entityId: target.id,
    metadata: { key: target.key, version: target.version },
  });

  revalidatePath("/admin/promptlar");
  return { ok: true, message: `${target.key} v${target.version} yayına alındı.` };
}

/**
 * Ana ekran duyuru bandı.
 *
 * Bant ücretsiz kullanıcıya görünüyor ve bitiş tarihi geçince kendiliğinden
 * kayboluyor. Tarihi buradan giriyoruz; kod içinde sabit bir süre yok ve
 * sayaç kendi kendine yenilenmiyor.
 */
export async function savePromoCampaign(input: {
  title: string;
  description: string;
  href: string;
  endsAt: string;
}) {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const parsed = z
    .object({
      title: z.string().trim().min(3).max(60),
      description: z.string().trim().min(5).max(160),
      href: z.string().trim().startsWith("/").max(200),
      endsAt: z.string().min(1),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Başlık, metin ve bağlantı doldurulmalı." };
  }

  const endsAt = new Date(parsed.data.endsAt);
  if (Number.isNaN(endsAt.getTime())) {
    return { ok: false, error: "Bitiş tarihi okunamadı." };
  }
  if (endsAt.getTime() <= Date.now()) {
    return { ok: false, error: "Bitiş tarihi gelecekte olmalı." };
  }

  const service = createServiceClient();

  // Aynı anda tek bant gösteriliyor; yenisini açarken eskisini kapatıyoruz ki
  // hangisinin yayında olduğu belirsiz kalmasın.
  await service
    .from("promo_campaigns")
    .update({ active: false })
    .eq("active", true);

  const { error } = await service.from("promo_campaigns").insert({
    title: parsed.data.title,
    description: parsed.data.description,
    href: parsed.data.href,
    ends_at: endsAt.toISOString(),
  });

  if (error) return { ok: false, error: "Kampanya kaydedilemedi." };

  await auditLog(service, {
    actorId,
    action: "campaign.started",
    entityType: "promo_campaign",
    entityId: parsed.data.title,
    metadata: { ends_at: endsAt.toISOString() },
  });

  revalidatePath("/admin/promosyonlar");
  revalidatePath("/ogretmen");
  return { ok: true, message: "Bant yayına alındı." };
}

/** Yayındaki bandı hemen kaldırır. */
export async function endPromoCampaign() {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const service = createServiceClient();
  const { error } = await service
    .from("promo_campaigns")
    .update({ active: false })
    .eq("active", true);

  if (error) return { ok: false, error: "Kaldırılamadı." };

  await auditLog(service, {
    actorId,
    action: "campaign.ended",
    entityType: "promo_campaign",
    entityId: "active",
    metadata: {},
  });

  revalidatePath("/admin/promosyonlar");
  revalidatePath("/ogretmen");
  return { ok: true, message: "Bant kaldırıldı." };
}

/**
 * Yeni talimat sürümü kaydeder ve yayına alır.
 *
 * Sayfada bir sürüm oluşturmanın hiçbir yolu yoktu: tablo boştu, ekranda
 * yalnızca "kayıtlı talimat yok" yazıyordu ve düğme de yoktu. Yani panel
 * kendi vaadini yerine getiremiyordu.
 *
 * Sürüm numarası elle verilmiyor; aynı anahtarın en büyüğünün bir fazlası
 * alınıyor. Eski sürümler duruyor, geri dönmek için listeden yayına
 * alınabiliyor.
 */
export async function savePromptVersion(input: { key: string; content: string }) {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const parsed = z
    .object({
      key: z.string().min(2).max(64).regex(/^[a-z0-9_]+$/),
      content: z.string().trim().min(20).max(4000),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Talimat en az 20 karakter olmalı." };
  }

  const service = createServiceClient();

  const { data: latest } = await service
    .from("prompt_versions")
    .select("version")
    .eq("key", parsed.data.key)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersion = Number(latest?.version ?? 0) + 1;

  await service
    .from("prompt_versions")
    .update({ active: false })
    .eq("key", parsed.data.key);

  const { data: created, error } = await service
    .from("prompt_versions")
    .insert({
      key: parsed.data.key,
      version: nextVersion,
      content: parsed.data.content,
      active: true,
    })
    .select("id")
    .single();

  if (error || !created) return { ok: false, error: "Kaydedilemedi." };

  await auditLog(service, {
    actorId,
    action: "prompt.saved",
    entityType: "prompt_version",
    entityId: created.id,
    metadata: { key: parsed.data.key, version: nextVersion },
  });

  revalidatePath("/admin/promptlar");
  return { ok: true, message: `v${nextVersion} yayına alındı.` };
}

/**
 * Belgenin öğretmen analizini baştan yazdırır (18 Ekim 2026, plan 4.4).
 *
 * Hazır analiz kendiliğinden yenilenmez; sayfa sınırı değişince (ücretsiz 2 → 5 sayfa,
 * muaf hesap tam belge) ya da analiz eksik çıkınca eski kayıt dersleri "Sınavda sorulur"
 * maddesiz bırakıyordu. Öğrenciden kredi düşmez (analiz `chargeCredits: false`).
 */
export async function rerunTeacherAnalysis(documentId: string): Promise<
  { ok: true; topics: number; examPoints: number } | { ok: false; error: string }
> {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };
  if (!z.string().uuid().safeParse(documentId).success) return { ok: false, error: "Geçersiz belge." };

  const service = createServiceClient();
  const { data: doc } = await service
    .from("documents")
    .select("id, user_id, file_name, mime_type, status, deleted_at")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc || doc.deleted_at) return { ok: false, error: "Belge bulunamadı." };
  if (doc.status !== "completed") return { ok: false, error: "Belge henüz işlenmedi." };

  const { runTeacherAnalysis } = await import("@/lib/documents/teacher-analysis-run");
  const result = await runTeacherAnalysis(service, documentId, {
    userId: doc.user_id as string,
    fileName: String(doc.file_name ?? "belge"),
    mimeType: (doc.mime_type as string | null) ?? null,
    force: true,
  });
  const topics = result.analysis?.topics ?? [];
  const examPoints = topics.reduce((sum, topic) => sum + (topic.examPoints?.length ?? 0), 0);

  await auditLog(service, {
    actorId,
    action: "document.analysis_rerun",
    entityType: "document",
    entityId: documentId,
    metadata: { status: result.status, topics: topics.length, examPoints },
  });

  revalidatePath(`/dokumanlar/${documentId}`);
  if (result.status !== "ready") return { ok: false, error: "Analiz yazılamadı; ders hataları sayfasına bak." };
  return { ok: true, topics: topics.length, examPoints };
}

/**
 * Takılı üretimi kapatır (18 Ekim 2026, plan 4.3): iş ve oturum `failed`, yarım
 * önceden-yazım silinir, askıdaki rezervasyon iade edilir. Öğrenci yeniden açınca
 * sıfırdan yazılır. Denetim günlüğüne yazılır.
 */
export async function resetStuckGeneration(
  jobId: string,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };
  if (!z.string().uuid().safeParse(jobId).success) return { ok: false, error: "Geçersiz kayıt." };

  const service = createServiceClient();
  const { resetStuckGeneration: reset } = await import("@/lib/learning/stuck-generations");
  const result = await reset(service, jobId);

  await auditLog(service, {
    actorId,
    action: "generation.admin_reset",
    entityType: "exam_prep_generation_job",
    entityId: jobId,
    metadata: result.ok
      ? { attemptClosed: result.attemptClosed, prefetchDropped: result.prefetchDropped, refunded: result.refunded }
      : { error: result.error },
  });

  revalidatePath("/admin/ders-hatalari");
  if (!result.ok) {
    const label: Record<string, string> = {
      not_found: "Kayıt bulunamadı.",
      not_stuck: "Bu üretim artık takılı değil.",
      job_update_failed: "Kayıt güncellenemedi.",
    };
    return { ok: false, error: label[result.error] ?? "Kapatılamadı." };
  }
  return {
    ok: true,
    message: `Kapatıldı · ${result.refunded} rezervasyon iade${result.attemptClosed ? " · oturum kapatıldı" : ""}`,
  };
}

const suspendSchema = z.object({
  userId: z.string().uuid(),
  suspend: z.boolean(),
  reason: z.string().trim().max(200).optional(),
});

/**
 * Hesabı askıya alır / açar (18 Ekim 2026, plan 4.1). `profiles.suspended_at` dolunca
 * `current_account_active()` false döner: açık oturumlar ara katmanda düşer, bütün
 * tablolardaki kısıtlayıcı ilke okumayı kapatır. Kimlik tarafında da giriş kapatılır
 * (`ban_duration`) ki askıdaki kişi yeniden oturum açamasın. Veri silinmez.
 */
export async function setUserSuspended(input: {
  userId: string;
  suspend: boolean;
  reason?: string;
}): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };
  const parsed = suspendSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  const { userId, suspend, reason } = parsed.data;
  if (userId === actorId) return { ok: false, error: "Kendi hesabını askıya alamazsın." };

  const service = createServiceClient();
  // Yönetici bir yöneticiyi ya da kurucuyu askıya alamaz; kurucu da başka bir kurucuyu (6 Kasım 2026).
  const targetRoles = await activeRolesOf(service, userId);
  if (!targetRoles) return { ok: false, error: "Yetki okunamadı." };
  if (targetRoles.includes("founder")) return { ok: false, error: "Kurucunun hesabı askıya alınamaz." };
  if (targetRoles.includes("admin") && (await currentAdminActor())?.role !== "founder") {
    return { ok: false, error: "Bir yöneticiyi yalnız kurucu askıya alabilir." };
  }
  const { error } = await service
    .from("profiles")
    .update({
      suspended_at: suspend ? new Date().toISOString() : null,
      suspended_reason: suspend ? reason ?? null : null,
    })
    .eq("id", userId);
  if (error) return { ok: false, error: "Kayıt güncellenemedi." };
  // Faz 2: askı anında geçerli; oturum bağlamı ve middleware kapısı önbelleği silinir.
  await invalidateSessionUserContext(userId);

  // Giriş kapısı: 100 yıl yasak = kalıcı; "none" kaldırır. Düşerse profil bariyeri yine tutar.
  await service.auth.admin
    .updateUserById(userId, { ban_duration: suspend ? "876600h" : "none" })
    .catch(() => undefined);

  await auditLog(service, {
    actorId,
    action: suspend ? "user.suspended" : "user.unsuspended",
    entityType: "user",
    entityId: userId,
    metadata: { reason: reason ?? null },
  });

  revalidatePath("/admin/kullanicilar");
  return { ok: true, message: suspend ? "Hesap askıya alındı." : "Askı kaldırıldı." };
}

/**
 * Günlük özet e-postasını sabahı beklemeden gönderir (18 Ekim 2026, plan 4.8).
 * Günlük kilidi aşar; alıcı yine operasyon adresi. Denetim günlüğüne yazılır.
 */
export async function sendDailyDigestNow(): Promise<
  { ok: true; message: string } | { ok: false; error: string }
> {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };

  const service = createServiceClient();
  const { sendDailyDigest } = await import("@/lib/admin/daily-digest");
  const result = await sendDailyDigest(service, { force: true });

  await auditLog(service, {
    actorId,
    action: "ops.daily_digest_manual",
    entityType: "day",
    metadata: result.ok
      ? { to: result.to, failures: result.digest.failures.total, stuck: result.digest.stuck }
      : { reason: result.reason, detail: result.detail ?? null },
  });

  if (!result.ok) {
    const label: Record<string, string> = {
      disabled: "Özet kapalı (ADMIN_DIGEST_EMAIL=off).",
      send_failed: `E-posta gönderilemedi${result.detail ? `: ${result.detail}` : "."}`,
    };
    return { ok: false, error: label[result.reason] ?? "Gönderilemedi." };
  }
  const d = result.digest;
  return {
    ok: true,
    message: `${result.to} adresine gitti · ${d.signups} kayıt · ${d.payments.paid} ödeme · ${d.failures.total} hata · ${d.stuck} takılı`,
  };
}

const extendSchema = z.object({ userId: z.string().uuid(), days: z.number().int().min(1).max(365) });

/**
 * Etkin aboneliği elle uzatır (19 Ekim 2026, satışa hazırlık plan 4.5): destek telafisi, ödeme
 * gecikmesi, kampanya. Bitiş = max(şimdi, mevcut bitiş) + gün. Etkin abonelik yoksa uzatılacak bir şey
 * yok (kredi ekleme ayrı). Denetim günlüğüne önce/sonra bitiş tarihiyle yazılır.
 */
export async function extendSubscription(input: {
  userId: string;
  days: number;
}): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const actorId = await requireAdminActor();
  if (!actorId) return { ok: false, error: "Yetkisiz işlem." };
  const parsed = extendSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Gün 1 ile 365 arasında olmalı." };
  const { userId, days } = parsed.data;

  const service = createServiceClient();
  const { data: sub } = await service
    .from("subscriptions")
    .select("id, current_period_end")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("current_period_end", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (!sub) return { ok: false, error: "Etkin abonelik yok; uzatılacak bir şey yok." };

  const before = sub.current_period_end as string | null;
  const base = Math.max(Date.now(), before ? new Date(before).getTime() : 0);
  const after = new Date(base + days * 86_400_000).toISOString();
  const { error } = await service
    .from("subscriptions")
    .update({ current_period_end: after, updated_at: new Date().toISOString() })
    .eq("id", sub.id);
  if (error) return { ok: false, error: "Abonelik güncellenemedi." };

  await auditLog(service, {
    actorId,
    action: "subscription.extended",
    entityType: "user",
    entityId: userId,
    metadata: { subscriptionId: sub.id, days, before, after },
  });

  revalidatePath(`/admin/kullanicilar/${userId}`);
  return { ok: true, message: `Abonelik ${days} gün uzatıldı.` };
}
