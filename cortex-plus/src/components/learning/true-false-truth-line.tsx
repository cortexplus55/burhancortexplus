import { trueFalseTruthLabel } from "@/lib/learning/true-false-quality";
import "@/styles/true-false-truth.css";

/**
 * Doğru/Yanlış sonucunda önermenin gerçek değeri (1 Aralık 2026, Çalışma Stüdyosu denetimi): öğrenci yanlış
 * cevaplayınca açıklamanın hemen üstünde "Doğrusu: Doğru" ya da "Doğrusu: Yanlış". Önce yalnız renkli düğme ve
 * "Bu sefer olmadı" vardı; önermenin doğru mu yanlış mı olduğu açıkça yazmıyordu. Bütün D/Y yüzeyleri (yol, Çalışma
 * Stüdyosu, ders içi soru, günü gelen tekrar, misafir turu) bu tek bileşeni kullanır.
 */
export function TrueFalseTruthLine({ truth, className }: { truth: boolean; className?: string }) {
  return (
    <p className={className ? `cp-tf-truth ${className}` : "cp-tf-truth"} data-truth={truth ? "dogru" : "yanlis"}>
      {trueFalseTruthLabel(truth)}
    </p>
  );
}
