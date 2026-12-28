import type { VoiceSource } from "./voice-source";

const words = (text: string) => text.normalize("NFKC").toLocaleLowerCase("tr")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Dosya adında bitişik iki kelimeyi ayırıp başka bir kısa ada uydurma (Deney-A.pdf ≠ A.pdf).
const fileWords = (text: string) => text.normalize("NFKC").toLocaleLowerCase("tr")
  .replace(/[^\p{L}\p{N}_-]+/gu, " ").trim();
const requestedFiles = (text: string) => text.replace(/\S+\.pdf[’']?(?:den|ten)\s+bağımsız/giu, " ");

/** Genel kavram, sınav puanı veya açıkça notlardan bağımsız bir istek. */
export function independentVoiceQuestion(text: string): boolean {
  const request = words(text);
  const excluded = /(?:^| )(?:notumdan|notlarımdan|belgemden|belgelerimden|dosyamdan|pdf den|kaynaktan) bağımsız(?: |$)/u.test(request) ||
    /(?:^| )(?:notlarımı|notumu|belgemi|belgeyi|dosyamı|pdf i) (?:kullanmadan|dikkate almadan|yok say|kullanma)(?: |$)/u.test(request);
  // “Notlarımdan bağımsız, sadece A.pdf’ye göre” yine açık bir kaynak seçimidir.
  if (excluded) return !/[^\s.]+\.(?:pdf|docx?|pptx?|txt)(?!\p{L})/iu.test(requestedFiles(text)) &&
    !/(?:^| )\p{L}+ (?:adlı |isimli )?(?:dosyasına|belgesine) göre/u.test(request);
  return /(?:^| )(?:notum|notumu|sınav notu|ders notu) (?:\d+|kaç|nasıl hesaplanır|ne kadar|düşük|yüksek)(?: |$)/u.test(request) ||
    /^(?:bilge |hocam |bir )*(?:pdf|dosya|belge|belgesel|slayt|sunum|föy)(?: dosyası)? (?:nedir|ne demek|ne işe yarar|nasıl (?:hazırlanır|açılır|oluşturulur|yapılır|yapabilirim|kaydedilir|yazılır))(?: |$)/u.test(request);
}

export function onlySpokenNotes(text: string): boolean {
  return /(?:^| )(?:sadece|yalnızca|yalnız|tek kaynak)(?: |$)/u.test(words(text));
}

const MISSING_NAME = "Hangi belgeyi kastettiğini doğrulayamadım. Dosyanın tam adını söyler misin?";
const NEED_NAME = "Birden fazla belge var. Hangisini kullanayım? Dosyanın adını söyler misin?";
const EXTENSION = /\.(pdf|docx?|pptx?|txt)$/iu;
const FILE_WORD = /(?:^| )(?:(pdf|docx?|pptx?|txt)(?:te|de|ten|den|inde|indeki|ye|ya|yi|yı|e|i)?|dosyası(?:na|nı|nda|ndaki|ndan|nın)?|belgesi(?:ne|ni|nde|ndeki|nden|nin)?)(?= |$)/gu;

function afterFile(text: string) {
  return text.trim().replace(/^(?:yi|yı|i|ı|ye|ya|e|a|den|ten|nin|nın|in|ın|dosyasını|dosyası|dosyasına|belgesini|belgesi|belgesine)(?: |$)/u, "");
}

// “A.pdf'yi kullan, B.pdf'yi dikkate alma” sözünde ret yalnız B'ye aittir.
// “A.pdf değil mi?” ve “A.pdf'yi kullanmanı istiyorum” ret değildir.
function rejectsFile(text: string) {
  const clause = afterFile(text).replace(/^(?:(?:de|da|lütfen|asla|hiç|ikisini|hiçbirini) )+/u, "");
  return /^(?:(?:göre )?değil(?! mi(?:ydi|ymiş)?(?: |$))|kullanma(?:dan|yın|yalım)?|kullanmanı(?:zı)? istemiyorum|istemiyorum|hariç|yerine|bağımsız|dikkate alma(?:dan|yın|yalım)?|göz ardı (?:et|edip|ederek)|yok say(?:ıp|arak)?|atla)(?: |$)/u.test(clause);
}

/**
 * Oturumun izinli dosyalarını yalnızca daralt. Embedding sırası bir dosya adı seçimi değildir.
 * Açık ad yoksa olağan ders sorusu tüm hazırlığı, "bu PDF" ise tek bir belgeyi gerektirir.
 */
type NoteSelection = {
  ids: string[];
  named?: boolean;
  followUp?: boolean;
  clarification?: string;
};

export function selectSpokenNotes(text: string, source: VoiceSource, previous?: string, lastReply?: string): NoteSelection {
  const ids = source.documentIds;
  const request = fileWords(text);
  const named = new Set<string>();
  const rejected = new Set<string>();
  const files = ids.map(id => {
    const name = source.documentNames?.[id] ?? "";
    return { id, stem: fileWords(name.replace(EXTENSION, "")), extension: name.match(EXTENSION)?.[1]?.toLowerCase() };
  });
  // Yalnız az önce gerçekten dosya adı sorulduysa “A” gibi bir yanıt
  // önceki soruyu tamamlar. Yeni bir soruya eski dosya ve sayılar taşınmaz.
  if (previous && (lastReply === NEED_NAME || lastReply === MISSING_NAME) &&
      selectSpokenNotes(previous, source).clarification === lastReply) {
    const labels = request.split(" değil ");
    const matchName = (label: string) => {
      const answer = label.replace(/^(?:sadece|yalnızca) /u, "").replace(/ (?:kullan|olsun|seç)$/u, "")
        .replace(/ (?:yi|yı|yu|yü|dosyası|belgesi|dosyasını|belgesini)$/u, "");
      return files.filter(file => file.stem && (answer === file.stem ||
        (file.extension && answer === file.stem + " " + file.extension)));
    };
    const matches = matchName(labels.at(-1)!);
    if (matches.length > 1) return { ids: [], clarification: NEED_NAME };
    if (matches.length === 1) {
      const id = matches[0]!.id;
      if (labels.length > 1) {
        const excluded = matchName(labels[0]!);
        if (labels.length !== 2 || excluded.length !== 1 || excluded[0]!.id === id) {
          return { ids: [], clarification: MISSING_NAME };
        }
      }
      return { ids: [id], named: true, followUp: true };
    }
    if (labels.every(label => !label.includes(" "))) return { ids: [], clarification: MISSING_NAME };
  }
  const explicitFiles = text.match(/[^\s.]+\.(?:pdf|docx?|pptx?|txt)(?!\p{L})/giu) ?? [];
  let matchedFiles = 0;
  let lastFileEnd: number | undefined;
  for (const ref of request.matchAll(FILE_WORD)) {
    const prefix = request.slice(0, ref.index).trim().replace(/ (?:adlı|isimli)$/u, "");
    if (!ref[1] && /(?:^| )(?:pdf|docx?|pptx?|txt)$/u.test(prefix)) continue;
    const end = ref.index + ref[0].length;
    const reject = rejectsFile(request.slice(end));
    if (!prefix && !reject) continue;
    const candidates = files.filter(file => file.stem && (!ref[1] || file.extension === ref[1]) &&
      (" " + prefix).endsWith(" " + file.stem));
    if (!candidates.length) {
      // "Bu PDF", "yüklediğim PDF" gibi genel ifadeler tek kaynak varken yeterlidir.
      if (reject || !/(?:^| )(?:bu|şu|o|bir|benim|yüklediğim|seçili|seçtiğim|eklediğim|gönderdiğim|gönderilen|paylaştığım|son|ders|kendi|sadece|yalnızca|yalnız|ilgili|bana|lütfen)$/u.test(prefix)) {
        return { ids: [], clarification: MISSING_NAME };
      }
      continue;
    }
    if (candidates.length > 1) return { ids: [], clarification: NEED_NAME };
    const file = candidates[0]!;
    if (lastFileEnd !== undefined) {
      // “A ve B'yi kullanma” sözünde yalnız son adı çıkarmak A'yı yanlışlıkla seçer.
      // Alternatif veya ortak ret varsa aramadan önce tek bir ad iste.
      const link = afterFile(prefix.slice(lastFileEnd, -file.stem.length));
      if (/^(?:veya|ya da|yahut|ne(?: de)?)$/u.test(link) ||
          (reject && /^(?:ve|ile|de|da)?$/u.test(link))) return { ids: [], clarification: NEED_NAME };
    }
    lastFileEnd = end;
    if (reject) rejected.add(file.id);
    else named.add(file.id);
    if (ref[1]) matchedFiles++;
  }
  if (matchedFiles < explicitFiles.length) return { ids: [], clarification: MISSING_NAME };
  if (rejected.size && (!named.size || [...rejected].some(id => named.has(id)))) {
    return { ids: [], clarification: MISSING_NAME };
  }
  if (named.size) return { ids: [...named], named: true };
  // Sadece devam sorusunda ve hemen önceki öğrenci sözündeki tek, açık adla daralt.
  // Öğretmenin tahmini, kart başlığı veya eski bir soru dosya seçemez.
  if (previous && ids.length > 1 && !independentVoiceQuestion(previous) &&
      /^(?:peki |yani |o zaman |devam et|bir daha|tekrar |kaç |ne kadar|bu (?:pdf|belge|dosya))/u.test(request)) {
    const last = selectSpokenNotes(previous, source);
    if (last.named && last.ids.length === 1) return { ...last, followUp: true };
    if (last.clarification) return last;
  }
  if (ids.length > 1 && /(?:^| )(?:(?:bu|şu|o|seçili|yüklediğim|ilk|son) )?(?:pdf(?:te|de|ten|den|inde|indeki)?|dosya(?:m|mdaki|mda|dan|daki|da|yı)?|belge(?:m|mde|mdeki|den|deki|de|yi)?|notum(?:a|dan|da|daki|u|un)?)(?: |$)/u.test(request)) {
    return { ids: [], clarification: NEED_NAME };
  }
  return { ids };
}
