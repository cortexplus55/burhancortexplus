"use client";

import { TeacherFace } from "@/components/chat/teacher-v3/teacher-face";
import { teacherCharacter, type TeacherCharacterId } from "@/lib/teacher/characters";
import type { ReactNode } from "react";
import { PdfSource } from "../pdf-source";
import { MessageActions, type Rating } from "@/components/chat/message-actions";
import { V3PathCard, V3SequenceOffer } from "@/components/chat/teacher-v3/teacher-v3-cards";
import { TeacherV3Turn } from "@/components/chat/teacher-v3/teacher-v3-turn";
import { SolutionView } from "@/components/learning/question-solver";
import type { ChatAction } from "@/lib/ai/chat-material-link";
import { displayUserText } from "@/lib/chat/chat-display";
import type { TutorStyle } from "@/lib/learning/tutor-style";
import type { SolveDone } from "@/lib/solve/solve-client";
import { MISTAKE_PENDING_LABEL, mistakeRunRequested } from "@/lib/teacher/mistake-run";
import { quickCheckAnswerPrompt } from "@/lib/teacher/quick-check";
import { v3PlainText } from "@/lib/teacher/v3-reply";

/*
  Öğretmen v3 sohbetinin mesaj listesi (P5 eki, 17 Aralık 2026): sohbet panelinden ayrıldı, davranış aynı. Panel
  durum ve istekleri tutar; bu bileşen yalnız çizer ve olayları geri verir. P5 bayrağı (`teacher_face`) açıkken
  öğretmen yanıtlarının başında küçük yüz (`face`) ve yanıt başına tek zengin kart (`oneCard`).
*/

/** Yalnız ekranda duran kart (kaydedilmez, modele gitmez): ders yolu onayı ya da çok sorulu sayfa teklifi. */
export type V3LocalCard =
  | { kind: "path"; text: string; action: ChatAction }
  | {
      kind: "sequence";
      key: string;
      line: string;
      /** Kalan soruların numaraları (kredi düşmeden önce gösterilir; Merkezi Kredi, 3 Aralık 2026). */
      numbers: string[];
      textMode: boolean;
      done: boolean;
      /** "Sohbette sor" seçilirse sohbete düz mesaj olarak giden metin (yalnız yazılı sorular). */
      originalText?: string;
    };

/** Listenin okuduğu mesaj alanları (panelin mesaj türü bunları taşır). */
export type V3ThreadMessage = {
  teacherId?: TeacherCharacterId;
  pdfSource?: string;
  role: "user" | "assistant";
  content: string;
  isError?: boolean;
  id?: string;
  rating?: Rating;
  solve?: SolveDone;
  solveImage?: string;
  solveLabel?: string;
  local?: boolean;
  streamed?: boolean;
  thoughtMs?: number;
  card?: V3LocalCard;
};

export function TeacherV3Messages({
  messages,
  loading,
  waitStartedAt,
  replyStyle,
  feedbackEnabled,
  speakingIndex,
  onSend,
  onRunSequence,
  onSequenceToChat,
  onRegenerate,
  onRate,
  onToggleSpeak,
  face = null,
  oneCard = false,
}: {
  messages: readonly V3ThreadMessage[];
  loading: boolean;
  waitStartedAt: number | null;
  replyStyle: TutorStyle;
  feedbackEnabled: boolean;
  speakingIndex: number | null;
  onSend: (text: string) => void;
  onRunSequence: (key: string, choice: "all" | { n: string }) => void;
  onSequenceToChat: (key: string, text: string) => void;
  onRegenerate: () => void;
  onRate: (index: number, rating: Rating) => void;
  onToggleSpeak: (index: number, content: string) => void;
  /** P5: öğretmen yanıtlarının başındaki küçük yüz (bayrak kapalıyken yok). */
  face?: ReactNode;
  /** P5: yanıt başına en çok bir zengin kart (bayrak kapalıyken yok). */
  oneCard?: boolean;
}) {
  const lastIndex = messages.length - 1;
  return (
    <>
      {messages.map((message, index) => {
      if (message.local) return null;
      if (message.card?.kind === "path") {
        return <V3PathCard key={index} text={message.card.text} action={message.card.action} />;
      }
      if (message.card?.kind === "sequence") {
        const card = message.card;
        return (
          <V3SequenceOffer
            key={index}
            line={card.line}
            numbers={card.numbers}
            busy={loading}
            done={card.done}
            textMode={card.textMode}
            onAll={() => onRunSequence(card.key, "all")}
            onPick={(n) => onRunSequence(card.key, { n })}
            onChat={card.originalText ? () => onSequenceToChat(card.key, card.originalText!) : undefined}
          />
        );
      }
      if (message.role === "user") {
        return (
          <div key={index} className="cx-v3-turn cx-v3-turn--student">
            <p className="cx-v3-bubble">{displayUserText(message.content)}</p>
          </div>
        );
      }
      if (message.isError) {
        return (
          <article key={index} className="cx-v3-turn cx-v3-turn--teacher" data-face={face ? "true" : undefined}>
            {face}
            <div className="cx-v3-error" role="alert">
              <p>{message.content}</p>
              {index === lastIndex && !loading ? (
                <button type="button" className="cx-v3-chip" onClick={onRegenerate}>
                  Tekrar dene
                </button>
              ) : null}
            </div>
          </article>
        );
      }
      const actions = (
        <MessageActions
          layout="v3"
          content={v3PlainText(message.content)}
          messageId={feedbackEnabled ? message.id : undefined}
          rating={message.rating ?? null}
          onRated={(next) => onRate(index, next)}
          speech={{ speaking: speakingIndex === index, onToggle: () => onToggleSpeak(index, message.content) }}
        />
      );
      if (message.solve) {
        return (
          <article key={index} className="cx-v3-turn cx-v3-turn--teacher cx-v3-turn--solve" data-face={face ? "true" : undefined}>
            {face}
            {message.solveLabel ? <span className="cx-v3-solve-label">{message.solveLabel}</span> : null}
            <SolutionView
              phase={message.solve}
              initialTutorStyle={replyStyle}
              onDiscuss={(prompt) => onSend(prompt)}
              imageSrc={message.solveImage ?? null}
              sequenced={Boolean(message.solveLabel)}
            />
            {actions}
          </article>
        );
      }
      const next = messages[index + 1];
      const prev = messages[index - 1];
      return (
        <TeacherV3Turn
          key={index}
          pendingCardLabel={
            message.streamed && prev?.role === "user" && mistakeRunRequested(prev.content) ? MISTAKE_PENDING_LABEL : null
          }
          content={message.content}
          streaming={loading && index === lastIndex}
          animate={Boolean(message.streamed)}
          waitStartedAt={waitStartedAt}
          thoughtMs={message.thoughtMs}
          isLast={index === lastIndex}
          disabled={loading}
          answeredWith={next?.role === "user" ? next.content : null}
          onCheckAnswer={(option) => onSend(quickCheckAnswerPrompt(option))}
          onFollowUp={(question) => onSend(question)}
          actions={<><PdfSource label={message.pdfSource} />{actions}</>}
          face={face && message.teacherId ? <TeacherFace character={teacherCharacter(message.teacherId)} /> : face}
          oneCard={oneCard}
        />
      );
      })}
    </>
  );
}
