import { boardCardAllowed, boardToolOutput, parseBoardToolArguments } from "@/lib/tutor/realtime/board-cards";
import {
  BOARD_CARD_MAX,
  BOARD_TOOL_NAME,
  emptyUsage,
  type BoardCard,
  type RealtimeTranscriptTurn,
  type RealtimeUsageSnapshot,
} from "@/lib/tutor/realtime/config";

/*
  Realtime olaylarının istemci tarafı makinesi (21 Kasım 2026). Veri kanalından ("oai-events") gelen her olay buraya
  verilir; makine konuşma durumunu (bağlanıyor / dinliyor / düşünüyor / konuşuyor), canlı dökümü, tahta kartlarını ve
  kullanımı tutar, yapılacak işleri (`EngineEffect`) döner. WebRTC'den bağımsız ve saf: birim testi sahte olay dizisiyle
  koşar. Olay adları OpenAI SDK tiplerinden (openai@7.5, resources/realtime/realtime.d.ts):

    conversation.item.added / .created              konuşma satırı açılır (sıra korunur)
    conversation.item.input_audio_transcription.*   öğrencinin sözü (delta, completed, failed)
    input_audio_buffer.speech_started / _stopped    öğrenci konuşmaya başladı / sustu
    response.created / response.done                öğretmen düşünüyor / cevap bitti (kullanım burada)
    response.output_audio_transcript.delta / .done  öğretmenin sözü, kelime kelime
    output_audio_buffer.started / stopped / cleared yalnız WebRTC: ses gerçekten çalıyor / bitti / kesildi
    response.function_call_arguments.done           tahtaya_yaz aracı
*/

export type EngineStatus = "connecting" | "listening" | "thinking" | "speaking";

export type EngineTurn = { id: string; role: "user" | "assistant"; text: string; final: boolean };

export type TranscriptUpdate = { role: "user" | "assistant"; text: string; final: boolean; id: string };

/**
 * Öğretmen sesinin çalma hâli (3 Aralık 2026): kanca, öğretmenin yazıya dökümünü buna göre sesle eşzamanlı açar
 * (`speech-pacer.ts`). "interrupted": öğrenci araya girdi ya da sunucu sesi kesti; söz o an görünen kelimede donar.
 */
export type AudioPlayback = "started" | "stopped" | "interrupted";

export type EngineEffect =
  | { type: "transcript"; turn: TranscriptUpdate }
  | { type: "card"; card: BoardCard }
  | { type: "send"; event: Record<string, unknown> }
  | { type: "status"; status: EngineStatus }
  | { type: "audio"; state: AudioPlayback };

type RealtimeEvent = { type?: unknown; [key: string]: unknown };

/** Öğrencinin paylaştığı görselin satırdaki adı (sohbete de böyle yazılır). */
export const IMAGE_TURN_TEXT = "📷 Fotoğraf";

const num = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
};

export class RealtimeEngine {
  status: EngineStatus = "connecting";
  readonly turns: EngineTurn[] = [];
  readonly cards: (BoardCard & { afterTurnId: string | null })[] = [];
  usage: RealtimeUsageSnapshot = emptyUsage();
  private userSpeaking = false;
  private outputPlaying = false;
  private responseActive = false;
  private readonly continueAfter = new Set<string>();
  /** Sesi kesilen sözler: yalnız duyulan kısım kalır, sonradan gelen metin (sunucunun tam dökümü) yok sayılır. */
  private readonly truncated = new Set<string>();
  private readonly boardCardMax: number;
  private cardSeq = 0;
  private imageSeq = 0;
  private resumeSeq = 0;
  /** Süren cevabın kimliği (`response.created`). */
  private currentResponseId: string | null = null;
  /**
   * Hiç duyulmadan iptal edilen cevaplar (4 Aralık 2026, ardışık sözler): öğrenci öğretmen konuşmaya başlamadan yeniden
   * konuştu. Cevabın (boş ya da yarım) satırı konuşmadan silinir ki model öğrencinin art arda cümlelerini birlikte
   * görsün; öğrencinin cümleleri hiç silinmez.
   */
  private readonly discard = new Set<string>();
  /** Yeniden bağlanmada konuşmaya geri yüklenen satırlar: yeni satır açılmaz (zaten akışta). */
  private readonly injected = new Set<string>();

  constructor(options: { boardCardMax?: number } = {}) {
    this.boardCardMax = Math.min(options.boardCardMax ?? BOARD_CARD_MAX, BOARD_CARD_MAX);
  }

  private setStatus(next: EngineStatus, effects: EngineEffect[]) {
    if (this.status === next) return;
    this.status = next;
    effects.push({ type: "status", status: next });
  }

  private turn(id: string, role: "user" | "assistant"): EngineTurn {
    let found = this.turns.find((entry) => entry.id === id);
    if (!found) {
      found = { id, role, text: "", final: false };
      this.turns.push(found);
    }
    return found;
  }

  private emit(turn: EngineTurn, effects: EngineEffect[]) {
    effects.push({ type: "transcript", turn: { id: turn.id, role: turn.role, text: turn.text, final: turn.final } });
  }

  /**
   * Sesi kesilen söz yalnız duyulan kısmıyla kalır (ekranda görünen kelimede donar; sohbete de bu kaydedilir). Sonradan
   * gelen döküm olayları bu sözü değiştirmez. Boş kalan söz kayıttan düşer (`transcriptForEnd`).
   */
  truncate(id: string, text: string): void {
    const turn = this.turns.find((entry) => entry.id === id && entry.role === "assistant");
    if (!turn) return;
    turn.text = text;
    turn.final = true;
    this.truncated.add(id);
  }

  /** Veri kanalı açıldı: öğretmen ilk sözü söylesin (adıyla selam, talimattaki açılış kuralı). */
  opened(): EngineEffect[] {
    const effects: EngineEffect[] = [];
    this.setStatus("thinking", effects);
    effects.push({ type: "send", event: { type: "response.create" } });
    return effects;
  }

  /** Öğrenci ya da öğretmen şu an konuşuyor / cevap hazırlanıyor (sessizlik sayacı saymaz). */
  get busy(): boolean {
    return this.userSpeaking || this.outputPlaying || this.responseActive;
  }

  /** Öğretmenin cevabı sürüyor (konuşma hızı ancak iki cevap arasında değişir). */
  get responding(): boolean {
    return this.responseActive || this.outputPlaying;
  }

  /**
   * Süren cevabı keser (öğrenci araya girdi ya da bas-konuş tuşuna bastı): cevap iptal, çalan ses temizlenir. Öğretmen
   * henüz konuşmaya başlamadıysa (hiç ses çalmadı) o cevabın satırı bitince konuşmadan silinir (`discard`).
   */
  private interruptResponse(effects: EngineEffect[]) {
    const interrupting = this.outputPlaying || this.responseActive;
    if (!interrupting) return;
    if (this.responseActive) {
      effects.push({ type: "send", event: { type: "response.cancel" } });
      if (!this.outputPlaying && this.currentResponseId) this.discard.add(this.currentResponseId);
    }
    if (this.outputPlaying) effects.push({ type: "send", event: { type: "output_audio_buffer.clear" } });
    this.outputPlaying = false;
    this.continueAfter.clear();
    effects.push({ type: "audio", state: "interrupted" });
  }

  /**
   * Bas-konuş (4 Aralık 2026): sunucunun ses algılaması kapalıyken öğrenci tuşa basınca. Süren cevap kesilir, ses
   * tamponu sıfırlanır (basmadan önceki ses girmez), durum "dinliyor".
   */
  pressStart(): EngineEffect[] {
    const effects: EngineEffect[] = [];
    this.interruptResponse(effects);
    this.userSpeaking = true;
    effects.push({ type: "send", event: { type: "input_audio_buffer.clear" } });
    this.setStatus("listening", effects);
    return effects;
  }

  /**
   * Bas-konuş bırakıldı: konuşma yeterince uzunsa (`spoke`) ses tamponu işlenir ve cevap istenir; çok kısa basışta tampon
   * atılır (boş tampon işlenemez).
   */
  pressEnd(spoke: boolean): EngineEffect[] {
    const effects: EngineEffect[] = [];
    this.userSpeaking = false;
    if (!spoke) {
      effects.push({ type: "send", event: { type: "input_audio_buffer.clear" } });
      this.setStatus("listening", effects);
      return effects;
    }
    effects.push({ type: "send", event: { type: "input_audio_buffer.commit" } });
    effects.push({ type: "send", event: { type: "response.create" } });
    this.responseActive = true;
    this.setStatus("thinking", effects);
    return effects;
  }

  /**
   * Yeniden bağlanma (4 Aralık 2026): yeni bağlantının veri kanalı açıldı. Taşıma bayrakları sıfırlanır, konuşmanın son
   * satırları (metin olarak) yeni bağlantıya yüklenir; öğrencinin son sözü cevapsız kaldıysa öğretmen ona cevap verir,
   * değilse dinler. Ekrandaki akış değişmez (satırlar zaten orada).
   */
  resumed(history: readonly { role: "user" | "assistant"; text: string }[]): EngineEffect[] {
    const effects: EngineEffect[] = [];
    this.userSpeaking = false;
    this.outputPlaying = false;
    this.responseActive = false;
    this.currentResponseId = null;
    this.continueAfter.clear();
    for (const turn of history) {
      const text = turn.text.trim();
      if (!text) continue;
      this.resumeSeq += 1;
      const id = `rs_${Date.now().toString(36)}${this.resumeSeq}`.slice(0, 32);
      this.injected.add(id);
      effects.push({
        type: "send",
        event: {
          type: "conversation.item.create",
          item: {
            id,
            type: "message",
            role: turn.role,
            content: [{ type: turn.role === "user" ? "input_text" : "output_text", text }],
          },
        },
      });
    }
    const last = [...history].reverse().find((turn) => turn.text.trim());
    if (last?.role === "user") {
      effects.push({ type: "send", event: { type: "response.create" } });
      this.responseActive = true;
      this.setStatus("thinking", effects);
    } else {
      this.setStatus("listening", effects);
    }
    return effects;
  }

  /** Öğrencinin görseli (veri URI'si) konuşmaya eklenir; öğretmen ona bakarak sürdürür. */
  image(dataUrl: string): EngineEffect[] {
    this.imageSeq += 1;
    const id = `img_${Date.now().toString(36)}${this.imageSeq}`.slice(0, 32);
    const turn = this.turn(id, "user");
    turn.text = IMAGE_TURN_TEXT;
    turn.final = true;
    const effects: EngineEffect[] = [];
    this.emit(turn, effects);
    effects.push({
      type: "send",
      event: {
        type: "conversation.item.create",
        item: { id, type: "message", role: "user", content: [{ type: "input_image", image_url: dataUrl }] },
      },
    });
    if (!this.userSpeaking) effects.push({ type: "send", event: { type: "response.create" } });
    return effects;
  }

  handle(raw: RealtimeEvent): EngineEffect[] {
    const effects: EngineEffect[] = [];
    const type = typeof raw.type === "string" ? raw.type : "";
    switch (type) {
      case "conversation.item.added":
      case "conversation.item.created": {
        const item = raw.item as { id?: unknown; type?: unknown; role?: unknown } | undefined;
        if (typeof item?.id === "string" && this.injected.has(item.id)) break;
        if (item?.type === "message" && typeof item.id === "string" && (item.role === "user" || item.role === "assistant")) {
          this.turn(item.id, item.role);
        }
        break;
      }
      case "conversation.item.input_audio_transcription.delta": {
        const id = String(raw.item_id ?? "");
        if (!id) break;
        const turn = this.turn(id, "user");
        turn.text += String(raw.delta ?? "");
        this.emit(turn, effects);
        break;
      }
      case "conversation.item.input_audio_transcription.completed": {
        const id = String(raw.item_id ?? "");
        if (!id) break;
        const turn = this.turn(id, "user");
        const text = String(raw.transcript ?? "").trim();
        turn.text = text || turn.text.trim();
        turn.final = true;
        this.emit(turn, effects);
        this.addTranscriptionUsage(raw.usage);
        break;
      }
      case "conversation.item.input_audio_transcription.failed": {
        const id = String(raw.item_id ?? "");
        const turn = id ? this.turns.find((entry) => entry.id === id) : undefined;
        if (turn) {
          turn.final = true;
          turn.text = turn.text.trim();
          this.emit(turn, effects);
        }
        break;
      }
      case "input_audio_buffer.speech_started": {
        /*
          Doğal araya girme (3 Aralık 2026): öğretmen konuşurken ya da cevabını hazırlarken öğrenci konuşmaya başladı.
          Sunucu da sözü keser (`interrupt_response`), ama onu beklemeden: süren cevap iptal edilir, çalan ses temizlenir
          (WebRTC'de `output_audio_buffer.clear`; belge gereği önce `response.cancel`), ekrandaki söz o an okunan
          kelimede donar ve durum hemen "dinliyor" olur. Öğretmenin kendi sesinin bunu tetiklememesi mikrofonun yankı
          giderme ayarına (`echoCancellation`) ve sunucu eşiğine bağlıdır.

          Ardışık sözler (4 Aralık 2026): öğretmen henüz konuşmaya başlamadan öğrenci yeniden konuştuysa iptal edilen
          cevabın satırı konuşmadan silinir (`discard`); öğrencinin önceki cümleleri kalır, sonraki cevap hepsini görür.
        */
        this.interruptResponse(effects);
        this.userSpeaking = true;
        this.setStatus("listening", effects);
        break;
      }
      case "input_audio_buffer.speech_stopped":
        this.userSpeaking = false;
        this.setStatus("thinking", effects);
        break;
      case "response.created": {
        this.responseActive = true;
        const response = raw.response as { id?: unknown } | undefined;
        this.currentResponseId = typeof response?.id === "string" ? response.id : null;
        if (!this.outputPlaying && !this.userSpeaking) this.setStatus("thinking", effects);
        break;
      }
      case "response.output_audio_transcript.delta": {
        // Metin sesten önce gelir: "konuşuyor" yalnız ses gerçekten çalınca (`output_audio_buffer.started`).
        const id = String(raw.item_id ?? "");
        if (!id || this.truncated.has(id)) break;
        const turn = this.turn(id, "assistant");
        turn.text += String(raw.delta ?? "");
        this.emit(turn, effects);
        break;
      }
      case "response.output_audio_transcript.done": {
        const id = String(raw.item_id ?? "");
        if (!id || this.truncated.has(id)) break;
        const turn = this.turn(id, "assistant");
        const text = String(raw.transcript ?? "").trim();
        if (text) turn.text = text;
        turn.final = true;
        this.emit(turn, effects);
        break;
      }
      case "output_audio_buffer.started":
        this.outputPlaying = true;
        effects.push({ type: "audio", state: "started" });
        if (!this.userSpeaking) this.setStatus("speaking", effects);
        break;
      case "output_audio_buffer.stopped":
      case "output_audio_buffer.cleared":
        this.outputPlaying = false;
        // "stopped": ses sonuna kadar çaldı; "cleared": ses kesildi (sunucu araya girmeyi gördü ya da biz temizledik).
        effects.push({ type: "audio", state: type === "output_audio_buffer.stopped" ? "stopped" : "interrupted" });
        this.setStatus(this.userSpeaking ? "listening" : this.responseActive ? "thinking" : "listening", effects);
        break;
      case "response.function_call_arguments.done": {
        if (raw.name !== BOARD_TOOL_NAME) break;
        const callId = String(raw.call_id ?? "");
        const card = parseBoardToolArguments(String(raw.arguments ?? ""));
        const accepted = Boolean(card) && boardCardAllowed(this.cards.length) && this.cards.length < this.boardCardMax;
        if (card && accepted) {
          this.cardSeq += 1;
          const full: BoardCard = { id: `card_${this.cardSeq}`, ...card };
          const anchor = [...this.turns].reverse().find((entry) => entry.role === "assistant" && entry.text.trim())
            ?? [...this.turns].reverse().find((entry) => entry.text.trim());
          this.cards.push({ ...full, afterTurnId: anchor?.id ?? null });
          effects.push({ type: "card", card: full });
        }
        if (callId) {
          effects.push({
            type: "send",
            event: {
              type: "conversation.item.create",
              item: { type: "function_call_output", call_id: callId, output: boardToolOutput(Boolean(card && accepted)) },
            },
          });
        }
        if (typeof raw.response_id === "string") this.continueAfter.add(raw.response_id);
        break;
      }
      case "response.done": {
        this.responseActive = false;
        const response = raw.response as { id?: unknown; usage?: unknown; output?: unknown } | undefined;
        this.addResponseUsage(response?.usage);
        const id = typeof response?.id === "string" ? response.id : "";
        if (id && id === this.currentResponseId) this.currentResponseId = null;
        if (id && this.discard.delete(id)) {
          // Hiç duyulmamış cevap: satırı konuşmadan çıkar (öğrencinin cümleleri kalır).
          const output = Array.isArray(response?.output) ? (response.output as { id?: unknown; type?: unknown }[]) : [];
          for (const item of output) {
            if (item?.type === "message" && typeof item.id === "string") {
              effects.push({ type: "send", event: { type: "conversation.item.delete", item_id: item.id } });
              // Duyulmamış söz kayda da girmez (sohbete yazılmaz).
              const turn = this.turns.find((entry) => entry.id === item.id && entry.role === "assistant");
              if (turn) {
                turn.text = "";
                turn.final = true;
              }
              this.truncated.add(item.id);
            }
          }
          if (!this.outputPlaying && !this.userSpeaking) this.setStatus("listening", effects);
          break;
        }
        // Araçtan sonra konuşma sürsün (öğrenci bu arada konuşmaya başlamadıysa).
        if (id && this.continueAfter.delete(id) && !this.userSpeaking) {
          effects.push({ type: "send", event: { type: "response.create" } });
          this.responseActive = true;
        } else if (!this.outputPlaying && !this.userSpeaking) {
          this.setStatus("listening", effects);
        }
        break;
      }
      default:
        break;
    }
    return effects;
  }

  private addResponseUsage(raw: unknown) {
    if (!raw || typeof raw !== "object") return;
    const usage = raw as {
      input_token_details?: {
        text_tokens?: unknown;
        audio_tokens?: unknown;
        image_tokens?: unknown;
        cached_tokens?: unknown;
        cached_tokens_details?: { text_tokens?: unknown; audio_tokens?: unknown; image_tokens?: unknown };
      };
      output_token_details?: { text_tokens?: unknown; audio_tokens?: unknown };
      input_tokens?: unknown;
      output_tokens?: unknown;
    };
    const input = usage.input_token_details ?? {};
    const cached = input.cached_tokens_details;
    const cachedText = cached ? num(cached.text_tokens) : num(input.cached_tokens);
    const cachedAudio = cached ? num(cached.audio_tokens) : 0;
    const cachedImage = cached ? num(cached.image_tokens) : 0;
    const textIn = usage.input_token_details ? num(input.text_tokens) : num(usage.input_tokens);
    this.usage.textIn += Math.max(0, textIn - cachedText);
    this.usage.audioIn += Math.max(0, num(input.audio_tokens) - cachedAudio);
    this.usage.imageIn += Math.max(0, num(input.image_tokens) - cachedImage);
    this.usage.cachedText += cachedText;
    this.usage.cachedAudio += cachedAudio;
    this.usage.cachedImage += cachedImage;
    const output = usage.output_token_details;
    this.usage.textOut += output ? num(output.text_tokens) : num(usage.output_tokens);
    this.usage.audioOut += output ? num(output.audio_tokens) : 0;
    this.usage.responses += 1;
  }

  private addTranscriptionUsage(raw: unknown) {
    if (!raw || typeof raw !== "object") return;
    const usage = raw as { type?: unknown; seconds?: unknown; input_tokens?: unknown; input_token_details?: { audio_tokens?: unknown } };
    if (usage.type === "duration") {
      this.usage.transcribeAudio += Math.round(Number(usage.seconds ?? 0) * 10) || 0;
      return;
    }
    this.usage.transcribeAudio += num(usage.input_token_details?.audio_tokens) || num(usage.input_tokens);
  }

  /** /end gövdesi: boş satırlar düşer, kartın bağlandığı satırın dizini yeni listeye göre. */
  transcriptForEnd(): {
    turns: RealtimeTranscriptTurn[];
    cards: { kind: BoardCard["kind"]; title: string; body: string; afterTurn?: number }[];
  } {
    const kept = this.turns.filter((turn) => turn.text.trim());
    const indexOf = new Map(kept.map((turn, index) => [turn.id, index] as const));
    return {
      turns: kept.map((turn) => ({ role: turn.role, text: turn.text.trim() })),
      cards: this.cards.map((card) => {
        const index = card.afterTurnId != null ? indexOf.get(card.afterTurnId) : undefined;
        return { kind: card.kind, title: card.title, body: card.body, ...(index != null ? { afterTurn: index } : {}) };
      }),
    };
  }

  /** En az bir söz duyuldu ya da ses çaldı (bağlantı gerçekten kuruldu). */
  get heard(): boolean {
    return this.usage.responses > 0 || this.turns.some((turn) => turn.text.trim());
  }
}
