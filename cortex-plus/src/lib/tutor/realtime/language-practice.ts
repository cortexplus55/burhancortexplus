import { matchedReview, practiceSetting } from "./practice-feedback";
import { simpleInterestExample } from "@/lib/lab/lesson-experiment";

const hints = ["Anahtar kelimeler", "Cümleyi başlat", "Cümleyi seslendir"] as const;
const instructions = [
  "Yalnız iki veya üç anahtar kelime ver. Anlamlarını kısaca Türkçe söyle ve öğrencinin cümleyi kurmasını bekle.",
  "Bu durumda kullanabileceği cümlenin yalnız başlangıcını hedef dilde söyle. Sonunu öğrencinin getirmesini bekle.",
  "Tam örnek cümleyi önce yavaş, sonra doğal hızda hedef dilde seslendir. Türkçe harflerle okunuş uydurma. Öğrencinin tekrarını bekle.",
];
export const practiceScenes = {
  "Havalimanı": "Öğrenci yolcu, sen havalimanı görevlisisin. Uçuş, bilet, bagaj veya kapı hakkında konuş.",
  "Restoran": "Öğrenci müşteri, sen garsonsun. Sipariş veya hesap hakkında konuş.",
  "Serbest sohbet": "Rolü bırakıp öğrencinin seçtiği konuda serbest sohbet et.",
};
export const practiceLanguages = ["İngilizce", "Almanca", "Fransızca", "İspanyolca"] as const;
export type PracticeLanguage = typeof practiceLanguages[number];
type Scene = keyof typeof practiceScenes;
type Turn = { role: string; text: string; uncertain?: unknown; interrupted?: boolean; final?: boolean };

// Uzayan görüşmede son konuşmaların yanına yalnız etkin pratiği belirleyen
// gerçek öğrenci sözlerini al. Yeni bir söz üretme veya geçmiş sınırını aşma.
export function practiceHistory<T extends Turn>(turns: readonly T[], limit: number): T[] {
  if (turns.length <= limit) return turns.slice();
  const choices = new Map<string, number>();
  const reviews = new Map<string, number[]>();
  if (!readPractice(turns, choices, reviews)?.active) return turns.slice(-limit);
  const keep = new Set(choices.values());
  // Keep recent dialogue and complete pairs only. A candidate is never proof:
  // the closing exchange must still match the exact reply in its original role.
  for (let i = Math.max(0, turns.length - 8); i < turns.length; i++) keep.add(i);
  for (const pair of [...reviews.values()].reverse()) {
    const next = new Set([...keep, ...pair]);
    if (next.size <= limit) for (const index of pair) keep.add(index);
  }
  for (let i = turns.length - 1; i >= 0 && keep.size < limit; i--) keep.add(i);
  return turns.filter((_, index) => keep.has(index)).slice(-limit);
}

// Only a student's explicit request activates role-play. A quoted phrase in the
// teacher's reply or the title of a language class cannot launch it.
export function languagePractice(turns: readonly Turn[]) {
  return readPractice(turns);
}

function requestedHelp(text: string, step: number) {
  const request = text.replace(/[,!?….]+/gu," ").trim().replace(/\s+/gu," ")
    .replace(/^(?:bilge )?(?:lütfen )?(?:bana )?(?:türkçe )?/u,"").replace(/ lütfen$/u,"");
  const index = hints.findIndex(label => label.toLocaleLowerCase("tr") === request);
  if (index >= 0) return Math.min(step, index);
  return /^(?:(?:biraz daha )?yardım(?: et| eder misin| edebilir misin)?|(?:bir )?ipucu(?: daha)?(?: ver| verir misin| verebilir misin)?|söyleyemedim|nasıl söyleyebilirim)$/u.test(request) ? step : -1;
}

function readPractice(turns: readonly Turn[], choices?: Map<string, number>, reviews?: Map<string, number[]>) {
  let active = false;
  let paused = false;
  let step = 0;
  let defer = false;
  let closing = false;
  let help = -1;
  let scene: Scene | null = null;
  let language: PracticeLanguage | null = null;
  let level = "";
  for (const [i, turn] of turns.entries()) {
    if (turn.role !== "user" || turn.final === false || turn.interrupted || turn.uncertain) continue;
    closing = false;
    const text = turn.text.normalize("NFC").toLocaleLowerCase("tr").trim().replace(/ıngiliz/gu,"ingiliz").replace(/[.!?…]+$/u, "").trim();
    if (/(?:pratiği (?:bırak|bitir|özetle)|pratiğini bitir)/u.test(text)) paused = false;
    if (active && /^(?:(?:dil |konuşma )?pratiği bitir|dil pratiğini bitir|pratiği özetle)$/u.test(text)) {
      active = false;
      closing = true;
      continue;
    }
    const lang = practiceLanguages.find(name=>text.includes(name.toLocaleLowerCase("tr")));
    const role = /havaliman|havaalan/u.test(text) ? "Havalimanı" : /restoran|lokanta/u.test(text) ? "Restoran" :
      /serbest (?:sohbet|konuş)/u.test(text) ? "Serbest sohbet" : null;
    if (/(?:pratiği|pratik|diyaloğu|diyalog|rolü) (?:yapma(?:yalım)?|(?:yapmak |canlandırmak )?istemiyorum)(?!\p{L})/u.test(text)) {
      active = false;
      paused = false;
      continue;
    }
    if (/(?:dil pratiği|konuşma pratiği|(?:ingilizce|almanca|fransızca|ispanyolca) (?:konuşalım|prati[kğ]|diyalo[gğ])|rol (?:yapalım|canlandır))/u.test(text) ||
        (lang && role && /diyalo[gğ]|rolü|canlandır|konuşalım|prati[kğ]/u.test(text))) {
      // A subject detour is reversible only on an explicit same-language return.
      // A new session, a different language or an actual stop starts fresh.
      const resume = paused && language === lang && /pratiğine (?:geri )?dön$/u.test(text);
      if (!active && !resume) {
        choices?.clear();
        reviews?.clear();
        choices?.set("start", i);
        defer = false;
        level = "";
        scene = null;
        language = null;
      }
      if (resume) choices?.set("resume", i);
      paused = false;
      active = true;
      step = 0;
    }
    const newLesson = /(?:^|\s)(?:matematik|fizik|kimya|biyoloji|python|javascript|html|css|fonksiyon|kuvvet|hücre|sarka[çc]|eğik atış|kalb|gezegen|tutulma|berlin)\p{L}*.{0,48} (?:anlat|çalış|çöz|göster|öğret|aç|geç)(?:alım|elim|abilir misin|ebilir misin|sana|ir misin|ar mısın)?$/u.test(text);
    if (newLesson || simpleInterestExample(text)) {
      if (active) paused = true;
      active = false;
    }
    if (/(?:pratiği (?:bitir|bırak)|ders[eia] (?:geri )?dön|konu değiştir|başka konu)/u.test(text)) active = false;
    if (!active) continue;
    if (role && /geç|prati[kğ]|rol|canlandır|diyalo[gğ]|konuşalım/u.test(text)) {
      scene = role;
      choices?.set("scene", i);
    }
    if (lang && (!language || /geç|prati[kğ]|konuşalım|rol|diyalo[gğ]/u.test(text))) {
      if (language !== lang) reviews?.clear();
      language = lang;
      choices?.set("language", i);
    }
    const grade = /\b([abc][12])\b/u.exec(text)?.[1];
    if (grade && /seviy|düzey|prati[kğ]|konuşalım/u.test(text)) {
      level = grade.toUpperCase();
      choices?.set("level", i);
    }
    const setting = practiceSetting(text);
    if (setting) {
      if (setting !== "level") {
        defer = setting === "later";
        choices?.set("defer", i);
      }
      help = -1;
      continue;
    }
    if (reviews && choices && language === "İngilizce") {
      const match = matchedReview({language,scene,level,defer}, turns, i);
      if (match) {
        const pair = match.clarification === null ? [i,i+1] : [match.clarification-1,match.clarification,i,i+1];
        const key = match.lines.at(-1)!.text;
        reviews.delete(key);
        reviews.set(key, [...choices.values(), ...pair]);
      }
    }
    help = requestedHelp(text,step);
    step = help < 0 ? 0 : Math.min(2, help + 1);
  }
  if (closing) return {
    active:false, language, scene, level, defer, help:-1,
    chips: [] as string[],
    instruction: "Rolü bitir. Yalnız bu diyalogda doğrulanmış hataları, doğru örnekleriyle kısaca özetle. " +
      "Belirsiz sesleri, yazıdan tahmin edilen telaffuzları ve düzeltilmiş tekrarları yeni hata sayma. Hata yoksa uydurma.",
  };
  if (!active) return null;
  const context = [
    language ? "Hedef dil " + language + "." : "Hedef dil belirtilmediyse önce sor.",
    language && process.env.NEXT_PUBLIC_BILGE_LABS === "on"
      ? `Öğrenci kelime veya anlam istediğinde en çok üç kelime öğret. Her biri için yalnızca şu kalıbı kullan: ${language} “hedef kelime”, Türkçede “Türkçe karşılık” demek. Tek sözcüklük karşılığı kesin bilmiyorsan bu kalıbı kullanma. Özel adları ve kişisel bilgileri örnek verme.`
      : "",
    level ? "Sözcükleri ve cümle boyunu " + level + " düzeyine uyarla." : "Öğrencinin kurabildiği cümlelerin düzeyini izle.",
    scene ? practiceScenes[scene] : "",
  ].filter(Boolean).join(" ");
  return {
    active:true, language, scene, level, defer, help,
    chips: [hints[step], "Devam et", defer ? "Cümle bitince düzelt" : "Düzeltmeleri sona bırak"],
    instruction: context + " İpucu sonrası tekrarı bağımsız başarı sayma. Eşdeğer doğru ifadeleri de kabul et. " + (help >= 0 ? instructions[help] :
      "Dil pratiğinde öğrencinin seçtiği rol ve dilde sırayla konuş. Diyalogda bir seferde tek kısa cümle söyle. " +
      (defer ? "Öğrenci düzeltmeleri sona bıraktı. Şimdi düzeltme yapmadan rolü sürdür. " :
        "Cümlesi bitince yalnız anlamı değiştiren hatada öğrencinin ifadesiyle doğru ifadeyi kısaca karşılaştır ve doğru ifadeyi seslendir. " +
        (language === "İngilizce" ? "Örneğin sadece sıkıldığını söylüyorsa I’m boring yerine I’m bored de. Kendisini sıkıcı buluyorsa I’m boring doğrudur. " : "")) +
      "Belirsiz sesi hata sayma. Anlam belirsizse önce öğrencinin ne demek istediğini sor. " +
      "Öğrenciye tekrar etme veya devam etme fırsatı ver. Küçük hataları pratiğin sonunda topluca ele al. " +
      "Yazı dökümünden telaffuz hatası çıkarma. Öğrenci aynı sözcükte tekrarlandığını kendisi doğrularsa örneği yavaş ve doğal hızda seslendir. Puan verme."),
  };
}
