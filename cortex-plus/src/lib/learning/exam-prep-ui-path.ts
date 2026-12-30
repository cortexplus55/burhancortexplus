/**
 * Stage 9 — pure helpers for daily study path / calendar grouping in the UI.
 */

import { parseExamPlace, parseExamTime } from "@/lib/learning/exam-time";
import { parseFeedbackAt, parseSnoozedUntil, parseStoredExamResult, type StoredExamResult } from "@/lib/learning/exam-result";
import { parseExpressPreference, type ExpressPreference } from "@/lib/learning/express-mode";

export type PathNodeLike = {
  id: string;
  dayIndex: number;
  status: "locked" | "ready" | "done" | "skipped";
  sessionMeta?: {
    calendarDate?: string;
    durationMinutes?: number;
    topicTitle?: string;
    role?: string;
  } | null;
};


export type TopicNodeLike = {
  id: string;
  sortOrder: number;
  status: "locked" | "ready" | "done" | "skipped";
  sessionMeta?: { topicId?: string; topicTitle?: string } | null;
};

function foldTitle(text: string | undefined | null): string {
  return (text ?? "").trim().toLocaleLowerCase("tr");
}

/**
 * "Konu seç" ekranında seçilen konunun açılacak etkinliği.
 *
 * Eskiden seçim yalnızca `active_topic_id` alanını yazıyor, öğrenci ise
 * PLANDAKİ İLK HAZIR düğüme gönderiliyordu — hangi konuya ait olursa
 * olsun. Canlıda "Zeminin Oluşumu"nu seçmek "Efektif Gerilme" dersini
 * açıyordu. Seçim ekranı öğrenciye bir söz veriyor; tutmayan söz,
 * olmayan ekrandan kötüdür.
 *
 * AYNI KONUNUN İKİ AYRI KİMLİĞİ VAR ve kodun hiçbir yerinde bu yazmıyor:
 * `exam_prep_topics.id` hazırlığa ait, düğümün `sessionMeta.topicId`
 * alanındaki ise belgeden gelen `document_topic_node_id`. Tek kimlikle
 * eşleştirmek sessizce hiçbir şey bulmaz — ilk denemede olan buydu, ve
 * fark yalnızca canlı veriye bakınca görüldü. O yüzden konunun bilinen
 * bütün kimlikleri veriliyor, üstüne başlık da kabul ediliyor: eski
 * planlarda `topicId` hiç yok.
 *
 * Bitmemiş ilk etkinlik seçilir. Konunun hepsi bitmişse ilk etkinlik
 * döner: öğrenci bitirdiği konuya geri dönüp okuyabilmeli.
 */
export function nodeForTopic(
  nodes: TopicNodeLike[],
  topic: { ids: (string | null | undefined)[]; label?: string | null },
): TopicNodeLike | null {
  const ids = new Set(topic.ids.filter((id): id is string => Boolean(id)));
  const label = foldTitle(topic.label);
  const mine = nodes
    .filter((node) => {
      const metaId = node.sessionMeta?.topicId;
      if (metaId && ids.has(metaId)) return true;
      return label ? foldTitle(node.sessionMeta?.topicTitle) === label : false;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
  if (!mine.length) return null;
  return mine.find((node) => node.status !== "done") ?? mine[0];
}

export type StudyModality = "reading" | "listening" | "watching" | "practice" | "auto";

export type LearningPreferencesView = {
  style?: "examples" | "theory" | "mixed";
  pace?: "slow" | "normal" | "fast";
  notes?: string;
  modality?: StudyModality;
  /**
   * Kurulumdaki "Nasıl çalışmayı seversin?" çoklu seçimi (17 Ekim 2026, kıyas ürünündeki gibi).
   * Eski kayıtlarda yalnız `modality` var; okurken ondan türetilir. Boş: öğrenci seçmedi.
   */
  modalities?: Exclude<StudyModality, "auto">[];
  language?: "tr" | "en";
  examTermLanguage?: "en";
  /** TYT, AYT, KPSS… Ders adından ayrı. */
  examTrack?: "tyt" | "ayt" | "yks" | "kpss" | "tus" | "lgs" | "ales" | "uni" | "dus" | "yds" | "dgs";
  /**
   * Sınavın saati ("10:00") ve yeri (30 Ekim 2026, isteğe bağlı; `exam-time.ts`). Ayarlar kaydı tercihleri
   * bu ayrıştırıcıdan geçirip geri yazıyor: burada okunmazsa saat ilk ayar kaydında silinirdi.
   */
  examTime?: string;
  examPlace?: string;
  /**
   * Sınav sonrası notu ve "henüz açıklanmadı" ertelemesi (31 Ekim 2026, Paket J3 #14, `exam-result.ts`). Ayarlar
   * kaydı tercihleri bu ayrıştırıcıdan geçirip geri yazıyor: burada okunmazsa not ilk ayar kaydında silinirdi.
   */
  examResult?: StoredExamResult;
  examResultSnoozedUntil?: string;
  /** Sınav sonrası yorumunun verildiği an (Faz 7, 20 Kasım 2026); yorum tablosu ayrı, soru buna bakarak kapanır. */
  examFeedbackAt?: string;
  /**
   * K5 Ekspres mod (18 Aralık 2026, göçsüz): öğrenci "Ekspres modu aç" dedi. Ayarlar kaydı tercihleri bu ayrıştırıcıdan
   * geçirip geri yazıyor: burada okunmazsa ilk ayar kaydında silinirdi. Alan yoksa çıktı bugünkü nesneyle aynı.
   */
  expressMode?: ExpressPreference;
};

const CHOSEN_MODALITIES = ["reading", "listening", "watching", "practice"] as const;

function isChosenModality(value: unknown): value is Exclude<StudyModality, "auto"> {
  return typeof value === "string" && (CHOSEN_MODALITIES as readonly string[]).includes(value);
}

export function parseLearningPreferences(raw: unknown): LearningPreferencesView {
  if (!raw || typeof raw !== "object") return {};
  const o = raw as Record<string, unknown>;
  const style =
    o.style === "examples" || o.style === "theory" || o.style === "mixed"
      ? o.style
      : undefined;
  const pace =
    o.pace === "slow" || o.pace === "normal" || o.pace === "fast"
      ? o.pace
      : undefined;
  const notes = typeof o.notes === "string" ? o.notes.slice(0, 400) : undefined;
  const modality =
    o.modality === "reading" ||
    o.modality === "listening" ||
    o.modality === "watching" ||
    o.modality === "practice" ||
    o.modality === "auto"
      ? o.modality
      : undefined;
  const language = o.language === "tr" || o.language === "en" ? o.language : undefined;
  const examTrack =
    o.examTrack === "tyt" ||
    o.examTrack === "ayt" ||
    o.examTrack === "yks" ||
    o.examTrack === "kpss" ||
    o.examTrack === "tus" ||
    o.examTrack === "lgs" ||
    o.examTrack === "ales" ||
    o.examTrack === "dgs" ||
    o.examTrack === "yds" ||
    o.examTrack === "dus" ||
    o.examTrack === "uni"
      ? o.examTrack
      : undefined;
  const listed: Exclude<StudyModality, "auto">[] = Array.isArray(o.modalities)
    ? [...new Set((o.modalities as unknown[]).filter(isChosenModality))]
    : [];
  const single: unknown = modality;
  const modalities: Exclude<StudyModality, "auto">[] = listed.length
    ? listed
    : isChosenModality(single)
      ? [single]
      : [];
  const examTime = parseExamTime(o.examTime);
  const examPlace = parseExamPlace(o.examPlace);
  const examResult = parseStoredExamResult(o.examResult);
  const examResultSnoozedUntil = parseSnoozedUntil(o.examResultSnoozedUntil);
  const examFeedbackAt = parseFeedbackAt(o.examFeedbackAt);
  const expressMode = parseExpressPreference(o.expressMode);
  return {
    style,
    pace,
    notes,
    modality,
    modalities,
    language,
    ...(language === "tr" && o.examTermLanguage === "en" && { examTermLanguage: "en" as const }),
    examTrack,
    ...(examTime ? { examTime } : {}),
    ...(examPlace ? { examPlace } : {}),
    ...(examResult ? { examResult } : {}),
    ...(examResultSnoozedUntil ? { examResultSnoozedUntil } : {}),
    ...(examFeedbackAt ? { examFeedbackAt } : {}),
    ...(expressMode ? { expressMode } : {}),
  };
}

export type TopicProgress = {
  title: string;
  done: number;
  total: number;
  pct: number;
  /** İlk etkinliğin geldiği gün — konular plandaki sıraya göre dizilsin. */
  firstDayIndex: number;
};

/**
 * Konu başına ilerleme.
 *
 * Referans ürünün "Konular" sekmesinde her konunun yanında yüzdesi ve
 * "0 tamamlandı" yazıyor; öğrenci nerede kaldığını konu bazında
 * görüyor. Bizde yalnızca toplam yüzde vardı ve konu listesi ayrı bir
 * sayfada, ilerleme bilgisi olmadan duruyordu.
 *
 * Yeni sorgu gerekmiyor: plan düğümleri zaten hangi konuya ait olduğunu
 * taşıyor. Konusu belli olmayan düğümler (deneme sınavı, genel tekrar)
 * bir konuya yazılamaz, o yüzden dışarıda kalıyor.
 */
export function topicProgressFromNodes(nodes: PathNodeLike[]): TopicProgress[] {
  const byTitle = new Map<string, { done: number; total: number; firstDayIndex: number }>();

  for (const node of nodes) {
    const title = node.sessionMeta?.topicTitle?.trim();
    if (!title) continue;
    const row = byTitle.get(title) ?? {
      done: 0,
      total: 0,
      firstDayIndex: node.dayIndex,
    };
    row.total += 1;
    if (node.status === "done") row.done += 1;
    row.firstDayIndex = Math.min(row.firstDayIndex, node.dayIndex);
    byTitle.set(title, row);
  }

  return [...byTitle.entries()]
    .map(([title, row]) => ({
      title,
      done: row.done,
      total: row.total,
      // Bir etkinlik bitmişken %0 göstermek çalışmayı yok saymak olur.
      pct: row.total ? Math.round((row.done / row.total) * 100) : 0,
      firstDayIndex: row.firstDayIndex,
    }))
    .sort((a, b) => a.firstDayIndex - b.firstDayIndex || a.title.localeCompare(b.title, "tr"));
}
