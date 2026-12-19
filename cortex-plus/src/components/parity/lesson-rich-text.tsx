"use client";

import { studentTextParts } from "@/lib/learning/lesson-board";
import "katex/dist/katex.min.css";
import { plainMath } from "@/lib/learning/math-split";
import { academicSegments } from "@/lib/learning/academic-text";
import { useMathRenderer } from "@/components/learning/use-math-renderer";
import { splitLiveWords } from "@/lib/learning/live-writing";
import { useLiveWords } from "@/components/parity/live-notebook/live-words";
import "@/styles/exam-lesson-steps.css";

/**
 * Öğrenciye giden akademik metnin TEK çizicisi: `$…$` matematiği KaTeX ile, **terim** vurgusu kalın. Ders adımları
 * bunu kullanıyordu; quiz ve flashcard aynı metni düz yazı olarak basıyordu — derste dizilmiş görünen bir formül
 * testte ham `$\frac{a}{b}$` olarak kalırdı.
 *
 * Ortak simge katmanı (1 Aralık 2026): metin `academicSegments`ten geçer (öğrenci süzgeci → değişken adları →
 * formül ayırma + sınırlayıcısız `F_1`, `x^2`, `H_2O`, `\frac{a}{b}` yükseltmesi). Ders kartı, test kökü ve
 * seçeneği, kart yüzü, doğru/yanlış önermesi, yazılı deneme, Yanlışlar Defteri, tekrar ve sınav sabahı kâğıdı (koyu
 * ve A4), sözlü, düello ve seviye kontrolü bu bileşenden geçer; ekranda ham "_", "^" ya da ters bölü kalmaz. Bekçi:
 * `ortak-simge-katmani.test.ts` (normalleştirici), `ortak-simge-katmani-ekran.test.tsx` (yüzeyler + kaynak bekçisi).
 *
 * `inline`: başlık, seçenek ve `<p>`/`<button>` içi kullanım; blok formül de `<span>` olur (geçersiz iç içe öğe yok).
 *
 * Canlı Defter Modu (28 Kasım 2026): `LiveWords` bağlamı açıksa düz metin kelime kelime (`.lw`), formül ve vurgu
 * tek parça (`.lw-atom`, `.lw-hl`) çizilir. Bölme yukarıdaki ayrıştırmadan SONRA yapılır; formül hiç bölünmez.
 */
export function RichBody({ text, topicHint = "", inline = false }: { text: string; topicHint?: string; inline?: boolean }) {
  const segments = academicSegments(text, topicHint);
  // KaTeX yalnız formül varsa yüklenir (6 Kasım 2026); o ana kadar formül okunur düz metindir.
  const renderer = useMathRenderer(segments.some((segment) => segment.type === "math"));
  const renderMath = renderer?.renderMath ?? ((tex: string) => plainMath(tex));
  const live = useLiveWords();
  return (
    <>
      {segments.flatMap((segment, segIndex) => {
        if (segment.type === "math") {
          const Tag = segment.display && !inline ? "div" : "span";
          return (
            <Tag
              key={`m-${segIndex}`}
              data-lw-math={live ? segment.value : undefined}
              className={
                live
                  ? segment.display
                    ? "als-formula cp-lesson-math lw lw-atom"
                    : "lw lw-atom"
                  : segment.display
                    ? "als-formula cp-lesson-math"
                    : undefined
              }
              dangerouslySetInnerHTML={{
                __html: renderMath(segment.value, segment.display),
              }}
            />
          );
        }
        return studentTextParts(segment.value).map((part, index) =>
          part.exam ? (
            // Sınav vurgusu (18 Ekim 2026): sınavda soru olacak kesin bilgi, turuncu işaret.
            <mark
              key={`${segIndex}-${index}`}
              className={live ? "als-exam lw lw-hl lw-hl--key" : "als-exam"}
              title="Sınavda çıkar"
            >
              {part.text}
            </mark>
          ) : part.bold ? (
            <strong key={`${segIndex}-${index}`} className={live ? "als-term lw lw-hl lw-hl--term" : "als-term"}>
              {part.text}
            </strong>
          ) : live ? (
            splitLiveWords(part.text).map((word, wordIndex) => (
              <span key={`${segIndex}-${index}-${wordIndex}`} className="lw">
                {word}
              </span>
            ))
          ) : (
            <span key={`${segIndex}-${index}`}>{part.text}</span>
          ),
        );
      })}
    </>
  );
}
