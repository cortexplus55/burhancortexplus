"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import {
  ORAL_PREP_SECONDS,
  oralPrepLabel,
  oralReadPauseNote,
  type OralClockScope,
} from "@/lib/learning/oral-studio-turn";
import "@/styles/oral-studio-prep.css";

/**
 * Ortak Sözlü Sınav oturumu (1 Aralık 2026, ürün sahibi): Çalışma Stüdyosu'ndaki Sözlü Sınav (`/studio/sozlu`) ve
 * hazırlık yolundaki "AI ile Sözlü Deneme" (`oral-answer-desk.tsx`) aynı soru akışını buradan alır.
 *
 * Kök neden: iki yüzey ayrı bileşen ve ayrı sayaç kullanıyordu; stüdyoya eklenen okuma payı (30 Kasım 2026) hazırlık
 * içi sözlüye hiç yansımadı, orada süre soru ekrana gelir gelmez işliyordu. Kural tek yerde:
 *
 * 1. Soru açılınca `ORAL_PREP_SECONDS` (5 sn) okuma payı: soru görünür, cevap süresi işlemez.
 * 2. Pay bitince ya da öğrenci "Cevaba başla"ya bastığında, mikrofona dokunduğunda veya yazmaya başladığında
 *    (`beginAnswer`) cevap süresi işler.
 * 3. Süre kapsamı yüzeyin kuralıdır: stüdyoda her soru kendi süresiyle başlar (`scope: "question"`), hazırlık
 *    sözlüsünde bütün sınavın tek süresi okuma paylarında durur (`scope: "session"`).
 *
 * Her yüzey kendi isteğini (üretim, notlama) ve kendi girişini (Web Speech / kayıt + yazıya döküm) korur; ikisi de
 * okuma payını bu kancadan bitirir. Hareket azaltmada çubuk dolu durur (CSS), sayı yine saniye saniye azalır.
 */
export function useOralQuestionSession({
  questionKey,
  answerSeconds,
  scope,
  active = true,
  readSeconds = ORAL_PREP_SECONDS,
}: {
  /** Soru değişince okuma payı yeniden başlar. */
  questionKey: string | number;
  /** Cevap süresi (saniye): stüdyoda soru başına, hazırlıkta bütün sınavın. */
  answerSeconds: number;
  scope: OralClockScope;
  /** Oturum ekranda değilse sayaçlar durur. */
  active?: boolean;
  readSeconds?: number;
}) {
  const [round, setRound] = useState(0);
  const sessionKey = `${questionKey}#${round}`;
  const [trackedKey, setTrackedKey] = useState(sessionKey);
  const [trackedSeconds, setTrackedSeconds] = useState(answerSeconds);
  const [reading, setReading] = useState(true);
  const [readLeft, setReadLeft] = useState(readSeconds);
  const [answerLeft, setAnswerLeft] = useState(answerSeconds);

  // Yeni soru (ya da tur baştan): okuma payı yeniden; soru kapsamında cevap süresi de dolar. Çizim sırasında
  // eşitlenir ki eski sorunun sayacı bir kare bile görünmesin.
  if (trackedKey !== sessionKey) {
    setTrackedKey(sessionKey);
    setReading(true);
    setReadLeft(readSeconds);
    if (scope === "question") setAnswerLeft(answerSeconds);
  }
  // Oturum kapsamında toplam süre değişirse (sınav uzunluğu) sayaç yeni süreden başlar.
  if (trackedSeconds !== answerSeconds) {
    setTrackedSeconds(answerSeconds);
    setAnswerLeft(answerSeconds);
  }

  useEffect(() => {
    if (!active || !reading) return;
    const id = window.setInterval(() => setReadLeft((left) => Math.max(0, left - 1)), 1000);
    return () => window.clearInterval(id);
  }, [active, reading, sessionKey]);

  useEffect(() => {
    if (active && reading && readLeft <= 0) setReading(false);
  }, [active, reading, readLeft]);

  const expired = answerLeft <= 0;
  useEffect(() => {
    if (!active || reading || expired) return;
    const id = window.setInterval(() => setAnswerLeft((left) => (left > 0 ? left - 1 : 0)), 1000);
    return () => window.clearInterval(id);
  }, [active, reading, expired, sessionKey]);

  return {
    /** Okuma payında mı: cevap süresi işlemiyor. */
    reading,
    readLeft,
    answerLeft,
    /** Okuma payını bitirir: "Cevaba başla", mikrofon ve yazma çağırır. */
    beginAnswer: () => setReading(false),
    /** Aynı soruyla tur baştan (stüdyoda "Tekrar"): okuma payı ve soru süresi yeniden. */
    restart: () => setRound((value) => value + 1),
  };
}

/**
 * Okuma payının görünümü: "Soruyu oku · 5", azalan çubuk ve "Cevaba başla". İki yüzey aynı öğeleri çizer; yalnız
 * sayacın ve düğmenin görünüm sınıfı yüzeyden gelir (stüdyo `ls-*`, hazırlık `cp-oral-*`).
 */
export function OralReadPause({
  left,
  answerSeconds,
  scope,
  onStart,
  readSeconds = ORAL_PREP_SECONDS,
  className,
  countClassName,
  startClassName,
}: {
  left: number;
  answerSeconds: number;
  scope: OralClockScope;
  onStart: () => void;
  readSeconds?: number;
  className?: string;
  countClassName?: string;
  startClassName?: string;
}) {
  return (
    <div className={cn("ls-oral-prep", className)} data-testid="oral-prep">
      {/* Sayaç her saniye değiştiği için ekran okuyucuya okunmaz; kuralı bir kez söyleyen satır var. */}
      <p className={cn("ls-oral-prep-count", countClassName)} aria-live="off">
        {oralPrepLabel(left)}
      </p>
      <span
        className="ls-oral-prep-bar"
        aria-hidden
        style={{ "--ls-prep-duration": `${readSeconds}s` } as CSSProperties}
      />
      <span className="sr-only">{oralReadPauseNote(scope, answerSeconds)}</span>
      <button type="button" className={cn("ls-oral-prep-skip", startClassName)} onClick={onStart}>
        Cevaba başla
      </button>
    </div>
  );
}
