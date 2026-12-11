"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveVoiceGiftCap } from "@/app/admin/voice-gift-actions";
import { VOICE_GIFT_CAP_MAX, VOICE_GIFT_CAP_MIN } from "@/lib/tutor/realtime/voice-gift-rules";

/** Kurucu "İlk 2 dakika hediye"nin günlük tavanını (kaç hediye görüşme) yazar; hemen geçerlidir. */
export function VoiceGiftCapForm({ current }: { current: number }) {
  const [value, setValue] = useState(String(current));
  const [note, setNote] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await saveVoiceGiftCap(value);
          const text = result.ok ? result.message : result.error;
          setNote(text);
          if (result.ok) toast.success(text);
          else toast.error(text);
        });
      }}
    >
      <label className="grid gap-1 text-xs text-[var(--adm-muted)]">
        Günlük hediye tavanı
        <input
          name="cap"
          inputMode="numeric"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={`${VOICE_GIFT_CAP_MIN}–${VOICE_GIFT_CAP_MAX}`}
          className="adm-input w-28"
          aria-label="Sesli öğretmen hediyesinin günlük tavanı"
        />
      </label>
      <button type="submit" className="adm-btn adm-btn--primary" disabled={pending}>
        {pending ? "Kaydediliyor…" : "Tavanı kaydet"}
      </button>
      {note ? (
        <span role="status" className="text-xs text-[var(--adm-muted)]">
          {note}
        </span>
      ) : null}
    </form>
  );
}
