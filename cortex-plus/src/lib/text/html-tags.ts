/**
 * Öğrenci metnindeki ham HTML etiketleri (29 Kasım 2026, P0). Canlı derste model anlatım metnine
 * `<span style="…">…</span>` yazdı; React metni kaçışla bastığı için etiket ekranda düz yazı olarak göründü. Bu modül
 * yalnız bilinen biçim etiketlerini söker, içlerindeki yazıyı bırakır. Saf modül (sunucu ve tarayıcı).
 *
 * Matematik bozulmaz: etiket adı `<`'nin hemen ardından harfle başlamalı ve bilinen bir ad olmalı; "x<5", "a < b",
 * "<=", "2<x<7" dokunulmaz. `$…$` formülleri ve `…` kod parçaları atlanır. Tek harfli adlar (b, i, u, a, s) zincirli
 * eşitsizlikle karışabildiği için ("a<b>c") yalnız metinde kapanış etiketi de varsa sökülür.
 */

const BLOCK_TAGS = ["p", "div", "li", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article", "blockquote", "table", "tr"];
const INLINE_TAGS = [
  "span",
  "font",
  "mark",
  "strong",
  "em",
  "small",
  "big",
  "sub",
  "sup",
  "ins",
  "del",
  "strike",
  "label",
  "td",
  "th",
  "tbody",
  "thead",
  "center",
  "abbr",
  "cite",
  "q",
];
const SHORT_TAGS = ["b", "i", "u", "a", "s"];

const NAMES = [...BLOCK_TAGS, ...INLINE_TAGS].join("|");
/** Açılış ya da kapanış, öznitelikli ya da özniteliksiz; ad büyük-küçük harf duyarsız. */
const TAG = new RegExp(`<\\/?(?:${NAMES})(?=[\\s/>])(?:\\s+[^<>]*?)?\\s*\\/?>`, "giu");
const BREAK = /<br\s*\/?>|<hr\s*\/?>/giu;
const BLOCK_CLOSE = new RegExp(`<\\/(?:${BLOCK_TAGS.join("|")})\\s*>`, "giu");
const PROTECTED = /(\$\$[\s\S]*?\$\$|\$[^$\n]+\$|`[^`\n]*`)/u;

const ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
};

/** Metinde sökülecek bir etiket var mı (ucuz ön kontrol). */
export function hasHtmlTags(text: string): boolean {
  if (!text || !text.includes("<")) return false;
  TAG.lastIndex = 0;
  if (TAG.test(text) || /<br\s*\/?>/iu.test(text)) {
    TAG.lastIndex = 0;
    return true;
  }
  return SHORT_TAGS.some((name) => new RegExp(`<\\/${name}\\s*>`, "iu").test(text));
}

function stripPlain(segment: string, closes: ReadonlySet<string>): string {
  let out = segment.replace(BREAK, "\n").replace(BLOCK_CLOSE, "\n").replace(TAG, "");
  for (const name of closes) {
    const short = new RegExp(`<\\/?${name}(?=[\\s/>])(?:\\s+[^<>]*?)?\\s*\\/?>`, "giu");
    out = out.replace(short, "");
  }
  return out;
}

/**
 * Bilinen HTML etiketlerini söker, içteki yazıyı bırakır; `<br>` ve blok kapanışı satır sonu olur. Etiket söküldüyse
 * yaygın karakter varlıkları (`&nbsp;`, `&amp;` …) da çözülür. Etiket yoksa metin aynen döner.
 */
export function stripHtmlTags(text: string): string {
  if (!hasHtmlTags(text)) return text;
  // HTML'nin kendisini anlatan metin (web dersi, kod bloğu): etiketler konu, sökülmez.
  if (/```/u.test(text) || /(?<![\p{L}])html(?![\p{L}])/iu.test(text)) return text;
  const closes = new Set(SHORT_TAGS.filter((name) => new RegExp(`<\\/${name}\\s*>`, "iu").test(text)));
  const parts = text.split(PROTECTED);
  const out = parts
    .map((part, index) => (index % 2 === 1 ? part : stripPlain(part, closes)))
    .join("")
    .replace(/&(?:nbsp|amp|lt|gt|quot|apos|#39);/giu, (entity) => ENTITIES[entity.toLowerCase()] ?? entity)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
  return out;
}
