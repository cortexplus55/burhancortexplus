import { describe, expect, it } from "vitest";
import { LIVE_HEADER, LIVE_TRAILER_MARK } from "@/lib/ai/chat-live";
import { duringChat, INCOMPLETE_REPLY, readChatReply } from "@/lib/chat/read-chat-reply";

function wire(text: string) {
  return new Response(new ReadableStream<Uint8Array>({
    start(sink) {
      for (const byte of new TextEncoder().encode(text)) sink.enqueue(Uint8Array.of(byte));
      sink.close();
    },
  }), { headers: { [LIVE_HEADER]: "1" } });
}

const outcome = (response: Response) =>
  readChatReply(response, new AbortController().signal, () => undefined)
    .then(() => "success", (e: Error) => e.message);

describe("Yazılı sohbet kesildiğinde", () => {
  it("Türkçe karakteri ve denetim kuyruğunu bayt bayt okur, yalnız kesin cevabı tamamlar", async () => {
    const final = { content: "Isı aktarılır.", messageId: "son", conversationId: "konuşma" };
    const drafts: string[] = [];
    const response = wire("Sıcaklık…" + LIVE_TRAILER_MARK + JSON.stringify(final));
    const reply = await readChatReply(response, new AbortController().signal, text => drafts.push(text));
    expect(drafts.at(-1)).toBe("Sıcaklık…");
    expect(drafts.some(t => t.includes(LIVE_TRAILER_MARK) || t.includes("�"))).toBe(false);
    expect(reply).toEqual({ content: final.content, trailer: final });
  });

  it.each(["", "yarım", "yanıt" + LIVE_TRAILER_MARK + "{", LIVE_TRAILER_MARK + "{}",
    LIVE_TRAILER_MARK + '{"content":""}', LIVE_TRAILER_MARK + '{"content":42}'])(
    "tamamlanmamış canlı akışı başarı saymaz · %#", async text => {
      expect(await outcome(wire(text))).toBe(INCOMPLETE_REPLY);
    });

  it("sunucunun geri çektiği taslağı veya bozuk normal yanıtı oynatmaz", async () => {
    const message = "Bağlantı kesildi. Yeniden dene.";
    const broken = wire("Taslak" + LIVE_TRAILER_MARK + JSON.stringify({ content: message, error: true }));
    expect(await outcome(broken)).toBe(message);
    expect(await outcome(new Response(" "))).toBe(INCOMPLETE_REPLY);
    expect(await outcome(new Response(Uint8Array.of(65, 195)))).toBe(INCOMPLETE_REPLY);
    expect(await outcome(new Response("<html>Giriş</html>", { headers: { "Content-Type": "text/html" } }))).toBe(INCOMPLETE_REPLY);
    expect(await outcome(new Response("Sağlam cevap."))).toBe("success");
  });

  it("yanıt başlamazsa durdurma isteği, ağ geri dönmeden beklemeyi bitirir", async () => {
    const controller = new AbortController();
    const sent = duringChat(controller.signal, new Promise<never>(() => undefined)).catch((e: Error) => e.name);
    controller.abort();
    expect(await sent).toBe("AbortError");
  });

  it("bağlantı sessiz kalırsa okuyucuyu durdurur ve kilidi bırakır", async () => {
    const controller = new AbortController();
    let cancelled = false;
    const response = new Response(new ReadableStream({ cancel() { cancelled = true; } }));
    const reading = readChatReply(response, controller.signal, () => undefined).then(() => "success", () => "stopped");
    controller.abort();
    expect(await reading).toBe("stopped");
    expect(cancelled).toBe(true);
    expect(response.body?.locked).toBe(false);
  });
});
