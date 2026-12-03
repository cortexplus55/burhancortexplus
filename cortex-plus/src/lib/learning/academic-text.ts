import { stripEmphasis } from "@/lib/learning/lesson-board";
import { isProgrammingContext, normalizeMathIdentifiers } from "@/lib/learning/math-identifiers";
import { splitMath, type MathSegment } from "@/lib/learning/math-split";
import { studentSafeText } from "@/lib/learning/student-safe-text";
import { texToReadableText } from "@/lib/text/tex-readable";

/**
 * Akademik metnin tek hattı (1 Aralık 2026, ortak simge katmanı).
 *
 * Kök neden: ders ekranı formülü KaTeX'le çizerken kart başlığı, test seçeneği, yazılı deneme kökü, kart arka yüzü,
 * Yanlışlar Defteri ve sınav sabahı kâğıdının başlıkları aynı metni düz yazı olarak basıyordu; bir kısmı yalnız
 * `$…$` içindeki formülü tanıyordu. Model `F_1`, `x^2`, `H_2O`, `P_{atm}` yazınca ekranda ham "_" ve "^" kalıyordu.
 *
 * Artık bütün akademik yüzeyler aynı sırayla geçer:
 *   1. öğrenci süzgeci (`studentSafeText`: iç etiket, ham HTML, sızıntı),
 *   2. kod gibi değişken adları (`normalizeMathIdentifiers`: `α_r` → `αᵣ`, `açı_radyan` → `açı (radyan)`),
 *   3. formül ayırma + sınırlayıcısız formülün yükseltilmesi (`splitMath` → `bare-math.ts`).
 * Programlama dersinde (2) ve yükseltme atlanır: tanımlayıcılar konunun kendisidir.
 *
 * Ekranda çizen tek bileşen `RichBody`dir (`components/parity/lesson-rich-text.tsx`); `UnicodeFormulaText` ve
 * `MathText` aynı parçalarla çalışır.
 */
export function academicSegments(text: string, topicHint = ""): MathSegment[] {
  const safe = studentSafeText(text ?? "");
  if (!safe) return [];
  const programming = isProgrammingContext(safe, topicHint);
  const normalized = programming ? safe : normalizeMathIdentifiers(safe, { topicHint, programming: false });
  return splitMath(normalized, { promote: !programming });
}

/**
 * Akademik metnin tek satır düz hâli: `aria-label`, `data-label` (telefonda tablo hücresinin başlığı CSS ile basılır)
 * ve kopya için. Formül okunur Unicode'a çevrilir (`F₁`, `x²`); vurgu işaretleri düşer.
 */
export function academicPlainText(text: string, topicHint = ""): string {
  return academicSegments(text, topicHint)
    .map((segment) => (segment.type === "math" ? texToReadableText(segment.value) : stripEmphasis(segment.value)))
    .join("");
}
