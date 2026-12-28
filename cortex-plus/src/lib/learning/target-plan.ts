/**
 * Hedef ustalık yüzdesi → plan sıkılığı.
 *
 * Sihirbaz "Plan bu hedefe göre sıkılaşır" diyor; takvim (`buildExamScheduleV2`)
 * bu üç kipi okur. Varsayılan 75 = mevcut dengeli akış — hedef verilmeyen eski
 * hazırlıklar ve testler değişmez.
 */

export type TargetPlanMode = "peak" | "solid" | "pass";

/** Sihirbaz kaydırıcısının varsayılanı; `buildExamScheduleV2` de bunu solid sayar. */
export const DEFAULT_SCHEDULE_TARGET = 75;

export function clampTargetScore(raw: number | null | undefined): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return DEFAULT_SCHEDULE_TARGET;
  return Math.max(50, Math.min(100, Math.round(raw)));
}

export function targetPlanMode(score: number | null | undefined): TargetPlanMode {
  const target = clampTargetScore(score);
  if (target >= 85) return "peak";
  if (target < 70) return "pass";
  return "solid";
}

export function masteryBarForTarget(score: number | null | undefined): number {
  const mode = targetPlanMode(score);
  const target = clampTargetScore(score);
  if (mode === "peak") return Math.max(85, target);
  if (mode === "pass") return Math.min(65, target);
  return 75;
}

/** Konu süresi: zirvede biraz daha uzun, barajda daha kompakt. Solid 1. */
export function targetTempoFactor(score: number | null | undefined): number {
  const mode = targetPlanMode(score);
  if (mode === "peak") return 1.15;
  if (mode === "pass") return 0.85;
  return 1;
}

/**
 * Ağır konunun `extraPracticeForTopic` çıktısına eklenen / kısılan pay.
 * Solid: 0 (mevcut kural). Peak: her konuya en az bir ek test. Pass: ek test yok.
 */
export function extraPracticeForTarget(
  extrasFromWeight: number,
  score: number | null | undefined,
): number {
  const mode = targetPlanMode(score);
  if (mode === "peak") return Math.max(extrasFromWeight, 1) + 1;
  if (mode === "pass") return 0;
  return extrasFromWeight;
}

export function reviewPassesForTarget(
  score: number | null | undefined,
  topic: { measuredLevel?: string | null; selfHard?: boolean; examHeavy?: boolean },
): number {
  const mode = targetPlanMode(score);
  if (mode === "peak") return topic.examHeavy || topic.selfHard ? 2 : 1;
  if (mode === "pass") {
    return topic.selfHard || topic.measuredLevel === "weak" ? 1 : 0;
  }
  return 1;
}

export function targetPlanHint(score: number): {
  mode: TargetPlanMode;
  label: string;
  badge: string;
} {
  const mode = targetPlanMode(score);
  if (mode === "peak") {
    return {
      mode,
      label: "Derece / Zirve",
      badge: `🎯 %${score} Hedef: her konuda daha çok soru ve ek tekrar; konuyu iyice oturtmadan geçmezsin`,
    };
  }
  if (mode === "pass") {
    return {
      mode,
      label: "Hızlı Baraj",
      badge: `🎯 %${score} Hedef: sınavda en çok çıkan konular ve temel sorular; kısa ve yormayan plan`,
    };
  }
  return {
    mode,
    label: "Sağlam Geçiş",
    badge: `🎯 %${score} Hedef: her konuda anlatım, soru ve tekrar dengeli`,
  };
}

/**
 * K039 · Üniversitelerin yayımladığı 2026 taban başarı sıralarından seçki.
 * Puan, tavan sıra ve kontenjan ayrı alanlardır. Yıl ve burs türü değişince
 * eski kayıt korunur ve yeni kimlik eklenir. Hedef sıra, ustalık yüzdesi değildir.
 */
const bursa = "https://uludag.edu.tr/dosyalar/oidb/2026%20YKS%20Taban-Tavan%20Puanlar%C4%B1%20%28Lisans%29.pdf";
const bilkent = "https://w3.bilkent.edu.tr/web/adaybilgi/2026_puanlar.html";

function program(school: "buu" | "bilkent", key: string, name: string,
  area: "say" | "ea" | "soz", rank: number) {
  return {
    id: school + "-2026-" + key,
    year: 2026, area, rank,
    label: school === "buu" ? "Bursa Uludağ Üniversitesi · " + name : "Bilkent Üniversitesi · " + name + " (Tam burslu)",
    url: school === "buu" ? bursa : bilkent,
  };
}

export const YKS_PROGRAMS = [
  program("buu", "tip", "Tıp", "say", 8920),
  program("buu", "dis", "Diş Hekimliği", "say", 26562),
  program("buu", "bilgisayar", "Bilgisayar Mühendisliği", "say", 71304),
  program("buu", "hemsirelik", "Hemşirelik", "say", 86830),
  program("buu", "hukuk", "Hukuk", "ea", 9557),
  program("buu", "psikoloji", "Psikoloji", "ea", 40968),
  program("buu", "okul-oncesi", "Okul Öncesi Öğretmenliği", "soz", 9402),
  program("buu", "tarih", "Tarih", "soz", 45880),
  program("bilkent", "bilgisayar-tam", "Bilgisayar Mühendisliği", "say", 2646),
  program("bilkent", "elektrik-tam", "Elektrik ve Elektronik Mühendisliği", "say", 288),
  program("bilkent", "matematik-tam", "Matematik", "say", 22913),
  program("bilkent", "hukuk-tam", "Hukuk", "ea", 318),
  program("bilkent", "psikoloji-tam", "Psikoloji", "ea", 996),
] as const;

/** İstemciden okul adı, taban sıra, yıl veya kaynak URL'si kabul edilmez. */
export function readProgramGoal(prefs: unknown) {
  if (!prefs || typeof prefs !== "object" || !("examTrack" in prefs) || prefs.examTrack !== "yks" ||
      !("programGoal" in prefs) || !("officialPlan" in prefs)) return null;
  const goal = prefs.programGoal, plan = prefs.officialPlan;
  if (!goal || typeof goal !== "object" || !("programId" in goal) || !("targetRank" in goal) ||
      !plan || typeof plan !== "object" || !("exam" in plan) || plan.exam !== "yks" ||
      !("singleSubject" in plan) || plan.singleSubject !== false || !("alan" in plan)) return null;
  const { targetRank } = goal;
  if (typeof targetRank !== "number" || !Number.isInteger(targetRank) || targetRank < 1 || targetRank > 9_999_999) return null;
  const entry = YKS_PROGRAMS.find(item => item.id === goal.programId && item.area === plan.alan);
  return entry ? { ...entry, targetRank } : null;
}
