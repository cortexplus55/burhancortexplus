"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchWithRetry, SAVE_RETRY_DELAYS_MS, SAVE_TIMEOUT_MS } from "@/lib/learning/retry-fetch";

type Payload = Record<string, unknown>;
type Prompt = { title: string; reason: string; cancelled?: boolean; challenge?: string };
type Ticket = { examId: string; runnerId: string; lease: string; sequence: number };

function tabId(examId: string) {
  const key = `cp:exam-tab:${examId}`;
  const id = crypto.randomUUID();
  try {
    const old = sessionStorage.getItem(key);
    if (old && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(old)) return old;
    sessionStorage.setItem(key, id);
  } catch { /* Gizli tarayıcıda yalnız açık sayfa kullanılır. */ }
  return id;
}

/** Kilit sadece sunucunun verdiği işlem anahtarıyla yazılır. Birleşme kararı cihaz saatine bırakılmaz. */
export function useExamDevice() {
  const router = useRouter();
  const ticket = useRef<Ticket | null>(null);
  const pending = useRef(false);
  const blocked = useRef(false);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [opening, setOpening] = useState(false);

  function interrupt(payload: Payload, examId: string, prepId: string | null) {
    if (!["conflict", "completed", "locked", "restart", "recheck", "exam_voided"].includes(String(payload.code))) return false;
    blocked.current = true;
    ticket.current = null;
    if (payload.code === "exam_voided") {
      setPrompt({ title: "Bu denemede geçerli soru kalmadı", cancelled: true,
        reason: "Geçersiz sorular çıkarıldı. Yeni bir puan hesaplanmadı." });
    } else if (payload.code === "completed" && prepId) {
      router.push(`/deneme-sinavlari/${prepId}/sonuc?examId=${examId}`);
    } else if (payload.code === "conflict" && typeof payload.challenge === "string") {
      setPrompt({
        challenge: payload.challenge,
        title: "Deneme başka bir cihazda açık",
        reason: "Yalnızca kaydedilen yanıtların aktarılır. Diğer cihazda bekleyen yanıtların varsa önce orada kaydet. Burada devam edince diğer cihazdan yanıt gönderilemez. Sınavın bitiş saati değişmez.",
      });
    } else if (payload.code === "recheck") {
      setPrompt({
        title: "Teslim durumu doğrulanamadı",
        reason: "Önce kaydı kontrol edelim. Teslim alındıysa aynı yanıtlarla değerlendirmeye devam edeceğiz.",
      });
    } else {
      setPrompt({
        title: payload.code === "locked" ? "Yanıtların değerlendiriliyor" : "Denemeyi yeniden aç",
        reason: "Yanıtlarını koruyoruz. Kaydı tekrar kontrol edebilirsin.",
      });
    }
    return true;
  }

  async function open(examId: string, prepId: string | null, challenge?: string) {
    if (pending.current) return null;
    pending.current = true;
    setOpening(true);
    try {
      const runnerId = tabId(examId);
      const response = await fetchWithRetry("/api/learning/exam/session?action=start", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examId, runnerId, challenge }),
      }, { timeoutMs: SAVE_TIMEOUT_MS, retryDelaysMs: SAVE_RETRY_DELAYS_MS });
      const data: Payload = await response.json();
      if (!response.ok) {
        if (interrupt(data, examId, prepId)) return null;
        throw new Error("session");
      }
      ticket.current = { examId, runnerId, lease: String(data.lease ?? ""), sequence: 0 };
      blocked.current = false;
      setPrompt(null);
      return data;
    } finally {
      pending.current = false;
      setOpening(false);
    }
  }

  function next(examId: string) {
    const t = ticket.current;
    if (!t || t.examId !== examId || blocked.current) return null;
    t.sequence += 1;
    return { runnerId: t.runnerId, lease: t.lease, sequence: t.sequence };
  }

  function panel(prepId: string | null, resume: (challenge?: string) => Promise<void>) {
    if (!prompt) return null;
    return (
      <section className="mock-exam-root mx-auto flex min-h-[65dvh] max-w-md flex-col justify-center p-5" role="alert" aria-live="polite">
        <h2 className="text-xl font-semibold">{prompt.title}</h2>
        <p className="mb-6 mt-3 text-sm leading-relaxed text-[color:var(--cp-muted)]">{prompt.reason}</p>
        {!prompt.cancelled && <button className="cp-exam-continue cp-exam-continue--primary min-h-12" type="button" disabled={opening}
          onClick={() => void resume(prompt.challenge)}>
          {opening ? "Kontrol ediliyor…" : prompt.challenge ? "Bu cihazda devam et" : "Tekrar kontrol et"}
        </button>}
        <button className={prompt.cancelled ? "cp-exam-continue cp-exam-continue--primary min-h-12" : "mt-2 min-h-12 text-sm"} type="button" disabled={opening}
          onClick={() => router.push(prepId ? `/deneme-sinavlari/${prepId}` : "/deneme-sinavlari")}>
          {prompt.challenge ? "Diğer cihazda kal" : "Denemelerime dön"}
        </button>
      </section>
    );
  }

  return { open, next, interrupt, blocked, prompt, panel, opening };
}
