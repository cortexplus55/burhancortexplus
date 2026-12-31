import { actionCreditCost, CREDIT_COSTS } from "@/lib/credits/config";
import { BOARD_COPY, boardCredits, boardHref } from "@/lib/board/copy";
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
  dayProgress?: import("./study-day").DayProgress;
  /** Hedefe göre durum yalnız tahmin kapısı izin veriyorsa; yoksa null ve rozet çizilmez. */
  status: { label: string; tone: "good" | "warn" } | null;
  /** "YYYY-MM-DD"; tarihsizde null (T-1 sınav şeridi). */
  examDate?: string | null;
  /** Kayıtlı Genel Hazırlık (0–100); ölçüm yoksa 0 (T-1 halkası). */
  readinessPct?: number;
  /** Hedef puan (1–100); yoksa null ve satır "Yok" der (P4). */
  targetScore?: number | null;
  /** Biten ders sayısı (P4). */
  lessonsDone?: number;
};

/** Kalan gün rozeti: bugün, yarın, N gün; tarih yoksa rozet yok. */
export function prepDayBadge(daysLeft: number | null): string | null {
  if (daysLeft === null || daysLeft < 0) return null;
  if (daysLeft === 0) return "Bugün";
  if (daysLeft === 1) return "Yarın";
  return `${daysLeft} gün kaldı`;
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
  tahta: "Öğretmen konuyu çizerek anlatsın",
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

/** "Tahtada anlat" (11 Aralık 2026): öğretmen soruyu tahtada çizerek anlatır; son hazırlıkla açılır. */
export const BOARD_PLUS_ITEM_ID = "tahta";
function boardItem(lastPrepId: string | null): PlusItem {
  return {
    id: BOARD_PLUS_ITEM_ID,
    title: BOARD_COPY.title,
    blurb: PLUS_SHORT_BLURBS[BOARD_PLUS_ITEM_ID]!,
    href: boardHref({ prepId: lastPrepId }),
    cost: creditLabel(boardCredits()),
    icon: null,
    accent: null,
  };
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
export function plusGroups(lastPrepId: string | null, options: { flow?: boolean; general?: boolean } = {}): PlusGroup[] {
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
          href: options.general ? "/deneme-sinavlari/olustur?mod=sinav" : "/deneme-sinavlari/olustur",
          cost: "",
          icon: "mufredat",
          accent: null,
        },
        ...(options.general ? [{
          id: "sinavsiz", title: "Sınavsız öğren", blurb: "PDF’den bir konu çalış",
          href: "/deneme-sinavlari/olustur?mod=sinavsiz", cost: "", icon: "mufredat" as const, accent: null,
        }] : []),
      ],
    },
    { id: "ders", title: "Ders ve tekrar", items: [boardItem(lastPrepId), ...studioItems(LESSON_AND_REVIEW, lastPrepId, flow)] },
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
    ...(prep.dayProgress ? { dayProgress: prep.dayProgress } : {}),
    examDate: prep.examDate,
    readinessPct: prep.readinessPct ?? 0,
    targetScore: prep.targetScore ?? null,
    lessonsDone: prep.lessonsDone ?? 0,
  }));
  const rank = (prep: HomePrep) => (prep.prepId === lastStudiedId ? 0 : prep.daysLeft !== null && prep.daysLeft < 0 ? 2 : 1);
  return rows
    .map((prep, index) => ({ prep, index }))
    .sort((a, b) => rank(a.prep) - rank(b.prep) || a.index - b.index)
    .map(({ prep }) => prep);
}

/* ---------------- T-1 (10 Aralık 2026, lansman paketi): mobil ana ekranın son hâli ---------------- */

const BACK_VOWELS = "aıou";
const FRONT_VOWELS = "eiöü";

/**
 * Türkçe yönelme eki, ünlü uyumuyla (saf): "Aras" → "Aras'a", "Bilge" → "Bilge'ye", "Duru" → "Duru'ya", "Elif" →
 * "Elif'e". Son ünlü kalın (a, ı, o, u) ise "a", ince ise "e"; ad ünlüyle bitiyorsa araya "y". Ünlüsü olmayan ad
 * (kısaltma) "e" alır.
 */
export function turkishDative(name: string): string {
  const clean = name.trim();
  const lower = clean.toLocaleLowerCase("tr");
  let suffix = "e";
  for (let index = lower.length - 1; index >= 0; index -= 1) {
    const char = lower[index]!;
    if (BACK_VOWELS.includes(char)) {
      suffix = "a";
      break;
    }
    if (FRONT_VOWELS.includes(char)) {
      suffix = "e";
      break;
    }
  }
  const last = lower[lower.length - 1] ?? "";
  const buffer = BACK_VOWELS.includes(last) || FRONT_VOWELS.includes(last) ? "y" : "";
  return `${clean}'${buffer}${suffix}`;
}

/** Soru çubuğunun metni: ad beyaz, kalanı ikincil ("Bilge'ye sor ya da konuş"). */
export function askBarParts(characterName: string): { name: string; rest: string } {
  const dative = turkishDative(characterName);
  const name = characterName.trim();
  return { name, rest: `${dative.slice(name.length)} sor ya da konuş` };
}

export const ASK_BAR_VOICE_LABEL = "Sesli konuş";
/** Soru çubuğu yuvarlağa inince (aşağı kaydırma) tek düğmenin adı (11 Aralık 2026). */
export const ASK_BAR_COLLAPSED_LABEL = "Öğretmenine sor";
export const NEW_PREP_LABEL = "Yeni sınav hazırlığı";
export const NEW_PREP_HREF = "/deneme-sinavlari/olustur";

const TR_MONTH_SHORT = ["OCA", "ŞUB", "MAR", "NİS", "MAY", "HAZ", "TEM", "AĞU", "EYL", "EKİ", "KAS", "ARA"] as const;

/** Sınav şeridinin tarih etiketi: "2026-12-22" → "22 ARA". Biçim tutmazsa null. */
export function stripDateLabel(examDate: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(examDate ?? "");
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!(month >= 1 && month <= 12) || !(day >= 1 && day <= 31)) return null;
  return `${day} ${TR_MONTH_SHORT[month - 1]}`;
}

/**
 * Tarihsiz hazırlığın şerit kutusundaki kısa ad: dersin adı, en çok 8 harf, kelime ortasında kesilmez. Ders adının
 * sığan ilk kelimesi; sığmazsa ilk kelimenin üç harflik kısaltması ("Matematik" → "Mat."). Ders adı yoksa başlıktan
 * aynı kuralla.
 */
export function shortPrepLabel(subject: string | null | undefined, title: string | null | undefined, max = 8): string {
  const wordsOf = (text: string | null | undefined) =>
    (text ?? "")
      .split(/[\s·,/()-]+/)
      .map((word) => word.trim())
      .filter((word) => word.length >= 2);
  const subjectWords = wordsOf(subject);
  const words = subjectWords.length ? subjectWords : wordsOf(title);
  const fit = words.find((word) => [...word].length <= max);
  if (fit) return fit;
  const first = words[0];
  return first ? `${[...first].slice(0, Math.min(3, max - 1)).join("")}.` : "Hazırlık";
}

export type StripItem = {
  prepId: string;
  /** "22 ARA"; tarihsizde null. */
  dateLabel: string | null;
  daysLeft: number | null;
  /** Tarihsizde kısa ad. */
  shortLabel: string | null;
};

type StripSource = {
  prepId: string;
  examDate?: string | null;
  daysLeft: number | null;
  subject: string | null;
  title: string;
  createdAt?: string | null;
};

/**
 * Sınav şeridinin kutuları (saf): sınavı geçmiş hazırlık yok; tarihliler en yakın sınav önce, sonra tarihsizler
 * (gelen sırayla).
 */
export function examStripItems(preps: readonly StripSource[]): StripItem[] {
  const upcoming = preps.filter((prep) => prep.daysLeft === null || prep.daysLeft >= 0);
  const dated = upcoming
    .filter((prep) => prep.daysLeft !== null)
    .sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));
  const undated = upcoming.filter((prep) => prep.daysLeft === null);
  return [...dated, ...undated].map((prep) => ({
    prepId: prep.prepId,
    dateLabel: prep.daysLeft === null ? null : stripDateLabel(prep.examDate ?? null),
    daysLeft: prep.daysLeft,
    shortLabel: prep.daysLeft === null ? shortPrepLabel(prep.subject, prep.title) : null,
  }));
}

/**
 * Açılışta seçili hazırlık: hatırlanan seçim (çerez) şeritteyse o, yoksa son çalışılan şeritteyse o, yoksa şeridin
 * ilki; şerit boşsa listenin ilki.
 */
export function initialHomePrepId(
  items: readonly StripItem[],
  preps: readonly { prepId: string }[],
  remembered: string | null,
  lastStudied: string | null,
): string | null {
  const inStrip = (id: string | null) => Boolean(id && items.some((item) => item.prepId === id));
  if (inStrip(remembered)) return remembered;
  if (inStrip(lastStudied)) return lastStudied;
  return items[0]?.prepId ?? preps[0]?.prepId ?? null;
}

/** İki tonlu başlık: ilk kelime soluk, kalanı beyaz; tek kelimede yalnız beyaz. */
export function twoToneTitle(title: string): { muted: string | null; rest: string } {
  const clean = title.trim().replace(/\s+/g, " ");
  const space = clean.indexOf(" ");
  if (space < 0) return { muted: null, rest: clean };
  return { muted: clean.slice(0, space), rest: clean.slice(space + 1) };
}

/** Sıradaki adımın satırı: "{ad}" + " · 12 dk · 5 Kredi"; kayıtlı içerik yeniden açılacaksa "0 Kredi". */
export function homeStepMeta(minutes: number | null, credits: number): string {
  const parts = [minutes ? `${minutes} dk` : null, creditLabel(Math.max(0, credits))].filter(Boolean);
  return parts.length ? ` · ${parts.join(" · ")}` : "";
}

/** Halkanın yüzdesi: 0–100 tam sayı; ölçüm yoksa 0 (uydurma yok). */
export function ringPercent(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0;
}

/** Ana ekranın dört hızlı çipi (T-1): Soru çöz · Konu testi · Kartlar · Doğru/Yanlış. Hedefler `homeChipHref`. */
export const MOBILE_HOME_CHIPS = HOME_CHIPS.filter((chip) =>
  (["soru-coz", "quiz", "flashcard", "dogru-yanlis"] as readonly string[]).includes(chip.id),
);

/* ---------------- P4 (12 Aralık 2026): ana ekranın sabit satırları ---------------- */

const MONTHS_TR = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

export type HomeFact = { id: "exam" | "target" | "lessons"; label: string; value: string };

/**
 * Halkanın altındaki üç sabit satır (saf): sınav tarihi, hedef puan, tamamlanan ders. Veri yoksa dürüst yazılır
 * ("Yok"), sayı uydurulmaz.
 */
export function homeFacts(prep: Pick<HomePrep, "examDate" | "daysLeft" | "targetScore" | "lessonsDone">): HomeFact[] {
  let exam = "Yok";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(prep.examDate ?? "");
  if (match) {
    // Kalan gün sınav şeridinde yazılı; satır yalnız tarihi taşır (320 px'te ikisi sığmıyordu). Sınav bugünse "Bugün".
    exam = prep.daysLeft === 0 ? "Bugün" : `${Number(match[3])} ${MONTHS_TR[Number(match[2]) - 1] ?? ""}`.trim();
  }
  return [
    { id: "exam", label: "Sınav", value: exam },
    { id: "target", label: "Hedef", value: prep.targetScore ? `%${prep.targetScore}` : "Yok" },
    { id: "lessons", label: "Biten ders", value: String(prep.lessonsDone ?? 0) },
  ];
}

/** Halka boşken (hiç ölçüm yok) altında tek cümle (P4). */
export const EMPTY_RING_LINE = "İlk konunla başlayalım";
