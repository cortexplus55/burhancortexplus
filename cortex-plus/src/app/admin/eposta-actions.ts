"use server";

import { revalidatePath } from "next/cache";
import { auditLog } from "@/lib/audit";
import { isFeatureEnabled, MARKETING_EMAIL_FLAG } from "@/lib/admin/feature-flags";
import { checkFounderActor } from "@/lib/auth/admin-actor";
import {
  cancelCampaign,
  campaignProgress,
  createCampaign,
  previewAudience,
  processCampaign,
  sendSingleMail,
  sendTestMail,
  singleInputSchema,
  validateCampaign,
  type AudiencePreview,
  type CampaignProgress,
} from "@/lib/email/campaign";
import { REFERRAL_CAP_MAX, REFERRAL_CAP_MIN } from "@/lib/email/referral-cap";
import { sendEmail, sendResendProbe, sendSmtpProbe } from "@/lib/email/mailer";
import { renderLifecycleSample } from "@/lib/email/lifecycle";
import { LIFECYCLE_MAILS, type LifecycleMailId } from "@/lib/email/lifecycle-templates";
import { describeResendStatus, readResendStatus } from "@/lib/email/resend-status";
import { createClient, createServiceClient } from "@/lib/supabase/server";

/*
  Yönetimden e-posta (7 Kasım 2026): yalnız kurucu. Her eylem kimliği ve PIN kapısını ister (`checkFounderActor`),
  her gönderim denetim kaydına yazılır. Toplu gönderimde kurucunun onayladığı kişi sayısı gönderim anında yeniden
  sayılır: arada değiştiyse gönderilmez (kayıt olanlar, izin değiştirenler).
*/

type Fail = { ok: false; error: string };

export type PreviewResult =
  | { ok: true; preview: AudiencePreview; warning: string | null; marketingOpen: boolean }
  | Fail;

export async function previewEmailCampaign(raw: unknown): Promise<PreviewResult> {
  const actor = await checkFounderActor();
  if (!actor.ok) return actor;
  const parsed = validateCampaign(raw);
  if (!parsed.ok) return parsed;

  const service = createServiceClient();
  const preview = await previewAudience(service, parsed.value.kind, parsed.value.audience);
  if (!preview) return { ok: false, error: "Hedef kitle okunamadı. Birkaç saniye sonra yeniden dene." };
  // Kampanya anahtarı kapalıysa önizleme yine çalışır ama arayüz gönderimin neden açılmadığını söyler.
  const marketingOpen =
    parsed.value.kind !== "marketing" || (await isFeatureEnabled(service, MARKETING_EMAIL_FLAG).catch(() => false));
  return { ok: true, preview, warning: parsed.warning, marketingOpen };
}

export async function sendEmailTest(raw: unknown): Promise<{ ok: true; to: string } | Fail> {
  const actor = await checkFounderActor();
  if (!actor.ok) return actor;

  const input = raw as { kind?: unknown; subject?: unknown; body?: unknown; ctaLabel?: unknown; ctaPath?: unknown };
  const parsed = validateCampaign({
    kind: input.kind === "marketing" ? "marketing" : "service",
    subject: input.subject,
    body: input.body,
    ctaLabel: input.ctaLabel ?? "",
    ctaPath: input.ctaPath ?? "",
    // Deneme tek kişiye gider: sınava kalan gün örnek değerle dolar, bu yüzden tarih şartı aranmaz.
    audience: { plan: "all", signupDays: null, examDays: 30 },
  });
  if (!parsed.ok) return parsed;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { ok: false, error: "Hesabının e-posta adresi okunamadı." };

  const result = await sendTestMail(
    user.email,
    {
      kind: parsed.value.kind,
      subject: parsed.value.subject,
      body: parsed.value.body,
      ctaLabel: parsed.value.ctaLabel,
      ctaPath: parsed.value.ctaPath,
    },
    { firstName: String(user.user_metadata?.full_name ?? "").split(" ")[0] || null, daysToExam: 30, userId: user.id },
  );
  if (!result.ok) {
    return { ok: false, error: `Deneme e-postası gönderilemedi: ${(result.reason ?? "bilinmeyen sebep").slice(0, 160)}. «Gönderim yolu» kartından Resend durumuna bak.` };
  }

  await auditLog(createServiceClient(), {
    actorId: actor.userId,
    action: "email.test_sent",
    entityType: "email_campaign",
    metadata: { kind: parsed.value.kind, subject: parsed.value.subject },
  });
  return { ok: true, to: user.email };
}

export async function startEmailCampaign(
  raw: unknown,
  confirmedCount: number,
): Promise<{ ok: true; id: string; total: number } | Fail> {
  const actor = await checkFounderActor();
  if (!actor.ok) return actor;
  const parsed = validateCampaign(raw);
  if (!parsed.ok) return parsed;

  const service = createServiceClient();
  const preview = await previewAudience(service, parsed.value.kind, parsed.value.audience);
  if (!preview) return { ok: false, error: "Hedef kitle okunamadı. Birkaç saniye sonra yeniden dene." };
  if (preview.count !== confirmedCount) {
    return {
      ok: false,
      error: `Hedef kitle onayından sonra değişti (${confirmedCount} → ${preview.count}). Önizlemeyi yenileyip yeniden onayla.`,
    };
  }

  const started = await createCampaign(service, actor.userId, parsed.value);
  if (!started.ok) return started;
  revalidatePath("/admin/eposta");
  return started;
}

/** Kuyruğun bir turu (en çok ~45 sn); istemci bitene ya da durana kadar yeniden çağırır. */
export async function continueEmailCampaign(campaignId: string): Promise<{ ok: true; progress: CampaignProgress } | Fail> {
  const actor = await checkFounderActor();
  if (!actor.ok) return actor;
  if (!/^[0-9a-f-]{36}$/i.test(campaignId)) return { ok: false, error: "Gönderim bulunamadı." };

  const service = createServiceClient();
  const progress = await processCampaign(service, campaignId, { deadline: Date.now() + 45_000 });
  if (!progress) return { ok: false, error: "Gönderim bulunamadı." };
  if (progress.status !== "sending") revalidatePath("/admin/eposta");
  return { ok: true, progress };
}

export async function readEmailCampaign(campaignId: string): Promise<{ ok: true; progress: CampaignProgress } | Fail> {
  const actor = await checkFounderActor();
  if (!actor.ok) return actor;
  const progress = await campaignProgress(createServiceClient(), campaignId);
  return progress ? { ok: true, progress } : { ok: false, error: "Gönderim bulunamadı." };
}

export async function stopEmailCampaign(campaignId: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await checkFounderActor();
  if (!actor.ok) return { ok: false, error: actor.error };
  const stopped = await cancelCampaign(createServiceClient(), actor.userId, campaignId);
  revalidatePath("/admin/eposta");
  return stopped ? { ok: true } : { ok: false, error: "Gönderim zaten bitmiş ya da durmuş." };
}

/** Davet hediyesinin günlük tavanı (çift sayısı). Anahtarın açık/kapalı durumuna dokunmaz. */
export async function saveReferralGiftCap(raw: unknown): Promise<{ ok: true; message: string } | Fail> {
  const actor = await checkFounderActor();
  if (!actor.ok) return actor;
  const cap = typeof raw === "number" ? raw : Number(String(raw ?? "").replace(",", "."));
  if (!Number.isInteger(cap) || cap < REFERRAL_CAP_MIN || cap > REFERRAL_CAP_MAX) {
    return { ok: false, error: `Tavan ${REFERRAL_CAP_MIN}–${REFERRAL_CAP_MAX} arasında bir tam sayı olmalı.` };
  }
  const service = createServiceClient();
  const { data: row, error: readError } = await service
    .from("feature_flags")
    .select("metadata")
    .eq("key", "referral_gifts")
    .maybeSingle();
  if (readError || !row) return { ok: false, error: "Davet anahtarı okunamadı. Veritabanı değişikliği uygulanmamış olabilir." };
  const previous = (row.metadata ?? {}) as Record<string, unknown>;
  const { error } = await service
    .from("feature_flags")
    .update({ metadata: { ...previous, daily_cap: cap }, updated_at: new Date().toISOString() })
    .eq("key", "referral_gifts");
  if (error) return { ok: false, error: "Tavan kaydedilemedi." };
  await auditLog(service, {
    actorId: actor.userId,
    action: "email.referral_cap.saved",
    entityType: "feature_flag",
    entityId: "referral_gifts",
    metadata: { dailyCap: cap, previous: previous.daily_cap ?? null },
  });
  revalidatePath("/admin/eposta");
  return { ok: true, message: `Günlük tavan kaydedildi: ${cap} çift. Bir sonraki hediyeden itibaren geçerli.` };
}

export async function sendSingleEmail(raw: unknown): Promise<{ ok: true; known: boolean } | Fail> {
  const actor = await checkFounderActor();
  if (!actor.ok) return actor;
  const parsed = singleInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Alıcı adresini, konuyu ve mesajı (en az 10 karakter) doldur." };

  const result = await sendSingleMail(createServiceClient(), actor.userId, parsed.data);
  if (!result.ok) return result;
  revalidatePath("/admin/eposta");
  return { ok: true, known: result.known };
}

/**
 * Resend tanısı (8 Kasım 2026): kurucunun kendi adresine, YALNIZ Resend ile (yedeğe düşmeden) bir deneme gönderir ve
 * Resend'in gerçek cevabını yazar. "Doğrulama e-postası gelmedi" şikâyetinde ilk bakılacak yer: alan adı doğrulanmamışsa
 * burada açıkça yazar. Alan adı durumu da aynı turda okunur.
 */
export async function testResendDelivery(): Promise<
  { ok: true; to: string; summary: string } | { ok: false; error: string; summary: string }
> {
  const actor = await checkFounderActor();
  if (!actor.ok) return { ok: false, error: actor.error, summary: "" };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { ok: false, error: "Hesabının e-posta adresi okunamadı.", summary: "" };

  const status = await readResendStatus();
  const described = describeResendStatus(status);
  const summary = `${described.title}. ${described.action}`;
  const result = await sendResendProbe({
    to: user.email,
    subject: "[Deneme] Cortex Plus · Resend gönderim testi",
    html: "<p>Bu bir gönderim testidir: Resend üzerinden, yedek yola düşmeden gönderildi. Bu e-postayı görüyorsan Resend çalışıyor.</p>",
    text: "Bu bir gönderim testidir: Resend üzerinden, yedek yola düşmeden gönderildi. Bu e-postayı görüyorsan Resend çalışıyor.",
  });
  await auditLog(createServiceClient(), {
    actorId: actor.userId,
    action: "email.resend_probe",
    entityType: "email_campaign",
    metadata: { ok: result.ok, status: status.state },
  });
  if (!result.ok) {
    return { ok: false, error: `Resend gönderemedi: ${result.reason.slice(0, 220)}`, summary };
  }
  return { ok: true, to: user.email, summary };
}

/**
 * "Yedek SMTP ile kendime deneme gönder" (10 Aralık 2026, L-1): yalnız Workspace SMTP ile, Resend'e uğramadan gönderir
 * ve sunucunun gerçek cevabını gösterir. Resend kotası dolunca doğrulama ve şifre e-postaları bu yoldan gider.
 */
export async function testSmtpDelivery(): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  const actor = await checkFounderActor();
  if (!actor.ok) return { ok: false, error: actor.error };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { ok: false, error: "Hesabının e-posta adresi okunamadı." };
  const body = "Bu bir gönderim testidir: yedek SMTP üzerinden, Resend'e uğramadan gönderildi. Bu e-postayı görüyorsan yedek yol çalışıyor.";
  const result = await sendSmtpProbe({
    to: user.email,
    subject: "[Deneme] Cortex Plus · Yedek SMTP gönderim testi",
    html: `<p>${body}</p>`,
    text: body,
  });
  await auditLog(createServiceClient(), {
    actorId: actor.userId,
    action: "email.smtp_probe",
    entityType: "email_campaign",
    metadata: { ok: result.ok },
  });
  if (!result.ok) {
    const reason = result.reason === "smtp_not_configured" ? "Yedek SMTP tanımlı değil (SMTP_PASS ve EMAIL_FROM)." : result.reason;
    return { ok: false, error: `Yedek SMTP gönderemedi: ${reason}` };
  }
  return { ok: true, to: user.email };
}

const lifecycleIds = new Set<string>(LIFECYCLE_MAILS.map((mail) => mail.id));

/**
 * Otomatik e-postaların önizlemesi (8 Kasım 2026): hoş geldin, Plus / Sınav Haftası / Sigma / ek paket / deneme.
 * Örnek verilerle çizilir; kimseye gitmez, kayıt yazmaz.
 */
export async function previewLifecycleMail(id: string): Promise<{ ok: true; subject: string; html: string } | Fail> {
  const actor = await checkFounderActor();
  if (!actor.ok) return actor;
  if (!lifecycleIds.has(id)) return { ok: false, error: "Bilinmeyen e-posta türü." };
  const mail = renderLifecycleSample(id as LifecycleMailId);
  return { ok: true, subject: mail.subject, html: mail.html };
}

/** Seçilen otomatik e-postayı kurucunun kendi adresine gönderir (örnek verilerle; "[Deneme]" ön ekiyle). */
export async function sendLifecycleTest(id: string): Promise<{ ok: true; to: string; via: string } | Fail> {
  const actor = await checkFounderActor();
  if (!actor.ok) return actor;
  if (!lifecycleIds.has(id)) return { ok: false, error: "Bilinmeyen e-posta türü." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { ok: false, error: "Hesabının e-posta adresi okunamadı." };
  const mail = renderLifecycleSample(id as LifecycleMailId);
  const result = await sendEmail({ to: user.email, subject: "[Deneme] " + mail.subject, html: mail.html, text: mail.text });
  if (!result.ok) {
    return { ok: false, error: "Gönderilemedi: " + result.reason.slice(0, 160) + ". «Gönderim yolu» kartından Resend durumuna bak." };
  }
  await auditLog(createServiceClient(), {
    actorId: actor.userId,
    action: "email.lifecycle_test",
    entityType: "email_campaign",
    metadata: { template: id },
  });
  return { ok: true, to: user.email, via: result.via === "smtp" ? "yedek SMTP" : "Resend" };
}
