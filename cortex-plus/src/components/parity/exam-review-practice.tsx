"use client";

import { useEffect, useState } from "react";
import { RichBody } from "@/components/parity/lesson-rich-text";
import "@/styles/exam-focus-review.css";

export type PracticeExample = { prompt: string; options: string[] };
export function NewPractice({ examId, firstQuestionId, lesson, example }: {
  examId: string; firstQuestionId: string; lesson?: string | null; example: PracticeExample;
}) {
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [result, setResult] = useState<{ correct: boolean; explanation?: string } | null>(null);
  async function check() {
    if (!choice || busy || result) return;
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/learning/exam/review-actions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "practice", examId, firstQuestionId, answer: { prompt: example.prompt, choice } }),
      });
      if (!response.ok) setError(true);
      else setResult(await response.json());
    } catch { setError(true); } finally { setBusy(false); }
  }
  return (
    <section className="er-card er-practice">
      {lesson && <div className="er-reason"><h3>Kısa hatırlatma</h3><RichBody text={lesson} inline /></div>}
      <p className="er-notice">Yeni soru · Deneme puanın değişmez.</p>
      <h2><RichBody text={example.prompt} inline /></h2>
      <div className="er-options">{example.options.map((text, i) => (
        <button type="button" key={text} disabled={busy || !!result} className="er-option" aria-pressed={text === choice}
          onClick={() => setChoice(text)}>
          <span className="er-letter">{String.fromCharCode(65 + i)}</span><RichBody text={text} inline />
        </button>
      ))}</div>
      {result ? <div className="er-reason" role="status">
        <h3>{result.correct ? "Doğru" : "Yanlış"}</h3>
        {result.explanation && <RichBody text={result.explanation} inline />}
      </div> : <button className="er-plan" type="button" disabled={!choice || busy} onClick={() => void check()}>
        {busy ? "Kontrol ediliyor…" : "Kontrol et"}
      </button>}
      {error && <p role="status">Yanıt kontrol edilemedi. Tekrar dene.</p>}
    </section>
  );
}

export type DeferredReview = { examId: string; firstQuestionId: string };

export function DeferredPractice({ prepId, review }: { prepId: string; review: DeferredReview }) {
  const { examId, firstQuestionId } = review;
  const [example, setExample] = useState<(PracticeExample & { lesson?: string }) | null | undefined>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/learning/exam/review-actions", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "practice", examId, firstQuestionId }),
          signal: controller.signal,
        });
        const data = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) setExample(typeof data?.prompt === "string" &&
          Array.isArray(data.options) && data.options.length > 1 ? data : null);
      } catch { if (!controller.signal.aborted) setExample(null); }
    }
    void load();
    return () => controller.abort();
  }, [examId, firstQuestionId]);
  if (example === undefined) return <p role="status">Kayıtlı örnekler kontrol ediliyor…</p>;
  if (!example) return <>
    <p>Şu anda farklı bir soru yok. Kredi kullanılmadı.</p>
    <a className="cp-exam-continue" href={`/deneme-sinavlari/${prepId}/deneme/${examId}/incele?filtre=yanlis`}>
      Kayıtlı soruları incele
    </a>
  </>;
  return <div className="er-focus w-full text-left">
    <NewPractice examId={examId} firstQuestionId={firstQuestionId} lesson={example.lesson} example={example} />
  </div>;
}
