export type SignupRole = "student" | "parent" | "teacher";

export type ParentLinkMode = "code" | "email" | "later";

export type ParentRelation = "anne" | "baba" | "vasi" | "diger";

import type { TutorStyle } from "@/lib/learning/tutor-style";
import type { AgeDeclaration, ConsentEvidence } from "@/lib/legal/consent-evidence";

export type { TutorStyle };
export { TUTOR_STYLE_OPTIONS } from "@/lib/learning/tutor-style";

export type SignupPayload = {
  role: SignupRole;
  fullName: string;
  gradeLevel?: string;
  schoolName?: string;
  focusSubject?: string;
  learningGoal?: string;
  tutorStyle?: TutorStyle;
  avatarEmoji?: string;
  parentRelation?: ParentRelation;
  parentPhone?: string;
  parentLinkMode?: ParentLinkMode;
  parentInviteCode?: string;
  parentInviteEmail?: string;
  teacherInstitution?: string;
  teacherBranch?: string;
  teacherClassName?: string;
  referralCode?: string;
  /** KVKK ve kullanım koşulları kutusunun işaretlendiği an (ISO). Sunucu consent_records'a yazar. */
  consentAcceptedAt?: string;
  /** Her metnin okuma kanıtı (sürüm, açılış ve onay anı, sonuna kadar kaydırıldı). 7 Kasım 2026. */
  consentEvidence?: ConsentEvidence;
  /** Yaş beyanı ve 18 altındaysa velinin izni. 7 Kasım 2026. */
  ageDeclaration?: AgeDeclaration;
  /** Duyuru ve kampanya e-postası izni (isteğe bağlı, işaretli gelmez). 7 Kasım 2026. */
  marketingEmail?: boolean;
  /** Faz 2 (madde 6): sunucu doğrular (`z.literal(true)`); yalnız işaretlendiyse `true` gönderilir. */
  termsAccepted?: true;
  kvkkAccepted?: true;
  ageConfirmed?: true;
};

export const SIGNUP_STORAGE_KEY = "cortex-signup-payload";
/** Kayıt bitince dönülecek yol (ör. /pay). safeNextPath ile okunur. */
export const SIGNUP_NEXT_KEY = "cortex-signup-next";

export const ROLE_OPTIONS: {
  id: SignupRole;
  title: string;
  body: string;
  emoji: string;
}[] = [
  {
    id: "student",
    title: "Öğrenciyim",
    body: "AI öğretmenle çalış, deneme çöz, eksiklerini gör.",
    emoji: "🎓",
  },
];

export const GRADE_OPTIONS = [
  "5. sınıf",
  "6. sınıf",
  "7. sınıf",
  "8. sınıf",
  "9. sınıf",
  "10. sınıf",
  "11. sınıf",
  "12. sınıf",
  "Mezun",
  // 7 Kasım 2026: üniversite öğrencisi (vize-final) ayrı düzey; müfredatı ders adıyla serbest (`curriculumFor`).
  "Üniversite",
];

export const SUBJECT_OPTIONS = [
  { label: "Matematik", emoji: "📐" },
  { label: "Fizik", emoji: "⚡" },
  { label: "Kimya", emoji: "⚗️" },
  { label: "Biyoloji", emoji: "🧬" },
  { label: "Türkçe", emoji: "📚" },
  { label: "İngilizce", emoji: "🇬🇧" },
  { label: "Tarih", emoji: "📜" },
  { label: "Coğrafya", emoji: "🌍" },
];

export const GENERAL_LEARNING_GOAL = "Diğer / konu pekiştirme";

/** Eski kayıtlarda bazı mezuniyet sınavları aynı hedefe sahip. Sınavsız yolda sınıf da boş kalır. */
export function isGeneralLearning(gradeLevel?: string | null, goalText?: string | null) {
  return !gradeLevel?.trim() && goalText?.trim() === GENERAL_LEARNING_GOAL;
}

export const WEB_GOAL_OPTIONS = [
  // Sıra ve dil (2 Kasım 2026): okul yolundaki sırayla, kısaltmayı açıklayan sade cümlelerle. Etiketler kayıtlı
  // hedef metni olduğu için aynı kaldı.
  { label: "Okul sınavları", body: "Okuldaki yazılılara hazırlanıyorum" },
  { label: "LGS hazırlık", body: "8. sınıfta liseye geçiş sınavı" },
  { label: "YKS hazırlık", body: "Üniversite sınavı (TYT ve AYT)" },
  { label: "KPSS hazırlık", body: "Devlet memurluğu sınavı" },
  { label: "ALES hazırlık", body: "Yüksek lisans başvurusu için sınav" },
  { label: "TUS hazırlık", body: "Tıp mezunları için uzmanlık sınavı" },
  // 7 Kasım 2026: üniversite vize-final ayrı hedef (ana sayfanın "Üniversite" sekmesi buraya gelir).
  { label: "Üniversite vize ve final", body: "Hocanın notlarından ve slaytlarından sınava hazırlanıyorum" },
  { label: GENERAL_LEARNING_GOAL, body: "Belirli bir sınavım yok, eksiklerimi kapatacağım" },
];

/** Yeni mobil kayıtta puan türünü var olan hedef metninde tut. Eski "YKS hazırlık" tek başına alan bildirmez. */
export const TYT_GOAL = { id: "tyt", title: "TYT", learningGoal: "YKS · TYT" } as const;
export const AYT_GOALS = [
  { id: "say", title: "AYT Sayısal", learningGoal: "YKS · AYT Sayısal" },
  { id: "ea", title: "AYT Eşit Ağırlık", learningGoal: "YKS · AYT Eşit Ağırlık" },
  { id: "soz", title: "AYT Sözel", learningGoal: "YKS · AYT Sözel" },
] as const;

export function aytGoalFor(goal: string | null | undefined) {
  return AYT_GOALS.find(item => item.learningGoal === goal?.trim());
}

/** Uygulamaya özgü hedefleri kayıt ve geri yükleme sırasında ayrı sakla. */
export const GOAL_OPTIONS = [
  ...WEB_GOAL_OPTIONS,
  { label: "DUS hazırlık", body: "Diş hekimliğinde uzmanlık sınavı" },
  { label: "DGS hazırlık", body: "Dikey geçiş sınavı" },
  { label: "YDS hazırlık", body: "Yabancı dil sınavı" },
  ...[TYT_GOAL, ...AYT_GOALS].map(item => ({ label: item.learningGoal, body: item.title })),
];

export const AVATAR_OPTIONS = [
  "🦊",
  "🐼",
  "🦉",
  "🐙",
  "🦁",
  "🐧",
  "🚀",
  "⭐",
  "🌙",
  "🔥",
  "🎯",
  "🧠",
];

/** Sunucu yokken yedek liste; tercihen `/api/schools/search` kullanılır. */
export const SCHOOL_SUGGESTIONS = [
  "Atatürk Anadolu Lisesi",
  "Cumhuriyet Anadolu Lisesi",
  "Fen Lisesi",
  "Gazi Anadolu Lisesi",
  "İstiklal Ortaokulu",
  "Mehmet Akif Ersoy Lisesi",
  "Mimar Sinan Anadolu Lisesi",
  "Şehit Öğretmen Ortaokulu",
  "TED Koleji",
  "Ted Rönesans Koleji",
  "Vefa Lisesi",
  "Yunus Emre Ortaokulu",
];

export function searchSchools(query: string): string[] {
  const q = query.trim().toLocaleLowerCase("tr");
  if (!q) return SCHOOL_SUGGESTIONS.slice(0, 6);
  return SCHOOL_SUGGESTIONS.filter((s) =>
    s.toLocaleLowerCase("tr").includes(q),
  ).slice(0, 6);
}

export function homePathForRole(role: string | null | undefined): string {
  if (role === "admin") return "/admin";
  // `/dashboard` yalnız `/ogretmen`'e yönlenen eski rota: doğrudan eve gidilir.
  return "/ogretmen";
}

/**
 * 31 Ekim 2026 (ürün sahibinin kararı, Paket J1 #2): 6 adım → 3. Sınıf ve hedef sınav tek ekranda; odak ders
 * (ders hazırlık kurulurken seçiliyor) ve avatar (varsayılan atanır, profilden değişir) adımları kalktı.
 */
export const STUDENT_SIGNUP_STEPS = ["level", "tutor-style", "account"] as const;

export function stepIdsForRole(_role: SignupRole = "student"): string[] {
  void _role;
  return [...STUDENT_SIGNUP_STEPS];
}

export const PARENT_RELATION_OPTIONS: {
  id: ParentRelation;
  title: string;
  body: string;
}[] = [
  { id: "anne", title: "Anne", body: "Çocuğumun annesiyim" },
  { id: "baba", title: "Baba", body: "Çocuğumun babasıyım" },
  { id: "vasi", title: "Vasi", body: "Yasal vasi veya velayet sahibiyim" },
  { id: "diger", title: "Diğer", body: "Aile üyesi veya bakmakla yükümlüyüm" },
];

export const PARENT_INTRO_POINTS = [
  "Onaylı çocuğunun deneme, quiz ve çalışma özeti — ücretsiz",
  "Sohbetler ve mesajlar yalnızca çocuğuna özel kalır",
  "Plus’ı sen satın alırsın; kota çocuğunun hesabına gider",
  "Veli AI: çocuğuna nasıl destek olacağını sor",
];

/** Boş bırakılabilir; doldurulursa 10–15 haneli numara beklenir. */
export function isOptionalPhoneValid(value: string | undefined): boolean {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return true;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

/** @deprecated Veli/öğretmen kaydı kaldırıldı; yalnızca öğrenci adımları kullanılır. */
export function stepIdsForRoleLegacy(role: SignupRole): string[] {
  if (role === "parent") {
    return [
      "role",
      "parent-intro",
      "parent-relation",
      "parent-phone",
      "parent-link",
      "account",
    ];
  }
  if (role === "teacher")
    return ["role", "teacher-school", "teacher-class", "account"];
  return stepIdsForRole("student");
}
