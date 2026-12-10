"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { teacherCharacter, type TeacherCharacterId } from "@/lib/teacher/characters";

/**
 * Karakter ses örneği (10 Aralık 2026, PR-3): statik dosya (`public/ornek/ogretmen-*.mp3`), çalışma anında model çağrısı
 * yok. Kendiliğinden çalmaz; aynı anda tek örnek; başka karakter seçilince ya da bileşen kalkınca durur. Telefon
 * sessizdeyse ses gelmez, örnek cevabın yazısı ekranda zaten durur.
 */
export function useCharacterSample() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<TeacherCharacterId | null>(null);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        /* yüklenmemiş ses */
      }
    }
    setPlaying(null);
  }, []);

  const toggle = useCallback(
    (id: TeacherCharacterId) => {
      if (playing === id) {
        stop();
        return;
      }
      stop();
      if (typeof Audio === "undefined") return;
      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      audio.onended = () => setPlaying(null);
      audio.onerror = () => setPlaying(null);
      audio.src = teacherCharacter(id).sampleAudio;
      setPlaying(id);
      const started = audio.play();
      if (started && typeof started.catch === "function") started.catch(() => setPlaying(null));
    },
    [playing, stop],
  );

  useEffect(
    () => () => {
      audioRef.current?.pause();
    },
    [],
  );

  return { playing, toggle, stop };
}
