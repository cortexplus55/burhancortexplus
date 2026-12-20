import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";
import { acceptsOpus, openOpus } from "./voice-opus-client";

/*
  Tur ucunun istemcisi (4 Aralık 2026): multipart gövdeyi gönderir, NDJSON akışını satır satır okur ve her olayı geldiği
  an iletir. İstek kesilince (araya girme, Durdur) okuma da durur. HTTP hatası (`TurnHttpError`) gövdesindeki ret koduyla
  fırlar; ağ hatası olduğu gibi fırlar (yeniden denemeyi konuşma yönetir).
*/

export class TurnHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    readonly body: Record<string, unknown> | null,
  ) {
    super(`turn_http_${status}`);
  }
}

export async function postVoiceTurn(input: {
  fetch: typeof fetch;
  url: string;
  body: FormData;
  prepared?: Response | null;
  beforeRead?: () => Promise<void>;
  signal: AbortSignal;
  onEvent: (event: VoiceTurnEvent) => void;
  onSamples?: (index: number, samples: Int16Array) => void;
}): Promise<{ events: number }> {
  if (input.signal.aborted) return { events: 0 };
  if (input.onSamples && input.body.get("stream") === "1" && await acceptsOpus()) input.body.set("codec", "opus");
  if (input.signal.aborted) return { events: 0 };
  const response = input.prepared ?? await input.fetch(input.url, { method: "POST", body: input.body, signal: input.signal });
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    const code = typeof data?.code === "string" ? data.code : typeof data?.error === "string" ? data.error : null;
    throw new TurnHttpError(response.status, code, data);
  }
  if (input.beforeRead) {
    await input.beforeRead();
    if (input.signal.aborted) {
      await response.body?.cancel().catch(() => undefined);
      return { events: 0 };
    }
  }
  let events = 0;
  let terminal = false;
  let opus: ReturnType<typeof openOpus> | undefined;
  const handle = async (line: string) => {
    if (input.signal.aborted || terminal) return;
    const text = line.trim();
    if (!text) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return;
    }
    if (parsed && typeof parsed === "object" && typeof (parsed as { t?: unknown }).t === "string") {
      events += 1;
      const event = parsed as VoiceTurnEvent;
      if (event.t === "opus") {
        opus ??= openOpus(samples => {
          if (!input.signal.aborted) input.onSamples?.(event.index, samples);
        });
        opus.push(event.packets);
        return;
      }
      if (event.t === "audio" && opus) {
        if (!await opus.finish()) event.failed = true;
        opus = undefined;
        if (input.signal.aborted) return;
      }
      terminal = event.t === "done" || event.t === "error";
      input.onEvent(event);
    }
  };
  const body = response.body;
  if (!body) {
    try {
      for (const line of (await response.text()).split("\n")) await handle(line);
    } finally {
      opus?.close();
    }
    return { events };
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  // Bazı WebView sürümleri fetch iptalinde açık okuma isteğini bekletiyor.
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  input.signal.addEventListener("abort", cancel, { once: true });
  try {
    while (!terminal && !input.signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline !== -1 && !terminal && !input.signal.aborted) {
        await handle(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) await handle(buffer);
    return { events };
  } finally {
    input.signal.removeEventListener("abort", cancel);
    opus?.close();
    if (terminal || input.signal.aborted) cancel();
    reader.releaseLock();
  }
}
