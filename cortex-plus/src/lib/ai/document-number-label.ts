import type { ChatCitation, ChatEvidence } from "@/lib/ai/chat-citations";
import { stripOrphanCitations } from "@/lib/ai/chat-answer-settle";
import {
  claimsStoredFact,
  localDocumentCheck,
  numberRuns,
  splitOutsideMaterial,
  withoutListMarkers,
} from "@/lib/ai/document-answer-verification";

/*
  Kaynakta olmayan sayıyı "Genel bilgiden:" diye etiketle (4 Aralık 2026, ürün sahibinin kararı).

  Canlı kayıt: belgeli sohbette (öğrencinin "Yalnızca belgem" demediği modda) cevaptaki bir sayı kaynakta ve soruda
  geçmiyordu, cevap da hiç bölüm etiketi taşımıyordu. Kaynak denetimi `mixed_mode_missing_sections` ile modele hiç
  gitmeden reddediyor, sistemin kendi bağladığı notta cevap sayfa atfı düşürülerek olduğu gibi kabul ediliyordu: sayı
  etiketsiz, notun içinden gelmiş gibi duruyordu. Belge bağlanmamış sohbette aynı red yeniden yazım turu (yavaşlık ve
  ek maliyet) açıyordu.

  Kural (dar ve hepsi ya da hiçbiri): yalnız hiçbir bölüm etiketi taşımayan cevapta, kaynakta ve soruda geçmeyen sayı
  taşıyan her paragraf kendi satırındaki "Genel bilgiden:" etiketiyle ayrılır; sonraki belge paragrafı "Belgeden:"
  etiketiyle yeniden açılır (ekran genel bölümü ancak o işaretle kapatıyor). Paragrafın içindeki sayfa atfı da kalkar
  (genel bilgi atıf taşımaz). Kod cümle yazmaz, sayı silmez, sayfa atfı eklemez; yalnız etiket ve etiket satırı koyar.

  Bilerek etiketlenmeyen (eski sıkı yol aynen sürer, null döner): hesap ya da formül taşıyan paragraf (sayı kaynaktan
  türetilmiş olabilir; türetimi ayrıca bağımsız çözüm ve eğitim denetimi sınar), tablo, alıntı kutusu, kod ve formül
  bloğu, "belgede yazıyor" diyen paragraf. "Yalnızca belgem" modunda bu yol hiç çağrılmaz.
*/

/** Etiket yalnız kendi satırında: liste, tablo ya da biçimli paragrafın önüne yapışmaz. */
export const NUMBER_GENERAL_LABEL = "Genel bilgiden:";
export const NUMBER_DOC_LABEL = "Belgeden:";

/** Sayının kaynaktan türetilmiş olabileceği paragraf: eşitlik, çarpma/bölme işareti, sayılar arası işlem, formül. */
const COMPUTATION = /=|[×÷·√]|\d\s*[+*/^]\s*\d|\$|\\\(/;
/** Etiket önüne konamayan paragraf türleri: kod, formül bloğu, tablo satırı, alıntı kutusu. */
const UNLABELABLE = /^\s*(?:```|\$\$|\||>)/;
const MARKER_ONLY = /^\s*(?:\[\[[^\]]*\]\]\s*)+$/;
/** Belgeyi ya da öğrencinin notunu anan paragraf ("belgede 101 yazıyor", "notlarında geçiyor") genel bilgi etiketi alamaz. */
const DOCUMENT_MENTION = /(?<![\p{L}])(?:belge|kayna[kğ]|materyal|not(?:u|lar|um))[\p{L}]*/iu;
const HAS_SECTION_LABEL = /(?:Belgeden|Genel bilgiden|Materyal dışı|Outside the material)\s*:/i;

export type NumberLabelFix = {
  content: string;
  /** Etiketlenen paragraf sayısı. */
  labeled: number;
  /** Cevapta kalan belge paragraflarının sayfa atıfları (etiketlenenlerin atfı sayılmaz). */
  citations: ChatCitation[];
};

/**
 * Etiketlenecek bir şey varsa etiketli cevap, yoksa (ya da kural dışı bir paragraf varsa) null: çağıran eski yola döner.
 */
export function labelUnsupportedNumberParagraphs(input: {
  question: string;
  answer: string;
  evidence: ChatEvidence[];
}): NumberLabelFix | null {
  const answer = input.answer;
  if (!input.evidence.length || answer.includes("```")) return null;
  if (HAS_SECTION_LABEL.test(answer) || splitOutsideMaterial(answer).labeled) return null;

  const known = new Set([
    ...numberRuns(input.evidence.map((item) => item.content).join("\n")),
    ...numberRuns(input.question),
  ]);
  const paragraphs = answer.split(/\n{2,}/);
  const unknownIn = (paragraph: string) =>
    [...numberRuns(withoutListMarkers(paragraph))].filter((run) => run.length >= 2 && !known.has(run));

  const targets = new Set<number>();
  for (const [index, paragraph] of paragraphs.entries()) {
    if (!unknownIn(paragraph).length) continue;
    if (COMPUTATION.test(paragraph) || UNLABELABLE.test(paragraph) || claimsStoredFact(paragraph) || DOCUMENT_MENTION.test(paragraph)) {
      return null;
    }
    targets.add(index);
  }
  if (!targets.size) return null;

  const out: string[] = [];
  let reopenDoc = false;
  for (const [index, paragraph] of paragraphs.entries()) {
    if (targets.has(index)) {
      out.push(`${NUMBER_GENERAL_LABEL}\n${stripOrphanCitations(paragraph.trim())}`);
      reopenDoc = true;
      continue;
    }
    // Genel bölüm bu paragraftan önce kapanmalı; yalnız işaret taşıyan ya da boş paragraf bölümü açmaz.
    if (reopenDoc && paragraph.trim() && !MARKER_ONLY.test(paragraph)) {
      out.push(`${NUMBER_DOC_LABEL}\n${paragraph.trimStart()}`);
      reopenDoc = false;
      continue;
    }
    out.push(paragraph);
  }

  const kept = paragraphs.filter((_, index) => !targets.has(index)).join("\n\n").trim();
  const citations = kept ? localDocumentCheck({ question: input.question, answer: kept, evidence: input.evidence }).citations : [];
  return { content: out.join("\n\n"), labeled: targets.size, citations };
}
