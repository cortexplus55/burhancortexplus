import { actionCreditCost, CREDIT_COSTS } from "@/lib/credits/config";
import type { CockpitPrep } from "@/lib/learning/home-cockpit-model";
import { STUDIOS, type Studio } from "@/lib/parity/studios";
import { flowHref, flowJobForStudio } from "@/lib/mobile/material-flow";

/**
 * Mobil ana ekran ve "+" eylem sayfası (10 Aralık 2026, PR-4): saf veri ve kurallar. Ekran bileşenleri yalnız çizer.
 * Kredi bedelleri tek kaynaktan (`actionCreditCost`, `CREDIT_COSTS`); uydurma sayı, paket kilidi ve satış dili yok.
 */

/** Hazırlık kartının sıradaki adımı (`nextPrepStep` ile aynı biçim). */
export type HomeStep = { kind: string; kindLabel: string; heading: string; minutes: number | null; href: string };

/** Ana ekrandaki hazırlık kartı ("Kaldığın yerden devam" kartının büyümüş hâli). */
export type HomePrep = {
  prepId: string;
  /** Hazırlık sayfası; sıradaki adım yoksa "Devam et" oraya gider. */
  href?: string;
  title: string;
  subject: string | null;
  /** Yolun tamamlaması (İlerleme'deki "Tamamlama" ile aynı hesap). */
  progressPct: number;
  daysLeft: number | null;
  /** Sıradaki en çok iki adım (sırayla). */
  steps: HomeStep[];
  /** Hedefe göre durum yalnız tahmin kapısı izin veriyorsa; yoksa null ve rozet çizilmez. */
  status: { label: string; tone: "good" | "warn" } | null;
};

/** Kalan gün rozeti: bugün, yarın, N gün; tarih yoksa rozet yok. */
export function prepDayBadge(daysLeft: number | null): string | null {
  if (daysLeft === null || daysLeft < 0) return null;
  if (daysLeft === 0) return "Bugün";
  if (daysLeft === 1) return "Yarın";
  return `${daysLeft} gün kaldı`;
}

/** Kartın dosya sekmesi: "%X · DERS". */
export function prepTabLabel(prep: HomePrep): string {
  const subject = (prep.subject ?? "").trim();
  return subject ? `%${prep.progressPct} · ${subject}` : `%${prep.progressPct}`;
}

/** Kredi bedeli etiketi. */
export function creditLabel(credits: number | null, perQuestion = false): string {
  if (credits === null) return "";
  if (credits === 0) return "0 Kredi";
  return perQuestion ? `Soru başına ${credits} Kredi` : `${credits} Kredi`;
}

/** Bir stüdyonun bedeli (`config.ts` tek kaynak). */
export function studioCost(studio: Studio): string {
  if (studio.id === "soru-coz") return creditLabel(CREDIT_COSTS.question_solve, true);
  if (studio.id === "radyo") return creditLabel(CREDIT_COSTS.exam_radio);
  if (studio.id === "anlat") return creditLabel(CREDIT_COSTS.oral_exam);
  return creditLabel(studio.action ? actionCreditCost(studio.action) : null);
}

/** Video hazırlığın bir konusundan üretilir: son çalışılan hazırlığın video sayfası, yoksa hazırlıklar. */
export function studioHref(studio: Studio, lastPrepId: string | null): string {
  if (studio.id === "video" && lastPrepId) return `/deneme-sinavlari/${lastPrepId}/video`;
  return studio.href;
}

export type PlusItem = { id: string; title: string; blurb: string; href: string; cost: string; icon: Studio["icon"] | null; accent: string | null };
export type PlusGroup = { id: string; title: string; items: PlusItem[]; featured?: boolean };

/** "Öğretmenine gönder": öğretmen ekranını ilgili niyetle açar (`?gonder=`). */
export const TEACHER_SEND_ACTIONS = [
  { id: "kamera", title: "Kamera", blurb: "Sorunun ya da defterinin fotoğrafını çek" },
  { id: "foto", title: "Fotoğraflar", blurb: "Galeriden fotoğraf seç" },
  { id: "dosya", title: "Dosyalar", blurb: "PDF, slayt ya da Word belgesi" },
  { id: "yaz", title: "Soru yaz", blurb: "Sorunu yaz, öğretmenin anlatsın" },
] as const;

export type TeacherSendId = (typeof TEACHER_SEND_ACTIONS)[number]["id"];

export function teacherSendHref(id: TeacherSendId): string {
  return `/ogretmen?gonder=${id}`;
}

/** "+" sayfasının tek satırlık açıklamaları (telefonda kesilmesin; stüdyo kartının uzun cümlesinin kısası). */
export const PLUS_SHORT_BLURBS: Record<string, string> = {
  flashcard: "Kart üret, aralıklı tekrarla ezberle",
  podcast: "Notunu dinleyerek tekrar et",
  radyo: "Hazır podcast'lerini art arda dinle",
  video: "Konunu bir dakikada çizimle tekrar et",
  anlat: "Konuyu sen anlat, eksiğini gör",
  quiz: "Konudan ya da belgenden test",
  "dogru-yanlis": "Hızlı kontrol, doğrusu yanında",
  sozlu: "Cevapla, ölçüt ölçüt puanlansın",
  yazili: "Sınav düzeninde dene, incele",
};

const LESSON_AND_REVIEW = ["flashcard", "podcast", "radyo", "video", "anlat"] as const;
const SELF_TEST = ["quiz", "dogru-yanlis", "sozlu", "yazili"] as const;

/**
 * Uygulamada (10 Aralık 2026, PR-6) podcast, kartlar, konu testi, doğru/yanlış ve video önce "Ne hakkında olsun?"
 * akışını açar; web bugünkü stüdyo sayfasına gider.
 */
function launchHref(studio: Studio, lastPrepId: string | null, flow: boolean): string {
  const job = flow ? flowJobForStudio(studio.id) : null;
  return job ? flowHref(job) : studioHref(studio, lastPrepId);
}

function studioItems(ids: readonly string[], lastPrepId: string | null, flow: boolean): PlusItem[] {
  return ids.flatMap((id) => {
    const studio = STUDIOS.find((item) => item.id === id);
    if (!studio) return [];
    return [
      {
        id: studio.id,
        title: studio.title,
        blurb: PLUS_SHORT_BLURBS[studio.id] ?? studio.blurb,
        href: launchHref(studio, lastPrepId, flow),
        cost: studioCost(studio),
        icon: studio.icon,
        accent: studio.accent,
      },
    ];
  });
}

/**
 * "+" eylem sayfasının grupları (sırayla): Öğretmenine gönder · Çalışma planı (tek öne çıkan satır) · Ders ve tekrar ·
 * Kendini dene. Sonda "Tüm araçlar" (`/araclar`). Oyun, simülasyon ve "öğrenme uygulamaları" grubu yok.
 */
export function plusGroups(lastPrepId: string | null, options: { flow?: boolean } = {}): PlusGroup[] {
  const flow = options.flow === true;
  return [
    {
      id: "gonder",
      title: "Öğretmenine gönder",
      items: TEACHER_SEND_ACTIONS.map((action) => ({
        id: action.id,
        title: action.title,
        blurb: action.blurb,
        href: teacherSendHref(action.id),
        cost: "",
        icon: null,
        accent: null,
      })),
    },
    {
      id: "plan",
      title: "Çalışma planı",
      featured: true,
      items: [
        {
          id: "hazirlik",
          title: "Sınav hazırlığı kur",
          blurb: "Notundan ya da hazır müfredattan yol",
          href: "/deneme-sinavlari/olustur",
          cost: "",
          icon: "mufredat",
          accent: null,
        },
      ],
    },
    { id: "ders", title: "Ders ve tekrar", items: studioItems(LESSON_AND_REVIEW, lastPrepId, flow) },
    { id: "dene", title: "Kendini dene", items: studioItems(SELF_TEST, lastPrepId, flow) },
  ];
}

export const PLUS_ALL_TOOLS = { title: "Tüm araçlar", href: "/araclar" } as const;
export const PLUS_LABEL = "Yeni";
export const PLUS_CLOSE_LABEL = "Kapat";

/** Ana ekranın hızlı eylem çipleri (yatay kaydırma). Kart değil, çip. */
export const HOME_CHIPS = [
  { id: "soru-coz", title: "Soru çöz" },
  { id: "quiz", title: "Konu testi" },
  { id: "flashcard", title: "Kartlar" },
  { id: "dogru-yanlis", title: "Doğru/Yanlış" },
  { id: "podcast", title: "Podcast" },
  { id: "yazili", title: "Yazılı deneme" },
  { id: "sozlu", title: "Sözlü sınav" },
] as const;

export function homeChipHref(id: string, lastPrepId: string | null, options: { flow?: boolean } = {}): string {
  const studio = STUDIOS.find((item) => item.id === id);
  return studio ? launchHref(studio, lastPrepId, options.flow === true) : "/araclar";
}

/** Ana ekrandaki "Öğretmenine sor" çubuğu: son konuşmanın konusu varsa onu anar. */
export function askBarText(resumeTopic: string | null): string {
  const topic = resumeTopic?.trim();
  return topic ? `«${topic}» konusunda kaldığın yerden sor` : "Öğretmenine sor";
}

/**
 * Ana ekranın hazırlıkları (`loadHomeCockpit` satırlarından; yeni sorgu yok): son çalışılan önce, sonra
 * sınavı geçmemişler ana ekranın sırasıyla, en sonda sınavı geçmişler. Durum rozeti tahmin kapısı olmadan yazılmaz.
 */
export function homePrepsFromCockpit(cockpit: readonly CockpitPrep[], lastStudiedId: string | null): HomePrep[] {
  const rows = cockpit.map((prep) => ({
    prepId: prep.id,
    href: prep.href,
    title: prep.title,
    subject: prep.subject,
    progressPct: Math.max(0, Math.min(100, Math.round(prep.progress.pct))),
    daysLeft: prep.daysLeft,
    steps: (prep.upcoming ?? []).slice(0, 2).map((step) => ({ ...step, minutes: step.minutes ?? null })),
    status: null,
  }));
  const rank = (prep: HomePrep) => (prep.prepId === lastStudiedId ? 0 : prep.daysLeft !== null && prep.daysLeft < 0 ? 2 : 1);
  return rows
    .map((prep, index) => ({ prep, index }))
    .sort((a, b) => rank(a.prep) - rank(b.prep) || a.index - b.index)
    .map(({ prep }) => prep);
}
