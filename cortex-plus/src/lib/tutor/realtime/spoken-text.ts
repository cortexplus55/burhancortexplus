import type { BoardCardInput } from "@/lib/tutor/realtime/board-cards";

/*
  Akan öğretmen metnini cümlelere böler ve tahta kartı işaretini ayıklar (4 Aralık 2026, yazı tabanlı ses motoru). Saf:
  ağ ve saat yok; sunucu (cümle cümle seslendirme) ve testler aynı kodu koşar.

  Cümle sınırı: ".", "!", "?", "…" ya da satır sonu, ardından boşluk ve büyük harf / rakam / tırnak. Bölünmeyenler
  (dersten bağımsız, Türkçe yazım kuralı): kısaltmalar ("Dr.", "vb.", "md."), sıra sayıları ("3. madde", "II. dönem"),
  tek harfli baş harfler ("A. B."), ondalıklar ("3.5", "3,5"). Sınırı olmadan uzayan metin VOICE_SENTENCE_MAX_CHARS'ta
  virgül ya da boşlukta kesilir (ses gecikmesin, TTS satır sınırı aşılmasın).

  İlk parça erken (4 Aralık 2026, canlı ölçüm): ilk sesin hazır olma süresi ilk cümlenin uzunluğuyla artıyor (42 karakter
  ~1,1 sn, 110 karakter ~1,6 sn, 170 karakter ~2,2 sn; ortanca ilk cümle ~110 karakter). Bu yüzden turun YALNIZ ilk parçası,
  cümle sonu gelmeden VOICE_LEAD_CLAUSE_MIN_CHARS'ı geçmiş ilk virgül / noktalı virgül / iki noktada (ardından boşluk:
  "3,5" bölünmez) kesilir; geri kalan cümle sonraki parça olarak arkasından seslendirilir (aynı anda en çok üç).

  Tahta kartı: modelin ayrı satıra yazdığı `[[tahta|tür|başlık|gövde]]` (tür: formula, concept, summary). İşaret ne
  sese ne ekrana gider; kart ayrıca döner. Kapanmamış işaret beklenir; akış biterse atılır.
*/

/** Sınırı olmadan uzayan cümle bu boyda kesilir. */
export const VOICE_SENTENCE_MAX_CHARS = 240;
/** Turun ilk parçası, cümle sonu gelmeden bu boyu geçmiş ilk virgül / ";" / ":" işaretinde kesilir. */
export const VOICE_LEAD_CLAUSE_MIN_CHARS = 25;

const ABBREVIATIONS = new Set([
  "dr", "prof", "doç", "yrd", "op", "uzm", "av", "müh", "mr", "mrs", "ms", "st",
  "vb", "vs", "vd", "örn", "ör", "bkz", "bk", "krş", "md", "mad", "s", "sy", "ss", "yy", "no", "nr", "tel",
  "sn", "cad", "sok", "apt", "mah", "c", "a.g.e", "age", "ed", "çev", "haz", "yay", "bşk", "gen", "org",
]);

const ROMAN = /^[IVXLCDM]{1,6}$/;

function lastToken(text: string): string {
  const match = /([\p{L}\p{N}.]+)$/u.exec(text);
  return match ? match[1]! : "";
}

/** `text[index]` bir cümle sonu mu (index noktalama işaretinin yeri). */
function isBoundary(text: string, index: number): boolean {
  const mark = text[index]!;
  if (mark === "\n") return true;
  const after = text.slice(index + 1);
  // Sonrası henüz gelmediyse karar beklenir (akışta).
  if (!after.length) return false;
  if (!/^\s/.test(after)) return false;
  const next = after.replace(/^\s+/, "");
  if (!next.length) return false;
  if (!/^[\p{Lu}\p{N}"'“‘(«]/u.test(next)) return false;
  if (mark !== ".") return true;
  // "..." üç nokta: cümle sonu.
  if (text[index - 1] === ".") return true;
  const token = lastToken(text.slice(0, index));
  if (!token) return true;
  const bare = token.replace(/\.+$/, "");
  if (ABBREVIATIONS.has(bare.toLocaleLowerCase("tr"))) return false;
  // Sıra sayısı ("3. madde", "12. yüzyıl", "II. Mahmut") ve tek harfli baş harf ("A. B.").
  if (/^\d{1,4}$/.test(bare)) return false;
  if (ROMAN.test(bare)) return false;
  if (/^\p{Lu}$/u.test(bare)) return false;
  return true;
}

/** Uzun metni sınırın altında, en son virgül / noktalı virgül / iki nokta ya da boşlukta keser. */
function hardCut(text: string, max: number): number {
  const window = text.slice(0, max);
  // The comma in 1,25 and the colon in 10:30 must travel with both digits.
  for (let at = window.length - 1; at > max * 0.4; at -= 1) {
    if (/[,;:]/.test(window[at]!) && /\s/.test(text[at + 1]!)) return at + 1;
  }
  const space = window.lastIndexOf(" ");
  return space > 0 ? space + 1 : max;
}

const TAHTA_OPEN = "[[";
const TAHTA_CLOSE = "]]";

/** `[[tahta|tür|başlık|gövde]]` → kart girdisi (süzgeç çağıranda: `sanitizeBoardCard`); başka işaret null. */
export function parseBoardMarkup(inner: string): BoardCardInput | null {
  const parts = inner.split("|");
  if (parts.length < 4) return null;
  if (parts[0]!.trim().toLocaleLowerCase("tr") !== "tahta") return null;
  const kind = parts[1]!.trim().toLowerCase();
  const title = parts[2]!.trim();
  let body = parts.slice(3).join("|").trim();
  // Özet maddeleri tek satırda ";" ile gelir: her madde ayrı satır olur.
  if (kind === "summary") body = body.split(/\s*;\s*/).filter(Boolean).join("\n");
  return { kind, title, body };
}

/** Görünen ve seslendirilen cümleden yazışma işaretlerini temizler (kalın, başlık, madde işareti). */
export function cleanSentence(text: string): string {
  return text
    .replace(/\*\*|__|`/g, "")
    // A spaced unary minus at the start of an equation is not a bullet.
    .replace(/^\s*-\s+(?=(?:\d+(?:[.,]\d+)?|\p{L})\s*(?:[+×÷*/=<>−°^]|-\s|$))/u, "−")
    .replace(/^\s*(?:#{1,6}\s+|[-*•]\s+)/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export type SpokenChunk = { sentences: string[]; cards: BoardCardInput[] };

export class SpokenTextStream {
  private buffer = "";
  private readonly max: number;
  private readonly leadClause: number | null;
  private emitted = 0;

  constructor(options: { maxChars?: number; leadClauseMinChars?: number | null } = {}) {
    this.max = options.maxChars ?? VOICE_SENTENCE_MAX_CHARS;
    this.leadClause = options.leadClauseMinChars === undefined ? VOICE_LEAD_CLAUSE_MIN_CHARS : options.leadClauseMinChars;
  }

  /** Yeni parça: tamamlanan cümleler ve kartlar döner. */
  push(delta: string): SpokenChunk {
    this.buffer += delta;
    return this.extract(false);
  }

  /** Akış bitti: kalan metin son cümle olur; kapanmamış işaret atılır. */
  flush(): SpokenChunk {
    const out = this.extract(true);
    const rest = cleanSentence(this.buffer);
    this.buffer = "";
    if (rest) out.sentences.push(rest);
    return out;
  }

  private extract(final: boolean): SpokenChunk {
    const sentences: string[] = [];
    const cards: BoardCardInput[] = [];
    for (;;) {
      const open = this.buffer.indexOf(TAHTA_OPEN);
      // İşaretten önceki kısım konuşulabilir; işaret kapanana kadar sonrası beklenir.
      const speakableEnd = open === -1 ? this.buffer.length : open;
      const cut = this.firstBoundary(this.buffer.slice(0, speakableEnd), final && open === -1);
      if (cut !== null) {
        const sentence = cleanSentence(this.buffer.slice(0, cut));
        this.buffer = this.buffer.slice(cut).replace(/^\s+/, "");
        if (sentence) {
          sentences.push(sentence);
          this.emitted += 1;
        }
        continue;
      }
      if (open === -1) break;
      const close = this.buffer.indexOf(TAHTA_CLOSE, open + TAHTA_OPEN.length);
      if (close === -1) {
        if (final) {
          // Kapanmamış işaret: öncesi konuşulur, işaret atılır.
          const before = cleanSentence(this.buffer.slice(0, open));
          if (before) {
            sentences.push(before);
            this.emitted += 1;
          }
          this.buffer = "";
        }
        break;
      }
      const before = cleanSentence(this.buffer.slice(0, open));
      if (before) {
        sentences.push(before);
        this.emitted += 1;
      }
      const card = parseBoardMarkup(this.buffer.slice(open + TAHTA_OPEN.length, close));
      if (card) cards.push(card);
      this.buffer = this.buffer.slice(close + TAHTA_CLOSE.length).replace(/^\s+/, "");
    }
    return { sentences, cards };
  }

  /** İlk cümle sonunun bittiği yer (sonraki karakterin dizini); yoksa null. Uzun metin sınırında kesilir. */
  private firstBoundary(text: string, final: boolean): number | null {
    const sentenceEnd = this.sentenceEnd(text);
    // Turun ilk parçası, cümle sonundan önce gelen ilk uygun virgülde kesilir.
    const lead = this.leadCut(text);
    if (lead !== null && lead <= this.max && (sentenceEnd === null || lead < sentenceEnd)) return lead;
    if (sentenceEnd !== null && sentenceEnd <= this.max) return sentenceEnd;
    if (text.length > this.max) return hardCut(text, this.max);
    // Akış bitince kalan metni `flush` toplar.
    void final;
    return null;
  }

  private sentenceEnd(text: string): number | null {
    for (let index = 0; index < text.length; index += 1) {
      const mark = text[index]!;
      if (mark !== "." && mark !== "!" && mark !== "?" && mark !== "…" && mark !== "\n") continue;
      if (isBoundary(text, index)) {
        // Art arda işaretler ("?!", "...") cümleye dahil.
        let end = index + 1;
        while (end < text.length && /[.!?…"'”’)»]/.test(text[end]!)) end += 1;
        return end;
      }
    }
    return null;
  }

  /** Turun ilk parçası: en az `leadClause` karakterden sonraki ilk ", " / "; " / ": " işaretinden sonrası. */
  private leadCut(text: string): number | null {
    if (this.leadClause === null || this.emitted > 0) return null;
    const pattern = /[,;:](?=\s)/g;
    pattern.lastIndex = this.leadClause;
    const match = pattern.exec(text);
    return match ? match.index + 1 : null;
  }
}
