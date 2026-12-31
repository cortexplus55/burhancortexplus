"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useRef, useState } from "react";
import { speakTurkish, stopSpeech } from "@/lib/learning/studio-speech";
import type { Sample } from "@/lib/platform/guest-lesson";
import { Icon } from "./first-run-icons";

// Karşılamadaki fizik notunu kullan. Örnek hesap, kredi, kayıt, mikrofon veya ağ gerektirmez.
const LESSON = [
  {
    text: "Her kutunun kütlesi 1 kg. Notta g = 10 m/s² alındığı için her kutunun ağırlığı 10 N.",
    speech: "Her kutunun kütlesi bir kilogram. Notta yer çekimi ivmesini on aldığımız için her kutunun ağırlığı on newton.",
  },
  {
    text: "Beş kutunun kütlesi 5 kg. Ağırlık için 5 ile 10’u çarpıyoruz. Sonuç 50 N.",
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

export function FirstLessonPreview({ onContinue, closing, sample, startAudio = false }: {
  onContinue: (correct: boolean) => void; closing: boolean; sample?: Sample; startAudio?: boolean;
}) {
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const [playing, setPlaying] = useState(startAudio);
  const [silent, setSilent] = useState(false);
  const voice = useRef<SpeechSynthesisVoice | null>(null);
  const question = step === 2;
  const chosen = answer !== null;
  const correct = answer === (sample?.answer ?? 30);
  const line = sample?.lines[step] ?? LESSON[step].speech;
  const caption = sample
    ? chosen ? correct ? "Doğru! " + sample.explanation : sample.hint : line
    : chosen ? FEEDBACK[answer as Answer] : LESSON[step].text;
  const options = sample
    ? sample.options.map((label, value) => ({ value, label }))
    : [3, 13, 30].map(value => ({ value, label: value + " N" }));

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
    speakTurkish(line, {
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
  }, [line, step, question, playing, closing]);

  function move(next: number) {
    setPlaying(false);
    setAnswer(null);
    setStep(next);
  }

  return (
    <section className="fr-preview" {...studioScreen(correct ? 110 : chosen ? 109 : question ? 108 : step === 1 ? 107 : 106)}>
      <div className="mono">30 sn · Adım {step + 1} / 3</div>
      <h2>{correct ? "İlk örneğin tamam." : sample ? sample.topic : chosen ? "Birlikte sayalım." : question ? "Geriye kaç newton kaldı?" : step === 1 ? "Şimdi beş kutu var." : "Ağırlığı bulalım"}</h2>
      {sample ? (
        <div className="paper hw" aria-hidden="true">
          <span className="mk">{sample.notes[step].replace("?", correct ? sample.options[sample.answer] : "?").replace("…", correct ? sample.options[sample.answer] : "…")}</span>
        </div>
      ) : <div className="paper hw" aria-hidden="true">
        <div>{step === 1 ? "G = m × g" : "g = 10 m/s²"}</div>
        <div className="fr-preview-boxes" key={step}>
          {Array.from({ length: step === 0 ? 1 : 5 }, (_, i) => (
            <span key={i} data-removed={question && i >= 3 || undefined} style={{ animationDelay: `${i * 85}ms` }}>
              {question && i >= 3 ? "−" : step === 0 ? "1 kg" : "10 N"}
            </span>
          ))}
        </div>
        <div className="fr-preview-result">
          {step === 0 ? "1 × 10" : question ? "3 × 10" : "5 × 10"} ={" "}
          <span className="mk">{step === 0 ? "10 N" : !question ? "50 N" : correct ? "30 N" : "? N"}</span>
        </div>
      </div>}
      <p role="status" aria-live={playing ? "off" : "polite"}>{caption}</p>
      {question ? (
        <div className="fr-preview-options" role="group" aria-label={sample?.lines[2] ?? "Üç kutunun toplam ağırlığı"}>
          {options.map(({ value, label }) => (
            <button type="button" key={value} className={answer === value ? "opt on" : "opt"}
              aria-pressed={answer === value} disabled={correct}
              onClick={() => { setPlaying(false); setAnswer(value); }}>
              {label}
              {correct && answer === value ? <Icon name="check" size={16} color="#78e5cc" /> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className="fr-preview-tools">
        {step > 0 ? <button type="button" className="ib" aria-label="Önceki adım" onClick={() => move(step - 1)}>
          <Icon name="backIos" size={18} />
        </button> : null}
        {chosen || silent ? null : (
          <button type="button" className="lk" onClick={() => setPlaying(!playing)}>
            <Icon name={playing ? "pause" : "play"} size={18} />
            {playing ? "Durdur" : "Cihaz sesiyle dinle"}
          </button>
        )}
        {silent ? <span role="status">Türkçe ses açılamadı. Yazıyla ilerleyebilirsin.</span> : null}
      </div>
      <button type="button" className="cta mo" disabled={closing} onClick={() => {
        if (question) onContinue(correct);
        else move(step + 1);
      }}>
        {question ? sample ? "Planımı gör" : "Tanışmaya geç" : step === 0 ? sample ? "Örneği göster" : "Hesabı göster" : "Şimdi ben deneyeyim"}
        <Icon name="arrow" size={18} width={2.2} />
      </button>
    </section>
  );
}
