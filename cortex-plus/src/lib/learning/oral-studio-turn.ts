/**
 * Çalışma Stüdyosu'ndaki Sözlü Sınav'ın tur ölçüleri ve adı (`oral-studio.tsx`). Hazırlık yolundaki sözlü
 * (`oral-exam-flow.tsx`) kendi düzenindedir; bu dosya ona dokunmaz.
 */

/** Cevap süresi (saniye). Okuma payı bittikten sonra başlar. */
export const ORAL_TURN_SECONDS = 45;

/**
 * Soruyu okuma payı (saniye). 30 Kasım 2026 canlı test: 45 sn soru ekrana gelir gelmez başlıyordu; öğrenci soruyu
 * okurken cevap süresinin bir kısmını kaybediyordu. Önce "Soruyu oku · 5", sonra cevap süresi; "Cevaba başla" payı atlar.
 */
export const ORAL_PREP_SECONDS = 5;

/**
 * Stüdyonun tek adı (30 Kasım 2026): başlık "Sözlü Sınav", köşe etiketi "SÖZLÜ DENEME" diyordu. Çalışma Stüdyosu
 * kartıyla aynı ad (`STUDIOS`, id "sozlu"); başlık, köşe etiketi ve Plus kapısı bunu okur.
 */
export const ORAL_STUDIO_NAME = "Sözlü Sınav";

/** Okuma payının görünen satırı: "Soruyu oku · 5". */
export function oralPrepLabel(secondsLeft: number): string {
  return `Soruyu oku · ${Math.max(0, Math.ceil(secondsLeft))}`;
}
