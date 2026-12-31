"use client";

import { studioScreen } from "@/lib/studio-screen";
import { Volume2, Vibrate, PartyPopper } from "lucide-react";
import { previewFeedbackSound } from "@/lib/feedback/feedback";
import { useFeedbackPrefs } from "@/lib/feedback/prefs";
import "@/styles/celebration.css";

/**
 * Ayarlar → "Ses ve titreşim" (5 Aralık 2026). Üç anahtar, varsayılan açık; kütüphanede ya da sessiz ortamda kapatılır.
 * Tercih bu cihazda kalır. Ses anahtarı açılınca örnek ton bir kez çalar (ne duyacağını bilsin).
 */
export const FEEDBACK_SETTINGS_COPY = {
  celebrations: "Başarı kutlamaları",
  sound: "Ses efektleri",
  soundHint: "Doğru cevapta, etkinlik bitince ve seviye atlayınca kısa, yumuşak bir ton",
  haptics: "Titreşim",
  hapticsHint: "Telefonda aynı anlarda çok kısa titreşim",
} as const;

export function FeedbackSettings() {
  const [prefs, update] = useFeedbackPrefs();
  return (
    <div {...studioScreen(119)} className="cp-feedback-settings">
      <label className="cp-feedback-row">
        <span className="cp-feedback-icon" aria-hidden>
          <Volume2 className="h-4 w-4" />
        </span>
        <span className="cp-feedback-text">
          <strong>{FEEDBACK_SETTINGS_COPY.sound}</strong>
          <span>{FEEDBACK_SETTINGS_COPY.soundHint}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="cp-feedback-switch"
          checked={prefs.sound}
          aria-checked={prefs.sound}
          onChange={(event) => {
            update({ sound: event.target.checked });
            if (event.target.checked) previewFeedbackSound();
          }}
        />
      </label>
      <label className="cp-feedback-row">
        <span className="cp-feedback-icon" aria-hidden>
          <Vibrate className="h-4 w-4" />
        </span>
        <span className="cp-feedback-text">
          <strong>{FEEDBACK_SETTINGS_COPY.haptics}</strong>
          <span>{FEEDBACK_SETTINGS_COPY.hapticsHint}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="cp-feedback-switch"
          checked={prefs.haptics}
          aria-checked={prefs.haptics}
          onChange={(event) => update({ haptics: event.target.checked })}
        />
      </label>
      <label className="cp-feedback-row">
        <span className="cp-feedback-icon" aria-hidden><PartyPopper className="h-4 w-4" /></span>
        <span className="cp-feedback-text">
          <strong>{FEEDBACK_SETTINGS_COPY.celebrations}</strong>
          <span>Rozet, seviye ve günlük hedef kutlamaları. Kapatsan da ilerlemen ve yıldızların kaydedilir.</span>
        </span>
        <input type="checkbox" role="switch" className="cp-feedback-switch"
          checked={prefs.celebrations !== false} aria-checked={prefs.celebrations !== false}
          onChange={event => update({ celebrations: event.target.checked })} />
      </label>
    </div>
  );
}
