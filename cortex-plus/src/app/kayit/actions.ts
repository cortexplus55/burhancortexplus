"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sendWelcomeOnce } from "@/lib/email/lifecycle";
import { grantWelcomeWithNotice } from "@/lib/credits/welcome";
import { z } from "zod";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { homePathForRole, isOptionalPhoneValid } from "@/lib/parity/signup";
import { nameless, resolveFullName } from "@/lib/auth/resolve-full-name";
import { consentMoment, recordSignupConsent, requestIp } from "@/lib/legal/record-consent";
import { ageDeclarationSchema, consentEvidenceSchema } from "@/lib/legal/consent-evidence";
import { recordSignupMarketingConsent } from "@/lib/email/preferences";
import { notifyInApp } from "@/lib/notifications/in-app";
import { getParentLinkStatus } from "@/lib/parent/link-status";
import {
  sendParentInviteEmail,
  sendParentRequestEmail,
} from "@/lib/email/mailer";

const payloadSchema = z.object({
  role: z.enum(["student", "parent", "teacher"]),
  // Boş gelebilir: sihirbazdaki "Google ile devam et" ad alanı doldurulmadan
  // da basılabiliyor. Ad sunucuda Google hesabından tamamlanıyor
  // (resolveFullName); eskiden min(2) burada "Bilgiler geçersiz." dönüp
  // Google ile kayıt olan öğrenciyi baştan onboarding'e gönderiyordu.
  fullName: z.string().max(120).default(""),
  gradeLevel: z.string().max(40).optional(),
  schoolName: z.string().max(160).optional(),
  focusSubject: z.string().max(60).optional(),
  learningGoal: z.string().max(120).optional(),
  tutorStyle: z
    .enum(["step_by_step", "hints_first", "direct_solve"])
    .optional(),
  avatarEmoji: z.string().max(8).optional(),
  parentRelation: z.enum(["anne", "baba", "vasi", "diger"]).optional(),
  parentPhone: z.string().max(24).optional(),
  parentLinkMode: z.enum(["code", "email", "later"]).optional(),
  parentInviteCode: z.string().max(12).optional(),
  parentInviteEmail: z.string().email().max(160).optional(),
  teacherInstitution: z.string().max(160).optional(),
  teacherBranch: z.string().max(80).optional(),
  teacherClassName: z.string().max(80).optional(),
  referralCode: z.string().max(16).optional(),
  consentAcceptedAt: z.string().max(40).optional(),
  consentEvidence: consentEvidenceSchema.optional(),
  ageDeclaration: ageDeclarationSchema.optional(),
  marketingEmail: z.boolean().optional(),
  // Faz 2 (madde 6): onay alanları gelirse yalnız `true` olabilir. Gelmezse (bağlantı başka tarayıcıda açıldı, yük
  // yok) kayıt tamamlanır ve onay ekranı (`/onay`, onay kapısı) metinleri ister: öğrenci kilitlenmez.
  termsAccepted: z.literal(true).optional(),
  kvkkAccepted: z.literal(true).optional(),
  ageConfirmed: z.literal(true).optional(),
});

/** Kayıtta hesaba yazılan okuma kanıtı ve yaş beyanı (bağlantı başka tarayıcıda açılınca yük yoktur). */
function metadataConsent(metadata: Record<string, unknown> | undefined) {
  const documents = consentEvidenceSchema.safeParse(metadata?.legal_consent_evidence ?? undefined);
  const age = ageDeclarationSchema.safeParse(metadata?.age_declaration ?? undefined);
  return {
    documents: documents.success ? documents.data : null,
    age: age.success ? age.data : null,
  };
}

export type CompleteSignupResult =
  | { ok: true; redirectTo: string; linkWarning?: string }
  | { ok: false; error: string };

export async function completeSignup(
  input: unknown,
): Promise<CompleteSignupResult> {
  try {
    return await completeSignupInner(input);
  } catch (err) {
    console.error("[completeSignup]", err);
    return {
      ok: false,
      error:
        "Kayıt tamamlanırken beklenmeyen bir hata oluştu. Birkaç saniye sonra tekrar dene.",
    };
  }
}

async function completeSignupInner(
  input: unknown,
): Promise<CompleteSignupResult> {
  const parsed = payloadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Bilgiler geçersiz." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Oturum bulunamadı." };

  const fullName = resolveFullName(parsed.data.fullName, user);
  // Apple ile açılan hesapta ad gelmeyebilir (10 Aralık 2026): hesap adsız açılır, selam "Merhaba" olur.
  if (fullName.length < 2 && !nameless(user)) return { ok: false, error: "Ad soyad gerekli." };
  const payload = { ...parsed.data, fullName, role: "student" as const };
  if (
    payload.parentPhone &&
    !isOptionalPhoneValid(payload.parentPhone)
  ) {
    return { ok: false, error: "Telefon numarası geçersiz." };
  }

  const now = new Date().toISOString();

  const { error: profileError } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      full_name: payload.fullName || null,
      grade_level: payload.gradeLevel ?? null,
      school_name: payload.schoolName ?? null,
      focus_subject: payload.focusSubject ?? null,
      ...(payload.tutorStyle ? { tutor_style: payload.tutorStyle } : {}),
      avatar_url: payload.avatarEmoji ?? null,
      primary_role: "student",
      parent_relation: null,
      phone: null,
      onboarding_completed_at: now,
    },
    { onConflict: "id" },
  );

  if (profileError) {
    console.error("[completeSignup] profile", profileError);
    return { ok: false, error: "Profil kaydedilemedi." };
  }

  await syncPrimaryUserRole(user.id, "student");

  // Sihirbaz kutu işaretlenmeden kaydı başlatmıyor; onay anı ya yükte ya
  // (bağlantı başka tarayıcıda açıldıysa) hesap verisinde. İkisi de yoksa
  // eski bir yük — onay uydurulmuyor, kaydedilmiyor. Yazılamazsa kayıt
  // yine tamamlanır ama sebep loga düşer (recordSignupConsent).
  //
  // 7 Kasım 2026: satır yalnız okuma kanıtı varsa bugünkü sürüm adına yazılır (yük ya da hesap verisi). Kayıt
  // ucu aynı kanıtı zaten yazmış olabilir; aynı tür@sürüm ikinci kez yazılmaz.
  const claimedConsent =
    payload.consentAcceptedAt ??
    (typeof user.user_metadata?.legal_consent_at === "string"
      ? (user.user_metadata.legal_consent_at as string)
      : undefined);
  if (claimedConsent) {
    const stored = metadataConsent(user.user_metadata);
    await recordSignupConsent(createServiceClient(), {
      userId: user.id,
      acceptedAt: consentMoment(claimedConsent),
      ip: await requestIp(),
      documents: payload.consentEvidence ?? stored.documents,
      age: payload.ageDeclaration ?? stored.age,
    });
  }

  // Kampanya e-postası izni: yük ya da hesap verisi (başka tarayıcıda açılan bağlantı). Tercih satırı varsa dokunulmaz.
  if (payload.marketingEmail ?? user.user_metadata?.marketing_email === true) {
    await recordSignupMarketingConsent(createServiceClient(), user.id, await requestIp()).catch(() => undefined);
  }

  if (payload.learningGoal) {
    const { data: existingGoals } = await supabase
      .from("learning_goals")
      .select("id")
      .eq("user_id", user.id)
      .limit(1);
    if (!existingGoals?.length) {
      await supabase
        .from("learning_goals")
        .insert({ user_id: user.id, goal_text: payload.learningGoal });
    }
  }

  // Kod tarayıcıdaki yükte yoksa hesapta duranı (31 Ekim 2026: doğrulama başka tarayıcıda açılınca davet kayboluyordu).
  const referralCode = payload.referralCode || metadataReferralCode(user.user_metadata);
  if (referralCode) await applyReferral(supabase, user.id, referralCode);

  if (user.email) {
    await claimPendingInvites(user.id, user.email);
  }

  // Merkezi Kredi (3 Aralık 2026): doğrulanmış hesaba bir kez 25 Kredi Hediye (Google ya da onaylı e-posta; SQL sınar).
  // Doğrulanmamış e-posta hesabında hiçbir şey yazılmaz; doğrulama bağlantısı açılınca verilir.
  await grantWelcomeWithNotice(createServiceClient(), user.id);

  // Hoş geldin e-postası (8 Kasım 2026): kurulum bitince bir kez, Resend'den; yanıtı bekletmez, düşerse günlük tur
  // yeniden dener. Google ile de e-posta ile de bu fonksiyondan geçilir. `after` istek dışında kurulamazsa (birim
  // testi) iş atlanır.
  try {
    const welcomeFor = user.id;
    after(() => sendWelcomeOnce(createServiceClient(), welcomeFor).then(() => undefined));
  } catch {
    /* istek dışı */
  }

  revalidatePath("/", "layout");
  return { ok: true, redirectTo: homePathForRole("student") };
}



/**
 * Doğrulama bağlantısı başka cihazda açılınca tamamlama sayfası sihirbaz
 * yükünü bulamıyor ve öğrenciyi /onboarding'e gönderiyor; o sayfa profili
 * tarayıcıdan yazıyor. Onay anı kayıtta hesap verisine de yazıldığı için
 * (legal_consent_at) buradan kaydedilebiliyor. Onay yoksa uydurulmuyor.
 */
export async function recordConsentFromAccount(): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false };
  const claimed = user.user_metadata?.legal_consent_at;
  if (typeof claimed !== "string") return { ok: false };
  const stored = metadataConsent(user.user_metadata);
  const result = await recordSignupConsent(createServiceClient(), {
    userId: user.id,
    acceptedAt: consentMoment(claimed),
    ip: await requestIp(),
    documents: stored.documents,
    age: stored.age,
  });
  return { ok: result.ok };
}

async function createCodeLink(
  parentId: string,
  rawCode: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const code = rawCode.trim().toUpperCase();

  const { data: student } = await supabase
    .from("profiles")
    .select("id")
    .eq("invite_code", code)
    .maybeSingle();

  if (!student) {
    return {
      ok: false,
      error: "Davet kodu bulunamadı. Sonra tekrar deneyebilirsin.",
    };
  }
  if (student.id === parentId) {
    return { ok: false, error: "Kendi kodunu kullanamazsın." };
  }

  const { error } = await supabase.from("parent_student_links").insert({
    parent_id: parentId,
    student_id: student.id,
    status: "pending",
  });

  if (error) {
    return { ok: false, error: "Bu öğrenci için zaten bir isteğin var." };
  }

  await notifyStudentOfRequest(parentId, student.id);
  return { ok: true };
}

async function createEmailInvite(
  parentId: string,
  rawEmail: string,
): Promise<{ ok: true; warning?: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const email = rawEmail.trim().toLowerCase();

  const { error } = await supabase.from("parent_student_links").insert({
    parent_id: parentId,
    invite_email: email,
    status: "pending",
  });

  if (error) return { ok: false, error: "Davet oluşturulamadı." };

  const parentName = await displayName(parentId);
  const sent = await sendParentInviteEmail({ to: email, parentName });

  if (!sent.ok) {
    return {
      ok: true,
      warning:
        sent.reason === "email_not_configured"
          ? "Davet kaydedildi ama e-posta gönderimi yapılandırılmamış."
          : "Davet kaydedildi ama e-posta gönderilemedi.",
    };
  }

  return { ok: true };
}

async function displayName(userId: string) {
  const service = createServiceClient();
  const { data } = await service
    .from("profiles")
    .select("full_name")
    .eq("id", userId)
    .maybeSingle();
  return (data?.full_name as string | null)?.trim() || "Bir veli";
}

/** Bildirim + e-posta; öğrenci onaylayana kadar veli hiçbir veriyi göremez. */
async function notifyStudentOfRequest(parentId: string, studentId: string) {
  const service = createServiceClient();
  const parentName = await displayName(parentId);

  await notifyInApp(service, {
    kind: "account",
    userId: studentId,
    title: "Yeni veli bağlantı isteği",
    body: `${parentName} hesabına veli olarak bağlanmak istiyor. Profil sayfandan onaylayabilirsin.`,
  });

  const { data } = await service.auth.admin.getUserById(studentId);
  const email = data?.user?.email;
  if (email) {
    await sendParentRequestEmail({ to: email, parentName });
  }
}

/** E-posta ile davet edilen öğrenci kayıt olunca bekleyen isteği kendisine bağlar. */
async function claimPendingInvites(studentId: string, email: string) {
  const service = createServiceClient();
  await service
    .from("parent_student_links")
    .update({ student_id: studentId })
    .is("student_id", null)
    .eq("status", "pending")
    .eq("invite_email", email.toLowerCase());
}


async function syncPrimaryUserRole(
  userId: string,
  role: "student" | "parent" | "teacher",
) {
  const service = createServiceClient();
  const { data: existing } = await service
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", role)
    .is("revoked_at", null)
    .maybeSingle();

  if (!existing) {
    await service.from("user_roles").insert({ user_id: userId, role });
  }
}

export async function requestParentPayment(planId: string, message?: string) {
  const planParsed = z.string().uuid().safeParse(planId);
  if (!planParsed.success) return { ok: false, error: "Paket seçilemedi." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Oturum bulunamadı." };

  const { data: link } = await supabase
    .from("parent_student_links")
    .select("parent_id")
    .eq("student_id", user.id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();

  const { error } = await supabase.from("parent_payment_requests").insert({
    student_id: user.id,
    parent_id: link?.parent_id ?? null,
    plan_id: planParsed.data,
    message: message?.slice(0, 500) ?? null,
    status: "pending",
  });

  if (error) return { ok: false, error: "İstek oluşturulamadı." };

  if (link?.parent_id) {
    const service = createServiceClient();
    const studentName = await displayName(user.id);
    await notifyInApp(service, {
      kind: "account",
      userId: link.parent_id,
      title: "Plus ödeme isteği",
      body: `${studentName} bir Plus paketi için ödeme desteği istiyor. Plus sekmesinden inceleyebilirsin.`,
    });
  }

  revalidatePath("/paketler");
  return { ok: true };
}

const codeSchema = z.string().trim().min(4).max(12);

export async function linkChildByCode(rawCode: string) {
  const parsed = codeSchema.safeParse(rawCode);
  if (!parsed.success) return { ok: false, error: "Kod geçersiz." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Oturum bulunamadı." };

  const result = await createCodeLink(user.id, parsed.data);
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

export async function inviteChildByEmail(
  rawEmail: string,
): Promise<{ ok: true; warning?: string } | { ok: false; error: string }> {
  const parsed = z.string().email().max(160).safeParse(rawEmail);
  if (!parsed.success) return { ok: false, error: "E-posta geçersiz." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Oturum bulunamadı." };

  const result = await createEmailInvite(user.id, parsed.data);
  return result;
}

export async function completeParentOnboardingIfLinked() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Oturum bulunamadı." };

  const status = await getParentLinkStatus(supabase, user.id);
  if (!status.hasOpenLink) {
    return { ok: false, error: "Önce çocuğunu bağla." };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ onboarding_completed_at: new Date().toISOString() })
    .eq("id", user.id);

  if (error) return { ok: false, error: "Devam edilemedi." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function respondToParentRequest(
  linkId: string,
  accept: boolean,
) {
  const parsed = z.string().uuid().safeParse(linkId);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!parsed.success || !user) return { ok: false };

  const { error } = await supabase
    .from("parent_student_links")
    .update({
      status: accept ? "active" : "revoked",
      accepted_at: accept ? new Date().toISOString() : null,
    })
    .eq("id", parsed.data)
    .eq("student_id", user.id);

  revalidatePath("/profil");
  return { ok: !error };
}

export async function cancelParentLink(linkId: string) {
  const parsed = z.string().uuid().safeParse(linkId);
  if (!parsed.success) return { ok: false, error: "İstek bulunamadı." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Oturum bulunamadı." };

  const { error } = await supabase
    .from("parent_student_links")
    .update({ status: "revoked" })
    .eq("id", parsed.data)
    .eq("parent_id", user.id)
    .eq("status", "pending");

  if (error) return { ok: false, error: "İstek iptal edilemedi." };
  return { ok: true };
}

export async function unlinkParentChild(linkId: string) {
  const parsed = z.string().uuid().safeParse(linkId);
  if (!parsed.success) return { ok: false, error: "Bağlantı bulunamadı." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Oturum bulunamadı." };

  const { data, error } = await supabase
    .from("parent_student_links")
    .update({ status: "revoked" })
    .eq("id", parsed.data)
    .eq("parent_id", user.id)
    .eq("status", "active")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    return { ok: false, error: "Bağlantı kaldırılamadı." };
  }

  revalidatePath("/profil");
  return { ok: true };
}

function metadataReferralCode(metadata: Record<string, unknown> | undefined): string | undefined {
  const raw = metadata?.referral_code;
  return typeof raw === "string" && raw.trim() ? raw.trim().slice(0, 16) : undefined;
}

/** Davet kodunu davet edene bağlar (bir kez; kendini davet edemez). */
async function applyReferral(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  rawCode: string,
) {
  const service = createServiceClient();
  const code = rawCode.trim().toUpperCase();
  const { data: referrer } = await service
    .from("profiles")
    .select("id")
    .eq("referral_code", code)
    .maybeSingle();
  if (referrer && referrer.id !== userId) {
    await supabase
      .from("profiles")
      .update({ referred_by: referrer.id })
      .eq("id", userId)
      .is("referred_by", null);
  }
}

/**
 * Kayıt başka tarayıcıda doğrulandıysa (tarayıcıdaki yük yok, kurulum sayfasından devam): hesaba kayıtta yazılan davet
 * kodu burada bağlanır (31 Ekim 2026). Kod yoksa ya da zaten bağlıysa bir şey yapmaz.
 */
/**
 * Hoş geldin e-postası (8 Kasım 2026): `/onboarding` sayfası profili tarayıcıdan yazar (başka cihazda açılan doğrulama
 * bağlantısı, sihirbaz yükü yok); `completeSignup` bu yolda çalışmaz. Kurulum bitince buradan tetiklenir. Bir kez
 * gider (`once:welcome`); iki yoldan da çağrılması çift e-posta üretmez.
 */
export async function triggerWelcomeEmail(): Promise<void> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const userId = user.id;
    // Merkezi Kredi (3 Aralık 2026): kurulum yolunda da doğrulanmış hesaba bir kez 25 Kredi Hediye (SQL sınar).
    await grantWelcomeWithNotice(createServiceClient(), userId);
    after(() => sendWelcomeOnce(createServiceClient(), userId).then(() => undefined));
  } catch (error) {
    console.error("[triggerWelcomeEmail]", error);
  }
}

export async function applySignupReferral(): Promise<void> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const code = metadataReferralCode(user.user_metadata);
    if (code) await applyReferral(supabase, user.id, code);
  } catch (error) {
    console.error("[applySignupReferral]", error);
  }
}
