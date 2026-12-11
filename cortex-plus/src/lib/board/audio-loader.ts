import type { BoardSpeech } from "@/lib/board/model";

/**
 * Tahtanın sesi (11 Aralık 2026): her konuşma satırı mevcut OpenAI TTS hattıyla seslendirilir
 * (`/api/learning/board/audio`, öğretmen karakterinin sesi; ses tahta dersinin kredisine dahil). Önce ilk satır tek
 * başına istenir (tahta hemen konuşsun), kalanı üçerli parçalarla arkada önden yüklenir. Gelmeyen satır `null` olur:
 * oynatıcı o vuruşu altyazı süresiyle sürdürür. Saf sınıf; ağ isteği dışarıdan verilir (test edilebilir).
 */

export type BoardTrack = { url: string; durationMs: number };
export type BoardAudioFetcher = (ids: string[]) => Promise<Record<string, BoardTrack | null>>;

export const AUDIO_BATCH = 3;

export class BoardAudioLoader {
  private tracks = new Map<string, BoardTrack | null>();
  private requested = new Set<string>();
  private listeners = new Set<(id: string, track: BoardTrack | null) => void>();
  private queue: string[];
  private running = false;
  private stopped = false;

  constructor(
    speech: readonly BoardSpeech[],
    private readonly fetcher: BoardAudioFetcher,
  ) {
    this.queue = speech.map((line) => line.id);
  }

  /** Yüklenmiş ses; `undefined` henüz yok, `null` gelmedi. */
  get(id: string): BoardTrack | null | undefined {
    return this.tracks.has(id) ? this.tracks.get(id)! : undefined;
  }

  onReady(listener: (id: string, track: BoardTrack | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Bu satırı sıranın başına alır (tepki sesi, ses yeniden açıldı). */
  prioritize(id: string) {
    if (this.requested.has(id)) return;
    this.queue = [id, ...this.queue.filter((entry) => entry !== id)];
    void this.pump();
  }

  /** Sıradaki satırları arka planda yükler: ilki tek başına, sonra üçerli. */
  start() {
    void this.pump();
  }

  stop() {
    this.stopped = true;
  }

  private async pump() {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      let first = this.requested.size === 0;
      while (!this.stopped) {
        const batch = this.queue.filter((id) => !this.requested.has(id)).slice(0, first ? 1 : AUDIO_BATCH);
        if (!batch.length) break;
        first = false;
        for (const id of batch) this.requested.add(id);
        let result: Record<string, BoardTrack | null> = {};
        try {
          result = await this.fetcher(batch);
        } catch {
          result = {};
        }
        for (const id of batch) {
          const track = result[id] ?? null;
          this.tracks.set(id, track);
          for (const listener of this.listeners) listener(id, track);
        }
      }
    } finally {
      this.running = false;
    }
  }
}

/** Tarayıcıdaki ağ isteği: imzalı belirteçle yalnız bu tahtanın satırları seslendirilir. */
export function boardAudioFetcher(
  input: { boardId: string; token: string; endpoint?: string },
  speech: readonly BoardSpeech[],
): BoardAudioFetcher {
  const texts = new Map(speech.map((line) => [line.id, line.text] as const));
  return async (ids) => {
    const items = ids.flatMap((id) => (texts.has(id) ? [{ id, text: texts.get(id)! }] : []));
    if (!items.length) return {};
    const response = await fetch(input.endpoint ?? "/api/learning/board/audio", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ boardId: input.boardId, token: input.token, items }),
    });
    if (!response.ok) return {};
    const body = (await response.json().catch(() => null)) as { tracks?: { id: string; url: string; durationMs: number }[] } | null;
    const out: Record<string, BoardTrack | null> = {};
    for (const track of body?.tracks ?? []) {
      if (typeof track?.id === "string" && typeof track.url === "string" && Number.isFinite(track.durationMs)) {
        out[track.id] = { url: track.url, durationMs: track.durationMs };
      }
    }
    return out;
  };
}

/** 44 baytlık boş WAV (blob: — CSP `media-src` data: kabul etmez). */
function silentBlobUrl(): string | null {
  try {
    const bytes = Uint8Array.from(atob("UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA="), (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
  } catch {
    return null;
  }
}

let sharedElement: HTMLAudioElement | null = null;

/** Tahtanın tek ses öğesi (sayfa ömrünce). */
export function boardAudioElement(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!sharedElement) {
    sharedElement = new Audio();
    sharedElement.preload = "auto";
  }
  return sharedElement;
}

/**
 * Dokunuş anında çağrılır ("Tahtada anlat" çipi, menü satırı, çözüm kartındaki düğme): ses öğesini sessizce açar.
 * iOS Safari'de ses ancak bir dokunuşla açılmış öğeden kendiliğinden çalar; açılamazsa tahta altyazıyla başlar.
 */
export function primeBoardAudio(): void {
  const audio = boardAudioElement();
  if (!audio || !audio.paused) return;
  const url = silentBlobUrl();
  if (!url) return;
  try {
    audio.src = url;
    void audio.play().catch(() => undefined);
  } catch {
    // Açılamazsa ilk ses "Sesi aç" dokunuşuyla çalar.
  }
}
