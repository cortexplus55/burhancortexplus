import { splitTurkishSentencesInline } from "@/lib/text/turkish-sentences";
/**
 * İki sesli podcast senaryosu.
 *
 * Senaryo satır satır geliyor ve her satır tek cümle: sesi cümle başına
 * ürettiğimiz için her cümlenin gerçek süresi ölçülebiliyor, transkript
 * senkronu tahmine dayanmıyor.
 *
 * Eski kayıtlar `chapters[].script` biçiminde tek metindi. O kayıtlar hâlâ
 * açılabilsin diye buradaki normalleştirme ikisini de kabul ediyor; eski
 * biçim tek anlatıcıya düşer — monoloğu iki sese bölmek konuşmayı
 * uydurmak olurdu.
 */

import { splitDisplaySpoken } from "@/lib/learning/speech-normalizer";

export const SPEAKERS = ["ada", "kerem"] as const;
export type SpeakerId = (typeof SPEAKERS)[number];

export const SPEAKER_LABEL: Record<SpeakerId, string> = {
  ada: "ADA",
  kerem: "KEREM",
};

/** Satır gerçekten bir soru mu: sonu soru işaretiyle biter (kapanan tırnak, ayraç ve üç nokta sayılmaz). */
const ENDS_WITH_QUESTION = /\?[\s"'”’»)\]…!.]*$/u;

/**
 * Satırın rolü veriden: soruyor ancak satır gerçekten soruyorsa (dinleyiciye sorulan "Dur ve düşün" anı, `beat: "ask"`,
 * ya da cümle soru işaretiyle biter); öbür her satır anlatıyor. 30 Kasım 2026 canlı test: rol konuşmacının adından
 * çıkarılıyordu ("Kerem hep sorar"), Kerem bir şeyi açıklarken rozet "Kerem soruyor" diyordu.
 */
export function speakerRole(line: { beat?: PodcastBeat; text?: string }): "asks" | "explains" {
  if (line.beat === "ask") return "asks";
  return ENDS_WITH_QUESTION.test((line.text ?? "").trim()) ? "asks" : "explains";
}

/** Oynatıcı rozeti: o an kim konuşuyor, anlatıyor mu soruyor mu (rol `speakerRole`'dan; ad yalnız etiket). */
export function speakerLiveBadge(speaker: SpeakerId, beat?: PodcastBeat, text?: string): string {
  const name = speaker === "kerem" ? "Kerem" : "Ada";
  return speakerRole({ beat, text }) === "asks" ? `🎙️ ${name} soruyor` : `🎙️ ${name} anlatıyor`;
}

export type PodcastBeat = "ask" | "reveal";
/** `text` ekranda simgedir. `spoken` sese gider; yoksa `text` okunur. */
export type PodcastLine = { speaker: SpeakerId; text: string; beat?: PodcastBeat; spoken?: string };
export type PodcastChapter = { title: string; lines: PodcastLine[] };

/** Zamanlama eklenmiş, oynatıcının üzerinde yürüdüğü birim. */
export type TimedLine = PodcastLine & {
  chapterIndex: number;
  /** Parçanın kendi ses dosyasındaki sırası; depolama yolu bununla kurulur. */
  index: number;
  startMs: number;
  endMs: number;
};

function asSpeaker(value: unknown, fallback: SpeakerId): SpeakerId {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (SPEAKERS as readonly string[]).includes(raw)
    ? (raw as SpeakerId)
    : fallback;
}

/**
 * Türkçe cümle ayırıcı: karaoke ve ses parçalarının birimi. Merkezi bölücüye (`splitTurkishSentencesInline`,
 * 19 Kasım 2026, Faz 1-A §4.1) devredilir: Roma rakamı ("II."), sıra sayısı ve madde numarası ("116. madde"),
 * kısaltma ("Prof. Dr.", "vb.", "TL.") ve noktalı kısaltmada ("T.C.", "M.Ö.") bölmez; ondalık sayı (3.14) zaten
 * boşluk taşımaz. Yoksa tek cümle ortasından kesilir ve ses parçaları anlamsız yerlerden başlar.
 */
export function splitSentences(text: string): string[] {
  return splitTurkishSentencesInline(text);
}

/**
 * Model çıktısını oynatılabilir biçime çevirir. Çok cümleli satırlar
 * bölünür: senkronun birimi cümle, satır değil.
 */
export function normalizeChapters(raw: unknown): PodcastChapter[] {
  if (!Array.isArray(raw)) return [];

  const chapters: PodcastChapter[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const title = typeof row.title === "string" ? row.title.trim() : "";

    const lines: PodcastLine[] = [];
    if (Array.isArray(row.lines)) {
      let previous: SpeakerId = "ada";
      for (const lineRaw of row.lines) {
        if (!lineRaw || typeof lineRaw !== "object") continue;
        const line = lineRaw as Record<string, unknown>;
        const text = typeof line.text === "string" ? line.text : "";
        const speaker = asSpeaker(line.speaker, previous);
        previous = speaker;
        const beat = line.beat === "ask" || line.beat === "reveal" ? line.beat : undefined;
        const storedSpoken = typeof line.spoken === "string" ? line.spoken.trim() : "";
        const sentences = splitSentences(text);
        for (const sentence of sentences) {
          const split = splitDisplaySpoken(
            sentence,
            sentences.length === 1 ? storedSpoken || undefined : undefined,
          );
          const next: PodcastLine = { speaker, text: split.text };
          if (beat) next.beat = beat;
          if (split.spoken !== split.text) next.spoken = split.spoken;
          lines.push(next);
        }
      }
    } else if (typeof row.script === "string") {
      // Eski biçim: tek anlatıcı.
      for (const sentence of splitSentences(row.script)) {
        const split = splitDisplaySpoken(sentence);
        const next: PodcastLine = { speaker: "ada", text: split.text };
        if (split.spoken !== split.text) next.spoken = split.spoken;
        lines.push(next);
      }
    }

    if (lines.length) chapters.push({ title: title || "Bölüm", lines });
  }

  return chapters;
}

/** Ses üretimi ve depolama için sıralı düz liste. */
export function flattenLines(
  chapters: PodcastChapter[],
): { chapterIndex: number; index: number; speaker: SpeakerId; text: string; spoken?: string; beat?: PodcastBeat }[] {
  const out: {
    chapterIndex: number;
    index: number;
    speaker: SpeakerId;
    text: string;
    spoken?: string;
    beat?: PodcastBeat;
  }[] = [];
  let index = 0;
  chapters.forEach((chapter, chapterIndex) => {
    for (const line of chapter.lines) {
      out.push({
        chapterIndex,
        index,
        speaker: line.speaker,
        text: line.text,
        ...(line.spoken ? { spoken: line.spoken } : {}),
        ...(line.beat ? { beat: line.beat } : {}),
      });
      index += 1;
    }
  });
  return out;
}

/**
 * Ölçülen sürelerden zaman çizelgesi kurar. Süreler gerçek ses
 * dosyalarından geldiği için başlangıç/bitiş değerleri tahmin değil.
 */
export function buildTimeline(
  chapters: PodcastChapter[],
  durationsMs: number[],
): TimedLine[] {
  const flat = flattenLines(chapters);
  let cursor = 0;
  return flat.map((line) => {
    const duration = Math.max(0, durationsMs[line.index] ?? 0);
    const startMs = cursor;
    cursor += duration;
    return { ...line, startMs, endMs: cursor };
  });
}

export function totalDurationMs(timeline: TimedLine[]): number {
  return timeline.length ? timeline[timeline.length - 1].endMs : 0;
}

/** Verilen ana denk gelen satır; hiçbiri yoksa -1. */
export function lineAt(timeline: TimedLine[], ms: number): number {
  if (ms < 0) return -1;
  for (let i = 0; i < timeline.length; i += 1) {
    if (ms < timeline[i].endMs) return i;
  }
  return -1;
}

/** Transkriptte tek tek vurgulanan birim. */
export type TimedWord = {
  text: string;
  startMs: number;
  endMs: number;
};

/**
 * Cümle içi kelime zamanlaması.
 *
 * Kullandığımız TTS kelime zaman damgası döndürmüyor. Damga almak için üretilen
 * sesi ayrıca deşifre etmek gerekirdi — her cümle için ikinci bir API çağrısı,
 * podcast başına kayda değer bir maliyet. Bunun yerine cümlenin ÖLÇÜLMÜŞ
 * süresini kelimelere payla dağıtıyoruz.
 *
 * Ağırlık yalnızca harf sayısı değil: her kelimeye sabit bir pay ekleniyor
 * (kelime araları), noktalama sonrası fazladan pay veriliyor (virgülde ses
 * duraklıyor). Cümle birimi kısa olduğu için sapma kulakla fark edilmiyor;
 * uzun bir paragrafa aynı yöntem uygulansa kayardı.
 *
 * Yani: cümle sınırları gerçek ölçüm, cümle İÇİ dağılım tahmin.
 */
export function wordTimings(text: string, durationMs: number): TimedWord[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length || durationMs <= 0) return [];

  // Sabit pay, harf başına pay, noktalama payı — birimler görecelidir,
  // toplam yine cümlenin ölçülen süresine normalize ediliyor.
  const weights = words.map((word) => {
    const letters = word.replace(/[^\p{L}\p{N}]/gu, "").length;
    const pause = /[,;:]$/.test(word) ? 2.5 : /[.!?…]$/.test(word) ? 4 : 0;
    return 2 + letters + pause;
  });

  const total = weights.reduce((sum, w) => sum + w, 0);
  const out: TimedWord[] = [];
  let cursor = 0;

  words.forEach((word, i) => {
    // Son kelime bitişi tam olarak süreye oturmalı; yuvarlama artığı
    // birikmesin diye son eleman doğrudan durationMs'e sabitleniyor.
    const startMs = cursor;
    const share = (weights[i] / total) * durationMs;
    cursor = i === words.length - 1 ? durationMs : cursor + share;
    out.push({ text: word, startMs: Math.round(startMs), endMs: Math.round(cursor) });
  });

  return out;
}

/** Cümle içindeki `ms` anına denk gelen kelime; hiçbiri yoksa -1. */
/**
 * Aktif satırda okunan kelime. `progress = currentTime / duration`,
 * `activeWordIndex = floor(progress * words.length)`.
 */
export function karaokeWordIndex(text: string, currentTime: number, duration: number): number {
  const words = text.split(/\s+/).filter((word) => word.length > 0);
  if (!words.length || !(duration > 0)) return -1;
  const progress = currentTime / duration;
  if (!Number.isFinite(progress) || progress <= 0) return 0;
  return Math.min(words.length - 1, Math.floor(progress * words.length));
}

export function wordAt(words: TimedWord[], ms: number): number {
  if (ms < 0) return -1;
  for (let i = 0; i < words.length; i += 1) {
    if (ms < words[i].endMs) return i;
  }
  return -1;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Optional listening pause, never a new generation format or a scored quiz. */
export function recallBreaks(chapters:PodcastChapter[]) {
  const lines = flattenLines(chapters);
  return new Set(lines.flatMap((line,i)=>{
    const answer = lines[i+1];
    if (!answer || answer.chapterIndex!==line.chapterIndex || answer.beat==="ask") return [];
    if (line.beat==="ask" && answer.beat==="reveal") return [i];
    return line.speaker==="kerem" && answer.speaker==="ada" && /[?？]$/.test(line.text.trim())
      && !/[?？]$/.test(answer.text.trim()) ? [i] : [];
  }));
}
