"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { VOICE_BETA, VOICE_BETA_LABEL } from "@/lib/tutor/realtime/call-screen";
import { ArrowUp, Loader2, Square } from "lucide-react";
import { TeacherV3PlusMenu, type PlusMenuActions } from "@/components/chat/teacher-v3/teacher-v3-plus";

/** Yazma alanının sabit yazısı (ilk mesajdan önce ve sonra aynı; 30 Kasım 2026, sadeleştirme). */
export const V3_COMPOSER_PLACEHOLDER = "Sorunu yaz, fotoğraf veya PDF ekle...";

/** Ses dalgası: "Konuş" düğmesinin yanındaki küçük çizgiler (hareket azaltmada durur). */
function Waves() {
  return (
    <span className="cx-v3-waves" aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

/**
 * Öğretmen v3 yazma kapsülü (30 Kasım 2026, sadeleştirme): ilk mesajdan önce ana ekranda ve sohbette AYNI üç parça.
 * Solda tek "+" menüsü (dosya, fotoğraf çek, sesle yaz, periyodik tablo, matematik klavyesi, çizim, anlatım tarzı,
 * hızlı komutlar), ortada 1–4 satır uzayan yazma alanı, sağda tek eylem: yazı boşken "Konuş" (yalnız sesli mod
 * verildiyse), yazınca "Gönder", yanıt akarken "Durdur", dikte sürerken "Kaydı bitir".
 */
export function TeacherV3Composer({
  textareaRef,
  value,
  onChange,
  onSubmit,
  placeholder = V3_COMPOSER_PLACEHOLDER,
  loading,
  hasPayload,
  onStop,
  mic,
  onLiveTalk,
  liveBadge = null,
  plus,
  preview,
  above,
  quota,
  onFocus,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  loading: boolean;
  /** Yazı ya da ek var mı (Gönder açık). */
  hasPayload: boolean;
  onStop: () => void;
  /** Dikte durumu: kayıt sürerken eylem düğmesi "Kaydı bitir" olur. */
  mic: { listening: boolean; transcribing: boolean; onToggle: () => void };
  /** Canlı sesli mod. Verilmezse "Konuş" hiç çizilmez; yerinde Gönder durur. */
  onLiveTalk?: () => void;
  /** "Konuş"un yanındaki küçük rozet ("İlk 2 dakika hediye", 11 Aralık 2026); yalnız yazı boşken. */
  liveBadge?: string | null;
  plus: PlusMenuActions;
  /** Eklenen dosyanın önizlemesi (ve niyet çipleri). */
  preview?: ReactNode;
  /** Kapsülün içinde yazma alanının üstünde (ör. matematik klavyesi). */
  above?: ReactNode;
  /** Ücretsiz hesapta "N mesaj kaldı". */
  quota?: ReactNode;
  onFocus?: () => void;
}) {
  // İlk çizimde ek parçalar yüklenirken React eski denetimli değeri geri
  // yazabiliyor. Taslağı tarayıcıda tut, dikte/temizleme gibi dış değişiklikleri eşle.
  const submitWhenReady = useRef<string | null>(null);
  useLayoutEffect(() => {
    const box = textareaRef.current;
    if (box && box.value !== value) box.value = value;
  }, [textareaRef, value]);
  useLayoutEffect(() => {
    const expected = submitWhenReady.current;
    if (expected === null || (!loading && expected !== value && textareaRef.current?.value === expected)) return;
    submitWhenReady.current = null;
    if (!loading && hasPayload && value === expected) onSubmit();
  }, [value, loading, hasPayload, onSubmit, textareaRef]);

  function submitDraft() {
    const draft = textareaRef.current?.value ?? value;
    if (loading) return;
    // Aynı kilitli gönderim yolunu yalnız tam yazı üst bileşene ulaşınca çağır.
    if (draft !== value) {
      submitWhenReady.current = draft;
      return;
    }
    submitWhenReady.current = null;
    if (hasPayload) onSubmit();
  }

  const dictating = mic.listening || mic.transcribing;
  const mode: "stop" | "send" | "talk" | "dictate" = loading
    ? "stop"
    : dictating
      ? "dictate"
      : hasPayload || !onLiveTalk
        ? "send"
        : "talk";
  const label =
    mode === "stop"
      ? "Yanıtı durdur"
      : mode === "dictate"
        ? mic.transcribing
          ? "Sesin çözümleniyor"
          : "Kaydı bitir"
        : mode === "talk"
          ? "Konuş"
          : "Gönder";
  return (
    <form
      className="cx-v3-capsule"
      data-dictating={dictating || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        if (mode === "send") submitDraft();
      }}
    >
      {preview}
      {above}
      <div className="cx-v3-line">
        <TeacherV3PlusMenu disabled={loading} actions={plus} />
        <textarea
          ref={textareaRef}
          className="cx-v3-input"
          defaultValue={value}
          rows={1}
          placeholder={placeholder}
          aria-label="Mesajın"
          onFocus={onFocus}
          onChange={(event) => {
            submitWhenReady.current = null;
            onChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              event.preventDefault();
              if (!event.repeat) submitDraft();
            }
          }}
        />
        <button
          type={mode === "send" ? "submit" : "button"}
          className="cx-v3-action"
          data-mode={mode}
          aria-label={label}
          title={mode === "talk" ? "Öğretmenle sesli konuş" : label}
          disabled={(mode === "send" && !hasPayload) || (mode === "dictate" && mic.transcribing)}
          onClick={(event) => {
            if (mode === "stop") {
              event.preventDefault();
              onStop();
            } else if (mode === "talk") {
              event.preventDefault();
              if (!textareaRef.current?.value.trim()) onLiveTalk?.();
            } else if (mode === "dictate") {
              event.preventDefault();
              mic.onToggle();
            }
          }}
        >
          {/* Yalnız o anki kipin içeriği çizilir (30 Kasım 2026, stres testi): iki içerik üst üste durup saydamlıkla
              değişiyordu; yanıt başlarken düğme daralırken "Konuş" yazısı ■ işaretinin üstünde görünüyordu. */}
          {mode === "talk" ? (
            <span className="cx-v3-action-talk" aria-hidden>
              <Waves />
              <span>Konuş</span>
              {VOICE_BETA ? <span className="cx-v3-beta">{VOICE_BETA_LABEL}</span> : null}
            </span>
          ) : (
            <span className="cx-v3-action-icon" aria-hidden>
              {mode === "stop" || (mode === "dictate" && !mic.transcribing) ? (
                <Square />
              ) : mode === "dictate" ? (
                <Loader2 className="cx-v3-spin" />
              ) : (
                <ArrowUp />
              )}
            </span>
          )}
        </button>
      </div>
      {mode === "talk" && liveBadge ? (
        <p className="cx-v3-talk-badge" data-voice-gift="">
          {liveBadge}
        </p>
      ) : null}
      {quota ? <div className="cx-v3-quota">{quota}</div> : null}
    </form>
  );
}
