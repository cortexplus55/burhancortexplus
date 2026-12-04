import { matchChatMaterial, type ChatMaterialIndex, type ChatPrepCandidate } from "@/lib/ai/chat-material-link";
import { withoutOutcomeCode } from "@/lib/learning/path-labels";
import { looksLikeQuestion } from "@/lib/learning/tutor-answer";
import { followUpKind, looksLikeProblem } from "@/lib/learning/tutor-turn";
import { moreCommandFromMessage } from "@/lib/teacher/more-commands";
import { saysDontKnow } from "@/lib/teacher/tutor-pacing";

/*
  Aktif hazırlık hafızası (öğretmen v3, teacher.v2 ana sohbeti, 21 Kasım 2026, ürün sahibinin istemi). Öğrenci ana
  ekranda bir hazırlık seçtiyse (sunucuda sahipliği doğrulanmış `contextPrepId`) öğretmen o hazırlığı bilir:

  - soru bu hazırlıkla ilgiliyse örneklerini o alandan seçer (bilgi satırı);
  - öğrenci başka bir konu sorarsa ya da "bunu istemiyorum" derse o konuyu hemen bırakır (`topic-freedom.ts`, 4 Aralık
    2026, Burhan). Eski "bir tur sonra bir kez kendi sınav konularına dön" daveti kaldırıldı.

  Konu eşleştirmesi öğrencinin kendi kayıtlarındaki hazırlık adı, ders türü ve konu başlıklarıyla (`matchChatMaterial`);
  kod hiçbir ders ya da konu adı bilmez.

  "Genel" bağlamda (seçili hazırlık yok) hiçbiri çalışmaz: o modda hazırlık adı anılmaz (tek hamle kuralı).
  Saf ve modelsiz; veritabanı yok.
*/

export type ActivePrep = {
  id: string;
  title: string;
  daysLeft: number | null;
  /** Konu başlıkları (kazanım kodsuz, sırayla). */
  topics: string[];
  /** Eşleştiricinin okuduğu aday (ham başlıklarla). */
  candidate: ChatPrepCandidate;
};

const TOPIC_LIST_MAX = 8;

/** İsteme giden ad: kazanım kodu, köşeli/açılı parantez ve satır sonu yok; kısa. */
export function promptLabel(text: unknown, max = 60): string {
  const clean = withoutOutcomeCode(String(text ?? ""))
    .replace(/[«»[\]\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/** Öğrencinin kendi listesinde bulunan seçili hazırlık; yoksa null (istemciden gelen kimliğe güvenilmez). */
export function activePrepFromIndex(index: ChatMaterialIndex | null, prepId: string | null | undefined): ActivePrep | null {
  if (!index || !prepId) return null;
  const candidate = index.preps.find((prep) => prep.id === prepId);
  if (!candidate) return null;
  const title = promptLabel(candidate.title, 80);
  if (!title) return null;
  const seen = new Set<string>();
  const topics: string[] = [];
  for (const topic of candidate.topics) {
    const label = promptLabel(topic.label, 50);
    const key = label.toLocaleLowerCase("tr");
    if (!label || seen.has(key)) continue;
    seen.add(key);
    topics.push(label);
  }
  return { id: candidate.id, title, daysLeft: candidate.daysLeft, topics, candidate };
}

/** Mesaj aktif hazırlığın adını, ders türünü ya da bir konu başlığını anıyor mu. */
export function mentionsActivePrep(text: string, prep: ActivePrep): boolean {
  return matchChatMaterial(String(text ?? ""), { preps: [prep.candidate], documents: [] }).reason === "named";
}

const fold = (text: string) =>
  String(text ?? "")
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Konu anlatımı / açıklama isteği fiilleri (genel Türkçe). */
const ASK_VERB = /\b(?:anlat\w*|acikla\w*|ogret\w*|ozetle\w*|nedir|nelerdir|nasil|neden|niye|nicin|ne demek\w*|farki\w*)\b/;

/** Konu sayılmayan genel sohbet sözcükleri: beş harfli başları (selam, teşekkür, çalışma isteği, soru sözcükleri …). */
const GENERIC_STEMS = new Set([
  "merha", "selam", "nasil", "naber", "iyiyi", "tesek", "sagol", "gunay", "kolay", "calis", "bugun", "hocam", "lutfe",
  "simdi", "sonra", "biraz", "neden", "nedir", "neler", "anlat", "acikl", "ogret", "ozetl", "yardi", "demek", "farki",
  "nicin", "tamam", "kadar", "konus", "konuy", "konud", "konul", "sorul", "sorus", "soruy", "sorud", "sorun", "ornek",
]);
/** Dört harfli genel sözcükler (birebir). */
const GENERIC_SHORT = new Set(["daha", "bunu", "bana", "sana", "beni", "sunu", "soru", "konu", "peki", "gibi", "icin", "olan", "niye", "nasl"]);

/** Mesajda konuyu taşıyan en az bir içerik sözcüğü var mı. */
function hasContentWord(text: string): boolean {
  return fold(text)
    .split(" ")
    .some((word) => {
      if (word.length < 4 || /^\d+$/.test(word)) return false;
      return word.length === 4 ? !GENERIC_SHORT.has(word) : !GENERIC_STEMS.has(word.slice(0, 5));
    });
}

/**
 * Bir konu sorusu ya da anlatım isteği mi (modelsiz): soru, problem ya da anlat/açıkla isteği ve en az bir içerik
 * sözcüğü. Takip mesajı ("devam et"), "Daha fazla" komutu ve "bilmiyorum" sayılmaz.
 */
export function isSubjectTurn(text: string): boolean {
  const raw = String(text ?? "").trim();
  if (!raw) return false;
  if (followUpKind(raw) || moreCommandFromMessage(raw) || saysDontKnow(raw)) return false;
  if (!(looksLikeQuestion(raw) || looksLikeProblem(raw) || ASK_VERB.test(fold(raw)))) return false;
  return hasContentWord(raw);
}

function prepHead(prep: ActivePrep): string {
  const days =
    prep.daysLeft == null || prep.daysLeft < 0 ? "" : prep.daysLeft === 0 ? "sınav bugün" : `sınava ${prep.daysLeft} gün`;
  const topics = prep.topics.slice(0, TOPIC_LIST_MAX).join(", ");
  const extra = [days, topics ? `konuları: ${topics}${prep.topics.length > TOPIC_LIST_MAX ? ", …" : ""}` : ""].filter(Boolean);
  return `«${prep.title}»${extra.length ? ` (${extra.join("; ")})` : ""}`;
}

/**
 * Her turda (yalnız arka plan bilgisi): öğrencinin seçili hazırlığı. Soru bu hazırlıkla ilgiliyse örnekler bu alandan;
 * değilse satır yok sayılır (konu kilidi yok, `TOPIC_FREEDOM_RULE`).
 */
export function activePrepLine(prep: ActivePrep): string {
  return (
    `AKTİF HAZIRLIK (yalnız arka plan bilgisi): Öğrenci ${prepHead(prep)} hazırlığını seçmiş. Soru bu hazırlıkla ` +
    "ilgiliyse örneklerini bu alandan, doğru ve gerçek durumlardan seç; değilse bu satırı yok say ve sorulan konuya cevap " +
    "ver. Uydurma veri yok."
  );
}

/** Aktif hazırlığın bu turdaki satırı (yalnız bilgi; davet ya da konuya dönüş önerisi yok, 4 Aralık 2026). */
export function activePrepTurnLines(input: { prep: ActivePrep | null }): { lines: string[] } {
  return { lines: input.prep ? [activePrepLine(input.prep)] : [] };
}
