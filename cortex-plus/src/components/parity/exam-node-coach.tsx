"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowUp, GraduationCap } from "lucide-react";
import { CreditGate } from "@/components/paywall/credit-gate";
import type { ReviewTarget } from "@/lib/learning/mock-exam/coach";
import { Markdown } from "@/components/markdown";
import "@/styles/node-coach.css";

/**
 * `q`: mesajın ait olduğu sorunun sırası (8 Kasım 2026). Eksikse ilk soru sayılır (eski oturum kayıtları).
 * `marker` eski sürümün ayraç satırıydı; artık yazılmıyor, okunursa gösterilmez.
 */
export type CoachMessage = { role: "user" | "assistant" | "marker"; content: string; q?: number; teacher?: string };

/** Hızlı istekler: öğrenci ne isteyeceğini yazmak zorunda kalmasın. İlk düğmenin adı testlerde ve ipucu sayımında. */
export const COACH_ASKS = [
  { label: "Bilmiyorum, sen anlat", message: "Bilmiyorum, sen anlat." },
  { label: "Bir ipucu ver", message: "Cevabı söyleme, yalnız bir ipucu ver." },
  { label: "Örnekle anlat", message: "Bunu başka bir örnekle anlatır mısın?" },
] as const;

function questionOf(message: CoachMessage): number {
  return typeof message.q === "number" ? message.q : 0;
}

/** Yalnız bu sorunun konuşması modele gider (son 12 ileti). */
export function threadFor(messages: CoachMessage[], questionIndex: number): { role: "user" | "assistant"; content: string }[] {
  return messages
    .filter((message): message is CoachMessage & { role: "user" | "assistant" } => message.role !== "marker")
    .filter((message) => questionOf(message) === questionIndex)
    .map(({ role, content }) => ({ role, content }))
    .slice(-12);
}

/**
 * Test ve kart oturumundaki eğitmen (8 Kasım 2026 yeniden tasarım). Her soru kendi sohbetini görür: sonraki soruya
 * geçince önceki konuşma ekrandan kalkar (geri dönülürse yine görünür) ve modele de yalnız bu sorunun konuşması gider.
 * Önceden bütün oturum tek akıştaydı; öğrenci yeni soruda eski cevapları okuyordu.
 */
export function ExamNodeCoach({
  prepId,
  nodeId,
  itemText,
  review,
  returnPath,
  onUsed,
  messages,
  onMessagesChange,
  questionIndex,
  embedded = false,
  teacherName = "Bilge",
}: {
  /**
   * "Eğitmene Sor" çekmecesinin içinde (29 Kasım 2026): başlığı çekmece taşır; burada yalnız tek satırlık açıklama,
   * konuşma çekmecenin yüksekliğini doldurur, hızlı istekler ve yazma alanı altta.
   */
  embedded?: boolean;
  teacherName?: string;
  prepId: string;
  returnPath: string;
  /**
   * Eğitmen cevap verdi (20 Ekim 2026). Oturum, soru cevaplanmadan önce gelen yardımı "ipuçlu"
   * işaretler; o cevap bağımsız başarı sayılmaz. Hak yetmediğinde ya da hata olduğunda çağrılmaz.
   */
  onUsed?: () => void;
  /** Oturum boyunca durur; ekranda yalnız bu sorunun iletileri görünür. */
  messages: CoachMessage[];
  onMessagesChange: (update: CoachMessage[] | ((current: CoachMessage[]) => CoachMessage[])) => void;
  questionIndex: number;
} & (
  | { nodeId: string; itemText: string; review?: never }
  | { review: ReviewTarget; nodeId?: never; itemText?: never }
)) {
  const [input, setInput] = useState("");
  // Keep late replies, the typing indicator and failures tied to their own question.
  const scope = JSON.stringify([prepId, nodeId, review?.reviewId, questionIndex]);
  const active = useRef(scope);
  const sending = useRef(new Set<string>());
  const retries = useRef(new Map<string, { body: string; id: string }>());
  const [pending, setPending] = useState<string[]>([]);
  const loading = pending.includes(scope);
  const [reviewError, setReviewError] = useState("");
  const [paywall, setPaywall] = useState(false);
  const logRef = useRef<HTMLOListElement | null>(null);
  const thread = messages.filter((message) => message.role !== "marker" && questionOf(message) === questionIndex);

  const reviewFirst = review ? thread[0] : undefined;
  const previousPage = useRef<{scope:string;first?:CoachMessage;length:number} | null>(null);

  // Soru değişince yarım yazılmış mesaj da gider.
  useEffect(() => {
    active.current = scope;
    setInput("");
    setPaywall(false);
    setReviewError("");
    return () => { active.current = ""; };
  }, [scope]);

  useEffect(() => {
    const log = logRef.current;
    const prior = previousPage.current;
    previousPage.current = {scope,first:reviewFirst,length:thread.length};
    if (!log) return;
    // Show the newly requested earlier turns, not the latest reply again.
    if (reviewFirst && prior?.scope===scope && prior.first && prior.first!==reviewFirst && thread.length>prior.length) {
      log.scrollTop = 0;
      return;
    }
    // Uzun açıklamanın ilk satırını göster. Kısa turda öğrenci sorusu da görünür kalır.
    const last = log.lastElementChild;
    if (!last || loading) {
      log.scrollTop = log.scrollHeight;
      return;
    }
    const offset = last.getBoundingClientRect().top - log.getBoundingClientRect().top;
    log.scrollTop = Math.min(log.scrollHeight - log.clientHeight, log.scrollTop + offset);
  }, [thread.length, loading, scope, reviewFirst]);

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || loading || sending.current.has(scope)) return;
    sending.current.add(scope);
    setReviewError("");
    const user: CoachMessage = { role: "user", content: clean, q: questionIndex };
    const next = [...messages, user];
    onMessagesChange((current) => [...current, user]);
    setInput("");
    setPending((current) => [...current, scope]);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 120_000);
    let delivered = false;
    try {
      const payload = { prepId, ...(review ? { review } : { nodeId, itemText }), messages: threadFor(next, questionIndex) };
      const body = JSON.stringify(payload);
      const prior = retries.current.get(scope);
      const requestId = prior?.body === body ? prior.id : globalThis.crypto?.randomUUID?.();
      if (requestId) retries.current.set(scope, { body, id: requestId });
      const res = await fetch("/api/learning/exam-prep/coach", {
        method: "POST",
        signal: abort.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId }),
      });
      if (review && (res.status === 409 || res.status === 402)) {
        retries.current.delete(scope);
        if (active.current === scope) setReviewError(res.status === 409
          ? "Denemen güncellendi. İncelemeyi yenileyip tekrar dene." : "Bu mesaj için yeterli kredin yok.");
        return;
      }
      if (res.status === 402) {
        retries.current.delete(scope);
        if (active.current === scope) setPaywall(true);
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.ok === false || typeof data?.reply !== "string" ||
          !data.reply.trim() || data.reply.length > 2200) {
        if (review && active.current === scope) setReviewError("Bilge yanıtlayamadı. Mesajını tekrar gönderebilirsin.");
        else if (active.current === scope) toast.error("Eğitmen yanıtlayamadı. Mesajını tekrar gönderebilirsin.");
        return;
      }
      retries.current.delete(scope);
      delivered = true;
      onMessagesChange((current) => {
        const index = current.indexOf(user);
        if (index === -1) return current;
        const reply: CoachMessage = { role: "assistant", content: data.reply.trim(), q: questionIndex };
        return [...current.slice(0, index + 1), reply, ...current.slice(index + 1)];
      });
      if (!data.safety && data.creditsUsed !== 0) onUsed?.();
    } catch {
      if (review && active.current === scope) setReviewError("Bağlantı kesildi. Mesajını tekrar gönderebilirsin.");
      else if (active.current === scope) toast.error("Bağlantı kesildi. Mesajını tekrar gönderebilirsin.");
    } finally {
      clearTimeout(timer);
      sending.current.delete(scope);
      setPending((current) => current.filter((key) => key !== scope));
      if (!delivered) {
        onMessagesChange((current) => current.filter((message) => message !== user));
        if (active.current === scope) setInput((current) => current || clean);
      }
    }
  }

  return (
    <section {...studioScreen(38)} className={embedded ? "cp-exam-coach cp-exam-coach--embedded" : "cp-exam-coach"} aria-label="Eğitmen">
      {embedded ? (
        !thread.length && !loading ? <p className="cp-coach-intro">{review ? "Hangi adımı birlikte inceleyelim?" : "Nerede takıldın? Cevabı vermeden birlikte ilerleyelim."}</p> : null
      ) : (
        <header className="cp-coach-head">
          <span className="cp-coach-avatar" aria-hidden>
            <GraduationCap className="h-4 w-4" />
          </span>
          <span className="cp-coach-head-text">
            <strong>Eğitmen</strong>
            <span>Soru {questionIndex + 1} hakkında sor; cevabı söylemeden adım adım anlatır.</span>
          </span>
        </header>
      )}

      {thread.length || loading ? (
        <ol className="cp-exam-coach-log" ref={logRef} aria-live="polite">
          {thread.map((msg, index) => (
            <li key={`${msg.role}-${index}`} className={`cp-exam-coach-msg cp-exam-coach-msg--${msg.role}`}>
              <em>{msg.role === "user" ? "Sen" : review ? msg.teacher ?? teacherName : "Eğitmen"}</em>
              {msg.role === "assistant" ? (
                <div className="cp-coach-bubble">
                  <Markdown content={msg.content} variant="parity" />
                </div>
              ) : (
                <p className="cp-coach-bubble">{msg.content}</p>
              )}
            </li>
          ))}
          {loading ? (
            <li className="cp-exam-coach-msg cp-exam-coach-msg--assistant" role="status">
              <em>Eğitmen</em>
              <span className="cp-coach-typing" aria-label="Eğitmen yazıyor">
                <span />
                <span />
                <span />
              </span>
            </li>
          ) : null}
        </ol>
      ) : null}

      {review && reviewError && <p role="alert">{reviewError}</p>}
      <div className="cp-coach-asks" role="group" aria-label="Hızlı istekler">
        {COACH_ASKS.map((ask, i) => (
          <button key={ask.label} type="button" className="cp-exam-coach-chip" aria-label={ask.label} disabled={loading} onClick={() => void send(ask.message)}>
            {embedded ? ["Anlat", "İpucu", "Örnek"][i] : ask.label}
          </button>
        ))}
      </div>

      <form
        className="cp-exam-coach-form"
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
      >
        <textarea
          value={input}
          rows={1}
          maxLength={2000}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send(input);
            }
          }}
          placeholder="Eğitmene yaz"
          aria-label="Eğitmene yaz"
        />
        <button type="submit" disabled={loading || !input.trim()} aria-label="Gönder">
          <ArrowUp className="h-4 w-4" aria-hidden />
        </button>
      </form>

      <CreditGate
        open={paywall}
        onOpenChange={setPaywall}
        message="Eğitmen sohbeti için kullanım hakkın doldu."
        returnPath={returnPath}
        // Ders içi yardım ücretsizde derse dahil; dolan, günlük adım sınırı (gece yarısı).
        meter="included"
      />
    </section>
  );
}
