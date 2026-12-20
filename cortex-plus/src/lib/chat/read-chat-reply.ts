import { LIVE_HEADER, splitLiveBody } from "../ai/chat-live";

export const INCOMPLETE_REPLY = "Yanıt bu sefer tamamlanamadı. Aynı soruyu yeniden deneyebilirsin.";

// Bazı WebView'lerde bağlantı koptuğunda fetch veya read() sinyale rağmen bekliyor.
export function duringChat<T>(signal: AbortSignal, pending: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(new DOMException("Durduruldu", "AbortError"));
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) stop();
    pending.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

/** Canlı taslak yalnız gösterim içindir. Okuma, özet ve kimlikler kesin metni bekler. */
export async function readChatReply(response: Response, signal: AbortSignal, draft: (value: string) => void) {
  if (!response.body || /^\s*(?:text\/html|application\/json)\b/i.test(response.headers.get("Content-Type") ?? "")) {
    throw new Error(INCOMPLETE_REPLY);
  }
  const live = response.headers.get(LIVE_HEADER) === "1";
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let raw = "";
  let last = "";
  try {
    for (;;) {
      const chunk = await duringChat(signal, reader.read());
      if (signal.aborted) throw new DOMException("Durduruldu", "AbortError");
      if (chunk.done) break;
      raw += decoder.decode(chunk.value, { stream: true });
      const visible = live ? splitLiveBody(raw).draft : raw;
      if (visible !== last) draft(visible);
      last = visible;
    }
    raw += decoder.decode();
  } catch {
    void reader.cancel().catch(() => undefined);
    throw new Error(INCOMPLETE_REPLY);
  } finally {
    reader.releaseLock();
  }
  const trailer = live ? splitLiveBody(raw).trailer : null;
  if (live && (!trailer || typeof trailer.content !== "string")) throw new Error(INCOMPLETE_REPLY);
  const content = trailer?.content ?? raw;
  if (!content.trim()) throw new Error(INCOMPLETE_REPLY);
  if (trailer?.error) throw new Error(content);
  return { content, trailer };
}
