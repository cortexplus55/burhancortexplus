import type { TranscriptUpdate } from "@/lib/tutor/realtime/voice-types";

/*
  Öğretmenin sözünü sesle eşzamanlı açan hız ayarlayıcı (3 Aralık 2026, Burhan: "konuşmanın hepsi bir anda ekrana
  basılıp sonra okunmaya başlıyor").

  Kök neden: öğretmenin metni sesten çok önce gelir (4 Aralık 2026'dan beri yazı tabanlı motorda cümle, sesi
  üretilmeden önce akar). Metin geldiği an ekrana basılırsa öğrenci cümlenin tamamını ses daha ilk kelimedeyken görür;
  araya girince (ses kesilince) okunmamış kalan metin de ekranda kalır.

  Burada metin yalnız biriktirilir; ekrana çıkan kısım sesin gerçekten çaldığı süreden hesaplanır:
    - Cümlenin sesi çalmaya başlayınca (`audioStarted`, sesin süresiyle) saat başlar; başlangıç noktası ilk kelimedir.
    - Bir kelime, sesin o kelimenin başına geldiği an görünür (konuşma hızı × geçen süre ≥ kelimenin başlangıcı).
    - Ses kendiliğinden bitince (`audioStopped`) söz tamamlanmıştır: kalan kelimeler görünür ve ölçülen süreyle konuşma
      hızı bir sonraki söz için ayarlanır.
    - Ses kesilince (öğrenci araya girdi, Durdur) söz o an görünen kelimede donar; sonradan gelen metin görünmez ve
      sohbete de yalnız duyulan kısım kaydedilir (`frozenText`).
  Saf: saat dışarıdan verilir, ağ ve React yok.
*/

/** Türkçe öğretmen konuşmasının başlangıç hızı (karakter / sn, boşluklar dahil); ilk sözden sonra ölçülerek ayarlanır. */
export const DEFAULT_SPEECH_CHARS_PER_SECOND = 14;
export const MIN_SPEECH_CHARS_PER_SECOND = 8;
export const MAX_SPEECH_CHARS_PER_SECOND = 24;
/** Ses olayı hiç gelmezse (yalnız metin), söz kesinleştikten bu kadar sonra aynı hızla açılır: metin kaybolmasın. */
export const NO_AUDIO_FALLBACK_MS = 2_500;
/** Ölçümle ayarlama için en kısa söz (kısa sözde ölçüm gürültülü). */
const CALIBRATE_MIN_CHARS = 24;
const CALIBRATE_MIN_MS = 1_200;

type PacedTurn = {
  id: string;
  /** Gelen metnin tamamı (görünmeyen kısım dahil). */
  text: string;
  /** Yazıya döküm kesinleşti. */
  final: boolean;
  finalAt: number | null;
  /** Sesin çalmaya başladığı an. */
  startedAt: number | null;
  /** Ses kendiliğinden bitti: metnin tamamı görünür. */
  completed: boolean;
  /** Ses kesildi: görünen metin bu uzunlukta donar. */
  frozenAt: number | null;
  /** Son bildirilen görünen metin ve kesinlik. */
  shownText: string | null;
  shownFinal: boolean;
  /**
   * Bu sözün kendi hızı (karakter / ms): yazı tabanlı motorda cümlenin gerçek ses süresi bilinir (4 Aralık 2026);
   * yoksa genel hız.
   */
  rate: number | null;
};

/** Kelime başlangıçları (boşluktan sonra gelen ilk boşluk olmayan karakterin dizini). */
function wordStarts(text: string): number[] {
  const starts: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const space = /\s/.test(text[index]!);
    if (!space && (index === 0 || /\s/.test(text[index - 1]!))) starts.push(index);
  }
  return starts;
}

/** Görünen metin: başlangıcı `spoken` karakterine kadar gelmiş kelimeler (kelimenin tamamıyla). */
export function revealUpTo(text: string, spoken: number): string {
  if (spoken < 0) return "";
  const starts = wordStarts(text);
  let shownWords = 0;
  for (const start of starts) {
    if (start <= spoken) shownWords += 1;
    else break;
  }
  if (shownWords === 0) return "";
  if (shownWords >= starts.length) return text.trimEnd();
  return text.slice(0, starts[shownWords]!).trimEnd();
}

export class SpeechPacer {
  private readonly turns = new Map<string, PacedTurn>();
  private readonly order: string[] = [];
  /** Ses, sözün metni gelmeden başladı: sıradaki söz bu andan başlar. */
  private pendingStart: number | null = null;
  /** Konuşma hızı (karakter / ms). */
  private rate: number;
  /** Ses duraklatıldı (öğrenci konuşmaya başladı, karar bekleniyor): kelimeler bu anda bekler. */
  private pausedAt: number | null = null;

  constructor(options: { charsPerSecond?: number } = {}) {
    this.rate = clampRate(options.charsPerSecond ?? DEFAULT_SPEECH_CHARS_PER_SECOND) / 1000;
  }

  /** Şu anki konuşma hızı (karakter / sn). */
  get charsPerSecond(): number {
    return Math.round(this.rate * 1000 * 10) / 10;
  }

  /** Öğretmenin yazıya dökümü büyüdü ya da kesinleşti. */
  text(update: TranscriptUpdate, now: number): void {
    let turn = this.turns.get(update.id);
    if (!turn) {
      turn = {
        id: update.id,
        text: "",
        final: false,
        finalAt: null,
        startedAt: null,
        completed: false,
        frozenAt: null,
        shownText: null,
        shownFinal: false,
        rate: null,
      };
      this.turns.set(update.id, turn);
      this.order.push(update.id);
      if (this.pendingStart !== null) {
        turn.startedAt = this.pendingStart;
        this.pendingStart = null;
      }
    }
    if (turn.frozenAt !== null) return;
    turn.text = update.text;
    if (update.final && !turn.final) {
      turn.final = true;
      turn.finalAt = now;
    }
  }

  private playing(): PacedTurn | undefined {
    for (const id of this.order) {
      const turn = this.turns.get(id)!;
      if (turn.startedAt !== null && !turn.completed && turn.frozenAt === null) return turn;
    }
    return undefined;
  }

  private waiting(): PacedTurn | undefined {
    for (const id of this.order) {
      const turn = this.turns.get(id)!;
      if (turn.startedAt === null && !turn.completed && turn.frozenAt === null) return turn;
    }
    return undefined;
  }

  /**
   * Öğretmenin sesi çalmaya başladı. `durationMs` biliniyorsa (yazı tabanlı motorda cümlenin sesi) söz tam o süreye
   * yayılır: kelimeler sesle aynı anda biter.
   */
  audioStarted(now: number, durationMs?: number | null): void {
    if (this.playing()) return;
    const next = this.waiting();
    if (next) {
      next.startedAt = now;
      const chars = next.text.trim().length;
      if (durationMs && durationMs > 0 && chars > 0) next.rate = Math.min(0.06, Math.max(0.002, chars / durationMs));
    } else {
      this.pendingStart = now;
    }
  }

  /** Çalan cümle öğrencinin isteğiyle başa döner. Tekrar sırasında tahtadan sözcük silinmez. */
  restart(id: string, now: number, durationMs: number | null): void {
    const turn = this.playing();
    if (turn?.id !== id) return;
    turn.startedAt = now;
    if (durationMs && durationMs > 0) turn.rate = Math.min(0.06, Math.max(0.002, turn.text.trim().length / durationMs));
  }

  /**
   * Ses duraklatıldı (10 Aralık 2026): çalan sözün kelimeleri olduğu yerde bekler. `resume` ile kaldığı yerden sürer;
   * `interrupt` gelirse o an görünen kelimede donar.
   */
  pause(now: number): void {
    if (this.pausedAt === null) this.pausedAt = now;
  }

  resume(now: number): void {
    if (this.pausedAt === null) return;
    const waited = Math.max(0, now - this.pausedAt);
    this.pausedAt = null;
    const turn = this.playing();
    if (turn && turn.startedAt !== null) turn.startedAt += waited;
  }

  /** Sözü sesi beklemeden tamamen gösterir (sesi üretilemeyen cümle: metin kaybolmaz). */
  reveal(id: string, now: number): void {
    const turn = this.turns.get(id);
    if (!turn || turn.frozenAt !== null) return;
    turn.startedAt ??= now;
    turn.completed = true;
  }

  /** Ses kendiliğinden bitti: söz tamamlandı, konuşma hızı ölçülen süreyle ayarlanır. */
  audioStopped(now: number): void {
    this.pendingStart = null;
    const turn = this.playing();
    if (!turn) return;
    turn.completed = true;
    const elapsed = now - (turn.startedAt ?? now);
    const chars = turn.text.trim().length;
    if (turn.final && chars >= CALIBRATE_MIN_CHARS && elapsed >= CALIBRATE_MIN_MS) {
      const measured = clampRate((chars / elapsed) * 1000) / 1000;
      this.rate = this.rate * 0.6 + measured * 0.4;
    }
  }

  /**
   * Ses kesildi (öğrenci araya girdi ya da Durdur): çalan ve sırada bekleyen sözler o an görünen kelimede donar.
   * Donan sözlerin kimlikleri döner.
   */
  interrupt(now: number): string[] {
    this.pendingStart = null;
    const at = this.pausedAt !== null ? Math.min(now, this.pausedAt) : now;
    this.pausedAt = null;
    const frozen: string[] = [];
    for (const id of this.order) {
      const turn = this.turns.get(id)!;
      if (turn.completed || turn.frozenAt !== null) continue;
      if (!turn.text.trim() && turn.startedAt === null) {
        turn.frozenAt = 0;
      } else {
        turn.frozenAt = this.visibleRaw(turn, at).length;
      }
      frozen.push(id);
    }
    return frozen;
  }

  /** Donmuş sözün sohbete kaydedilecek metni (yalnız duyulan kısım); donmamışsa null. */
  frozenText(id: string): string | null {
    const turn = this.turns.get(id);
    if (!turn || turn.frozenAt === null) return null;
    return turn.text.slice(0, turn.frozenAt).trimEnd();
  }

  private visibleRaw(turn: PacedTurn, now: number): string {
    if (turn.frozenAt !== null) return turn.text.slice(0, turn.frozenAt).trimEnd();
    if (turn.completed) return turn.text.trimEnd();
    let startedAt = turn.startedAt;
    if (startedAt === null) {
      // Ses olayı hiç gelmedi: söz kesinleştikten bir süre sonra aynı hızla açılır.
      if (!turn.final || turn.finalAt === null || now - turn.finalAt < NO_AUDIO_FALLBACK_MS) return "";
      startedAt = turn.finalAt + NO_AUDIO_FALLBACK_MS;
    }
    const at = this.pausedAt !== null ? Math.min(now, this.pausedAt) : now;
    const shown = revealUpTo(turn.text, Math.floor(Math.max(0, at - startedAt) * (turn.rate ?? this.rate)));
    return turn.shownText?.startsWith(shown) && turn.text.startsWith(turn.shownText) ? turn.shownText : shown;
  }

  /** Sözün şu an görünen hâli. */
  visible(id: string, now: number): { text: string; final: boolean } | null {
    const turn = this.turns.get(id);
    if (!turn) return null;
    const text = this.visibleRaw(turn, now);
    const done = turn.frozenAt !== null || (turn.final && text === turn.text.trimEnd());
    return { text, final: done };
  }

  /** Görünen metni değişen sözler (ekrana gidecek güncellemeler). */
  drain(now: number): TranscriptUpdate[] {
    const updates: TranscriptUpdate[] = [];
    for (const id of this.order) {
      const turn = this.turns.get(id)!;
      const view = this.visible(id, now);
      if (!view) continue;
      if (view.text === turn.shownText && view.final === turn.shownFinal) continue;
      // Görünecek bir şey yokken ve söz sürerken boş güncelleme gönderilmez (satır "…" ile ancak ses başlayınca açılır).
      if (!view.text && !view.final && turn.shownText === null && turn.startedAt === null) continue;
      turn.shownText = view.text;
      turn.shownFinal = view.final;
      updates.push({ id, role: "assistant", text: view.text, final: view.final });
    }
    return updates;
  }

  /** Açılmayı bekleyen söz var mı (çizim döngüsü sürsün mü). */
  get active(): boolean {
    for (const id of this.order) {
      const turn = this.turns.get(id)!;
      if (turn.frozenAt !== null) continue;
      if (turn.shownText === null || !turn.shownFinal) return true;
    }
    return this.pendingStart !== null;
  }
}

function clampRate(charsPerSecond: number): number {
  if (!Number.isFinite(charsPerSecond)) return DEFAULT_SPEECH_CHARS_PER_SECOND;
  return Math.min(MAX_SPEECH_CHARS_PER_SECOND, Math.max(MIN_SPEECH_CHARS_PER_SECOND, charsPerSecond));
}
