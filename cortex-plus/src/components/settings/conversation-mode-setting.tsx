"use client";

import { useEffect, useId, useState } from "react";
import { readVoicePrefs, VOICE_PREFS_KEY, writeVoicePrefs } from "@/lib/tutor/realtime/voice-prefs";

/** The same device preference as the live teacher panel. Never request audio here. */
export function ConversationModeSetting() {
  const hint = useId();
  const [handsFree, setHandsFree] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const sync = () => setHandsFree(!readVoicePrefs().pushToTalk);
    const refresh = (event: StorageEvent) => {
      if (event.key === null || event.key === VOICE_PREFS_KEY) sync();
    };
    sync();
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);

  return (
    <section className="v2-conversation" id="ses" aria-label="Sesli ders">
      <span className="v2-gem v2-gem-11" aria-hidden />
      <div>
        <span>Sesli ders</span>
        <h2>{handsFree === null ? "Mikrofon" : handsFree ? "Eller serbest" : "Bas konuş"}</h2>
      </div>
      <label>
        Sürekli dinleme
        <input
          type="checkbox"
          role="switch"
          checked={handsFree === true}
          disabled={handsFree === null}
          aria-describedby={hint}
          onChange={(event) => {
            const enabled = event.currentTarget.checked;
            writeVoicePrefs({ ...readVoicePrefs(), pushToTalk: !enabled });
            const stored = !readVoicePrefs().pushToTalk;
            setHandsFree(stored);
            setFailed(enabled !== stored);
          }}
        />
      </label>
      <p id={hint}>
        Bu cihazdaki sonraki sesli ders için geçerli. Açarsan mikrofon görüşme boyunca dinler.
        Arka plan sesleri anlatımı kesebilir.
      </p>
      {failed ? <p role="alert">Tercih kaydedilemedi. Görüşme sırasında ses ayarlarından değiştirebilirsin.</p> : null}
    </section>
  );
}
