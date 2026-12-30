"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useId, useRef, useState } from "react";
import { LessonMemorySettings } from "./lesson-memory-settings";
import { Settings2 } from "lucide-react";
import { REALTIME_SPEED_OPTIONS, type RealtimeVoiceId } from "@/lib/tutor/realtime/config";
import { lessonRecommendation } from "@/lib/teacher/lesson-recommendation";
import { TeacherCharacterPicker } from "@/components/teacher/teacher-character-picker";
import { teacherCharacter, teacherCharacterByVoice } from "@/lib/teacher/characters";

/*
  Görüşme sırasında üst bilgi şeridindeki kompakt "Ses ayarları" menüsü (4 Aralık 2026, Burhan):
    - Öğretmenin: Aras / Bilge / Duru (10 Aralık 2026, PR-3; eski "Kadın Hoca / Erkek Hoca" seçimi karakterlere döndü:
      `marin` Bilge, `cedar` Aras). Karakter sesi ve üslubu birlikte seçer; görüşme sürerken değişmez, seçim bir sonraki
      görüşmede geçerli ve menü bunu söyler. Her satırda "Dinle" (statik örnek).
    - Konuşma hızı: Yavaş / Normal / Hızlı; hemen (iki cevap arasında) uygulanır.
    - Eller serbest: öğrenci açıkça seçmediyse mikrofon bas-konuş kipindedir.
  Seçimler bu tarayıcıda saklanır (`voice-prefs.ts`; kaydı çağıran yapar). Esc ve dışarı dokunuş kapatır, odak düğmeye
  döner. Dokunma hedefleri en az 44 px.
*/

export const VOICE_SETTINGS_LABEL = "Ses ayarları";
export const NEXT_CALL_NOTE = "Sonraki görüşmede geçerli";
export const HANDS_FREE_LABEL = "Eller serbest";
export const HANDS_FREE_HINT = "Açarsan görüşme boyunca dinler. Arka plan sesleri anlatımı kesebilir.";
/** Menünün kabaca yüksekliği (px): altta bu kadar yer yoksa yukarı açılır. */
const PANEL_ROOM = 480;

export function RealtimeVoiceSettings(props: {
  lessonTitle?: string | null;
  gradeLevel?: string | null;
  contextSuggestion?: ReturnType<typeof lessonRecommendation>;
  voice: RealtimeVoiceId;
  /** Bu görüşmede konuşan ses (seçim farklıysa "sonraki görüşmede geçerli"). */
  sessionVoice: RealtimeVoiceId;
  speed: number;
  pushToTalk: boolean;
  onVoice: (voice: RealtimeVoiceId) => void;
  onSpeed: (speed: number) => void;
  onPushToTalk: (on: boolean) => void;
}) {
  const suggestion = props.contextSuggestion ?? lessonRecommendation(props.lessonTitle, props.gradeLevel);
  const [open, setOpen] = useState(false);
  /** Altta yer yoksa (ses çubuğu ekranın altında) menü yukarı açılır. */
  const [placement, setPlacement] = useState<"down" | "up">("down");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const toggle = () => {
    if (!open) {
      const rect = buttonRef.current?.getBoundingClientRect();
      const viewport = typeof window !== "undefined" ? window.innerHeight : 0;
      const below = rect ? viewport - rect.bottom : Infinity;
      const above = rect ? rect.top : 0;
      setPlacement(below < PANEL_ROOM && above > below ? "up" : "down");
    }
    setOpen((value) => !value);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointer, true);
    const panel = panelRef.current;
    (panel?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ?? panel?.querySelector<HTMLElement>("input:checked, button"))?.focus();
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointer, true);
    };
  }, [open]);

  const nextCall = props.voice !== props.sessionVoice;
  return (
    <span className="cx-rv-settings">
      <button
        ref={buttonRef}
        type="button"
        className="cx-rv-settings-btn"
        aria-label={VOICE_SETTINGS_LABEL}
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        title={VOICE_SETTINGS_LABEL}
        onClick={toggle}
      >
        <Settings2 aria-hidden="true" />
      </button>
      {open ? (
        <div
          ref={panelRef}
          id={`${id}-panel`}
          {...studioScreen(9)}
          className="cx-rv-settings-panel"
          data-placement={placement}
          role="dialog"
          aria-label={VOICE_SETTINGS_LABEL}
        >
          <div className="cx-setting-heading"><span className="v2-gem v2-gem-11" aria-hidden />Ses tercihin</div>
          <div className="cx-rv-settings-group cx-rv-settings-switch">
            <span className="cx-rv-settings-switch-text">
              <span id={`${id}-ptt`} className="cx-rv-settings-switch-label">
                {HANDS_FREE_LABEL}
              </span>
              <span className="cx-rv-settings-note" id={`${id}-ptt-note`}>
                {props.pushToTalk ? "Bas-konuş açık. " + HANDS_FREE_HINT : "Sürekli dinleme açık. Bas-konuşa dönmek için kapat."}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={!props.pushToTalk}
              aria-describedby={`${id}-ptt-note`}
              aria-labelledby={`${id}-ptt`}
              className="cx-rv-switch"
              data-on={!props.pushToTalk ? "true" : undefined}
              onClick={() => props.onPushToTalk(!props.pushToTalk)}
            >
              <span aria-hidden="true" />
            </button>
          </div>
          <fieldset className="cx-rv-settings-group">
            <legend>Öğretmenin</legend>
            {suggestion && (!props.lessonTitle || props.gradeLevel || suggestion.teacher !== teacherCharacterByVoice(props.voice).id) && (
              <p className="cx-rv-settings-note">
                {teacherCharacter(suggestion.teacher).name} bu konuyu {suggestion.reason}
              </p>
            )}
            <TeacherCharacterPicker
              compact
              label="Öğretmenin"
              value={teacherCharacterByVoice(props.voice).id}
              onChange={(character) => props.onVoice(teacherCharacter(character).voice)}
            />
            {nextCall ? (
              <p className="cx-rv-settings-note" role="status">
                {NEXT_CALL_NOTE}
              </p>
            ) : null}
          </fieldset>
          <fieldset className="cx-rv-settings-group">
            <legend>Konuşma hızı</legend>
            <div className="cx-rv-seg">
              {REALTIME_SPEED_OPTIONS.map((option) => (
                <label key={option.value} className="cx-rv-seg-option">
                  <input
                    type="radio"
                    name={`${id}-speed`}
                    value={option.value}
                    checked={props.speed === option.value}
                    onChange={() => props.onSpeed(option.value)}
                  />
                  <span>
                    {option.label} <span className="cx-rv-seg-meta">{`${option.value.toLocaleString("tr-TR")}x`}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <details className="cx-rv-privacy">
            <summary>Ders hafızası ve yazılı geçmiş</summary>
            <LessonMemorySettings />
          </details>
        </div>
      ) : null}
    </span>
  );
}
