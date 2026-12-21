"use client";

import { useEffect, useRef, useState } from "react";
import { speakTurkish, stopSpeech } from "@/lib/learning/studio-speech";
import { Icon } from "./first-run-icons";

// Karşılamadaki fizik notunu kullan. Örnek hesap, kredi, kayıt, mikrofon veya ağ gerektirmez.
const LESSON = [
  {
    text: "Her kutunun kütlesi 1 kg. Notta g = 10 m/s² alındığı için her kutunun ağırlığı 10 N.",
    speech: "Her kutunun kütlesi bir kilogram. Notta yer çekimi ivmesini on aldığımız için her kutunun ağırlığı on newton.",
  },
  {
    text: "Beş kutu birlikte 5 kg. Ağırlığı bulmak için kütleyi yer çekimi ivmesiyle çarpıyoruz.",
    speech: "Beş kutu birlikte beş kilogram. Ağırlığı bulmak için kütleyi yer çekimi ivmesiyle çarpıyoruz. Beş çarpı on, elli newton.",
  },
  {
    text: "İki kutuyu çıkarırsan kalan üç kutunun toplam ağırlığı kaç newton olur?",
    speech: "İki kutuyu çıkarırsan kalan üç kutunun toplam ağırlığı kaç newton olur?",
  },
] as const;

const FEEDBACK = {
  3: "3 kg kalan kütle. Her kilogramın ağırlığı 10 N. Bir daha dene.",
  13: "Her kutu 10 N. Üç kutu için 10 + 10 + 10 diye düşün.",
  30: "Doğru! Üç kutunun her biri 10 N. Toplam ağırlık 30 N.",
} as const;

type Answer = keyof typeof FEEDBACK;

export function FirstLessonPreview({ onContinue, closing }: { onContinue: () => void; closing: boolean }) {
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [silent, setSilent] = useState(false);
  const voice = useRef<SpeechSynthesisVoice | null>(null);
  const question = step === 2;
  const correct = answer === 30;
  const caption = answer ? FEEDBACK[answer] : LESSON[step].text;

  // Yalnızca dokununca ve cihazda yüklü tek bir Türkçe sesle. İleri veya kapat
  // denince bekleyen sesin geç gelen bitişi ekranı bir daha ilerletemez.
  useEffect(() => {
    if (!playing || closing) return;
    let active = true;
    let queued = false;
    const stop = () => {
      if (active) setPlaying(false);
    };
    const onVisibility = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", onVisibility);
    speakTurkish(LESSON[step].speech, {
      localOnly: true,
      localVoice: voice,
      cancelled: () => !active,
      onQueued: () => { queued = true; },
      onInterrupted: stop,
      onError: () => {
        stop();
        setSilent(true);
      },
      onEnd: () => {
        queued = false;
        if (question) stop();
        else setStep(step + 1);
      },
    });
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibility);
      if (queued) stopSpeech();
    };
  }, [step, question, playing, closing]);

  function move(next: number) {
    setPlaying(false);
    setAnswer(null);
    setStep(next);
  }

  return (
    <section className="fr-preview">
      <div className="mono">30 sn · Adım {step + 1} / 3</div>
      <h2>Ağırlığı bulalım</h2>
      <div className="paper hw" aria-hidden="true">
        <div>{step === 1 ? "G = m × g" : "g = 10 m/s²"}</div>
        <div className="fr-preview-boxes" key={step}>
          {Array.from({ length: question ? 3 : 5 }, (_, i) => (
            <span key={i} style={{ animationDelay: `${i * 85}ms` }}>{step === 0 ? "1 kg" : "10 N"}</span>
          ))}
        </div>
        <div key={caption} className="e">
          {step === 0 ? "1 × 10" : question ? "3 × 10" : "5 × 10"} ={" "}
          <span className="mk">{step === 0 ? "10 N" : !question ? "50 N" : correct ? "30 N" : "? N"}</span>
        </div>
      </div>
      <p role="status" aria-live={playing ? "off" : "polite"}>{caption}</p>
      {question ? (
        <div className="fr-preview-options" role="group" aria-label="Üç kutunun toplam ağırlığı">
          {([3, 13, 30] as const).map(value => (
            <button type="button" key={value} className={answer === value ? "opt on" : "opt"}
              aria-pressed={answer === value} disabled={correct}
              onClick={() => { setPlaying(false); setAnswer(value); }}>
              {value} N
              {correct && answer === value ? <Icon name="check" size={16} color="#78e5cc" /> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className="fr-preview-tools">
        {step > 0 ? <button type="button" className="ib" aria-label="Önceki adım" onClick={() => move(step - 1)}>
          <Icon name="backIos" size={18} />
        </button> : null}
        {answer || silent ? null : (
          <button type="button" className="lk" onClick={() => setPlaying(!playing)}>
            <Icon name={playing ? "pause" : "play"} size={18} />
            {playing ? "Durdur" : "Cihaz sesiyle dinle"}
          </button>
        )}
        {silent ? <span role="status">Türkçe ses açılamadı. Yazıyla ilerleyebilirsin.</span> : null}
      </div>
      <button type="button" className="cta mo" disabled={closing} onClick={() => {
        if (question) onContinue();
        else move(step + 1);
      }}>
        {question ? "Tanışmaya geç" : step === 0 ? "Hesabı göster" : "Şimdi ben deneyeyim"}
        <Icon name="arrow" size={18} width={2.2} />
      </button>
    </section>
  );
}
