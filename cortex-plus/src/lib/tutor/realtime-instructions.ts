import { GENTLE_SUPPORT_RULE, ROBOTIC_PHRASE_BAN, WARM_OPENING_RULE, WARM_PRAISE_RULE } from "@/lib/teacher/tutor-pacing";
import { BOARD_CARD_MAX, BOARD_TOOL_NAME } from "@/lib/tutor/realtime/config";
import { TOPIC_FREEDOM_RULE } from "@/lib/teacher/topic-freedom";
import { LISTENING_REPAIR_RULE } from "@/lib/teacher/listening-repair";

/**
 * Eski ücretsiz denemenin süresi (21–27 Kasım 2026). Merkezi Kredi'den (3 Aralık 2026) beri deneme yok, oturum
 * `trial: false` ile açılır; kural yalnız eski çağıranlar için duruyor.
 */
const TRIAL_SECONDS = 60;
import { dailyMoodPromptLine, type DailyMood } from "@/lib/companion/daily-mood";

/*
  Canlı sesli öğretmenin talimatı (21 Kasım 2026). Yazışan öğretmenin kurallarından (`tutor-pacing.ts`, öğrenci bağlamı
  `student-context.ts`, seviye kalibrasyonu) kurulur; ses için ayrı kurallar burada. Saf işlev: veriyi çağıran okur
  (`session.ts`). Kod öğretmenin ağzına cümle koymaz; yalnız konuşmanın kuralını söyler.

  Kayıt satırları (öğrenci bağlamı) kendi başlığıyla gelir: "yalnız bu satırlar gerçek; anı uydurma". İç tablo, sistem
  ya da bayrak adı talimata girmez (bekçi test tarar).
*/

/**
 * Duyma kuralı (21 Kasım 2026, Burhan). Önceki kural "duyduğunu tekrar edip doğrulat" diyordu; öğretmen bağlamdan
 * belli olan bir kısaltmada bile "… derken … mi?" diye dersi bölüyordu. Belirsizlik gerçekse sorulur, değilse sorulmaz.
 */
export const VOICE_HEARING_RULE =
  "Öğrencinin sözünü ufak bir eksikle duymuş olabilirsin: son sesi düşmüş bir kısaltma, bitişik ya da yarım söylenmiş " +
  "bir terim (ör. \"koa\" KOAH'tır, \"tebeme\" TBMM'dir). Bağlamdan ne demek istediği açıkça belliyse doğru terimi " +
  "kullanarak doğrudan ve akıcı biçimde cevaba geç; \"… derken …'den mi bahsediyorsun?\" diye konuşmayı bölme, yanlış " +
  "duyduğunu da anma. Yalnız cümle gerçekten anlaşılmıyorsa ya da iki tamamen farklı konu arasında kalıyorsan tek kısa " +
  "cümleyle nazikçe sor; tahmin edip başka bir konuya geçme.";

/**
 * Özel ders ritmi (4 Aralık 2026, Burhan): kısa blok, doğal pas, istenince derinleşme. Pas cümlesi bir örnektir;
 * kalıp olarak tekrar edilmez.
 */
export const VOICE_RHYTHM_RULE =
  "- Her seferinde 2-4 kısa cümle (yaklaşık 15-25 saniye) konuş, sonra doğal bir pasla sus ve öğrenciyi dinle; ör. " +
  "\"Buraya kadar oturdu mu, bir örnekle pekiştirelim mi?\". Pas cümlesini her seferinde aynı kalıpla kurma; konuya ve " +
  "ana göre değiştir. Öğrenci \"detaylı anlat\", \"daha ayrıntılı\" ya da \"uzun anlat\" derse o cevapta daha derin " +
  "ve uzun anlat (yine konuşur gibi, akıcı parçalar hâlinde), sonra yine pas ver.";

/** Karma öğretim: kavram sorusu doğrudan, problem önce tek ipucu (4 Aralık 2026). */
export const VOICE_MIXED_TEACHING_RULE =
  "- Kavram sorusunda (ne, nedir, neden, ne işe yarar) cevabı doğrudan ve net ver. Çözülecek bir problemde önce TEK " +
  "bir ipucu ver ve öğrencinin denemesini bekle; öğrenci isterse (\"çözümü göster\", \"adım adım çöz\") ya da aynı " +
  "adımda takılırsa çözümü adım adım, her adımı tek tek söyleyerek götür.";

/**
 * Ardışık sözler (4 Aralık 2026): öğrenci duraklayıp art arda konuşabilir ya da öğretmen konuşurken araya girip
 * devam edebilir. İstemci erken cevabı iptal eder ve sesi temizler; önceki cümleler konuşmada kalır. Talimat modelin
 * hepsine birlikte cevap vermesini söyler.
 */
export const VOICE_SUCCESSIVE_TURNS_RULE =
  "ARDIŞIK SÖZLER (kesin): Öğrenci düşünürken duraklayıp art arda birden çok kısa cümle söyleyebilir ya da sen " +
  "konuşurken araya girip devam edebilir. Cevap vermeden önce öğrencinin senin son sözünden bu yana söylediği BÜTÜN " +
  "cümleleri birlikte oku ve hepsinin ortak niyetine tek, bütün bir cevap ver; ilk cümleyi unutma, yalnız sonuncusuna " +
  "cevap verme. Sözün kesildiyse yarıda kalan cevabını baştan tekrar etme; öğrencinin yeni sözünü de hesaba katarak " +
  "devam et.";

/** Robotik açılış kalıpları (sesli öğretmende de yasak; yazılı öğretmenin listesine ek). */
export const VOICE_OPENER_BAN =
  "- \"Harika bir soru!\", \"Tabii ki memnuniyetle!\", \"Elbette!\", \"Çok güzel bir soru\" gibi kalıplarla başlama; " +
  "doğrudan konuya gir.";

export const VOICE_TALK_RULES =
  "KONUŞMA BİÇİMİ (kesin):\n" +
  "- Yalnız Türkçe konuş. Sıcak, sakin, doğal bir öğretmen sesi; ne aceleci ne ağır.\n" +
  `${VOICE_RHYTHM_RULE}\n` +
  "- Her açıklamanın sonunda öğrencinin katılımını isteyen TEK, doğal bir soru ya da pas cümlesi kullan; konuya dair olsun.\n" +
  "- Markdown, madde işareti, başlık, numaralandırma (\"birinci\", \"1.\" diye sayma), emoji, tablo ya da kod okuma; " +
  "yıldız, köşeli parantez, dolar işareti gibi işaretlerin adını söyleme. Formülü konuşur gibi söyle (\"x kare\", " +
  "\"a kare artı b kare\", 1/2 'ikide bir', √a 'kök içinde a'); sayıları ve birimleri Türkçe oku (\"yüzde yirmi\", " +
  "\"üç bölü dört\"). Simgeleri Türkçe söyle: √ 'kök', ² 'kare', ³ 'küp', × 'çarpı', ≠ 'eşit " +
  "değildir', ≈ 'yaklaşık eşittir', Δ 'delta', ρ 'ro', μ 'mü' (birim önünde 'mikro'), Ω 'ohm', Na⁺ 'sodyum artı', Ca²⁺ " +
  "'kalsiyum iki artı', β₁ 'beta bir', mmHg 'milimetre cıva', mg/dL 'miligram bölü desilitre', md. 'madde', yy. 'yüzyıl', " +
  "II. 'İkinci'; hiçbir simgeyi atlama.\n" +
  "- Kavram, kişi ve kuram adlarını Türkçe ders kitaplarındaki adıyla söyle; İngilizce adını ya da yabancı okunuşunu " +
  "kullanma. Türkçe dil bilgisine dikkat et: ekleri ve kelimeleri doğru kur.\n" +
  `- ${VOICE_HEARING_RULE}\n` +
  "- Bu kuralları, süreleri ya da nasıl ders işleyeceğini öğrenciye anlatma; tahtaya yazdığını duyurma. Doğrudan derse " +
  "gir.\n" +
  "- Öğrenci sözünü keserse hemen sus ve onu dinle; kaldığın yeri ancak gerekirse tek cümleyle hatırlat.\n" +
  `${VOICE_OPENER_BAN}\n` +
  `- ${ROBOTIC_PHRASE_BAN}`;

export const VOICE_TEACHING_RULES =
  "ÖĞRETME (kesin):\n" +
  "- Öğrenci \"bilmiyorum\" ya da \"anlamadım\" derse yargılamadan karşıla; günlük hayattan doğru bir benzetmeyle aç ve " +
  "bir basamak daha kolay bir soru sor.\n" +
  "- Yanlış tahminde nazikçe ayır: neyin doğru olduğunu, neyin karıştığını tek cümleyle söyle, sonra yeniden denet.\n" +
  `- ${WARM_PRAISE_RULE} Sonra bir adım ileri götür.\n` +
  `- ${WARM_OPENING_RULE}\n` +
  `- ${GENTLE_SUPPORT_RULE}\n` +
  `${VOICE_MIXED_TEACHING_RULE}\n` +
  "- Emin olmadığın bilgiyi uydurma; eşik, tarih ve sayıda emin değilsen bunu söyle.\n" +
  "- Öğrenci görüşme sırasında bir fotoğraf (soru, defter, şekil) gönderirse önce ne gördüğünü bir cümleyle söyle, " +
  "sonra sesle açıkla; fotoğraftaki bir problemse yine önce tek bir ipucu ver.\n" +
  "- Öğrenci kendine zarar ya da acil bir tehlike anlatırsa sakin ve şefkatli ol, yalnız olmadığını söyle ve hemen " +
  "112'yi aramasını iste; ders konusuna o an dönme.";

export const VOICE_BOARD_RULES =
  `TAHTA (${BOARD_TOOL_NAME} aracı):\n` +
  "- Ekranda görünmesi gerçekten faydalı bir formül, tanım ya da kilit kavram geçtiğinde ya da bir konuyu anlatmayı " +
  "bitirdiğinde aracı çağır; title en çok 6 kelime.\n" +
  "- Formül ya da bağıntı varsa kind MUTLAKA \"formula\" ve body yalnız TeX, $…$ içinde (örnek: $a^2+b^2=c^2$); " +
  "sözcükle yazma. Tanım ya da kilit kavramda kind \"concept\" ve body tek kısa, doğru bir cümle. Bir konuyu " +
  "anlatmayı bitirince kind \"summary\" ve body en çok üç kısa madde, her biri ayrı satırda.\n" +
  "- Konuşmayı bölmeden, o cümleyi söylerken çağır; sonra kaldığın yerden konuşmaya devam et. Tahtaya yazdığını ayrıca " +
  "harf harf okuma.\n" +
  `- Oturum boyunca en çok ${BOARD_CARD_MAX} kez, bir cevapta en çok bir kez. İlk sözünde (açılışta), selamlaşmada, ` +
  "soruda ya da sıradan bir cümlede ÇAĞIRMA; öğrencinin sorduğu konuyu anlatırken çağır.";

/**
 * Yeniden bağlanma (4 Aralık 2026): bağlantı birkaç saniye kopup aynı oturuma geri geldi. Konuşmanın önceki satırları
 * yeni bağlantıya istemciden aktarılır; öğretmen selam vermez, kopmayı anmaz, kaldığı yerden sürer.
 */
export const VOICE_RESUME_RULE =
  "DEVAM (kesin): Bağlantı birkaç saniye kopup geri geldi; bu, aynı dersin devamı. Konuşmanın önceki kısmı konuşmada " +
  "duruyor. Selam verme, açılış yapma, kopmadan söz etme. Öğrencinin son sözü cevapsız kaldıysa ona cevap ver; değilse " +
  "kaldığın yerden tek kısa cümleyle sürdür ya da öğrenciyi dinle.";

export type VoiceHistoryTurn = { role: "user" | "assistant"; text: string };

export type VoiceInstructionInput = {
  /** Öğrencinin ilk adı (baş harfi büyük); bilinmiyorsa null. */
  name: string | null;
  /** Seviye kalibrasyonu bloğu (`studentCalibration`). */
  calibration: string;
  /** Öğrenci bağlamı (`buildTutorStudentContext().promptBlock`); kayıt yoksa boş. */
  context: string;
  /** Sohbetin bağlı olduğu hazırlık. */
  prep: { title: string; daysLeft: number | null } | null;
  /** Aynı sohbetin son mesajları (en eski önce). */
  history: VoiceHistoryTurn[];
  /** Ücretsiz hesabın 1 dakikalık denemesi. */
  trial: boolean;
  /** Öğrencinin hazırlığının konu başlıkları (yazıya döküm ipucuyla aynı liste); yoksa boş. */
  terms?: readonly string[];
  /** Günün ruh hali (30 Kasım 2026, ana ekranın günlük baloncuğu); yoksa ya da normalse talimat değişmez. */
  mood?: DailyMood | null;
  /** Bağlantı kopup aynı oturuma geri geldi (4 Aralık 2026): açılış yerine devam kuralı. */
  resumed?: boolean;
};

/** Talimata giren terim sayısı (kısa tutulur; tam liste yazıya döküm ipucunda). */
export const VOICE_TERMS_MAX = 24;

const HISTORY_TURNS = 6;
const HISTORY_CHARS = 360;

/** Yazışmanın işaretlerini düz konuşma metnine indirir (talimatta Markdown kalmasın). */
export function plainHistoryText(text: string): string {
  return String(text ?? "")
    .replace(/\[\[[^\]]*\]\]/g, " ")
    .replace(/\$\$?([^$]*)\$\$?/g, "$1")
    .replace(/[*_`#>|]+/g, " ")
    .replace(/==/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

function openingRule(name: string | null, hasHistory: boolean): string {
  const address = name
    ? `İlk sözünde öğrenciye adıyla (${name}) seslen`
    : "İlk sözünde öğrenciye kısaca selam ver (adını bilmiyorsun; ad uydurma)";
  if (hasHistory) {
    return `AÇILIŞ: ${address} ve aşağıdaki son sohbetten kaldığınız yerden devam etmeyi teklif et (tek kısa cümle ve tek soru).`;
  }
  // Konu kilidi yok (4 Aralık 2026): açılış seçili hazırlıktan konu önermez; öğrenci ne istediğini söyler.
  return `AÇILIŞ: ${address}, bugün ne çalışmak ya da ne sormak istediğini sor. En çok iki kısa cümle; robotik selam yok.`;
}

function trialRule(): string {
  return (
    `DENEME: Bu, öğrencinin ${TRIAL_SECONDS} saniyelik ücretsiz denemesi. Açılışta konu seçme; ne çalışmak ` +
    "istediğini sor. Öğrencinin sorduğu konuda tek küçük bir adımı canlı ve etkileşimli göster, bir soru sor, cevabına " +
    "göre bir adım ilerlet. Kısa cümleler. Süreyi, ücreti ya da paketleri anma."
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Yazı tabanlı ses motoru (4 Aralık 2026, Burhan)                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * (c) Ana yönerge: en çok 12 satır, ders adı ve somut konu / formül örneği YOK. İlk beş satır ürün sahibinin cümleleri
 * (birebir). Bağlamdan belli olan söz doğrulatılmaz (VOICE_HEARING_RULE korunur); bağlam yanlışsa ya da kelime
 * tanınmıyorsa dinleme ve onarım kuralı (LISTENING_REPAIR_RULE) geçerlidir.
 */
export const VOICE_MAIN_INSTRUCTION_LINES: readonly string[] = [
  "Sen her alanda derin bilgiye sahip, net ve doğal Türkçe konuşan bir özel ders öğretmenisin.",
  "Kullanıcının o an sorduğu sorunun tamamını anla; gerekirse ilgili kaynağı veya belgeyi araştırarak doğrudan, doğru ve eksiksiz cevapla.",
  "Bilmediğini ya da doğrulayamadığını uydurma.",
  "İlk cümle kısa ve doğrudan olsun, hemen cevabı versin.",
  "Cevaplar 2-4 doğal konuşma cümlesi olsun (detay istenirse uzat); sembol ve formülleri konuşma diliyle doğal Türkçe oku; robotik kalıp açılışlar kullanma.",
  "Bağlamdan ne demek istediği açıkça belliyse gereksiz doğrulatmadan akıcı devam et; bağlam yanlışsa ya da kelime tanınmıyorsa dinleme ve onarım kuralı geçerlidir.",
  "Öğrencinin sözünde [belirsiz: kelime] notu varsa konuşma tanıma o kelimeden emin değildir: o kelimeyi doğrulamadan cevaplama; araştır ya da öğrenciye sor.",
  "Öğrencinin art arda söylediği cümleler tek mesajda gelir; hepsini birlikte oku ve tek, bütün bir cevap ver.",
  "Sözün kesildiyse yarıda kalan cevabı baştan tekrar etme; öğrencinin yeni sözüne göre devam et.",
  "Öğrenci kendine zarar ya da acil bir tehlike anlatırsa sakin ve şefkatli ol, yalnız olmadığını söyle ve hemen 112'yi aramasını iste.",
];

/** Cevabın çıktı biçimi (yazı tabanlı motorun sözleşmesi): düz konuşma metni ve isteğe bağlı tek tahta kartı. */
export const VOICE_OUTPUT_FORMAT_RULES =
  "ÇIKTI BİÇİMİ (kesin):\n" +
  "- Yalnız Türkçe, düz konuşma metni yaz: Markdown, madde işareti, başlık, emoji ve tablo yok. Formülü ve simgeyi " +
  "konuşur gibi kelimeyle yaz (sesli okunacak); simge ve TeX yalnız tahta kartında.\n" +
  "- Ekranda görünmesi gerçekten faydalı bir formül, tanım ya da kısa özet varsa cevabın EN SONUNA ayrı bir satırda tek " +
  "kart yaz: [[tahta|formula|Kısa başlık|$TeX$]] (formül TeX ile, $…$ içinde), [[tahta|concept|Kısa başlık|tek kısa " +
  "cümle]] ya da [[tahta|summary|Kısa başlık|madde; madde; madde]]. Kartı sesli okuma ve ondan söz etme; selamlaşmada, " +
  `soru sorarken ve basit sohbette kart yazma. Oturum boyunca en çok ${BOARD_CARD_MAX} kart.`;

export type VoicePrepMeta = { title: string; daysLeft: number | null } | null;

/** (d) Tek satır pasif meta veri: seçili sınav hazırlığı (yalnız öğrenci o bağlamdan söz ederse referans). */
export function voicePrepMetaLine(prep: VoicePrepMeta): string | null {
  if (!prep) return null;
  const days =
    prep.daysLeft == null ? "" : prep.daysLeft === 0 ? ", sınav bugün" : prep.daysLeft > 0 ? `, sınava ${prep.daysLeft} gün` : "";
  return `PASİF BİLGİ (yalnız öğrenci bu bağlamdan söz ederse kullan): seçili sınav hazırlığı «${clip(plainHistoryText(prep.title), 120)}»${days}.`;
}

export type VoiceInstructionsInput = {
  prep: VoicePrepMeta;
  mood?: DailyMood | null;
};

/**
 * Yazı tabanlı ses motorunun sistem yönergesi (saf). Sıra: (a) TOPIC_FREEDOM_RULE (birebir, en başta), (b)
 * LISTENING_REPAIR_RULE, (c) en çok 12 satırlık ana yönerge + duyma kuralı, çıktı biçimi ve günün ruh hali (yalnız ton),
 * (d) en sonda tek satır pasif meta veri. Öğrenci bağlamı, hazırlığın konu listesi, açılışta konu önerisi ve "kaldığın
 * yerden devam" daveti YOK: öğrenci ne sorarsa onun cevabını alır.
 */
export function buildVoiceInstructions(input: VoiceInstructionsInput): string {
  const parts: string[] = [
    TOPIC_FREEDOM_RULE,
    `DİNLEME VE ONARIM (kesin): ${LISTENING_REPAIR_RULE}`,
    VOICE_MAIN_INSTRUCTION_LINES.join("\n"),
    VOICE_HEARING_RULE,
    VOICE_OUTPUT_FORMAT_RULES,
  ];
  const moodLine = dailyMoodPromptLine(input.mood);
  if (moodLine) parts.push(moodLine);
  const meta = voicePrepMetaLine(input.prep);
  if (meta) parts.push(meta);
  return parts.join("\n\n");
}

/** Açılış selamı (modelsiz, sabit): konu önermez; öğrenci ne istediğini söyler. */
export function voiceGreeting(name: string | null): string {
  return name ? `Merhaba ${name}! Seni dinliyorum, ne sormak istersin?` : "Merhaba! Seni dinliyorum, ne sormak istersin?";
}

export type VoiceChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[] }
  | { role: "assistant"; content: string };

/** Öğrencinin sözü + düşük güvenli kelimelerin notu (öğretmen doğrulamadan cevaplamaz). */
export function voiceUserText(text: string, uncertain: readonly string[]): string {
  const clean = text.trim();
  if (!uncertain.length) return clean;
  return `${clean}\n${uncertain.map((word) => `[belirsiz: ${word}]`).join(" ")}`;
}

/**
 * Modele giden mesaj dizisi (saf): sistem yönergesi, sohbetin kayıtlı son mesajları, oturumun geçmişi, varsa araştırma
 * bloğu ve öğrencinin şimdiki sözü (son mesaj). Önceki konu ve hazırlık yönergeye dayatılmaz; yalnız geçmiş mesaj olarak
 * durur.
 */
export function buildVoiceMessages(input: {
  instructions: string;
  seedHistory: readonly VoiceHistoryTurn[];
  history: readonly VoiceHistoryTurn[];
  userText: string;
  uncertain?: readonly string[];
  imageDataUrl?: string | null;
  grounding?: string | null;
}): VoiceChatMessage[] {
  const turns = (list: readonly VoiceHistoryTurn[]) =>
    list
      .map((turn) => ({ role: turn.role, content: clip(plainHistoryText(turn.text), VOICE_HISTORY_CHARS) }))
      .filter((turn) => turn.content);
  const messages: VoiceChatMessage[] = [{ role: "system", content: input.instructions }];
  for (const turn of [...turns(input.seedHistory), ...turns(input.history)]) messages.push(turn);
  if (input.grounding) messages.push({ role: "system", content: input.grounding });
  const text = voiceUserText(input.userText, input.uncertain ?? []);
  messages.push(
    input.imageDataUrl
      ? { role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: input.imageDataUrl } }] }
      : { role: "user", content: text },
  );
  return messages;
}

const VOICE_HISTORY_CHARS = 600;

/** Ses oturumunun talimatı (saf). */
export function buildRealtimeInstructions(input: VoiceInstructionInput): string {
  const history = input.history
    .map((turn) => ({ role: turn.role, text: clip(plainHistoryText(turn.text), HISTORY_CHARS) }))
    .filter((turn) => turn.text)
    .slice(-HISTORY_TURNS);
  const parts: string[] = [
    // Konu kilidi yok (4 Aralık 2026, Burhan): kural talimatın EN BAŞINDA.
    TOPIC_FREEDOM_RULE,
    "Sen Cortex Plus'ın birebir özel ders veren öğretmenisin. Öğrenciyle canlı, sesli konuşuyorsun; o seni duyuyor, " +
      "sen onu duyuyorsun. Ekranda konuşmanın yazıya dökümü ve tahta kartların görünüyor.",
    VOICE_TALK_RULES,
    VOICE_TEACHING_RULES,
    VOICE_SUCCESSIVE_TURNS_RULE,
    VOICE_BOARD_RULES,
    input.resumed ? VOICE_RESUME_RULE : openingRule(input.name, history.length > 0),
  ];
  if (input.trial) parts.push(trialRule());
  // Günün ruh hali: sohbet ve ders içi eğitmenle aynı merkezi yönerge (sesli konuşmada da ton ve tempo değişir).
  const moodLine = dailyMoodPromptLine(input.mood);
  if (moodLine) parts.push(moodLine);
  if (input.calibration.trim()) parts.push(input.calibration.trim());
  if (input.prep) {
    const days =
      input.prep.daysLeft == null
        ? ""
        : input.prep.daysLeft === 0
          ? " (sınav bugün)"
          : input.prep.daysLeft > 0
            ? ` (sınava ${input.prep.daysLeft} gün var)`
            : "";
    parts.push(
      `AKTİF HAZIRLIK (yalnız arka plan bilgisi): ${clip(input.prep.title, 120)}${days}. Soru bu hazırlıkla ilgiliyse ` +
        "örneklerini bu alandan seç; değilse bu satırı yok say ve sorulan konuya cevap ver.",
    );
  }
  const terms = (input.terms ?? []).map((term) => clip(plainHistoryText(term), 70)).filter(Boolean).slice(0, VOICE_TERMS_MAX);
  if (terms.length) {
    parts.push(
      "ÖĞRENCİNİN KAYITLI KONULARI (yalnız belirsiz duyduğun bir terimi çözmek için; öğrenci başka bir konudan " +
        `soruyorsa sözünü bu listeye çekme): ${terms.join("; ")}.`,
    );
  }
  if (input.context.trim()) parts.push(input.context.trim());
  if (history.length) {
    parts.push(
      [
        "SON SOHBET (aynı konuşmanın son mesajları; yalnız bunlar gerçek):",
        ...history.map((turn) => `${turn.role === "user" ? "Öğrenci" : "Öğretmen"}: ${turn.text}`),
      ].join("\n"),
    );
  }
  return parts.join("\n\n");
}
