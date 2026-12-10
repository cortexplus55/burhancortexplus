import { ageProblem, type AgeDeclarationInput } from "@/lib/legal/consent-age";
import type { ReadEvidence } from "@/lib/legal/consent-evidence";

/**
 * Kayıttaki onayların tek kuralı (10 Aralık 2026, PR-2). Web kayıt sihirbazı ve uygulamanın ilk açılış akışındaki
 * "Planını kaydet" sayfası aynı kuralı kullanır; ikisi kopya tutmaz (uyum paketi, 7 Kasım 2026):
 * - Yaş beyanı önceden seçilmez; 18 yaşından küçükse velinin izni kutusu zorunlu (`ageProblem`).
 * - KVKK Aydınlatma Metni "okudum ve anladım", Kullanım Koşulları "okudum ve kabul ediyorum": ikisi ayrı ve ikisi de
 *   metin açılıp sonuna kadar okunmadan işaretlenmez (kanıt `ReadGate`ten gelir).
 * Zod'suz: istemci paketine şema girmez.
 */

export type SignupReadState = { checked: boolean; evidence: ReadEvidence | null };

export type SignupConsentKey = "age" | "kvkk" | "terms";

export const SIGNUP_CONSENT_MESSAGES = {
  kvkk: "KVKK Aydınlatma Metni'ni açıp sonuna kadar okumalı ve onaylamalısın.",
  terms: "Kullanım Koşulları'nı açıp sonuna kadar okumalı ve kabul etmelisin.",
} as const;

/** Eksik olan ilk onay (yoksa null). Sıra ekrandaki sırayla aynı: yaş, KVKK, koşullar. */
export function signupConsentIssue(
  age: AgeDeclarationInput | null,
  kvkk: SignupReadState,
  terms: SignupReadState,
): { key: SignupConsentKey; message: string } | null {
  const ageIssue = ageProblem(age);
  if (ageIssue) return { key: "age", message: ageIssue };
  if (!kvkk.checked || !kvkk.evidence) return { key: "kvkk", message: SIGNUP_CONSENT_MESSAGES.kvkk };
  if (!terms.checked || !terms.evidence) return { key: "terms", message: SIGNUP_CONSENT_MESSAGES.terms };
  return null;
}

/** Sunucuya giden okuma kanıtı (`consent_records.evidence`). */
export function signupConsentEvidence(kvkk: SignupReadState, terms: SignupReadState) {
  return {
    ...(kvkk.evidence ? { kvkk_aydinlatma: kvkk.evidence } : {}),
    ...(terms.evidence ? { kullanim_kosullari: terms.evidence } : {}),
  };
}

/** Sunucunun `true` olarak istediği üç onay (yalnız tamamlanmışsa yazılır). */
export function signupAcceptance(age: AgeDeclarationInput | null, kvkk: SignupReadState, terms: SignupReadState) {
  return {
    ...(kvkk.checked && kvkk.evidence ? { kvkkAccepted: true as const } : {}),
    ...(terms.checked && terms.evidence ? { termsAccepted: true as const } : {}),
    ...(!ageProblem(age) ? { ageConfirmed: true as const } : {}),
  };
}
