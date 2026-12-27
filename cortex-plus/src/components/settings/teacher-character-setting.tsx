"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { ChevronRight, Sparkles, X } from "lucide-react";
import { studioScreen } from "@/lib/studio-screen";
import { TeacherCharacterPicker } from "@/components/teacher/teacher-character-picker";
import { saveTeacherCharacter, TEACHER_CHARACTER_EVENT } from "@/lib/teacher/character-client";
import { teacherCharacter, type TeacherCharacterId } from "@/lib/teacher/characters";
import "@/styles/teacher-character.css";

export const TEACHER_CHARACTER_SETTING_TITLE = "Öğretmenin";
export const TEACHER_CHARACTER_SETTING_LEAD =
  "Öğretmeninin üslubunu ve sesini seçersin. Anlattığı bilgi ve doğruluk her karakterde aynı.";
export const TEACHER_CHARACTER_SAVE_FAILED = "Seçim bu cihazda kaydedildi; hesabına yazılamadı. Biraz sonra yeniden dene.";

/**
 * Ayarlar → "Profil ve öğrenme" → "Öğretmenin" (10 Aralık 2026, PR-3): web'de de çalışır. Satır seçili karakteri
 * gösterir; dokununca seçici penceresi açılır (Esc ve dışarı dokunuş kapatır, odak satıra döner). Seçim anında hesaba
 * yazılır; canlı sesli öğretmenin bu cihazdaki ses ayarı da güncellenir.
 */
export function TeacherCharacterSetting({ initial }: { initial: TeacherCharacterId }) {
  const [value, setValue] = useState<TeacherCharacterId>(initial);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const rowRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onChange = (event: Event) => {
      const id = (event as CustomEvent<unknown>).detail;
      setValue(teacherCharacter(id).id);
    };
    window.addEventListener(TEACHER_CHARACTER_EVENT, onChange);
    return () => window.removeEventListener(TEACHER_CHARACTER_EVENT, onChange);
  }, []);

  const current = teacherCharacter(value);
  const choose = async (id: TeacherCharacterId) => {
    setValue(id);
    setNote("");
    // Bu cihazdaki ses ayarı hemen yazılır; hesap yazımı düşerse seçim burada kalır ve söylenir.
    if (!(await saveTeacherCharacter(id))) setNote(TEACHER_CHARACTER_SAVE_FAILED);
  };

  return (
    <>
      <ul className="cp-set-rows">
        <li>
          <button
            ref={rowRef}
            type="button"
            className="cp-set-row"
            data-teacher-character-row
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            <span className="cp-set-row-icon" aria-hidden>
              <Sparkles className="h-[18px] w-[18px]" />
            </span>
            <span className="cp-set-row-text">
              <strong>{TEACHER_CHARACTER_SETTING_TITLE}</strong>
              <span>
                {current.name} · {current.tag}
              </span>
            </span>
            <ChevronRight className="cp-set-row-chev h-4 w-4" aria-hidden />
          </button>
        </li>
      </ul>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop className="cx-tcs-backdrop" />
          <Dialog.Popup className="cx-tcs-dialog" {...studioScreen(11)} finalFocus={rowRef}>
            <div className="cx-tcs-head">
              <div>
                <Dialog.Title render={<h2 />}>{TEACHER_CHARACTER_SETTING_TITLE}</Dialog.Title>
                <Dialog.Description>{TEACHER_CHARACTER_SETTING_LEAD}</Dialog.Description>
              </div>
              <Dialog.Close className="cx-tcs-close" aria-label="Kapat">
                <X aria-hidden="true" />
              </Dialog.Close>
            </div>
            <TeacherCharacterPicker value={value} onChange={(id) => void choose(id)} />
            <p className="cx-tcs-current" aria-live="polite">
              <strong>{current.name}</strong>
              <span>{current.tag}</span>
            </p>
            {note ? (
              <p className="cx-tcs-note" role="status">
                {note}
              </p>
            ) : null}
            <Dialog.Close className="cx-tcs-done">Seçimi tamamla</Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
