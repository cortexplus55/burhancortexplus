/**
 * Sözlü Sınav'ın tur ölçüleri ve adı. Okuma payı (1 Aralık 2026'dan beri) iki yüzeyde ortak: Çalışma Stüdyosu
 * (`oral-studio.tsx`) ve hazırlık yolundaki sözlü deneme (`oral-answer-desk.tsx`) aynı oturum kancasını kullanır
 * (`components/learning/oral/oral-question-session.tsx`). Saf modül.
 */

/** Stüdyoda soru başına cevap süresi (saniye). Okuma payı bittikten sonra başlar. */
export const ORAL_TURN_SECONDS = 45;

/**
 * Soruyu okuma payı (saniye). 30 Kasım 2026 canlı test: 45 sn soru ekrana gelir gelmez başlıyordu; öğrenci soruyu
 * okurken cevap süresinin bir kısmını kaybediyordu. Önce "Soruyu oku · 5", sonra cevap süresi; "Cevaba başla" payı atlar.
 */
export const ORAL_PREP_SECONDS = 5;

/**
 * Cevap süresinin kapsamı: stüdyoda her soru kendi süresiyle başlar (`question`), hazırlık sözlüsünde bütün sınavın
 * tek süresi okuma paylarında durur (`session`).
 */
export type OralClockScope = "question" | "session";

/**
 * Stüdyonun tek adı (30 Kasım 2026): başlık "Sözlü Sınav", köşe etiketi "SÖZLÜ DENEME" diyordu. Çalışma Stüdyosu
 * kartıyla aynı ad (`STUDIOS`, id "sozlu"); başlık, köşe etiketi ve Plus kapısı bunu okur.
 */
export const ORAL_STUDIO_NAME = "Sözlü Sınav";

/** Okuma payının görünen satırı: "Soruyu oku · 5". */
export function oralPrepLabel(secondsLeft: number): string {
  return `Soruyu oku · ${Math.max(0, Math.ceil(secondsLeft))}`;
}

/** Okuma payının ekran okuyucu satırı (sayaç her saniye okunmaz, kural bir kez söylenir). */
export function oralReadPauseNote(scope: OralClockScope, answerSeconds: number): string {
  return scope === "question"
    ? `${answerSeconds} saniyelik cevap süren okuma payından sonra başlar.`
    : "Sınav süren okuma payında durur; pay bitince ya da cevaba başlayınca işlemeye devam eder.";
}
