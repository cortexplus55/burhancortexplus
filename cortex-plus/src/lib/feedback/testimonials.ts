/*
  Öğrenci yorumları (11 Aralık 2026, L-4): saf kurallar ve metinler. Sunucu işleri `testimonials-server.ts`'te.

  Toplama isteğe bağlı ve asla ders/test sırasında değil: Başarı Karnesi ile Sınavlar'daki "Bir cümleyle anlat" kartı.
  Herkese açık gösterim için ayrı, işaretsiz gelen izin gerekir; izinli yorum da ancak yönetim onaylayınca ve en az üç
  onaylı yorum varken ana sayfada görünür. Metin düzenlenmez. 18 yaşından küçüğün adı saklanmaz ve gösterilmez.
*/

export const TESTIMONIAL_TABLE = "student_testimonials";

/** İzin metni (öğrenciye birebir gösterilir ve kayda yazılır). */
export const TESTIMONIAL_CONSENT_TEXT = "Yorumum Cortex Plus'ın sitesinde ve mağaza sayfasında gösterilebilir.";
/** Metnin sürümü: metin değişirse sürüm de değişir (bekçi). */
export const TESTIMONIAL_CONSENT_VERSION = "2026-12-11";
export const TESTIMONIAL_WITHDRAW_HINT = "İznini istediğin an Ayarlar → Gizlilik ve yasal → Yorum iznim'den geri çekebilirsin.";

export const TESTIMONIAL_PROMPT_TITLE = "Bir cümleyle anlat";
export const TESTIMONIAL_PROMPT_LEAD = "Cortex Plus sana ne kazandırdı? Tek cümle yeter.";
export const TESTIMONIAL_SECTION_TITLE = "Öğrenciler ne diyor";

/** Kart: en az bu kadar biten etkinlik ve hesabın bu kadar günden eski olması (bir kez). */
export const TESTIMONIAL_MIN_ACTIVITIES = 5;
export const TESTIMONIAL_MIN_ACCOUNT_DAYS = 7;
/** Ana sayfa bölümü ancak bu kadar onaylı ve izinli yorum varken (SQL işlevi de aynı kuralı uygular). */
export const TESTIMONIAL_SHOWCASE_MIN = 3;
export const TESTIMONIAL_SHOWCASE_LIMIT = 6;

export const TESTIMONIAL_LIMITS = { body: 280, name: 40 } as const;

export type TestimonialStatus = "pending" | "approved" | "hidden" | "dismissed";

/** Sınav kısa adları (yalnız bunlar yorumun yanında yazılır; "Okul", "Serbest" gibi genel türler yazılmaz). */
const EXAM_LABELS = ["TYT", "AYT", "YKS", "LGS", "KPSS", "ALES", "DGS", "YDS", "TUS", "DUS"] as const;

export function cleanTestimonialText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max).trim();
}

/** Yorum gövdesi: 10 harften kısa olamaz (boş "iyi" gibi gönderimler sayılmaz), 280'de kesilir. */
export function testimonialBodyProblem(body: string): string | null {
  if (body.length < 10) return "Biraz daha yaz: en az bir cümle.";
  return null;
}

export function examLabelFor(examType: unknown): string | null {
  if (typeof examType !== "string") return null;
  const value = examType.trim().toLocaleUpperCase("tr-TR");
  return (EXAM_LABELS as readonly string[]).find((label) => value === label || value.startsWith(`${label} `)) ?? null;
}

/** Sınıf etiketi: "11. sınıf öğrencisi", "Mezun öğrenci", "Üniversite öğrencisi"; bilinmiyorsa genel. */
export function gradePhrase(gradeLabel: string | null | undefined): string {
  const value = (gradeLabel ?? "").trim();
  const grade = /^(\d{1,2})\.?\s*sınıf/i.exec(value);
  if (grade) return `${grade[1]}. sınıf öğrencisi`;
  if (/mezun/i.test(value)) return "Mezun öğrenci";
  if (/üniversite|universite|lisans/i.test(value)) return "Üniversite öğrencisi";
  return "Cortex Plus öğrencisi";
}

export type PublicTestimonialRow = {
  body: string | null;
  display_name: string | null;
  grade_label: string | null;
  exam_label: string | null;
  minor: boolean | null;
};

export type PublicTestimonial = { body: string; attribution: string };

/**
 * Yorumun altındaki satır. Yetişkin ve adını yazmışsa "Ad · Sınav"; 18 yaşından küçükse YALNIZ sınıf ("11. sınıf
 * öğrencisi"), ad ve sınav yazılmaz; adı olmayan yetişkinde sınıf + sınav.
 */
export function testimonialAttribution(row: PublicTestimonialRow): string {
  const minor = row.minor !== false;
  if (minor) return gradePhrase(row.grade_label);
  const exam = examLabelFor(row.exam_label);
  const name = cleanTestimonialText(row.display_name, TESTIMONIAL_LIMITS.name);
  const who = name || gradePhrase(row.grade_label);
  return exam ? `${who} · ${exam}` : who;
}

/** Herkese açık liste: ancak en az üç gövdeli yorum varken; yoksa boş (bölüm hiç çizilmez). */
export function publicTestimonials(rows: PublicTestimonialRow[] | null | undefined): PublicTestimonial[] {
  const usable = (rows ?? [])
    .map((row) => ({ row, body: cleanTestimonialText(row.body, TESTIMONIAL_LIMITS.body) }))
    .filter((item) => item.body.length > 0)
    .slice(0, TESTIMONIAL_SHOWCASE_LIMIT)
    .map(({ row, body }) => ({ body, attribution: testimonialAttribution(row) }));
  return usable.length >= TESTIMONIAL_SHOWCASE_MIN ? usable : [];
}

/** Kartın görünme kuralı (saf). Haftalık anket bu hafta çıktıysa kart beklemez, sonraki haftaya kalır. */
export function testimonialPromptDue(input: {
  hasPromptRow: boolean;
  accountAgeDays: number | null;
  completedActivities: number | null;
  surveyRowThisWeek: boolean;
}): boolean {
  if (input.hasPromptRow || input.surveyRowThisWeek) return false;
  if (input.accountAgeDays == null || input.accountAgeDays < TESTIMONIAL_MIN_ACCOUNT_DAYS) return false;
  if (input.completedActivities == null || input.completedActivities < TESTIMONIAL_MIN_ACTIVITIES) return false;
  return true;
}

export const TESTIMONIAL_STATUS_LABEL: Record<TestimonialStatus, string> = {
  pending: "Onay bekliyor",
  approved: "Onaylandı",
  hidden: "Gizlendi",
  dismissed: "Kart kapatıldı",
};

export const TESTIMONIAL_SOURCE_LABEL: Record<string, string> = {
  bir_cumle: "Bir cümleyle anlat",
  basari_karnesi: "Başarı Karnesi",
};
