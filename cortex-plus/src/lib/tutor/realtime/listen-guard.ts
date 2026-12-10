/*
  Dinleme bekçisi (10 Aralık 2026). Yazıya dökülen her parça cevaplanmadan önce sınıflanır:

    "speech"  öğrencinin sözü: cevaplanır.
    "echo"    öğretmenin kendi sesi mikrofona geri girmiş: cevaplanmaz, öğretmen kaldığı yerden sürdürür.
    "noise"   söz değil (kırıntı, uğultu, çok düşük güvenli kısa döküm): cevaplanmaz.

  Canlı kayıt (8 Aralık 2026): öğretmenin sorusundan hemen sonra, sorunun bozuk bir yankısı ve iki harflik bir kırıntı
  öğrenci sözü olarak yazılmış, öğretmen bunlara cevap vermişti. Ses yüksekliği eşiği tek başına yetmiyor; karar burada
  metne ve zamana bakar.

  Saf ve modelsiz. Ölçüler bilerek temkinli: gerçek bir söz "yankı" ya da "gürültü" sayılırsa öğrenci duyulmamış olur;
  tersi (yankının söz sayılması) yalnız bugünkü davranıştır. Şüphede söz kazanır.

    - Yankı yalnız öğretmen o sırada konuşuyorsa aranır (`teacherRecent` dolu).
    - Öğrencinin araya girme sözleri ("dur", "bir dakika", "anlamadım" …) öğretmenin metninde geçse de yankı sayılmaz.
    - Yankı ölçüsü: duyulan kelimelerin öğretmenin az önceki sözünde AYNI SIRAYLA bulunma payı. Pay yüksekse (≥ 0,6)
      yankıdır; orta payda (≥ 0,34) ancak ses öğretmen susturulur susturulmaz kesildiyse (yankı kaynağıyla birlikte
      biter; konuşan öğrenci sürdürür).
*/

export type HeardVerdict = "speech" | "echo" | "noise";

export type HeardInput = {
  text: string;
  /** Dökümün ortalama belirteç olasılığı (0-1); bilinmiyorsa null. */
  confidence: number | null;
  /** Parçanın süresi (sn). */
  seconds: number;
  /** Öğretmenin o sırada söylediği (ve hemen önceki) söz; öğretmen konuşmuyorsa boş. */
  teacherRecent?: string | null;
  /** Öğretmen susturulduktan sonra sesin sürdüğü süre (ms); bilinmiyorsa null. */
  afterHoldMs?: number | null;
};

export type HeardResult = { verdict: HeardVerdict; echoScore: number; reason: string };

export const ECHO_SCORE_SURE = 0.6;
export const ECHO_SCORE_WITH_TIMING = 0.34;
export const ECHO_TAIL_MS = 250;
export const NOISE_CONFIDENCE = 0.3;

/** Öğrencinin öğretmeni durdururken söylediği kısa sözler: yankı sayılmaz. */
const INTERRUPT_WORDS = new Set([
  "dur",
  "durur",
  "bekle",
  "dakika",
  "saniye",
  "tamam",
  "evet",
  "hayır",
  "anladım",
  "anlamadım",
  "peki",
  "hocam",
  "tekrar",
  "devam",
  "yeter",
  "sus",
  "pardon",
]);

/** Tek başına anlamlı olabilen bir ve iki harfli cevaplar (şık harfleri, kısa sayılar, işaret sözleri). */
const SHORT_ANSWERS = new Set(["a", "b", "c", "d", "e", "ne", "bu", "şu", "o", "on", "üç", "ha", "he", "yo", "ya", "ve", "mı", "mi", "mu", "mü"]);

export function heardTokens(text: string): string[] {
  return text
    .toLocaleLowerCase("tr")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const prev = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = prev[j]!;
      prev[j] = Math.min(above + 1, prev[j - 1]! + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return prev[b.length]!;
}

/** İki kelime aynı kelimenin (bozuk duyulmuş) hâli mi: aynı, uzun ortak baş ya da küçük yazım farkı. */
export function sameHeardWord(a: string, b: string): boolean {
  if (a === b) return true;
  const short = Math.min(a.length, b.length);
  if (short < 3) return false;
  let prefix = 0;
  while (prefix < short && a[prefix] === b[prefix]) prefix += 1;
  if (prefix >= 4 && prefix >= short - 1) return true;
  const long = Math.max(a.length, b.length);
  return editDistance(a, b) <= (long >= 7 ? 2 : 1);
}

/** Duyulan kelimelerin öğretmenin sözünde aynı sırayla bulunma payı (0-1). */
export function echoScore(heard: string, teacherRecent: string): number {
  const mine = heardTokens(heard);
  const theirs = heardTokens(teacherRecent);
  if (!mine.length || !theirs.length) return 0;
  // En uzun ortak alt dizi (bulanık kelime eşitliğiyle).
  const row = new Array<number>(theirs.length + 1).fill(0);
  for (let i = 1; i <= mine.length; i += 1) {
    let diagonal = 0;
    for (let j = 1; j <= theirs.length; j += 1) {
      const above = row[j]!;
      row[j] = sameHeardWord(mine[i - 1]!, theirs[j - 1]!) ? diagonal + 1 : Math.max(above, row[j - 1]!);
      diagonal = above;
    }
  }
  return row[theirs.length]! / mine.length;
}

export function classifyHeard(input: HeardInput): HeardResult {
  const tokens = heardTokens(input.text);
  if (!tokens.length) return { verdict: "noise", echoScore: 0, reason: "empty" };
  const letters = tokens.join("").replace(/[^\p{L}]/gu, "").length;
  const digits = /\p{N}/u.test(input.text);
  if (tokens.length === 1 && letters <= 2 && !digits && !SHORT_ANSWERS.has(tokens[0]!)) {
    return { verdict: "noise", echoScore: 0, reason: "fragment" };
  }
  if (input.confidence !== null && input.confidence < NOISE_CONFIDENCE && tokens.length <= 2) {
    return { verdict: "noise", echoScore: 0, reason: "low_confidence" };
  }
  const teacher = (input.teacherRecent ?? "").trim();
  if (!teacher) return { verdict: "speech", echoScore: 0, reason: "no_playback" };
  if (tokens.some((token) => INTERRUPT_WORDS.has(token))) return { verdict: "speech", echoScore: 0, reason: "interrupt_word" };
  const score = echoScore(input.text, teacher);
  if (tokens.length >= 2 && score >= ECHO_SCORE_SURE) return { verdict: "echo", echoScore: score, reason: "text" };
  const cutWithTeacher = input.afterHoldMs != null && input.afterHoldMs <= ECHO_TAIL_MS;
  if (cutWithTeacher && score >= ECHO_SCORE_WITH_TIMING) return { verdict: "echo", echoScore: score, reason: "text_and_timing" };
  return { verdict: "speech", echoScore: score, reason: "kept" };
}

/** Belirteç olasılıklarının ortalaması (0-1); veri yoksa null. */
export function meanTokenProbability(logprobs: readonly { logprob?: number }[] | null | undefined): number | null {
  if (!logprobs?.length) return null;
  let sum = 0;
  let count = 0;
  for (const entry of logprobs) {
    if (typeof entry.logprob !== "number" || !Number.isFinite(entry.logprob)) continue;
    sum += entry.logprob;
    count += 1;
  }
  return count ? Math.exp(sum / count) : null;
}
