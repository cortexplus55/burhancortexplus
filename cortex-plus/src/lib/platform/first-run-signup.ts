import { REFERRAL_SESSION_KEY } from "@/lib/credits/referral-capture";
import { AVATAR_OPTIONS, SIGNUP_NEXT_KEY, SIGNUP_STORAGE_KEY, type SignupPayload, type TutorStyle } from "@/lib/parity/signup";
import type { AgeDeclaration } from "@/lib/legal/consent-evidence";
import { signupAcceptance, signupConsentEvidence, type SignupReadState } from "@/lib/legal/signup-consent";
import type { EmailSignupBody } from "@/lib/auth/email-signup";
import { signupPresetFrom, type FirstRunAnswers } from "@/lib/platform/first-run";

/**
 * Uygulamanın ilk açılış akışında kayıt (10 Aralık 2026, PR-2): 12 adımın cevapları ve "Planını kaydet" sayfasındaki
 * onaylar web kayıt sihirbazının yüküyle aynı biçime çevrilir (\`SignupPayload\`). Apple / Google yolu yükü bugünkü
 * yere (\`SIGNUP_STORAGE_KEY\`) bırakır; dönüşte \`/kayit/tamamla\` okur ve \`completeSignup\` ile yazar (web'deki Google
 * kaydıyla aynı yol). E-posta yolu aynı yükü \`/api/auth/signup\` gövdesine çevirir.
 */

export type FirstRunConsent = { age: AgeDeclaration | null; kvkk: SignupReadState; terms: SignupReadState };

export function firstRunSignupPayload(
  answers: FirstRunAnswers,
  consent: FirstRunConsent,
  options: { referralCode?: string; now?: Date } = {},
): SignupPayload {
  const preset = signupPresetFrom(answers);
  return {
    role: "student",
    fullName: preset.fullName,
    gradeLevel: preset.gradeLevel,
    learningGoal: preset.learningGoal,
    focusSubject: preset.focusSubject,
    tutorStyle: preset.tutorStyle as TutorStyle | undefined,
    // Avatar adımı yok (31 Ekim 2026): varsayılan; profilden değişir.
    avatarEmoji: AVATAR_OPTIONS[0],
    referralCode: options.referralCode,
    consentAcceptedAt: (options.now ?? new Date()).toISOString(),
    consentEvidence: signupConsentEvidence(consent.kvkk, consent.terms),
    ageDeclaration: consent.age ?? undefined,
    ...signupAcceptance(consent.age, consent.kvkk, consent.terms),
  };
}

/** \`/api/auth/signup\` gövdesi (web sihirbazıyla aynı alanlar). */
export function firstRunEmailSignupBody(payload: SignupPayload, email: string, password: string): EmailSignupBody {
  return {
    email: email.trim(),
    password,
    fullName: payload.fullName,
    gradeLevel: payload.gradeLevel,
    learningGoal: payload.learningGoal,
    tutorStyle: payload.tutorStyle,
    avatarEmoji: payload.avatarEmoji,
    consentAcceptedAt: payload.consentAcceptedAt ?? new Date().toISOString(),
    consentEvidence: payload.consentEvidence,
    ageDeclaration: payload.ageDeclaration,
    referralCode: payload.referralCode,
    termsAccepted: payload.termsAccepted === true,
    kvkkAccepted: payload.kvkkAccepted === true,
    ageConfirmed: payload.ageConfirmed === true,
  };
}

/** Davet kodu: bu sekmede saklanan ya da adresteki \`ref\` (web sihirbazıyla aynı kaynaklar). */
export function readReferralCode(): string | undefined {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("ref")?.trim();
    return fromUrl || window.sessionStorage.getItem(REFERRAL_SESSION_KEY) || undefined;
  } catch {
    return undefined;
  }
}

/** Yükü dönüş için bırakır (Apple / Google'da \`/kayit/tamamla\` okur); açık bir \`next\` yok. */
export function stashSignupPayload(payload: SignupPayload): void {
  try {
    window.localStorage.setItem(SIGNUP_STORAGE_KEY, JSON.stringify(payload));
    window.localStorage.removeItem(SIGNUP_NEXT_KEY);
  } catch {
    /* depo kapalıysa dönüşte kurulum sayfası profili sorar */
  }
}

export function clearSignupPayload(): void {
  try {
    window.localStorage.removeItem(SIGNUP_STORAGE_KEY);
    window.localStorage.removeItem(SIGNUP_NEXT_KEY);
  } catch {
    /* yok say */
  }
}
