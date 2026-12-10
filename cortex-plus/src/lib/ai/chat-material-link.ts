/**
 * Ana sohbetin öğrencinin kendi materyaline bağlanması (15 Kasım 2026, `/ogretmen` canlı stres testi).
 *
 * Canlıda öğrenci "Sor" çubuğundan kendi notundan özet istedi; hazırlık ve belge hesabında yüklü olduğu hâlde sohbet
 * "Genel" modda açıldığı için hiçbir belgeye bakılmadı ve öğretmen "not bu sohbette görünmüyor, yeniden yükle" dedi.
 * Bu modül modelsiz ve saftır (istemci de okuyabilir):
 *
 * - `matchChatMaterial`: mesajı öğrencinin hazırlıklarının adlarıyla, konu başlıklarıyla ve belge adlarıyla eşler;
 *   "N gün sonraki sınav" ifadesini sınav tarihine bağlar; hiçbiri yoksa ana ekranda seçili hazırlık geçerlidir.
 * - `detectChatIntent`: özet / son tekrar isteği ve sekiz çalışma aracından biri (test, deneme, kartlar, …).
 * - `buildChatActions`: cevabın altındaki gerçek stüdyo düğmeleri (adres sunucunun okuduğu yol adımlarından).
 * - Tura özel istem satırları: biçimi anlatır, konu örneği taşımaz.
 *
 * Eşleştirme kelime kökleriyle yapılır (ilk beş harf; Türkçe ekler sonda). Kod hiçbir ders ya da konu adı bilmez:
 * adlar öğrencinin kendi kayıtlarından gelir.
 */

import type { StudyNodeRef, StudyToolId } from "@/lib/learning/study-tools";
import { STUDIO_MAX_TOPICS, topicsDisplayLabel } from "@/lib/learning/studio-topics";
import {
  mockExamSetupHref,
  openStudyActivity,
  studyActivityHref,
  studyPodcastHref,
  studySketchVideoHref,
} from "@/lib/learning/study-tools";

export type ChatTopicCandidate = { id: string; label: string; documentTopicNodeId: string | null };

export type ChatPrepCandidate = {
  id: string;
  title: string;
  /** Hazırlığın ders / sınav türü (varsa); ad gibi eşlenir. */
  subject: string | null;
  /** İstanbul günüyle sınava kalan gün; tarih yoksa null. */
  daysLeft: number | null;
  topics: ChatTopicCandidate[];
  /** Hazırlığın ana belgesi (çoklu konu stüdyo bağlantısı belgeden hazırlansın; 10 Aralık 2026). Yoksa null. */
  documentId?: string | null;
};

export type ChatDocumentCandidate = { id: string; name: string };

export type ChatMaterialIndex = { preps: ChatPrepCandidate[]; documents: ChatDocumentCandidate[] };

export type MatchedPrep = {
  prep: ChatPrepCandidate;
  topic: ChatTopicCandidate | null;
  /**
   * Mesaj birden çok konu sayıyorsa ("mitoz ve mayoz için podcast", "A, B ve C konularında test"; 10 Aralık 2026) bu
   * hazırlıkta eşleşen konular, mesajdaki sırayla (2–6). Tek konuda yok.
   */
  topics?: ChatTopicCandidate[];
};

export type ChatMaterialMatch = {
  preps: MatchedPrep[];
  /** Adı mesajda geçen belgeler (hazırlığa bağlı olmasa da). */
  documents: ChatDocumentCandidate[];
  /** named: ad / konu / belge adı; days: "N gün sonraki"; context: ana ekranda seçili hazırlık; none. */
  reason: "named" | "days" | "context" | "none";
  /** Mesaj öğrencinin kendi materyalinden söz ediyor ("yüklediğim not", "belgemden", "notumdan"). */
  materialCue: boolean;
  /**
   * Mesajın (ya da "bu konu" göndermesinde sohbetin) açıkça istediği konu öğrencinin hiçbir hazırlığına uymuyor
   * (30 Kasım 2026, canlı test): seçili hazırlığa DÜŞÜLMEZ; araçlar bu konu için Çalışma Stüdyosu'nda açılır.
   */
  foreignTopic?: string | null;
};

const fold = (text: string) => text.toLocaleLowerCase("tr").normalize("NFC");

/** Eşleşmede kanıt sayılmayan sözcükler: çalışma dilinin genel sözcükleri (ders adı değil). */
const STOP = new Set(
  [
    "ve", "ile", "ya", "da", "de", "bir", "bu", "şu", "o", "ne", "için", "gibi", "daha", "çok", "en", "mi", "mı", "mu", "mü",
    "bana", "beni", "benim", "sen", "sana", "senin", "hocam", "lütfen", "şimdi", "sonra", "önce", "olan", "olarak",
    "ders", "dersi", "dersim", "dersten", "dersinden", "dersimden", "konu", "konusu", "konusundan", "konuyu", "konudan",
    "not", "notu", "notum", "notumu", "notumdan", "notundan", "notlar", "notları", "notlarım", "notlarımdan", "notlarından",
    "belge", "belgem", "belgemden", "belgeden", "dosya", "dosyam", "pdf", "sayfa", "sayfalık",
    "sınav", "sınavı", "sınavım", "sınavlar", "sınavlarım", "sınavlarımdan", "sınavımdan", "sınava", "sınavdan",
    "hazırlık", "hazırlığı", "hazırlığım", "hazırlıktan", "yüklediğim", "yükledim", "çalışma", "çalış",
    "özet", "özetle", "özeti", "özetini", "çıkar", "çıkart", "hazırla", "hazırlar", "oluştur", "yap", "ver", "anlat",
    "test", "testi", "deneme", "soru", "soruluk", "sorular", "gün", "günü", "kalan", "kaldı", "sonraki",
    "nasıl", "neden", "niye", "nedir", "mantığı", "kısa", "net", "tüm", "bütün", "genel", "giriş",
    // Başlıklarda sık geçen genel akademik sözcükler: tek başına bir hazırlığı ayırt etmez.
    "temel", "temelleri", "kavram", "kavramlar", "kavramları", "türleri", "çeşitleri", "özellikleri", "bölüm", "ünite",
    "yapı", "yapısı", "sistem", "sistemi", "konular", "kuralları", "yöntemleri", "uygulamaları", "örnekler",
  ].map(fold),
);

function words(text: string): string[] {
  return fold(text)
    .replace(/\.(pdf|docx?|pptx?|txt|jpe?g|png|heic)\b/gu, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 2 && !STOP.has(word));
}

/** Aynı kök: kısa sözcük birebir, uzunlarda ilk beş harf (Türkçe ekler sonda; "kuvveti" ~ "kuvvet"). */
function sameStem(a: string, b: string): boolean {
  if (a.length < 4 || b.length < 4) return a === b;
  const k = Math.min(5, a.length, b.length);
  return a.slice(0, k) === b.slice(0, k);
}

function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return i;
}

/**
 * Tek sözcüklük eşleşmenin güçlü olması (H3, 15 Kasım 2026): sözcükler aynı, ya da kısa olanın tamamı öbürünün başı
 * ("mayoz" ~ "mayozun", "kuvvet" ~ "kuvveti"), ya da en az altı harf ortak. Beş harflik ortak önek tek başına yetmez:
 * canlıda "karıştırıyorum" ile "Karışımlar" ("karış") eşleşip ilgisiz bir matematik sorusuna kimya hazırlığı bağlanmıştı.
 */
function strongStem(a: string, b: string): boolean {
  if (a === b) return true;
  const shared = commonPrefix(a, b);
  return (shared === Math.min(a.length, b.length) && shared >= 5) || shared >= 6;
}

/**
 * Bir adın mesajla örtüşmesi: adın içerik sözcüklerinden mesajda geçenler. İki sözcük geçince ya da tek ama en az beş
 * harfli ve güçlü (`strongStem`) bir sözcük geçince eşleşir. Puan: kapsanan oran + eşleşen sayı (çok sözcük örtüşen
 * öne geçer).
 */
export function phraseScore(
  phrase: string,
  messageWords: readonly string[],
  /** Sözcüğün ayırt ediciliği (1 / kaç başlıkta geçtiği); verilmezse hepsi 1. */
  weight: (word: string) => number = () => 1,
): number {
  const parts = [...new Set(words(phrase))];
  if (!parts.length) return 0;
  const hits = parts.filter((part) => messageWords.some((word) => sameStem(part, word)));
  if (!hits.length) return 0;
  if (hits.length === 1) {
    const only = hits[0]!;
    if (only.length < 5 || !messageWords.some((word) => strongStem(only, word))) return 0;
  }
  return hits.reduce((sum, word) => sum + weight(word), 0) + 0.05 * (hits.length / parts.length);
}

/** Kök başına kaç başlıkta geçtiği: birçok başlıkta geçen sözcük ("bölünme") tek başlıkta geçenden ("mayoz") zayıf. */
function stemWeights(phrases: readonly string[]): (word: string) => number {
  const lists = phrases.map((phrase) => [...new Set(words(phrase))]);
  return (word) => {
    const count = lists.filter((list) => list.some((item) => sameStem(item, word))).length;
    return 1 / Math.max(1, count);
  };
}

const DAYS_RE = /(\d{1,3})\s*gün\s*(?:sonra|sonraki|kala|kalan|kaldı)/u;
const NEAR_DAY_RE = /\b(bugün|yarın)(?:kü|ki)?\s+(?:olan\s+)?sınav/u;
const MATERIAL_CUE_RE =
  /yüklediğim|yükledim|not(?:um|umdan|umu|umdaki|larım|larımdan|larımdaki|undan|undaki|larından)\b|belge(?:m|mden|mdeki|deki)\b|dosya(?:m|mdan|mdaki)\b|pdf/u;

/**
 * Mesajın öğrencinin hazırlık / konu / belgesine bağlanması. Öncelik: adı geçen (hazırlık adı, ders, konu başlığı ya da
 * belge adı) → "N gün sonraki sınav" → ana ekranda seçili hazırlık. Seçili hazırlık yalnız hesabın kendi hazırlıklarından
 * biriyse kullanılır (istemciden gelen kimliğe güvenilmez).
 */
export function matchChatMaterial(
  message: string,
  index: ChatMaterialIndex,
  options: {
    contextPrepId?: string | null;
    /** "Bu konudan …" göndermesinde sohbetin konusu (öğrencinin önceki mesajlarından, `conversationTopic`). */
    conversationTopic?: string | null;
  } = {},
): ChatMaterialMatch {
  const text = fold(message);
  // İstenen konu yalnız araç isteğinde aranır: "sınav için özet" gibi bir cümle belge bağlamını bozmasın.
  const toolTurn = Boolean(detectChatIntent(message).tools?.length);
  const asked = toolTurn
    ? (requestedTopic(message) ?? (DEICTIC_TOPIC_RE.test(text) ? (options.conversationTopic ?? null) : null))
    : null;
  // Araç adları ad sayılmaz (30 Kasım 2026, canlı test): "doğru yanlış hazırla"daki "doğru" seçili hazırlığın "Doğru
  // orantı" konusuyla eşleşip mitoz isteğini o hazırlığa bağlıyordu. Mesajda açıkça bir konu istendiyse yalnız o
  // konunun sözcükleri eşlenir; konuya gönderme varsa ("bu konudan") sohbetin konusu da eklenir.
  const stated = toolTurn ? requestedTopic(message) : null;
  const toolFree = toolTurn ? withoutToolPhrases(message) : message;
  const messageWords = stated ? words(stated) : asked ? [...words(toolFree), ...words(asked)] : words(toolFree);
  const materialCue = MATERIAL_CUE_RE.test(text);
  // Birden çok konu: araç isteğinde konu listesi ("A ve B için", "A, B ve C konularında"); her parça ayrı eşlenir.
  const listParts = toolTurn ? requestedTopicList(message) : [];

  const weight = stemWeights([
    ...index.preps.flatMap((prep) => [prep.title, prep.subject ?? "", ...prep.topics.map((topic) => topic.label)]),
    ...index.documents.map((doc) => doc.name),
  ]);
  const scored = index.preps
    .map((prep) => {
      const ownScore = Math.max(
        phraseScore(prep.title, messageWords, weight),
        prep.subject ? phraseScore(prep.subject, messageWords, weight) : 0,
      );
      let topic: ChatTopicCandidate | null = null;
      let topicScore = 0;
      for (const candidate of prep.topics) {
        const score = phraseScore(candidate.label, messageWords, weight);
        if (score > topicScore) {
          topicScore = score;
          topic = candidate;
        }
      }
      const listed = listParts.length >= 2 ? listedTopics(prep, listParts, weight) : [];
      return { prep, topic, topics: listed.length >= 2 ? listed : undefined, score: Math.max(ownScore, topicScore) };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);

  const documents = index.documents
    .map((doc) => ({ doc, score: phraseScore(doc.name, messageWords, weight) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((row) => row.doc);

  if (scored.length) {
    const best = scored[0]!.score;
    const preps = scored
      .filter((row) => row.score >= best - 0.05)
      .slice(0, 3)
      .map(({ prep, topic, topics }) => (topics ? { prep, topic: topics[0] ?? topic, topics } : { prep, topic }));
    return { preps, documents, reason: "named", materialCue };
  }

  const days = text.match(DAYS_RE);
  const near = text.match(NEAR_DAY_RE);
  const wantedDays = days ? Number(days[1]) : near ? (near[1] === "bugün" ? 0 : 1) : null;
  if (wantedDays != null) {
    const preps = index.preps.filter((prep) => prep.daysLeft === wantedDays).slice(0, 3);
    if (preps.length) return { preps: preps.map((prep) => ({ prep, topic: null })), documents, reason: "days", materialCue };
  }

  if (documents.length) return { preps: [], documents, reason: "named", materialCue };

  // Açıkça istenen konu hiçbir hazırlığa uymuyorsa seçili hazırlığa düşülmez (o hazırlığın adı ve bağlantısı sızmasın).
  if (asked) return { preps: [], documents: [], reason: "none", materialCue, foreignTopic: asked };

  const context = options.contextPrepId ? index.preps.find((prep) => prep.id === options.contextPrepId) : undefined;
  if (context) return { preps: [{ prep: context, topic: null }], documents: [], reason: "context", materialCue };
  return { preps: [], documents: [], reason: "none", materialCue };
}

/* ---------------- İstenen konu ---------------- */

/** "Bu konudan / bu konuda / bu konu için": konuşmanın konusuna gönderme. */
const DEICTIC_TOPIC_RE = /\b(?:bu|şu|aynı)\s+konu(?:dan|da|nun|ya|yu|\s+için|\s+hakkında)?\b/u;

/**
 * Konu sözcüğünün öncesi: "X konusunda / konusundan / konusu için / için / hakkında" + araç ya da üretim isteği.
 * Modelsiz; ders ya da konu adı bilinmez (yalnız cümlenin biçimi). Yoksa null.
 */
const TOPIC_PHRASE_RE =
  /(?:^|[.!?\n]\s*)(?:bana\s+)?([\p{L}\d][\p{L}\d\s'’\-]{1,60}?)\s+(?:konusunda|konusundan|konusuyla|konusu\s+için|konusuna|konusu\s+hakkında|hakkında|için)\s+/u;

const TOPIC_NOISE = /^(?:bu|şu|o|aynı|bunun|şunun|bir|benim|ben|bana|beni|sen|lütfen|hadi|şimdi|tamam)$/u;
/** Konu sayılmayan tek sözcükler: çalışma dilinin genel sözcükleri (ders ya da konu adı değil). */
const NOT_A_TOPIC = /^(?:sınav|sınavım|yarın|bugün|ders|dersim|konu|test|ödev|çalışma|tekrar|ben|benim)$/u;

function cleanTopic(raw: string): string | null {
  const parts = raw
    .replace(/[“”"'’]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  while (parts.length && TOPIC_NOISE.test(fold(parts[0]!))) parts.shift();
  const topic = parts.join(" ").trim();
  if (topic.length < 3 || /^\d+$/.test(topic)) return null;
  if (parts.length === 1 && NOT_A_TOPIC.test(fold(topic))) return null;
  // Sayı + araç sözcüğüyle başlayan ifade konu değil ("3 soru için").
  if (/^\d+\s/.test(topic)) return null;
  return topic;
}

/** Mesajın açıkça istediği konu ("Mitoz bölünme konusunda …", "Fotosentez için 5 soru …"); yoksa null. */
export function requestedTopic(message: string): string | null {
  const match = message.match(TOPIC_PHRASE_RE);
  if (!match) return null;
  const topic = cleanTopic(match[1] ?? "");
  if (!topic) return null;
  const folded = fold(topic);
  if (DEICTIC_TOPIC_RE.test(folded) || /^(?:bu|şu|aynı)\b/u.test(folded)) return null;
  return topic;
}

/**
 * Konu listesi ifadesi (10 Aralık 2026): tek konudaki kalıbın virgüle izin veren hâli; yalnız çoklu konuyu tanımak için
 * (tek konu yolu `requestedTopic` aynen kalır, "Merhaba, …" gibi cümleler tek konuyu bozmasın).
 */
const TOPIC_LIST_RE =
  /(?:^|[.!?\n]\s*)(?:bana\s+)?([\p{L}\d][\p{L}\d\s,'’\-]{1,160}?)\s+(?:konularında|konularından|konuları\s+için|konularıyla|konusunda|konusundan|konusu\s+için|hakkında|için)\s+/u;

/**
 * Mesajın saydığı konular ("mitoz ve mayoz için …", "A, B ve C konularında …"): virgül, "ve", "ile" ile ayrılan
 * parçalar, her biri tek konu kuralından geçer; 2'den azsa boş liste. Modelsiz; konu adı bilinmez.
 */
export function requestedTopicList(message: string): string[] {
  const match = message.match(TOPIC_LIST_RE);
  if (!match) return [];
  const parts = (match[1] ?? "")
    .split(/\s*,\s*|\s+(?:ve|ile)\s+/u)
    .map((part) => cleanTopic(part))
    .filter((part): part is string => Boolean(part));
  const unique = [...new Set(parts.map((part) => part.trim()))].slice(0, STUDIO_MAX_TOPICS);
  return unique.length >= 2 ? unique : [];
}

/**
 * Listedeki her parçayı hazırlığın en iyi eşleşen konusuna bağlar (sırayla, tekrar yok). Bir parça hiçbir konuya
 * uymuyorsa boş liste: öğrencinin istediği konu sessizce düşmesin, tek konu yolu çalışsın.
 */
function listedTopics(
  prep: ChatPrepCandidate,
  parts: readonly string[],
  weight: (word: string) => number,
): ChatTopicCandidate[] {
  const found: ChatTopicCandidate[] = [];
  for (const part of parts) {
    const partWords = words(part);
    let best: ChatTopicCandidate | null = null;
    let bestScore = 0;
    for (const candidate of prep.topics) {
      const score = phraseScore(candidate.label, partWords, weight);
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    if (!best) return [];
    if (!found.some((item) => item.id === best.id)) found.push(best);
  }
  return found.slice(0, STUDIO_MAX_TOPICS);
}

/** Sohbetin konusu: öğrencinin en yeni mesajından geriye, açıkça istenen ilk konu. Yoksa null. */
export function conversationTopic(userMessages: readonly string[]): string | null {
  for (let index = userMessages.length - 1; index >= 0; index -= 1) {
    const topic = requestedTopic(userMessages[index] ?? "");
    if (topic) return topic;
  }
  return null;
}

/** Düğme etiketinde konu: her sözcüğün baş harfi büyük (Türkçe). */
export function topicTitle(topic: string): string {
  return topic
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toLocaleUpperCase("tr") + word.slice(1))
    .join(" ");
}

/* ---------------- Niyet ---------------- */

export type ChatTool = "quiz" | "written" | "flashcards" | "true_false" | "podcast" | "oral" | "video" | "cram";

/**
 * `tool`: ilk istenen araç (eski çağıranlar için). `tools`: mesajda istenen BÜTÜN araçlar, cümledeki sırasıyla
 * (30 Kasım 2026, canlı test: "3 kavram kartı ve 2 Doğru/Yanlış hazırla" yalnız Doğru/Yanlış'ı tanıyor, kartları
 * düşürüyordu).
 */
export type ChatIntent = { summary: boolean; tool: ChatTool | null; tools?: ChatTool[] };

/** Üretim fiili: "kart" gibi tek başına belirsiz sözcük ancak bir üretim isteğiyle araç sayılır. */
const MAKE_RE = /hazırla|oluştur|üret|yap|ver|çıkar|başlat|çalış|istiyorum/u;

const TOOL_PATTERNS: [ChatTool, RegExp][] = [
  ["cram", /sınav sabahı|son dakika kağıdı|son dakika kâğıdı/u],
  ["written", /deneme sınavı|yazılı deneme|deneme\s+(?:hazırla|yap|oluştur|çöz|başlat)|yazılı\s+(?:sınav|deneme)\s+(?:hazırla|yap|oluştur)/u],
  ["true_false", /doğru\s*[\/\-–]?\s*yanlış/u],
  ["podcast", /podcast/u],
  ["oral", /sözlü\s*(?:sınav|deneme|yap|sor|çalış)|beni\s+sözlü/u],
  ["video", /video|çizimli/u],
  ["flashcards", /bilgi\s+kart|kavram\s+kart|ezber\s+kart|\d+\s*(?:tane\s+)?kart\b|kart(?:lar)?(?:la|ı|ları)?\s+(?:çalış|tekrar|hazırla|oluştur|yap)|flash\s*card/u],
  // "Beni test et" çipi sohbette tek soru ister (araç değil); araç isteği hazırla/oluştur ya da soru sayısıyla gelir.
  ["quiz", /\d+\s*soruluk|test(?:i)?\s+(?:hazırla|oluştur|yap|başlat|çöz)|konu\s+testi|mini\s+test|test\s+çözmek\s+istiyorum/u],
];

const SUMMARY_RE = /özet|özetle|son\s+tekrar|toparla|sınav\s+öncesi\s+(?:tekrar|hatırlat)/u;

/** Mesajdan araç adları çıkarılır (eşleştirme yalnız konu sözcükleriyle). */
function withoutToolPhrases(message: string): string {
  let text = fold(message);
  for (const [, pattern] of TOOL_PATTERNS) {
    text = text.replace(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`), " ");
  }
  return text;
}

export function detectChatIntent(message: string): ChatIntent {
  const text = fold(message);
  const found = TOOL_PATTERNS.map(([tool, pattern]) => ({ tool, at: text.search(pattern) }))
    .filter((row) => row.at >= 0)
    // Tek başına "kart" ancak bir üretim fiiliyle araç sayılır ("kredi kartım" araç değil).
    .filter(
      (row) =>
        row.tool !== "flashcards" ||
        MAKE_RE.test(text) ||
        /bilgi\s+kart|kavram\s+kart|ezber\s+kart|flash|kart\p{L}*\s+(?:çalış|tekrar)/u.test(text),
    )
    .sort((a, b) => a.at - b.at)
    .map((row) => row.tool);
  const tools = [...new Set(found)];
  const tool = tools[0] ?? null;
  return { summary: SUMMARY_RE.test(text) && tool !== "cram", tool, tools };
}

/* ---------------- Düğmeler ---------------- */

export type ChatAction = {
  /** Stüdyo araçları; 30 Kasım 2026'dan beri yanlışlar defteri, ilerleme raporu ve belgeden ders yolu kurulumu da. */
  kind: ChatTool | "lesson" | "mistakes" | "progress" | "path";
  label: string;
  /** Hangi hazırlık / konu için (birden çok hazırlık eşleşince ayırt etmek için). */
  context: string;
  href: string;
};

const ACTION_LABEL: Record<ChatAction["kind"], string> = {
  mistakes: "📕 Yanlışlar Defterini Aç",
  progress: "📈 İlerleme Raporunu Gör",
  path: "🧭 Bu Dosyadan Ders Yolu Oluştur",
  cram: "⚡ Sınav Sabahı Kağıdı'nı Aç",
  lesson: "📖 Konu Dersine Git",
  quiz: "🎯 Konu Testini Başlat",
  written: "📝 Yazılı Denemeyi Başlat",
  flashcards: "🃏 Kartlarla Çalış",
  true_false: "✅ Doğru / Yanlış Başlat",
  podcast: "🎧 Podcast'i Aç",
  oral: "🎙️ Sözlü Sınavı Başlat",
  video: "🎬 Çizimli Videoyu Aç",
};

/** Hazırlık eşleşmezse aracın Çalışma Stüdyosu sayfası (konu yazılarak üretilir). */
const STUDIO_HREF: Partial<Record<ChatTool, string>> = {
  quiz: "/studio/quiz",
  flashcards: "/studio/flashcard",
  true_false: "/studio/dogru-yanlis",
  podcast: "/studio/podcast",
  oral: "/studio/sozlu",
  written: "/studio/yazili",
};

const NODE_TOOL: Partial<Record<ChatAction["kind"], StudyToolId>> = {
  lesson: "lesson",
  quiz: "quiz",
  flashcards: "flashcards",
  true_false: "true_false",
  oral: "oral",
};

function prepAction(
  kind: ChatAction["kind"],
  match: MatchedPrep,
  nodes: readonly StudyNodeRef[],
): ChatAction | null {
  const { prep, topic } = match;
  // Birden çok konu: araç Çalışma Stüdyosu'nda konu listesiyle (ve hazırlığın belgesiyle) açılır; video ve sınav sabahı
  // kâğıdı tek hazırlık / tek konu kalır.
  if (match.topics && match.topics.length >= 2 && STUDIO_HREF[kind as ChatTool] && kind !== "video") {
    const labels = match.topics.map((item) => item.label);
    const params = new URLSearchParams({ topic: topicsDisplayLabel(labels) });
    for (const label of labels) params.append("topics", label);
    if (prep.documentId) params.set("documentId", prep.documentId);
    return {
      kind,
      label: ACTION_LABEL[kind],
      context: `${prep.title} · ${labels.length} konu`,
      href: `${STUDIO_HREF[kind as ChatTool]}?${params.toString()}`,
    };
  }
  const context = topic ? `${prep.title} · ${topic.label}` : prep.title;
  const action = (href: string): ChatAction => ({ kind, label: ACTION_LABEL[kind], context, href });
  const topics = prep.topics.map((item) => ({ id: item.id, label: item.label }));
  switch (kind) {
    case "cram":
      return action(`/deneme-sinavlari/${prep.id}/sinav-sabahi`);
    case "written":
      return action(mockExamSetupHref(prep.id));
    case "podcast":
      return action(studyPodcastHref(prep.id, topic?.label ?? null, topics));
    case "video":
      return action(studySketchVideoHref(prep.id, topic?.label ?? null, topics));
    default: {
      const tool = NODE_TOOL[kind];
      if (!tool) return null;
      const opened = openStudyActivity([...nodes], tool, topic ?? undefined);
      if (opened) return action(studyActivityHref(prep.id, opened.node.id, opened.topicQuery));
      const studio = kind === "lesson" ? null : STUDIO_HREF[kind as ChatTool];
      return studio ? action(studio) : null;
    }
  }
}

/**
 * Cevabın altındaki düğmeler: özet isteğinde Sınav Sabahı Kağıdı + konu dersi + konu testi; araç isteğinde o aracı
 * açan düğme (her eşleşen hazırlık için ayrı). Hazırlık yoksa araç Çalışma Stüdyosu'nda açılır. En çok 6 düğme.
 */
/** Başka konunun stüdyo düğmesi: "Mitoz Bölünme için Kavram Kartları Başlat". */
const TOPIC_LAUNCH: Partial<Record<ChatTool, { icon: string; name: string }>> = {
  quiz: { icon: "🎯", name: "Mini Test" },
  flashcards: { icon: "🃏", name: "Kavram Kartları" },
  true_false: { icon: "✅", name: "Doğru / Yanlış" },
  podcast: { icon: "🎧", name: "Podcast" },
  oral: { icon: "🎙️", name: "Sözlü Sınav" },
  written: { icon: "📝", name: "Yazılı Deneme" },
};

function studioTopicAction(tool: ChatTool, topic: string | null): ChatAction | null {
  const base = STUDIO_HREF[tool];
  if (!base) return null;
  if (!topic) return { kind: tool, label: ACTION_LABEL[tool], context: "Çalışma Stüdyosu", href: base };
  const launch = TOPIC_LAUNCH[tool];
  const title = topicTitle(topic);
  return {
    kind: tool,
    label: launch ? `${launch.icon} ${title} için ${launch.name} Başlat` : ACTION_LABEL[tool],
    context: `Çalışma Stüdyosu · ${title}`,
    href: `${base}?topic=${encodeURIComponent(topic)}`,
  };
}

export function buildChatActions(input: {
  intent: ChatIntent;
  match: ChatMaterialMatch;
  nodesByPrep: ReadonlyMap<string, readonly StudyNodeRef[]>;
}): ChatAction[] {
  const tools = input.intent.tools?.length ? input.intent.tools : input.intent.tool ? [input.intent.tool] : [];
  const kinds: ChatAction["kind"][] = tools.length ? tools : input.intent.summary ? ["cram", "lesson", "quiz"] : [];
  if (!kinds.length) return [];
  const actions: ChatAction[] = [];
  if (!input.match.preps.length) {
    // Hazırlık yok ya da istenen konu hiçbir hazırlığa uymuyor: her araç için ayrı Çalışma Stüdyosu düğmesi (konu
    // adıyla); hiçbiri düşmez.
    for (const tool of tools) {
      const action = studioTopicAction(tool, input.match.foreignTopic ?? null);
      if (action && !actions.some((item) => item.href === action.href)) actions.push(action);
    }
    return actions.slice(0, 6);
  }
  for (const match of input.match.preps) {
    const nodes = input.nodesByPrep.get(match.prep.id) ?? [];
    for (const kind of kinds) {
      const action = prepAction(kind, match, nodes);
      if (action && !actions.some((item) => item.href === action.href)) actions.push(action);
    }
  }
  return actions.slice(0, 6);
}

/** Sunucunun cevaba eklediği düğme işareti (model yazamaz: sunucu modelin işaretlerini siler). */
export function actionMarker(action: ChatAction): string {
  const clean = (value: string) => value.replace(/[\]|\n]/g, " ").trim();
  return `[[arac:${action.kind}|${clean(action.label)}|${clean(action.context)}|${action.href}]]`;
}

const ACTION_KINDS = new Set<string>([
  "cram", "lesson", "quiz", "written", "flashcards", "true_false", "podcast", "oral", "video", "mistakes", "progress", "path",
]);
const ACTION_RE = /\[\[arac:([a-z_]+)\|([^|\]]+)\|([^|\]]*)\|(\/[^\]\s]+)\]\]/g;
/**
 * Yalnız uygulama içi çalışma sayfaları (dış bağlantı ve başka yol kabul edilmez): hazırlık adımları, stüdyolar,
 * yanlışlar defteri, ilerleme raporu ve kurulum sihirbazı (belge kimliğiyle).
 */
const SAFE_ACTION_HREF =
  /^\/(?:(?:deneme-sinavlari\/[0-9a-f-]{36}\/|studio\/)[\w\-/?=&%.]*|yanlislarim|ilerleme|deneme-sinavlari\/olustur(?:\?[\w\-=&%.]*)?)$/i;

export function splitActionMarkers(content: string): { body: string; actions: ChatAction[] } {
  const actions: ChatAction[] = [];
  const body = content.replace(ACTION_RE, (_all, kind: string, label: string, context: string, href: string) => {
    if (ACTION_KINDS.has(kind) && SAFE_ACTION_HREF.test(href)) {
      actions.push({ kind: kind as ChatAction["kind"], label: label.trim(), context: context.trim(), href });
    }
    return "";
  });
  return { body, actions };
}

/** Model metnindeki düğme işaretleri silinir; düğmeyi yalnız sunucu ekler. */
export function stripModelActionMarkers(content: string): string {
  return content.replace(/\[\[arac:[^\]]*\]\]/g, "");
}

/* ---------------- Tura özel istem satırları ---------------- */

export function linkedMaterialLine(match: ChatMaterialMatch, hasEvidence: boolean): string {
  const names = [
    ...match.preps.map(({ prep, topic }) =>
      `«${prep.title}${topic ? ` · ${topic.label}` : ""}»${prep.daysLeft != null && prep.daysLeft >= 0 ? ` (sınava ${prep.daysLeft} gün)` : ""}`,
    ),
    ...match.documents.map((doc) => `«${doc.name}»`),
  ].slice(0, 4);
  const head =
    "ÖĞRENCİNİN KENDİ MATERYALİ — BU TUR (kesin): Öğrenci hesabındaki hazırlıklardan / notlardan söz ediyor" +
    (names.length ? `: ${names.join(", ")}.` : ".");
  const body = hasEvidence
    ? " Kaynak bloğundaki parçalar onun yüklediği nottandır; cevabı önce onlara dayandır."
    : " Bu tur için notunda eşleşen parça bulunamadı.";
  return (
    `${head}${body} "Not bu sohbette görünmüyor", "dosyayı yeniden yükle", "notunu paylaş" gibi bir şey ASLA yazma: ` +
    "not öğrencinin hesabında. İstediği kısım parçalarda yoksa bunu tek cümleyle söyle ve ders kitabı bilgisiyle anlat."
  );
}

export const SUMMARY_TURN_LINE =
  "ÖZET — BU TUR (kesin; 'en çok iki kutu' sınırı bu turda dört): Öğrenci sınav öncesi özet / son tekrar istedi. Kısa ve " +
  "taranabilir bir özet yaz: kilit kavramlar maddeler hâlinde (**terim**, cümle içinde ==kilit bilgi==); her formül kendi " +
  "`$$…$$` satırında; en az bir `> 📌 Sınav ipucu:` ve en az bir `> ⚠️ Sık hata:` kutusu; en sonda `> ✅ Akılda kalsın:` " +
  "kutusu (1-3 madde, her maddede tek ==kilit bilgi==). Sayı, eşik ve formül kaynak bloğundan ya da ders kitabından; " +
  "uydurma. Cevabın altında Sınav Sabahı Kağıdı, konu dersi ve konu testi düğmeleri var; onları kısa bir cümleyle an.";

const TOOL_NAME: Record<ChatTool, string> = {
  quiz: "konu testi",
  written: "yazılı deneme",
  flashcards: "kartlarla çalışma",
  true_false: "doğru / yanlış",
  podcast: "podcast",
  oral: "sözlü sınav",
  video: "çizimli video",
  cram: "Sınav Sabahı Kağıdı",
};

export function studioToolLine(tool: ChatTool, options: { tools?: readonly ChatTool[]; foreignTopic?: string | null } = {}): string {
  const tools = options.tools?.length ? options.tools : [tool];
  const names = tools.map((item) => TOOL_NAME[item]);
  const asked = names.length > 1 ? `${names.slice(0, -1).join(", ")} ve ${names.at(-1)}` : names[0];
  const buttons = tools.length > 1 ? "her biri için ayrı bir düğme var" : "bu aracı doğrudan açan düğme var";
  const foreign = options.foreignTopic
    ? ` İstenen konu «${options.foreignTopic}»; bu konu öğrencinin seçili hazırlığının konusu değil. Seçili hazırlığın ` +
      "adını ve konusunu ANMA; düğmeler bu konu için açılır."
    : "";
  return (
    `ÇALIŞMA ARACI — BU TUR (kesin): Öğrenci ${asked} istedi. Cevabın altında ${buttons}; ` +
    "araç kendi ekranında, tıklanabilir şıklarla ve puanlamayla çalışır. Sohbetin içine soru listesi, test, kart destesi " +
    "ya da metin YAZMA; 'cevaplarını 1-C, 2-A diye yaz' deme. İki-üç cümleyle aracın ne yapacağını söyle ve öğrenciyi " +
    `düğmeye yönlendir.${foreign}`
  );
}

/** Sohbette örnek soru yazılırsa şık sayısı: ortaokul ve LGS 4, öbürleri 5 (`resolveOptionCount`). */
export function optionCountLine(count: 4 | 5): string {
  const letters = count === 5 ? "A, B, C, D, E" : "A, B, C, D";
  return (
    `ŞIK SAYISI (kesin): Sohbette çoktan seçmeli bir örnek soru yazarsan tam ${count} şık yaz (${letters}); ` +
    `${count === 5 ? "dört şıklı soru yazma" : "beş şık yazma"}.`
  );
}

const CONFUSED_RE =
  /kafam\s+(?:çok\s+)?karış|anlamad[ıi]m|anlayamad[ıi]m|mantığ[ıi]m\s+almıyor|aklım\s+almıyor|oturmad[ıi]|takıldım|çözemiyorum|kafamda\s+oturmuyor/u;
const WHY_RE = /\bneden\b|\bniye\b|niçin|nasıl\s+(?:oluyor|olur)|mantığı\s+ne|ezberlemeden|aklımda\s+(?:nasıl\s+)?tut|nasıl\s+hatırla/u;

export type TeacherTone = { confused: boolean; wantsWhy: boolean };

export function readTeacherTone(message: string): TeacherTone {
  const text = fold(message);
  return { confused: CONFUSED_RE.test(text), wantsWhy: WHY_RE.test(text) };
}

export const CONFUSED_TURN_LINE =
  "USTA HOCA — BU TUR (kesin; 'duygu cümlesiyle başlama' ve 'ilk cümle tam cevap' kuralları bu turda ikinci cümleden " +
  "başlar): Öğrenci kafasının karıştığını söylüyor. İlk cümlen sıcak ve güven veren bir öğretmen cümlesi olsun: sorusunun " +
  "yerinde olduğunu ve bu noktanın ilk bakışta çoğu öğrencinin aklını karıştırdığını kısaca söyle (kendi cümlenle, kalıp " +
  "tekrar etmeden). Sonra mantığı sade adımlarla aç; yeni terimi tek cümleyle açıkla.";

export const ANALOGY_TURN_LINE =
  "BENZETME — BU TUR (kesin): Öğrenci bir kavramın nedenini ya da ezberlemeden nasıl aklında tutacağını soruyor. Formülden " +
  "önce `> 💡 Benzetme:` kutusunda TEK cümlelik, somut ve gözle görülebilir bir günlük hayat benzetmesi ver; benzetme " +
  "kavramın gerçek nedenini doğru yansıtsın ve ders kitabının sınıflandırmasına uysun. `> ✅ Akılda kalsın:` kutusunda " +
  "aynı benzetmeyi kısa bir hatırlatma olarak kullanabilirsin.";

/** Ana sohbetin bu tura özel satırları (sistem isteminin sonuna). */
export function materialTurnLines(input: {
  match: ChatMaterialMatch | null;
  intent: ChatIntent;
  hasEvidence: boolean;
  optionCount: 4 | 5;
  tone: TeacherTone;
  linkLine: boolean;
}): string[] {
  const lines: string[] = [];
  // H3 (15 Kasım 2026): notta kanıt yoksa ve öğrenci kendi notunu anmadıysa hazırlık adı ve "bulunamadı" satırı isteme
  // gitmez; model onu öğrenciye aktarıp "Genel" sohbette hazırlık adı sızdırıyordu.
  if (input.match && input.linkLine && (input.hasEvidence || input.match.materialCue)) {
    lines.push(linkedMaterialLine(input.match, input.hasEvidence));
  }
  if (input.intent.tool) {
    lines.push(studioToolLine(input.intent.tool, { tools: input.intent.tools, foreignTopic: input.match?.foreignTopic ?? null }));
  } else if (input.intent.summary) lines.push(SUMMARY_TURN_LINE);
  if (input.tone.confused) lines.push(CONFUSED_TURN_LINE);
  if (input.tone.wantsWhy || input.tone.confused) lines.push(ANALOGY_TURN_LINE);
  lines.push(optionCountLine(input.optionCount));
  return lines;
}
