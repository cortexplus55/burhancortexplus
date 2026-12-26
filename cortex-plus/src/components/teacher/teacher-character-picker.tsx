"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useRef, type KeyboardEvent } from "react";
import { Pause, Volume2 } from "lucide-react";
import { CharacterRibbon } from "@/components/native/first-run/ribbon";
import { useCharacterSample } from "@/components/teacher/use-character-sample";
import { TEACHER_CHARACTERS, type TeacherCharacterId } from "@/lib/teacher/characters";
import "@/styles/teacher-character.css";

export const CHARACTER_LISTEN = "Dinle";
export const CHARACTER_STOP = "Durdur";

/**
 * Öğretmen karakteri seçicisi (10 Aralık 2026, PR-3): Ayarlar'daki "Öğretmenin" penceresi ve canlı sesli öğretmenin ses
 * ayarları aynı bileşeni kullanır (ilk açılışın 10. adımı kendi yatay seçicisini çizer). Radyo grubu: ok tuşları seçimi
 * değiştirir; her satırda ad, etiket, (isteğe bağlı) tarif ve "Dinle". Ses kendiliğinden çalmaz.
 */
export function TeacherCharacterPicker({
  value,
  onChange,
  label = "Öğretmenin",
  compact = false,
}: {
  value: TeacherCharacterId;
  onChange: (id: TeacherCharacterId) => void;
  label?: string;
  compact?: boolean;
}) {
  const sample = useCharacterSample();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const choose = (id: TeacherCharacterId) => {
    if (sample.playing && sample.playing !== id) sample.stop();
    if (id !== value) onChange(id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = (index + delta + TEACHER_CHARACTERS.length) % TEACHER_CHARACTERS.length;
    choose(TEACHER_CHARACTERS[next].id);
    refs.current[next]?.focus();
  };

  return (
    <div {...studioScreen(11)} className={compact ? "cx-tcp cx-tcp--compact" : "cx-tcp"} role="radiogroup" aria-label={label}>
      {TEACHER_CHARACTERS.map((character, index) => {
        const on = character.id === value;
        const playing = sample.playing === character.id;
        return (
          <div key={character.id} className="cx-tcp-row" data-on={on || undefined}>
            <button
              ref={(node) => {
                refs.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              className="cx-tcp-pick"
              onClick={() => choose(character.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <span className="cx-tcp-art" data-portrait={character.id}>
                <CharacterRibbon shape={character.id} from={character.hue.from} to={character.hue.to} size={compact ? 44 : 56} />
              </span>
              <span className="cx-tcp-text">
                <strong>{character.name}</strong>
                <span className="cx-tcp-tag">{character.tag}</span>
                {compact ? null : <span className="cx-tcp-blurb">{character.blurb}</span>}
              </span>
            </button>
            <button
              type="button"
              className="cx-tcp-listen"
              aria-label={`${character.name}: ${playing ? CHARACTER_STOP : "sesini dinle"}`}
              aria-pressed={playing}
              onClick={() => sample.toggle(character.id)}
            >
              {playing ? <Pause aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
              <span>{playing ? CHARACTER_STOP : CHARACTER_LISTEN}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
