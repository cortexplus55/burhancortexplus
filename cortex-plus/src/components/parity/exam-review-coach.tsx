"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2, X } from "lucide-react";
import { CREDIT_COSTS, tutorSpeechCreditsV2 } from "@/lib/credits/config";
import { singleExamKey } from "@/lib/learning/mock-exam/single-key";
import { tutorSpeechLines, TUTOR_TTS_MAX_INPUT } from "@/lib/speech/tutor-speech-lines";
import { playTutorVoice, primeTutorVoice } from "@/lib/teacher/tutor-voice";
import { safeTutorText } from "@/lib/teacher/tutor-behavior";
import { ExamNodeCoach, type CoachMessage } from "./exam-node-coach";
import { RichBody } from "./lesson-rich-text";

type Props = {
  teacherName?: string;
  initialReviews?: {id:string;keyFixed?:boolean}[];
  versions?: Record<string,string>;
  restored?: Record<string,CoachMessage[]> | null;
  open: boolean;
  onClose: () => void;
  examId: string;
  prepId: string;
  number?: number;
  question?: {
    id: string; question_text: string; options: string[]; question_type?: string | null;
    correct_answer: string | null; correct_answers?: string[] | null; model_answer?: string | null;
  };
  review?: {
    id: string; user_answer: string | null; explanation: string | null; pending?: boolean; keyFixed?: boolean;
  };
};

function Listen({ text }: { text: string }) {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const stop = useRef<() => void>(null);
  useEffect(() => () => { stop.current?.(); }, []);
  // Use one TTS request. Quote the higher tariff before playback. Cached
  // sentences and the older tariff can only reduce this amount.
  const chars = tutorSpeechLines(safeTutorText(text)).reduce((sum, line) => sum + line.length, 0);
  if (!chars || text.length > TUTOR_TTS_MAX_INPUT) return null;
  const max = Math.max(CREDIT_COSTS.tutor_speech, tutorSpeechCreditsV2(chars));
  return <>
    <button className="er-compare" type="button" onClick={() => {
      if (playing) { stop.current?.(); setPlaying(false); return; }
      setError("");
      setPlaying(true);
      primeTutorVoice();
      stop.current = playTutorVoice(text, {
        singleRequest: true,
        onEnd: () => setPlaying(false),
        onProblem: problem => {
          setPlaying(false);
          setError(problem === "insufficient_credits" ? "Ses için yeterli kredin yok." : "Ses açılamadı. Yazılı açıklama tahtada.");
        },
      });
    }}><Volume2 size={17} aria-hidden /> {playing ? "Sesi durdur" : "Dinle · en çok " + max + " kredi"}</button>
    {error && <p role="alert">{error}</p>}
  </>;
}

export default function ReviewCoach({ versions, restored, initialReviews, teacherName="Bilge", open, onClose, prepId, examId, number, question, review }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [history, setHistory] = useState<Record<string, CoachMessage[]>>({});
  const visible = open && !!question && !!review && !review.pending;
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (visible && !node.open) node.showModal();
    if (!visible && node.open) node.close();
  }, [visible, review?.id]);
  const answer = question && (singleExamKey(question) ?? question.model_answer ?? question.correct_answer);
  const reviewId = review?.id, questionId = question?.id;
  const version = reviewId && versions?.[reviewId];
  const scope = JSON.stringify([reviewId, questionId, !!review?.keyFixed, answer, version]);
  const [pages,setPages] = useState<Record<string,{before:string;beforeId:string}|undefined>>({});
  const [loadingOlder,setLoadingOlder] = useState("");
  const [olderError,setOlderError] = useState("");
  const [failure,setFailure] = useState("");
  const needsHistory = !!versions && history[scope] === undefined;
  const unchanged = initialReviews?.some(r=>r.id === reviewId && !!r.keyFixed === !!review?.keyFixed);
  useEffect(()=>{
    if (!visible || !needsHistory || !reviewId || !questionId || !version || !unchanged) return;
    const controller = new AbortController();
    const params = new URLSearchParams({prepId,examId,reviewId,questionId,version});
    setFailure("");
    void fetch("/api/learning/exam-prep/coach?"+params,{cache:"no-store",signal:controller.signal})
      .then(async response=>{
        const data = response.ok && await response.json();
        if (!Array.isArray(data.turns)) throw new Error("review_history_unavailable");
        if (!controller.signal.aborted) {
          setPages(current=>({...current,[scope]:data.older}));
          setHistory(current=>({...current,[scope]:data.turns}));
        }
      }).catch(()=>{ if (!controller.signal.aborted) setFailure(scope); });
    return ()=>controller.abort();
  },[visible,needsHistory,prepId,examId,reviewId,questionId,version,scope,unchanged]);
  if (!question || !review || review.pending || !number) return null;
  const saved = initialReviews?.some(r=>r.id === review.id && !!r.keyFixed === !!review.keyFixed)
    ? restored?.[review.id] : undefined;
  const messages = history[scope] ?? saved ?? [];
  const previous = pages[scope];
  async function loadOlder() {
    if (!previous || !examId || !reviewId || !questionId || !version || loadingOlder) return;
    setLoadingOlder(scope);
    setOlderError("");
    try {
      const params = new URLSearchParams({prepId,examId,reviewId,questionId,version,...previous});
      const result = await fetch("/api/learning/exam-prep/coach?"+params,{cache:"no-store"});
      const data = result.ok && await result.json();
      if (!Array.isArray(data.turns)) throw new Error("review_history_unavailable");
      setPages(current=>({...current,[scope]:data.older}));
      setHistory(current=>({...current,[scope]:[...data.turns,...(current[scope] ?? [])]}));
    } catch { setOlderError(scope); }
    finally { setLoadingOlder(""); }
  }
  const last = messages.findLast(message => message.role === "assistant");
  const summary = [
    review.user_answer ? "Yanıtın " + review.user_answer : "Bu soruyu boş bıraktın.",
    answer && "Doğru yanıt " + answer, review.explanation !== answer && review.explanation,
  ].filter(Boolean).join("\n");
  const audio = last?.content || summary;
  return (
    <dialog ref={dialog} className="er-tools er-teacher" aria-label={teacherName+' · Soru ' + number}
      onClose={event => { if (!event.currentTarget.open) onClose(); }}>
      <div>
        <header><h3>{teacherName} · Soru {number}</h3>
          <button type="button" aria-label="İncelemeye dön" onClick={() => dialog.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </header>
        <details key={scope} className="er-detail" open>
          <summary>Soru ve yanıtın</summary>
          <p><RichBody text={question.question_text} inline /></p>
          {question.options?.length > 0 && <ol type="A">
            {question.options.map((option, i) => <li key={i}><RichBody text={option} inline /></li>)}
          </ol>}
          <p>{review.user_answer ? <>Yanıtın · <RichBody text={review.user_answer} inline /></> : "Boş bıraktın."}</p>
        </details>
        <section className="er-board" aria-label="Çözüm tahtası">
          {!last && <>
            {answer && <p>Doğru yanıt · <RichBody text={answer} inline /></p>}
            {review.explanation && review.explanation !== answer && <p><RichBody text={review.explanation} inline /></p>}
          </>}
          {previous && unchanged && <>
            <button type="button" className="min-h-11" onClick={()=>void loadOlder()} disabled={!!loadingOlder}>
              {loadingOlder===scope ? "Yükleniyor…" : "Önceki mesajları göster"}
            </button>
            {olderError===scope && <p role="alert">Önceki mesajlar yüklenemedi. Tekrar deneyebilirsin.</p>}
          </>}
          {restored === null || (needsHistory && (failure === scope || !version || !unchanged)) ? <p role="alert">Önceki konuşmayı kontrol edemedim. Yeni mesajdan önce incelemeyi yenile.</p> :
          needsHistory ? <p role="status">Konuşman yükleniyor…</p> : <ExamNodeCoach embedded teacherName={teacherName} prepId={prepId} review={{ examId, reviewId: review.id, questionId: question.id }}
            returnPath={'/deneme-sinavlari/' + prepId + '/deneme/' + examId + '/incele'}
            messages={messages} questionIndex={0}
            onMessagesChange={change => setHistory(current => ({
              ...current, [scope]: typeof change === "function" ? change(current[scope] ?? saved ?? []) : change,
            }))} />}
        </section>
        <div className="er-coach-fee">
          <span>Yeni mesaj · {CREDIT_COSTS.chat_message} kredi</span>
          {visible && audio && <Listen key={audio} text={audio} />}
        </div>
      </div>
    </dialog>
  );
}
