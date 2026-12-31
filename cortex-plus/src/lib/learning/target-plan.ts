import type { SetupExam } from "@/lib/curriculum/yks-alan";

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

const bursaTyt = "https://uludag.edu.tr/dosyalar/oidb/2026%20YKS%20Taban-Tavan%20Puanlar%C4%B1%20%28%C3%96nlisans%29.pdf";
const schools = {
  buu: { name: "Bursa Uludağ Üniversitesi", url: bursa },
  bilkent: { name: "Bilkent Üniversitesi", url: bilkent },
  hku: { name: "Hasan Kalyoncu Üniversitesi", url: "https://aday.hku.edu.tr/taban-siralamasi/" },
};

function program(school: keyof typeof schools, key: string, name: string,
  area: "say" | "ea" | "soz" | "tyt", rank: number) {
  const source = schools[school];
  return {
    id: school + "-2026-" + key,
    year: 2026, area, rank,
    label: source.name + " · " + name + (school === "buu" ? "" : " (Tam burslu)"),
    url: school === "buu" && area === "tyt" ? bursaTyt : source.url,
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
  program("buu", "tibbi-dokumantasyon-ve-sekreterlik", "Tıbbi Dokümantasyon ve Sekreterlik", "tyt", 308821),
  program("buu", "anestezi", "Anestezi", "tyt", 237491),
  program("buu", "tibbi-goruntuleme-teknikleri", "Tıbbi Görüntüleme Teknikleri", "tyt", 229275),
  program("buu", "tibbi-laboratuvar-teknikleri", "Tıbbi Laboratuvar Teknikleri", "tyt", 286983),
  program("buu", "ilk-ve-acil-yardim", "İlk ve Acil Yardım", "tyt", 223899),
  program("buu", "iktisat", "İktisat", "ea", 165004),
  program("buu", "iktisat-ing", "İktisat (İngilizce)", "ea", 94654),
  program("buu", "maliye", "Maliye", "ea", 182382),
  program("buu", "calisma-ekonomisi-ve-endustri-iliskileri", "Çalışma Ekonomisi ve Endüstri İlişkileri", "ea", 193108),
  program("buu", "isletme-ing", "İşletme (İngilizce)", "ea", 76439),
  program("buu", "siyaset-bilimi-ve-kamu-yonetimi", "Siyaset Bilimi ve Kamu Yönetimi", "ea", 168951),
  program("buu", "uluslararasi-iliskiler", "Uluslararası İlişkiler", "ea", 145335),
  program("buu", "uluslararasi-iliskiler-ing", "Uluslararası İlişkiler (İngilizce)", "ea", 104370),
  program("buu", "ekonometri", "Ekonometri", "ea", 220826),
  program("buu", "elektrik-elektronik", "Elektrik-Elektronik Mühendisliği", "say", 47986),
  program("buu", "makine", "Makine Mühendisliği", "say", 58072),
  program("buu", "tekstil", "Tekstil Mühendisliği", "say", 226372),
  program("buu", "endustri", "Endüstri Mühendisliği", "say", 55927),
  program("buu", "cevre", "Çevre Mühendisliği", "say", 216763),
  program("buu", "insaat", "İnşaat Mühendisliği", "say", 140383),
  program("buu", "otomotiv", "Otomotiv Mühendisliği", "say", 99548),
  program("buu", "veterinerlik", "Veterinerlik", "say", 67551),
  program("buu", "gida", "Gıda Mühendisliği", "say", 161041),
  program("buu", "bahce-bitkileri", "Bahçe Bitkileri", "say", 310536),
  program("buu", "bitki-koruma", "Bitki Koruma", "say", 205983),
  program("buu", "biyosistem", "Biyosistem Mühendisliği", "say", 272340),
  program("buu", "tarim-ekonomisi", "Tarım Ekonomisi", "ea", 300751),
  program("buu", "tarla-bitkileri", "Tarla Bitkileri", "say", 341552),
  program("buu", "toprak-bilimi-ve-bitki-besleme", "Toprak Bilimi ve Bitki Besleme", "say", 384797),
  program("buu", "zootekni", "Zootekni", "say", 392495),
  program("buu", "peyzaj-mimarligi", "Peyzaj Mimarlığı", "say", 275106),
  program("buu", "sinif", "Sınıf Öğretmenliği", "ea", 57499),
  program("buu", "fen-bilgisi", "Fen Bilgisi Öğretmenliği", "say", 275151),
  program("buu", "sosyal-bilgiler", "Sosyal Bilgiler Öğretmenliği", "soz", 46073),
  program("buu", "ilkogretim-matematik", "İlköğretim Matematik Öğretmenliği", "say", 183256),
  program("buu", "ozel-egitim", "Özel Eğitim Öğretmenliği", "soz", 3609),
  program("buu", "rehberlik-ve-psikolojik-danismanlik", "Rehberlik ve Psikolojik Danışmanlık", "ea", 77376),
  program("buu", "turkce", "Türkçe Öğretmenliği", "soz", 19011),
  program("buu", "bilgisayar-ve-ogretim-teknolojileri", "Bilgisayar ve Öğretim Teknolojileri Öğretmenliği", "say", 290672),
  program("buu", "ilahiyat", "İlahiyat", "soz", 44428),
  program("buu", "biyoloji", "Biyoloji", "say", 259007),
  program("buu", "molekuler-biyoloji-ve-genetik", "Moleküler Biyoloji ve Genetik", "say", 137715),
  program("buu", "fizik", "Fizik", "say", 279819),
  program("buu", "kimya", "Kimya", "say", 193961),
  program("buu", "matematik", "Matematik", "say", 186333),
  program("buu", "felsefe", "Felsefe", "ea", 396711),
  program("buu", "sosyoloji", "Sosyoloji", "ea", 262571),
  program("buu", "turk-dili-ve-edebiyati", "Türk Dili ve Edebiyatı", "soz", 56023),
  program("buu", "sanat-tarihi", "Sanat Tarihi", "soz", 100380),
  program("buu", "arkeoloji", "Arkeoloji", "ea", 433349),
  program("buu", "cografya", "Coğrafya", "soz", 70856),
  program("buu", "uluslararasi-ticaret-ve-isletmecilik", "Uluslararası Ticaret ve İşletmecilik", "ea", 251489),
  program("buu", "yonetim-bilisim-sistemleri", "Yönetim Bilişim Sistemleri", "ea", 70300),
  program("buu", "mimarlik", "Mimarlık", "say", 119074),
  program("buu", "fizyoterapi-ve-rehabilitasyon", "Fizyoterapi ve Rehabilitasyon", "say", 167283),
  program("buu", "beslenme-ve-diyetetik", "Beslenme ve Diyetetik", "say", 171767),
  program("bilkent", "endustri-tam", "Endüstri Mühendisliği", "say", 3686),
  program("bilkent", "makine-tam", "Makine Mühendisliği", "say", 2669),
  program("bilkent", "fizik-tam", "Fizik", "say", 7517),
  program("bilkent", "kimya-tam", "Kimya", "say", 42670),
  program("bilkent", "molekuler-biyoloji-ve-genetik-tam", "Moleküler Biyoloji ve Genetik", "say", 4402),
  program("bilkent", "isletme-tam", "İşletme", "ea", 529),
  program("bilkent", "iktisat-tam", "İktisat", "ea", 432),
  program("bilkent", "siyaset-bilimi-ve-kamu-yonetimi-tam", "Siyaset Bilimi ve Kamu Yönetimi", "ea", 1749),
  program("bilkent", "uluslararasi-iliskiler-tam", "Uluslararası İlişkiler", "ea", 1621),
  program("bilkent", "arkeoloji-tam", "Arkeoloji", "ea", 14071),
  program("bilkent", "felsefe-tam", "Felsefe", "ea", 51258),
  program("bilkent", "bilisim-sistemleri-ve-teknolojileri-tam", "Bilişim Sistemleri ve Teknolojileri", "say", 10836),
  program("bilkent", "turizm-ve-otel-isletmeciligi-tam", "Turizm ve Otel İşletmeciliği", "ea", 3133),
  program("bilkent", "sinif-tam", "Sınıf Öğretmenliği", "ea", 44997),
  program("bilkent", "grafik-tasarimi-tam", "Grafik Tasarımı", "ea", 4756),
  program("bilkent", "ic-mimarlik-ve-cevre-tasarimi-tam", "İç Mimarlık ve Çevre Tasarımı", "ea", 6058),
  program("bilkent", "iletisim-ve-tasarimi-tam", "İletişim ve Tasarımı", "soz", 449),
  program("bilkent", "kentsel-tasarim-ve-peyzaj-mimarligi-tam", "Kentsel Tasarım ve Peyzaj Mimarlığı", "say", 67554),
  program("bilkent", "mimarlik-tam", "Mimarlık", "say", 28108),
  program("hku", "bilgisayar-tam", "Bilgisayar Mühendisliği (%100 İngilizce)", "say", 92143),
  program("hku", "elektrik-elektronik-tam", "Elektrik-Elektronik Mühendisliği (%100 İngilizce)", "say", 107989),
  program("hku", "insaat-tam", "İnşaat Mühendisliği (%100 İngilizce)", "say", 222307),
  program("hku", "yazilim-tam", "Yazılım Mühendisliği (%100 İngilizce)", "say", 109543),
  program("hku", "endustri-tam", "Endüstri Mühendisliği", "say", 135174),
  program("hku", "makine-tam", "Makine Mühendisliği", "say", 168783),
  program("hku", "havacilik-ve-uzay-tam", "Havacılık ve Uzay Mühendisliği (%100 İngilizce)", "say", 70020),
  program("hku", "havacilik-yonetimi-tam", "Havacılık Yönetimi", "ea", 172418),
  program("hku", "beslenme-ve-diyetetik-tam", "Beslenme ve Diyetetik", "say", 224379),
  program("hku", "fizyoterapi-ve-rehabilitasyon-tam", "Fizyoterapi ve Rehabilitasyon", "say", 226542),
  program("hku", "hemsirelik-tam", "Hemşirelik", "say", 113316),
  program("hku", "bankacilik-ve-sigortacilik-tam", "Bankacılık ve Sigortacılık", "ea", 223527),
  program("hku", "iktisat-tam", "İktisat", "ea", 220375),
  program("hku", "isletme-tam", "İşletme", "ea", 155848),
  program("hku", "psikoloji-tam", "Psikoloji", "ea", 88773),
  program("hku", "siyaset-bilimi-ve-uluslararasi-iliskiler-tam", "Siyaset Bilimi ve Uluslararası İlişkiler (%100 İngilizce)", "ea", 183929),
  program("hku", "uluslararasi-ticaret-ve-lojistik-tam", "Uluslararası Ticaret ve Lojistik (%30 İngilizce)", "ea", 187666),
  program("hku", "hukuk-tam", "Hukuk", "ea", 22220),
  program("hku", "okul-oncesi-tam", "Okul Öncesi Öğretmenliği", "soz", 9854),
  program("hku", "ozel-egitim-tam", "Özel Eğitim Öğretmenliği", "soz", 4841),
  program("hku", "rehberlik-ve-psikolojik-danismanlik-tam", "Rehberlik ve Psikolojik Danışmanlık", "ea", 98917),
  program("hku", "sinif-tam", "Sınıf Öğretmenliği", "ea", 65276),
  program("hku", "dijital-oyun-tasarimi-tam", "Dijital Oyun Tasarımı", "say", 284563),
  program("hku", "gorsel-iletisim-tasarimi-tam", "Görsel İletişim Tasarımı", "soz", 58277),
  program("hku", "radyo-televizyon-ve-sinema-tam", "Radyo, Televizyon ve Sinema", "soz", 64705),
  program("hku", "ic-mimarlik-ve-cevre-tasarimi-tam", "İç Mimarlık ve Çevre Tasarımı", "ea", 153812),
  program("hku", "mimarlik-tam", "Mimarlık", "say", 113457),
  program("hku", "endustriyel-tasarim-tam", "Endüstriyel Tasarım", "say", 318229),
  program("hku", "gastronomi-ve-mutfak-sanatlari-tam", "Gastronomi ve Mutfak Sanatları", "soz", 42895),
  program("hku", "turizm-isletmeciligi-tam", "Turizm İşletmeciliği", "ea", 351275),
  program("hku", "anestezi-tyt-tam", "Anestezi", "tyt", 301067),
  program("hku", "bankacilik-ve-sigortacilik-tyt-tam", "Bankacılık ve Sigortacılık", "tyt", 538307),
  program("hku", "diyaliz-tyt-tam", "Diyaliz", "tyt", 458581),
  program("hku", "ilk-ve-acil-yardim-tyt-tam", "İlk ve Acil Yardım", "tyt", 304613),
  program("hku", "iha-tyt-tam", "İnsansız Hava Aracı Teknolojisi ve Operatörlüğü", "tyt", 381776),
  program("hku", "mahkeme-buro-hizmetleri-tyt-tam", "Mahkeme Büro Hizmetleri", "tyt", 432696),
  program("hku", "sivil-havacilik-kabin-hizmetleri-tyt-tam", "Sivil Havacılık Kabin Hizmetleri", "tyt", 375060),
  program("hku", "siber-guvenlik-tyt-tam", "Siber Güvenlik", "tyt", 383289),
  program("hku", "yapay-zeka-operatorlugu-tyt-tam", "Yapay Zeka Operatörlüğü", "tyt", 406088),
  program("hku", "sivil-hava-ulastirma-isletmeciligi-tyt-tam", "Sivil Hava Ulaştırma İşletmeciliği", "tyt", 425983),
] as const;

/** İstemciden okul adı, taban sıra, yıl veya kaynak URL'si kabul edilmez. */
export function readProgramGoal(prefs: unknown) {
  if (!prefs || typeof prefs !== "object" || !("examTrack" in prefs) || "examGoal" in prefs ||
      !("programGoal" in prefs) || !("officialPlan" in prefs)) return null;
  const goal = prefs.programGoal, plan = prefs.officialPlan;
  if (!goal || typeof goal !== "object" || !("programId" in goal) || !("targetRank" in goal) ||
      !plan || typeof plan !== "object" || !("exam" in plan) || plan.exam !== "yks" ||
      !("singleSubject" in plan) || plan.singleSubject !== false || !("alan" in plan)) return null;
  if (prefs.examTrack !== (plan.alan === "tyt" ? "tyt" : "yks")) return null;
  const { targetRank } = goal;
  if (typeof targetRank !== "number" || !Number.isInteger(targetRank) || targetRank < 1 || targetRank > 9_999_999) return null;
  const entry = YKS_PROGRAMS.find(item => item.id === goal.programId && item.area === plan.alan);
  return entry ? { ...entry, targetRank } : null;
}

/** K039 · Kişisel hedef. Puan ve sıra, ustalık yüzdesine çevrilmez.
 * Puan ölçekleri kayıt defterindeki 2026 MEB LGS §11.3 ve ÖSYM
 * ALES s.26, KPSS Lisans s.25, YDS s.21 kılavuzlarına dayanır.
 * Sıra sınırı bir giriş kuralıdır, aday sayısı tahmini değildir. */
const rankGoal = { kind: "sıralama", min: 1, max: 9_999_999 } as const;
const scoreGoal = { kind: "puan", min: 1, max: 100 } as const;
export const EXAM_GOALS = {
  lgs: { kind: "puan", min: 100, max: 500 },
  ales: scoreGoal, kpss: scoreGoal, yds: scoreGoal,
  dgs: rankGoal, tus: rankGoal, dus: rankGoal,
} as const satisfies Record<Exclude<SetupExam, "yks">, { kind: string; min: number; max: number }>;

type ExamGoalKind = (typeof EXAM_GOALS)[keyof typeof EXAM_GOALS];

export function examGoalValue(spec: ExamGoalKind, text: string): number | null {
  const valid = spec.kind === "puan" ? /^[1-9]\d{0,2}([,.]\d{1,2})?$/u : /^[1-9]\d{0,6}$/u;
  if (!valid.test(text)) return null;
  const value = Number(text.replace(",", "."));
  return value >= spec.min && value <= spec.max ? value : null;
}

export function readExamGoal(prefs: unknown) {
  if (!prefs || typeof prefs !== "object" || !("examGoal" in prefs) || "programGoal" in prefs ||
      !("officialPlan" in prefs) || !("examTrack" in prefs)) return null;
  const { examGoal: goal, officialPlan: plan } = prefs;
  if (!goal || typeof goal !== "object" || !("exam" in goal) || !("value" in goal) ||
      typeof goal.exam !== "string" || !Object.hasOwn(EXAM_GOALS, goal.exam) || typeof goal.value !== "number" ||
      !plan || typeof plan !== "object" || !("exam" in plan) || plan.exam !== goal.exam || prefs.examTrack !== goal.exam ||
      !("alan" in plan) || plan.alan !== null || !("singleSubject" in plan) || plan.singleSubject !== false) return null;
  const exam = goal.exam as keyof typeof EXAM_GOALS;
  const spec = EXAM_GOALS[exam];
  const value = examGoalValue(spec, String(goal.value));
  return value === null ? null : { exam, value, kind: spec.kind };
}
