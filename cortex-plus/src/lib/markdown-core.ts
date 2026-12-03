import { escapeHtml, splitMath } from "@/lib/learning/math-split";

/**
 * Markdown çizicinin KaTeX'siz çekirdeği (6 Kasım 2026). Formül çizici dışarıdan verilir: sunucu
 * (`renderMarkdownToHtml`) KaTeX'i doğrudan, sohbet bileşeni yalnız formül varsa tembel yükleyerek verir.
 */
export type MathRender = (tex: string, display: boolean) => string;

/**
 * Metin biçimlendirmesi — girdi önce escape edilir, sonra sabit bir izin
 * listesi yeniden uygulanır.
 */
function formatText(text: string) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code class="rounded bg-muted px-1 py-0.5">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    /*
      Kilit bilgi (8 Kasım 2026, sohbet öğretim dili; dersteki EMPHASIS_RULE ile aynı işaret): ==…== turuncu
      fosforlu kalem. İç kısım boşlukla başlayıp bitemez ve "=" taşımaz: "a == b" gibi kod ya da eşitlik vurgu sayılmaz.
    */
    .replace(/==(?![\s=])([^=\n]{1,160}?)(?<![\s=])==/g, '<mark class="cp-key">$1</mark>')
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    /*
      Yalnızca site içi göreli bağlantı: `/dokumanlar/…?page=3#belge-onizleme`.
      Sunucu kaynak listesini bu biçimde üretiyor (chat route → citationHref);
      23 Eylül 2026'da canlıda ham `[ad](/yol)` metni olarak göründü, öğrenci
      kaynağa tıklayamıyordu. `//host`, `https:`, `javascript:` bilerek eşleşmez
      — model çıktısı dış adrese götüremez. Metin zaten escape edilmiş; href
      içinde `&amp;` tarayıcı tarafından geri çözülür. Ters bölü de yasak
      (6 Kasım 2026): tarayıcı `/\evil.com`'u `//evil.com` gibi okuyup dış
      adrese gider.

      `cp-md-link` (1 Aralık 2026): bağlantının rengi temanın belirtecinden (`--cx-text-brand`, globals.css); tarayıcının
      varsayılan bağlantı rengine hiçbir yüzeyde düşmez.
    */
    .replace(
      /\[([^\]\n]+)\]\((\/(?![/\\])[^\s)\\]*)\)/g,
      '<a href="$2" class="cp-md-link underline underline-offset-2 hover:opacity-80">$1</a>',
    );
}

/**
 * Satır içi içerik: önce LaTeX parçaları ayrılır (KaTeX kendi güvenli
 * işaretlemesini üretir), kalan metin escape edilip biçimlendirilir. Formül
 * gövdesi escape'e girmez — aksi hâlde `\frac{a}{b}` içindeki karakterler
 * bozulurdu.
 */
/** Metin parçasında eşlenmemiş (tek sayıda) işaret var mı: "==" ya da "**". */
function oddCount(text: string, marker: string): boolean {
  return text.split(marker).length % 2 === 0;
}

/**
 * Vurgu ya da kalın içinde formül (21 Kasım 2026, öğretmen v3): `==$\sqrt{20}$==` ve `**$x^2$**`. Formül ayrı parça
 * olduğu için işaretler iki yanda yalnız kalıyor, ekranda çıplak "==" görünüyordu. Bir önceki metin parçası eşlenmemiş
 * bir işaretle, bir sonraki onunla kapanıyorsa formül o işaretin içine alınır.
 */
const WRAPPERS: [string, string, string][] = [
  ["==", '<mark class="cp-key">', "</mark>"],
  ["**", "<strong>", "</strong>"],
];

function renderInline(text: string, math: MathRender, breaks = false) {
  const segments = splitMath(text);
  const textHtml = (value: string) => {
    const html = formatText(value);
    // Satır sonu dönüşümü yalnızca metne uygulanır; KaTeX çıktısına dokunmaz.
    return breaks ? html.replace(/\n/g, "<br />") : html;
  };
  const out: string[] = [];
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]!;
    if (segment.type === "math") {
      out.push(math(segment.value, segment.display));
      continue;
    }
    const mathNext = segments[index + 1];
    const after = segments[index + 2];
    const wrapper =
      mathNext?.type === "math" && !mathNext.display && after?.type === "text"
        ? WRAPPERS.find(([marker]) => oddCount(segment.value, marker) && oddCount(after.value, marker))
        : undefined;
    if (!wrapper || mathNext?.type !== "math" || after?.type !== "text") {
      out.push(textHtml(segment.value));
      continue;
    }
    const [marker, open, close] = wrapper;
    const openAt = segment.value.lastIndexOf(marker);
    const closeAt = after.value.indexOf(marker);
    out.push(
      textHtml(segment.value.slice(0, openAt)),
      open,
      textHtml(segment.value.slice(openAt + marker.length)),
      math(mathNext.value, false),
      textHtml(after.value.slice(0, closeAt)),
      close,
    );
    // Sonraki parça, kapanış işaretinden sonrasıyla sürer.
    segments[index + 2] = { type: "text", value: after.value.slice(closeAt + marker.length) };
    index += 1;
  }
  return out.join("");
}

/**
 * Everything is escaped first and only a fixed allow-list of inline formatting
 * is re-applied, so model output can never inject markup or event handlers.
 * Math is the one exception: it is handed to KaTeX with `trust: false`, which
 * emits its own markup and rejects HTML-injecting commands like `\href`.
 */
const LIST_LINE = /^\s*(?:\d+\.|[-*])\s/;
const LIST_ITEM_SPLIT = /\n(?=\s*(?:\d+\.|[-*])\s)/;

/**
 * Numaralı liste mi, Türkçe sıra sayısı mı ("2. ay", "6. ay", "18. ayda")? Liste sırayla gider
 * ve kendi numarasından başlar (`start`); sayılar atlıyorsa satırlar olduğu gibi yazılır. Liste
 * sanılıp 1, 2, 3 diye yeniden numaralanırsa gerçek sayı kaybolur — kıyas ürününün dersinde
 * "2 ay / 6 ay / 9 ay" böyle "1 Ay / 2 Ay / 3 Ay" oldu (18 Ekim 2026, yan yana bakıldı).
 */
function orderedListStart(lines: string[]): number | null {
  const numbers = lines.map((line) => Number(line.match(/^\s*(\d+)\./)?.[1]));
  const first = numbers[0];
  if (!Number.isFinite(first)) return null;
  return numbers.every((value, index) => value === first + index) ? first : null;
}

/*
  "Kaynaklar:\n- [a](/x)" gibi bloklarda başlık satırı ile liste aynı
  paragrafta kalıyordu. Liste satırları ayrı bloğa alınır ki liste kuralı
  yakalasın.
*/
/**
 * "için:1. hesaplayın.2. bölün.3. seçin" gibi yapışık adımları gerçek listeye ayırır.
 * Liste, satır başında `1.` ile başlayan bloklardan üretiliyor; arada satır sonu yoksa
 * hepsi tek paragrafta kalıyordu.
 */
function expandGluedLists(content: string): string {
  return content.replace(
    /([:.])[ \t]*(1[.)](?!\d)[ \t]*\S[\s\S]*?)(?=\n\s*\n|$)/g,
    (full, punct: string, listBody: string) => {
      if (!/[.!?]\s*2[.)](?!\d)[ \t]*\S/.test(listBody) && !/\D2[.)][ \t]/.test(listBody)) return full;
      let list = listBody.replace(/([.!?])[ \t]*(?=[2-9]\d?[.)](?!\d)[ \t]*\S)/g, "$1\n");
      list = list.replace(/^(\d+[.)][^\n]*[.!?])[ \t]*([A-ZÇĞİÖŞÜ])/gm, "$1\n\n$2");
      return `${punct}\n\n${list}`;
    },
  );
}

/**
 * Alıntı satırları bir arada ve çevresinden boş satırla ayrık kalsın: model kutuyu paragrafın hemen altına yazınca
 * paragrafla tek bloğa düşüyordu; kutunun içindeki boş satır (">") da kutuyu bölmesin.
 */
function separateQuoteBlocks(content: string): string {
  const lines = content.split("\n");
  const out: string[] = [];
  let inQuote = false;
  for (const line of lines) {
    const isQuote = /^\s*>/.test(line);
    if (isQuote && !inQuote && out.length && out[out.length - 1].trim()) out.push("");
    if (!isQuote && inQuote && line.trim()) out.push("");
    out.push(isQuote && !line.replace(/^\s*>\s?/, "").trim() ? ">" : line);
    inQuote = isQuote;
  }
  return out.join("\n");
}

/**
 * Adımların arasına boş satır konunca ("1. …\n\n2. …") her adım ayrı liste oluyordu: sohbetin adım çizgisi yalnız
 * ilk adımda çıkıyor, öbürleri "start=2" ile düz numaraya düşüyordu (8 Kasım 2026, canlı ölçüm). Numarası bir
 * öncekinin devamı olan numaralı blok önceki listeye katılır.
 */
function mergeContinuingLists(blocks: string[]): string[] {
  const out: string[] = [];
  for (const block of blocks) {
    const previous = out[out.length - 1];
    const first = Number(block.trim().match(/^(\d+)\.\s/)?.[1]);
    if (previous != null && Number.isFinite(first) && /^\s*\d+\.\s/.test(previous)) {
      const numbers = [...previous.matchAll(/^\s*(\d+)\.\s/gm)].map((match) => Number(match[1]));
      const lines = previous.split("\n");
      const allItems = lines.every((line) => !line.trim() || /^\s*\d+\.\s/.test(line) || /^\s{2,}\S/.test(line));
      if (allItems && numbers.length && first === numbers[numbers.length - 1] + 1) {
        out[out.length - 1] = `${previous}\n${block.trim()}`;
        continue;
      }
    }
    out.push(block);
  }
  return out;
}

function splitTrailingList(block: string): string[] {
  const lines = block.split("\n");
  let start = lines.length;
  while (start > 0 && LIST_LINE.test(lines[start - 1])) start -= 1;
  if (start === 0 || start === lines.length) return [block];
  return [lines.slice(0, start).join("\n"), lines.slice(start).join("\n")];
}

const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/*
  Öğretmen sohbeti iki kavramı tabloyla karşılaştırıyor ("| | Kavram A | Kavram B |").
  2 Ekim 2026'da canlıda tablo çizilmiyor, öğrenci ham çizgileri görüyordu.
  Tablodan önce ya da sonra boş satırsız gelen paragraf ayrı bloğa alınır.
*/
function splitTableBlock(block: string): string[] {
  const lines = block.split("\n");
  const start = lines.findIndex(
    (line, index) => TABLE_ROW.test(line) && TABLE_SEPARATOR.test(lines[index + 1] ?? ""),
  );
  if (start < 0) return [block];
  let end = start + 2;
  while (end < lines.length && TABLE_ROW.test(lines[end])) end += 1;
  return [lines.slice(0, start).join("\n"), lines.slice(start, end).join("\n"), lines.slice(end).join("\n")].filter(
    (part) => part.trim(),
  );
}

function tableCells(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function renderTable(block: string, math: MathRender): string {
  const [head, , ...rows] = block.trim().split("\n");
  const header = tableCells(head);
  const headHtml = header.some(Boolean)
    ? `<thead><tr>${header.map((cell) => `<th>${renderInline(cell, math)}</th>`).join("")}</tr></thead>`
    : "";
  const bodyHtml = rows
    .map((row) => {
      const cells = tableCells(row);
      return `<tr>${header.map((_, index) => `<td>${renderInline(cells[index] ?? "", math)}</td>`).join("")}</tr>`;
    })
    .join("");
  return `<div class="cp-md-table-wrap"><table class="cp-md-table">${headHtml}<tbody>${bodyHtml}</tbody></table></div>`;
}

/**
 * Öğretim kutuları (8 Kasım 2026, sohbet öğretim dili). Öğretmen bir bloğu alıntı satırıyla ("> ") ve bir etiketle
 * başlatır; ekran onu kendi tasarımıyla çizer. Etiket emoji ya da adla tanınır; tanınmayan alıntı sade alıntıdır.
 * Kutunun içi yine bu çiziciden geçer (liste, formül, kilit bilgi).
 */
export type CalloutKind = "exam" | "mistake" | "analogy" | "mnemonic" | "remember" | "why";

const CALLOUTS: { kind: CalloutKind; label: string; match: RegExp }[] = [
  { kind: "exam", label: "Sınav ipucu", match: /^(?:📌\s*)?(?:sınav ipucu)\s*[:：-]?\s*/i },
  { kind: "mistake", label: "Sık yapılan hata", match: /^(?:⚠️?\s*)?(?:sık yapılan hata|sık hata|dikkat)\s*[:：-]?\s*/i },
  { kind: "analogy", label: "Benzetme", match: /^(?:💡\s*)?(?:benzetme)\s*[:：-]?\s*/i },
  { kind: "mnemonic", label: "Ezber kodu", match: /^(?:🧠\s*)?(?:ezber kodu|hafıza kodu)\s*[:：-]?\s*/i },
  { kind: "remember", label: "Akılda kalsın", match: /^(?:✅\s*)?(?:akılda kalsın)\s*[:：-]?\s*/i },
  { kind: "why", label: "Neden böyle?", match: /^(?:🤔\s*)?(?:neden böyle\??)\s*[:：-]?\s*/i },
];

/** Satırların hepsi ">" ile başlıyorsa alıntı bloğunun iç metni; değilse null. */
export function quoteBlockText(block: string): string | null {
  const lines = block.split("\n");
  if (!lines.length || !lines.every((line) => /^\s*>/.test(line))) return null;
  return lines.map((line) => line.replace(/^\s*>\s?/, "")).join("\n").trim();
}

/** Alıntının etiketi: tür, görünen ad ve etiket çıkarılmış gövde. */
export function calloutOf(inner: string): { kind: CalloutKind; label: string; body: string } | null {
  for (const callout of CALLOUTS) {
    const head = inner.match(callout.match);
    if (head && head[0].trim()) {
      return { kind: callout.kind, label: callout.label, body: inner.slice(head[0].length).trim() };
    }
  }
  return null;
}

/*
  Başlıklar ve kaynak ayracı satırları (1 Aralık 2026, ürün sahibi: "h4 gibi başlık seviyeleri ya da sistem etiket
  satırları desteklenmediği için ham '#' ekrana sızıyor"). Çizici başlığı yalnız bloğun başında ve "# " boşluğuyla
  tanıyor, onu da `<p>` olarak basıyordu: paragrafın içindeki başlık satırı, boşluksuz "####Başlık" ve cümlenin
  arkasına yapışmış "… bitti.#### Başlık" olduğu gibi kalıyordu. Şimdi önce her başlık satırı kendi bloğuna iner, sonra
  gerçek `<h1>`…`<h6>` olarak çizilir. "Belgeden", "Genel bilgiden", "Materyal dışı" ve "Kaynaklar:" ayracı başlık
  değil, yapısal rozettir. Kod bloğu, alıntı, tablo, satır içi kod, formül ve bağlantı içindeki "#"e dokunulmaz;
  "C#", "#3 numaralı", cümle içindeki "#etiket" başlık sayılmaz.
*/

export type MarkdownHeading = { level: number; text: string };

/**
 * Satır bir Markdown başlığı mı. "#"…"######" ve ardından boşluk başlıktır; iki ya da daha çok "#" boşluksuz da
 * ("####Başlık"). Tek "#" boşluksuzsa yalnız büyük harfle başlayan çok kelimeli satırda başlıktır ("#3 numaralı",
 * "#etiket", "#Motivasyon" başlık değil). Yalnız "#" dizisinden oluşan satır boş başlıktır (çizilmez). Altıdan çok "#"
 * altıncı düzeydir; sondaki kapanış dizisi ("## Başlık ##") düşer.
 */
export function headingOf(line: string): MarkdownHeading | null {
  const match = line.match(/^[ \t]{0,3}(#+)(.*)$/u);
  if (!match) return null;
  const hashes = match[1]!.length;
  const rest = match[2]!;
  const level = Math.min(hashes, 6);
  if (!rest.trim()) return { level, text: "" };
  const spaced = /^[ \t]/.test(rest);
  const glued = hashes >= 2 && /^\p{L}/u.test(rest);
  const titled = hashes === 1 && /^\p{Lu}\S*[ \t]+\S/u.test(rest);
  if (!spaced && !glued && !titled) return null;
  return { level, text: rest.replace(/[ \t]+#+[ \t]*$/, "").trim() };
}

export type SourceBadgeKind = "document" | "general" | "sources";
export type SourceLabel = { kind: SourceBadgeKind; label: string };

const SOURCE_WORDS = "Belgeden|Genel bilgiden|Materyal dışı|Outside the material|Kaynaklar";
const NOT_SHOWN = "(?:[ \\t]*[—–-][ \\t]*kaynak gösterilmez)?";
/** Satırın tamamı bir kaynak ayracı: "#### Belgeden", "**Genel bilgiden:**", "Kaynaklar:" (Kaynaklar iki nokta ister). */
const SOURCE_LINE = new RegExp(
  `^[ \\t]*(#{1,6}[ \\t]*)?(\\*\\*)?(${SOURCE_WORDS})${NOT_SHOWN}[ \\t]*(?:\\2)?[ \\t]*(:?)[ \\t]*(?:\\2)?[ \\t]*$`,
  "iu",
);
/** Satırın başında iki noktalı ayraç ve ardında metin: "Belgeden: Hücre zarı …" (Kaynaklar satır içinde ayraç değil). */
const SOURCE_INLINE = new RegExp(
  `^([ \\t]*(?:#{1,6}[ \\t]*)?(\\*\\*)?(?:Belgeden|Genel bilgiden|Materyal dışı|Outside the material)${NOT_SHOWN}[ \\t]*(?:\\2)?[ \\t]*:[ \\t]*(?:\\2)?)[ \\t]*(\\S.*)$`,
  "iu",
);

function sourceLabelFor(word: string): SourceLabel {
  const key = word.toLocaleLowerCase("tr");
  if (key === "belgeden") return { kind: "document", label: "Belgeden" };
  if (key === "genel bilgiden") return { kind: "general", label: "Genel bilgiden — kaynak gösterilmez" };
  if (key === "kaynaklar") return { kind: "sources", label: "Kaynaklar" };
  if (key.startsWith("out")) return { kind: "general", label: "Outside the material" };
  return { kind: "general", label: "Materyal dışı" };
}

/** Satır (tek başına) bir kaynak ayracı mı; değilse null. */
export function sourceLabelOf(line: string): SourceLabel | null {
  const match = line.match(SOURCE_LINE);
  if (!match) return null;
  const word = match[3]!;
  // "Kaynaklar" ancak iki noktayla ya da başlık işaretiyle ayraçtır; düz "Kaynaklar" bir cümlenin başı olabilir.
  if (/^kaynaklar$/i.test(word) && !match[4] && !match[1]) return null;
  return sourceLabelFor(word);
}

/** Yapısal rozet: ekranda başlık değil, türüne göre renklenen küçük hap (`components/chat/source-badge.tsx` ile aynı). */
export function sourceBadgeHtml({ kind, label }: SourceLabel): string {
  return `<p class="cx-source-line"><span class="cx-source-badge" data-kind="${kind}">${escapeHtml(label)}</span></p>`;
}

/** Satır içi kod, formül ve bağlantı korunur: içlerindeki "#" başlık sayılmaz. */
const PROTECTED_SPAN = /`[^`\n]*`|\$\$[^$\n]*\$\$|\$[^$\n]+\$|\\\([^\n]*?\\\)|\[[^\]\n]*\]\([^)\n]*\)/g;
/** Cümleye yapışık başlık: "… bitti.#### Başlık", "Not ## Özet" (en az iki "#"; harfle ya da "2. " gibi numarayla). */
const GLUED_HEADING = /([^#\s])[ \t]*(#{2,6})(?!#)[ \t]*(?=\p{L}|\d+[.)][ \t])/gu;
/** Cümle sonuna yapışık tek "#" başlık: "… bitti.# Başlık" (önce noktalama, sonra boşluk ve büyük harf; "C# dili" değil). */
const GLUED_SINGLE = /([.!?:;)])[ \t]*#(?!#)[ \t]+(?=\p{Lu})/gu;
/** Satırın sonunda kalan başlıksız "##" dizisi (akış yarıda ya da model artığı). */
const DANGLING_HASHES = /([^#\s])[ \t]*#{2,6}[ \t]*$/u;

function splitGluedHeadings(line: string): string {
  if (!line.includes("#")) return line;
  const kept: string[] = [];
  const masked = line.replace(PROTECTED_SPAN, (span) => {
    kept.push(span);
    return `\u0000${kept.length - 1}\u0000`;
  });
  const split = masked
    .replace(GLUED_HEADING, "$1\n$2 ")
    .replace(GLUED_SINGLE, "$1\n# ")
    .replace(DANGLING_HASHES, "$1");
  return split.replace(/\u0000(\d+)\u0000/g, (_all, index: string) => kept[Number(index)] ?? "");
}

/**
 * Başlık ve kaynak ayracı satırlarını kendi bloklarına ayırır (önü ve arkası boş satır). `plain`: kopyala ve sesli
 * okuma için başlık işareti düşer, başlığın metni kalır. Kod bloğu, çok satırlı formül, alıntı ve tablo satırlarına
 * dokunulmaz (alıntının içi kendi çiziminde aynı yoldan geçer).
 */
function layoutHeadingLines(content: string, plain: boolean): string {
  const out: string[] = [];
  let fence = false;
  let displayMath = false;
  const isolate = (line: string) => {
    if (out.length && out[out.length - 1]!.trim()) out.push("");
    out.push(line);
    out.push("");
  };
  for (const raw of content.replace(/\r\n?/g, "\n").split("\n")) {
    const trimmed = raw.trim();
    if (trimmed.startsWith("```")) {
      fence = !fence;
      out.push(raw);
      continue;
    }
    if (fence) {
      out.push(raw);
      continue;
    }
    const dollars = raw.match(/\$\$/g)?.length ?? 0;
    if (displayMath) {
      if (dollars % 2 === 1 || /\\\]/.test(raw)) displayMath = false;
      out.push(raw);
      continue;
    }
    if (dollars % 2 === 1 || (/\\\[/.test(raw) && !/\\\]/.test(raw))) {
      displayMath = true;
      out.push(raw);
      continue;
    }
    if (/^\s*[>|]/.test(raw)) {
      out.push(raw);
      continue;
    }
    for (const line of splitGluedHeadings(raw).split("\n")) {
      if (sourceLabelOf(line)) {
        isolate(plain ? line.replace(/^[ \t]*#{1,6}[ \t]*/, "").trim() : line.trim());
        continue;
      }
      const inline = line.match(SOURCE_INLINE);
      if (inline) {
        // Düz metinde etiket cümlesiyle aynı satırda kalır ("Belgeden: …"); ekranda rozet ayrı satırda.
        if (plain) out.push(line.replace(/^[ \t]*#{1,6}[ \t]*/, ""));
        else {
          isolate(inline[1]!.trim());
          out.push(inline[3]!);
        }
        continue;
      }
      const heading = headingOf(line);
      if (heading) {
        // Boş başlık ("####" tek başına) hiç çizilmez.
        if (heading.text) isolate(plain ? heading.text : line.trim());
        continue;
      }
      out.push(line);
    }
  }
  return out.join("\n");
}

/** Başlık ve kaynak ayracı satırları kendi bloklarında (öğretmen v3 bölümleri de buna göre ayrılır). */
export function separateHeadingLines(content: string): string {
  return layoutHeadingLines(content, false);
}

/** Kopyala ve sesli okuma için: başlık işaretleri ("#", "####", yapışık "… bitti.## Özet") düşer, metni kalır. */
export function plainMarkdownHeadings(content: string): string {
  return layoutHeadingLines(content, true).replace(/\n{3,}/g, "\n\n");
}

const HEADING_SIZE = ["text-lg", "text-base", "text-sm", "text-sm", "text-sm", "text-sm"] as const;

function renderHeading(heading: MarkdownHeading, math: MathRender): string {
  if (!heading.text) return "";
  const level = heading.level;
  return `<h${level} class="cp-md-h ${HEADING_SIZE[level - 1]} font-semibold">${renderInline(heading.text, math)}</h${level}>`;
}

export function renderMarkdownWith(content: string, math: MathRender): string {
  return mergeContinuingLists(
    separateQuoteBlocks(expandGluedLists(separateHeadingLines(content)))
      .split(/\n{2,}/)
      .flatMap(splitTableBlock)
      .flatMap(splitTrailingList),
  )
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return "";

      if (TABLE_ROW.test(trimmed.split("\n")[0]) && TABLE_SEPARATOR.test(trimmed.split("\n")[1] ?? "")) {
        return renderTable(trimmed, math);
      }

      const quoted = quoteBlockText(trimmed);
      if (quoted != null) {
        const callout = calloutOf(quoted);
        if (!callout) return `<blockquote class="cp-md-quote">${renderMarkdownWith(quoted, math)}</blockquote>`;
        const body = callout.body ? renderMarkdownWith(callout.body, math) : "";
        return `<aside class="cp-callout cp-callout--${callout.kind}" data-callout="${callout.kind}"><p class="cp-callout-label">${callout.label}</p><div class="cp-callout-body">${body}</div></aside>`;
      }

      // Kaynak ayracı ("Belgeden", "Genel bilgiden", "Kaynaklar:") başlık değil, rozet.
      const source = sourceLabelOf(trimmed);
      if (source) return sourceBadgeHtml(source);

      const mathOnly = splitMath(trimmed);
      if (mathOnly.length === 1 && mathOnly[0]?.type === "math" && mathOnly[0].display) {
        return `<div class="cp-md-formula">${math(mathOnly[0].value, true)}</div>`;
      }
      if (/^(?:dikkat|uyarı|alarm|önemli)\b/i.test(trimmed)) {
        return `<aside class="cp-md-warn">${renderInline(trimmed, math, true)}</aside>`;
      }

      if (trimmed.startsWith("```")) {
        const code = trimmed.replace(/^```[a-zA-Z]*\n?/, "").replace(/```$/, "");
        return `<pre class="overflow-x-auto rounded-md bg-muted p-3 text-xs"><code>${escapeHtml(
          code,
        )}</code></pre>`;
      }

      // Başlık kendi bloğunda (separateHeadingLines); gerçek <h1>…<h6>. Ardına satır kalmışsa o satırlar ayrıca çizilir.
      const firstLine = trimmed.split("\n")[0]!;
      const heading = headingOf(firstLine);
      if (heading) {
        const rest = trimmed.slice(firstLine.length).trim();
        return renderHeading(heading, math) + (rest ? renderMarkdownWith(rest, math) : "");
      }

      const ordered = /^\d+\./.test(trimmed);
      const start = ordered ? orderedListStart(trimmed.split(LIST_ITEM_SPLIT)) : null;
      if (LIST_LINE.test(trimmed) && (!ordered || start != null)) {
        const items = trimmed
          .split(LIST_ITEM_SPLIT)
          .map((line) => line.replace(/^(\d+\.|[-*])\s+/, "").trim())
          .filter(Boolean)
          .map((item) => `<li>${renderInline(item, math, true)}</li>`)
          .join("");
        return ordered
          ? `<ol class="list-decimal space-y-1 pl-5"${start != null && start !== 1 ? ` start="${start}"` : ""}>${items}</ol>`
          : `<ul class="list-disc space-y-1 pl-5">${items}</ul>`;
      }

      return `<p>${renderInline(trimmed, math, true)}</p>`;
    })
    .join("");
}
