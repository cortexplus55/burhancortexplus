"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { OperationCost } from "@/components/credits/operation-cost";
import { Markdown } from "@/components/markdown";
import { duringChat, readChatReply } from "@/lib/chat/read-chat-reply";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { studentSafeText } from "@/lib/learning/student-safe-text";

export function PodcastQuestion({ sentence, chapter }: { sentence: string; chapter: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<"credits" | "failed" | null>(null);
  const [asking, setAsking] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const ids = useRef(new Map<string, string>());
  useEffect(() => () => pending.current?.abort(), []);

  async function ask() {
    if (pending.current) return;
    const message = [
      "Podcast dinlerken şu cümlede durdum. Kısaca, tek örnekle açıklar mısın?",
      JSON.stringify({ bölüm: chapter, cümle: sentence }),
      question.trim(),
    ].filter(Boolean).join("\n");
    const operationId = ids.current.get(message) ?? crypto.randomUUID();
    ids.current.set(message, operationId);
    const controller = new AbortController();
    pending.current = controller;
    const timeout = setTimeout(() => controller.abort(), 90_000);
    setAsking(true);
    setError(null);
    try {
      const response = await duringChat(controller.signal, fetch("/api/ai/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        signal: controller.signal, body: JSON.stringify({ message, operationId }),
      }));
      if (!response.ok) {
        setError(response.status === 402 ? "credits" : "failed");
        return;
      }
      const result = await readChatReply(response, controller.signal, () => {});
      setAnswer(result.content);
    } catch {
      setError("failed");
    } finally {
      clearTimeout(timeout);
      pending.current = null;
      setAsking(false);
    }
  }

  return (
    <div className="cp-pod-question">
      <blockquote>{studentSafeText(sentence)}</blockquote>
      {answer ? (
        <article aria-live="polite"><Markdown content={answer} variant="parity" /></article>
      ) : (
        <form onSubmit={(event) => { event.preventDefault(); void ask(); }}>
          <label>
            Sorun varsa ekle
            <textarea value={question} onChange={(event) => setQuestion(event.target.value)}
              placeholder="Burada neden böyle oluyor?" maxLength={800} rows={2} disabled={asking} />
          </label>
          {error ? <p role="alert">{error === "credits"
            ? <>Kredin yetmedi. <Link href="/krediler">Kredilerimi gör</Link></>
            : "Yanıt alınamadı. Aynı soruyu yeniden deneyebilirsin."}</p> : null}
          <OperationCost price={CREDIT_COSTS.chat_message} />
          <button className="cp-pod-script-btn" type="submit" disabled={asking}>
            {asking ? "Bilge yanıtlıyor…" : `Açıkla · ${CREDIT_COSTS.chat_message} Kredi`}
          </button>
        </form>
      )}
    </div>
  );
}
