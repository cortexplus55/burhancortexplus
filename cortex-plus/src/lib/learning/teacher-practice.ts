import { inQuestionScope } from "@/lib/learning/question-scope";
import { CONTENT_STYLE } from "@/lib/ai/content-style";
import { KEY_CONSISTENCY_PREFIX, hasFalseArithmetic, trueFalseKeyInconsistent } from "@/lib/learning/answer-key-consistency";
import { SOURCE_CORRECTION_ISSUE, sourceCorrectionPromptBlock, trueFalseKeyRepeatsSourceError, type SourceCorrectionWarning } from "@/lib/learning/source-correction";
import { sourceText, type TeacherLessonMode } from "@/lib/learning/teacher-lesson";
import { singlePassItems } from "@/lib/learning/teacher-item-loop";
import { examPointsBlock } from "@/lib/learning/exam-points";
import { examinerVibeStyleLine, parseExaminerVibe, type ExaminerVibe } from "@/lib/learning/examiner-vibe";
import { SOURCE_NUMBER_PRIORITY } from "@/lib/learning/teaching-rubric";
import {
  sameStatementFrame,
  sameTrueFalseFact,
  tautologicalExplanation,
  TF_MAX_SAME_FRAME,
  trueFalseExplanation,
  wordOrderSwap,
} from "@/lib/learning/true-false-quality";
import { avoidListBlock } from "@/lib/learning/item-dedup";
import { ANTI_CLONE_ISSUE, dropTemplateClones, previousQuestionsBlock } from "@/lib/learning/anti-clone";
import { delimitDocument } from "@/lib/learning/station-context";

/**
 * Öğretmen motoru: doğru/yanlış önermeleri ve sözlü deneme soruları
 * (2 Ekim 2026, ürün sahibinin kararı: tüm içerik yeni motora). Taslak →
 * her öğeyi belgeyle eşleyen model denetimi → sorunlu öğenin düzeltilmesi.
 * Kod öğe metnine dokunmaz. Eski sözlü yol (publishOralQuestions) metni
 * onarıyor ve beklenen nokta yoksa kaynaktan cümle yapıştırıyordu.
 */

export type PracticeSource = {
  /** A4 eki (bayrak `prep_station_context`): kaynak metin `<belge>…</belge>` sınırlayıcısıyla girer. Kapalıyken aynen. */
  delimitSource?: boolean;
  topicLabel: string;
  prepTitle: string;
  mode?: TeacherLessonMode;
  /** Temiz çekirdek sayfalar ya da hazır kaynak bloğu (sözlüde birden çok konu). */
  pages: { page: number; text: string }[];
  sourceBlock?: string;
  learnerLine?: string;
  /** Müfredat ağırlığı / kapsam satırı. */
  brief?: string;
  /** Öğretmen analizinin "Sınavda sorulur" maddeleri ve kimin okuduğu (18 Ekim 2026). */
  examPoints?: string[];
  examPointsUse?: "true_false" | "oral";
  /** Sözlü: soru tonu. Yoksa destekleyici. */
  examinerVibe?: ExaminerVibe;
  /** Öğrenci bekliyor: kısa düzeltme bütçesi, gruplar aynı anda (`repairBudget`). */
  urgent?: boolean;
  /**
   * Aynı konuda önceki etkinliklerin sorduğu bilgiler (30 Ekim 2026, Paket I #8, `loadPreviousItems`): test kökü,
   * kart, önerme, sözlü sorusu. Yazar bunları tekrarlamaz, konunun başka alt başlığına gider.
   */
  avoid?: string[];
  /**
   * "Yeni Sorularla Üret" (3 Aralık 2026, kural D): konunun eski setleri. Yazar `ANTI_CLONE_RULE`'u aynen okur; kalıp
   * kopyası öğe yapı sorunu sayılır, motor yerine yenisini ister. Yoksa istem değişmez.
   */
  previousQuestions?: string[];
  /** Kaynak düzeltme uyarısı (Faz 1-A §2.1): "Doğru" önerme kaynağın yanlışını taşıyamaz; yazar doğrusunu okur. */
  sourceCorrection?: SourceCorrectionWarning | null;
};

export type AskJson = (system: string, user: string) => Promise<unknown | null>;

const RULE_DOCUMENT =
  "KAYNAK KURALI (kesin): Her öğe yalnızca KAYNAK'taki bilgiye dayanır; kaynakta yoksa yazma, genel kültürden ekleme. " +
  "Kaynaktaki bozuk ya da yanlış yazılmış kelimeleri doğru Türkçeyle yaz; açıkça bozuk bir kaynak cümlesinin kaynağın " +
  "kendi örnekleriyle tutarlı anlamını kullan ve bundan söz etme.\n" +
  `${SOURCE_NUMBER_PRIORITY}\n\n`;

/** Denetçi yazarın sayı kuralını aynen okur; çelişirse düzeltme turu hiçbir şey değiştirmez. */
const VERIFY_NUMBER_PRIORITY = ` Sayı önceliği (yazarın kuralı, aynen): ${SOURCE_NUMBER_PRIORITY}`;

const RULE_TOPIC =
  "BİLGİ KURALI (belgesiz, kesin): Öğrencinin belgesi yok. Sınav müfredatındaki yerleşik, tartışmasız bilgiden yaz; " +
  "emin olmadığın sayı, tarih, madde ya da kuralı yazma; güncel olarak değişebilecek bilgiyi yazma.\n\n";

function rule(mode: TeacherLessonMode): string {
  return mode === "topic" ? RULE_TOPIC : RULE_DOCUMENT;
}

function sourceLines(input: PracticeSource): string {
  if (input.mode === "topic") return "KAYNAK: (yok — belgesiz; konunun yerleşik bilgisiyle yaz)";
  return `KAYNAK:\n${delimitDocument(input.sourceBlock?.trim() || sourceText(input.pages), input.delimitSource)}`;
}

function userPrompt(input: PracticeSource, label: string, ask: number): string {
  return [
    input.prepTitle ? `SINAV: ${input.prepTitle}` : "",
    input.topicLabel ? `KONU: ${input.topicLabel}` : "",
    `${label}: ${ask}`,
    input.brief ? `KAPSAM: ${input.brief}` : "",
    input.mode === "topic" ? "" : sourceCorrectionPromptBlock(input.sourceCorrection),
    input.learnerLine ? `ÖĞRENCİ: ${input.learnerLine}` : "",
    input.examPointsUse === "oral" || input.examinerVibe
      ? examinerVibeStyleLine(parseExaminerVibe(input.examinerVibe))
      : "",
    examPointsBlock(input.examPoints, input.examPointsUse ?? "true_false"),
    avoidListBlock(
      "BU KONUDA DAHA ÖNCE SORULANLAR (testte, kartta, doğru/yanlışta ya da sözlüde; aynı bilgiyi başka kalıpla da sorma, konunun henüz sorulmamış noktalarına git):",
      input.avoid ?? [],
    ),
    previousQuestionsBlock(input.previousQuestions, "writer"),
    sourceLines(input),
  ]
    .filter(Boolean)
    .join("\n\n");
}

const VERIFY_JSON =
  'JSON döndür: {"issues":[{"item":0,"severity":"high","problem":"…","fix":"…"}]} — item, 0\'dan başlayan sıradır. ' +
  "Sorun yoksa issues boş dizi.";

/* ───────────────────────── Doğru / yanlış ───────────────────────── */

export type TrueFalseItem = {
  text: string;
  correct: boolean;
  explanation: string;
  correctedStatement?: string;
  misconceptionTag?: string;
};

/**
 * Doğru/yanlışta çift yok (28 Ekim 2026; 30 Ekim 2026 canlı turda "Terim A … düşmesidir" (D) ile "Terim A,
 * Kavram oranının düşmesidir" (Y) aynı sette kaldı: aynı terimin iki tanımı). Yazar ve denetçi bu metni aynen
 * okur; kod (`sameTrueFalseFact`) aynı ölçüyle reddeder.
 */
export const TRUE_FALSE_PAIR_RULE =
  "ÇİFT YOK: aynı bilgiyi iki kez sorma. Bir önermeyi olumsuzlayıp ikinci önerme yapma ('X, Y'dir' ile " +
  "'X, Y değildir'); bir yanlış önermenin doğru hâlini ayrı bir doğru önerme olarak yazma. Bir terimin tanımı sette " +
  "tek önermedir: 'X, …-mesidir' doğru ve 'X, …-mesidir' yanlış iki önerme olmaz (yanlış tanımı bilen doğrusunu da " +
  "bilir). Her önerme başka bir alt bilgiyi ya da başka bir yanılgıyı yoklar.";

/**
 * Önerme kalitesi (29 Kasım 2026, canlı denetim: tablonun üç satırı üç kopya önerme oldu, önermeler belgenin başına
 * yığıldı, iki sözcüğün yeri değiştirilip "Yanlış" denildi, açıklama önermeyi tekrar ediyordu). Yazar ve denetçi bu
 * metni aynen okur; kod kalıp tekrarını, ucuz ters çevirmeyi ve döngüsel açıklamayı ayrıca reddeder.
 */
export const TRUE_FALSE_QUALITY_RULE =
  `KALIP TEKRARI YOK: aynı cümle kalıbını sette en çok ${TF_MAX_SAME_FRAME} önermede kullan; bir tablonun satırlarını aynı ` +
  "kalıpla ayrı ayrı önermeye çevirme (üç satır → üç kopya önerme olmaz; tablodan en çok bir önerme, tercihen iki " +
  "satırı karşılaştıran). DAĞILIM: önermeler kaynağın başından, ortasından ve sonundan dengeli gelir; ilk bölüme " +
  "yığılma. UCUZ TERS ÇEVİRME YOK: aynı sözcüklerin yalnız sırasını değiştirip (A, B'yi oluşturur → B, A'yı oluşturur) " +
  "yanlış önerme kurma; yanlış önerme kavramsal bir yanılgı taşır (bir kavramın yerine kardeşini koymak, koşulu ya da " +
  "istisnayı düşürmek, sonucu tersine çevirmek). AÇIKLAMA NEDEN SÖYLER: açıklama önermeyi ya da doğru hâlini yeniden " +
  "söylemez; 1 cümlede 'neden?' sorusunu cevaplayan mekanizmayı verir (kuralın gerekçesi, sürecin işleyişi, sonucu " +
  "belirleyen koşul). 'Çünkü öyledir', 'tanımı budur', 'kaynakta böyle yazar' gibi döngüsel açıklama yok.";

function tfSystem(mode: TeacherLessonMode): string {
  return (
    "Sen Cortex Plus'ın usta öğretmenisin. Öğrencinin sınavı için doğru/yanlış önermeleri yazıyorsun. " +
    (mode === "topic" ? "Belgesi yok.\n\n" : "Önermeler onun kendi ders belgesinden.\n\n") +
    rule(mode) +
    "ÖNERME TASARIMI:\n" +
    "- Her önerme tek, açık, doğruluğu kesin değerlendirilebilen bir cümle; soru değil, soru işareti yok.\n" +
    "- Yanlış önermeler öğrencinin GERÇEKTEN yaptığı hatayı taşır: iki kardeş kavramı yer değiştirmek, koşulu ya da " +
    "istisnayı düşürmek, sonucu tersine çevirmek. Bariz saçma önerme yok.\n" +
    "- Doğru ve yanlış önermeler yaklaşık yarı yarıya; her önerme farklı bir kavramı yoklar.\n" +
    `- ${TRUE_FALSE_PAIR_RULE}\n` +
    `- ${TRUE_FALSE_QUALITY_RULE}\n` +
    "- 'Her zaman / asla / genelde' gibi belirsiz genelleme ve bağlamı eksik sayı yok.\n" +
    "- explanation: neden doğru ya da yanlış olduğunu 1 cümlelik mekanizmayla söyler; yanlışsa '✏️ Doğrusu: <doğru hâli>' " +
    "ile başlar (bir kez) ve iddiayı çürüten nedeni verir. Yanlış önermede " +
    "correctedStatement önermenin doğru hâlidir. misconceptionTag: yokladığı yanılgının kısa adı.\n\n" +
    "YAZMA: 'Kaynak:', sayfa numarası, 'metne göre', 'belgede'.\n\n" +
    `${CONTENT_STYLE}\n\n` +
    'Yalnızca bu şemada JSON döndür: {"items":[{"text":"…","correct":true,"explanation":"…","correctedStatement":"yalnız yanlışta","misconceptionTag":"…"}]}'
  );
}

export function trueFalseSystem(mode: TeacherLessonMode = "document"): string {
  return tfSystem(mode);
}

export function trueFalseVerifySystem(mode: TeacherLessonMode = "document"): string {
  return (
    "Sen titiz bir sınav sorusu denetçisisin. Doğru/yanlış önermelerini " +
    (mode === "topic" ? "doğruluk açısından denetliyorsun (belge yok). " : "KAYNAK ile karşılaştırıyorsun. ") +
    "HER ÖNERMEYİ ÖNCE KENDİN DEĞERLENDİR (anahtara bakmadan), sonra anahtarla karşılaştır. Şunları bul:\n" +
    "A) Anahtar yanlış (doğru dediği önerme yanlış ya da tersi).\n" +
    "B) Önerme belirsiz: bağlama göre hem doğru hem yanlış okunabiliyor.\n" +
    (mode === "topic"
      ? "C) Yanlış ya da tartışmalı bilgi.\n"
      : `C) Kaynakta dayanağı olmayan ya da kaynakla çelişen bilgi.${VERIFY_NUMBER_PRIORITY}\n`) +
    "D) explanation ya da correctedStatement yanlış; yanlış önermede correctedStatement yok.\n" +
    "E) Bozuk, anlamsız ya da yarım Türkçe cümle.\n" +
    `F) Setteki başka bir önermeyle aynı alt bilgi. Yazarın kuralı (aynen): ${TRUE_FALSE_PAIR_RULE} Sonraki önermeyi yaz.\n` +
    `G) Kalıp tekrarı, ucuz ters çevirme ya da döngüsel açıklama. Yazarın kuralı (aynen): ${TRUE_FALSE_QUALITY_RULE}\n` +
    "A-G 'high'. 'low': kolay önerme.\n" +
    VERIFY_JSON
  );
}

export function parseTrueFalse(raw: unknown): TrueFalseItem[] | null {
  const list = (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(list)) return null;
  const items = list.flatMap((entry): TrueFalseItem[] => {
    const row = (entry ?? {}) as Record<string, unknown>;
    const text = typeof row.text === "string" ? row.text.trim() : "";
    const explanation = typeof row.explanation === "string" ? row.explanation.trim() : "";
    if (text.length < 8 || typeof row.correct !== "boolean" || !explanation) return [];
    const corrected = typeof row.correctedStatement === "string" ? row.correctedStatement.trim() : "";
    const tag = typeof row.misconceptionTag === "string" ? row.misconceptionTag.trim().slice(0, 80) : "";
    return [
      {
        text,
        correct: row.correct,
        explanation,
        ...(corrected ? { correctedStatement: corrected } : {}),
        ...(tag ? { misconceptionTag: tag } : {}),
      },
    ];
  });
  return items.length ? items : null;
}

/** Yapı denetimi (saf): soru biçimi, eksik düzeltme, eksik gerekçe, kaynak notu. */
export function trueFalseStructureIssues(item: TrueFalseItem): string[] {
  const issues: string[] = [];
  if (/[?？]/u.test(item.text)) issues.push("Soru değil, önerme yaz (soru işareti var).");
  if (item.explanation.length < 12) issues.push("explanation çok kısa.");
  if (!item.correct && (!item.correctedStatement || item.correctedStatement === item.text)) {
    issues.push("Yanlış önermenin doğru hâlini correctedStatement'a yaz.");
  }
  if (!item.misconceptionTag) issues.push("misconceptionTag yok.");
  // Cevap anahtarı tutarlılığı (19 Kasım 2026, Faz 1-A §3): önermedeki işlem kodla hesaplanır; yanlış işlem taşıyan
  // önerme "Doğru" olamaz. Açıklama ya da doğru hâldeki işlem yanlışsa da önerme düşer.
  if (trueFalseKeyInconsistent(item)) issues.push(`${KEY_CONSISTENCY_PREFIX}: önermedeki işlem yanlış, correct true olamaz.`);
  if (hasFalseArithmetic(`${item.explanation}\n${item.correctedStatement ?? ""}`)) {
    issues.push(`${KEY_CONSISTENCY_PREFIX}: açıklamadaki ya da doğru hâldeki işlem yanlış; hesabı düzelt.`);
  }
  if (/kaynak\s*:|\bs\.\s?\d+|\bsayfa\s+\d+|\bpdf\b|metne göre|belgede/i.test(item.text)) {
    issues.push("Önermede kaynak/sayfa notu ya da 'metne göre' var; çıkar.");
  }
  if (wordOrderSwap(item)) {
    issues.push("Yanlış önerme doğru hâliyle aynı sözcükleri taşıyor, yalnız sıra değişmiş; kavramsal bir yanılgı kur.");
  }
  if (tautologicalExplanation(item)) {
    issues.push("explanation önermeyi ya da doğru hâlini tekrar ediyor; 1 cümlede 'neden?' mekanizmasını yaz.");
  }
  return issues;
}

/** Setteki iki önerme zaten bu kalıptaysa yenisi kabul edilmez (29 Kasım 2026). */
export const TF_FRAME_ISSUE = `Aynı cümle kalıbı setteki ${TF_MAX_SAME_FRAME} önermede zaten var; başka bir alt bilgiyi başka kalıpla yokla.`;

export function trueFalseFrameFull(item: { text: string }, kept: readonly { text: string }[]): boolean {
  return kept.filter((other) => sameStatementFrame(item.text, other.text)).length >= TF_MAX_SAME_FRAME;
}

/** Setteki bir önermeyle aynı alt bilgiyi ya da yanılgıyı yoklayan önerme kabul edilmez (28 Ekim 2026). */
export const TF_DUPLICATE_ISSUE =
  "Aynı alt bilgiyi ya da yanılgıyı setteki başka bir önerme yokluyor (çift ya da ters önerme).";

export async function teacherTrueFalseLoop(ask: AskJson, input: PracticeSource & { count: number }, started = Date.now()) {
  void started;
  const mode = input.mode ?? "document";
  const kept: TrueFalseItem[] = [];
  const loop = await singlePassItems<TrueFalseItem>({
    count: input.count,
    spare: 2,
    // Eksik kadar istenen ikinci taslak setteki önermeleri "daha önce sorulanlar" listesinde görür (30 Ekim 2026).
    draft: async (n) =>
      parseTrueFalse(
        await ask(
          tfSystem(mode),
          userPrompt(kept.length ? { ...input, avoid: [...(input.avoid ?? []), ...kept.map((item) => item.text)] } : input, "ÖNERME SAYISI", n),
        ),
      ),
    // Çift ya da ters önerme eksik sayılır; motor eksik kadar yenisini ister.
    issues: (item) => {
      const problems = trueFalseStructureIssues(item);
      if (problems.length) return problems;
      if (trueFalseKeyRepeatsSourceError(item, input.sourceCorrection)) return [`${SOURCE_CORRECTION_ISSUE}.`];
      // "Yeni Önermelerle Üret" (kural D): önceki setin kalıbı eksik sayılır, motor yerine yenisini ister.
      if (!dropTemplateClones([item], (row) => row.text, input.previousQuestions).length) return [ANTI_CLONE_ISSUE];
      if (kept.some((other) => sameTrueFalseFact(item, other))) return [TF_DUPLICATE_ISSUE];
      if (trueFalseFrameFull(item, kept)) return [TF_FRAME_ISSUE];
      kept.push(item);
      return [];
    },
  });
  const items = loop.items
    .slice(0, input.count)
    .map((item) => ({ ...item, explanation: trueFalseExplanation(item) }));
  const mixed = items.some((item) => item.correct) && items.some((item) => !item.correct);
  return { items, rejected: loop.rejected, rounds: loop.rounds, mixed };
}

/* ───────────────────────── Sözlü deneme ───────────────────────── */

export type OralItem = {
  prompt: string;
  hint?: string;
  learningObjective?: string;
  rubricCriteria: string[];
  expectedPoints: string[];
  modelAnswer: string;
};

function oralSystem(mode: TeacherLessonMode): string {
  return (
    "Sen Cortex Plus'ın usta öğretmenisin. Öğrencine sözlü sınav yapıyorsun: soruyu soracak, cevabını dinleyip " +
    "puanlayacaksın. " +
    (mode === "topic" ? "Belgesi yok.\n\n" : "Sorular onun kendi ders belgesinden.\n\n") +
    rule(mode) +
    "SORU TASARIMI:\n" +
    "- Her soru tek, açık, kendi cümleleriyle cevaplanacak bir soru: açıkla, karşılaştır, bir durumu değerlendir, " +
    "kaynakta hesap varsa çöz. Tek kelimelik ezber sorusu ve sayma sorusu yok.\n" +
    "- Yalnız sorunun açıkça istediği ölçütlere puan ver. Örnek cevaptaki ek bilgileri ölçüt yapma.\n" +
    "- expectedPoints: iyi bir cevabın içermesi gereken 2-5 kesin nokta (olgu ya da işlem sonucu); soruyu tekrar etmez; " +
    "puan etiketi ('2 puan', 'Tam') yazma.\n" +
    "- rubricCriteria: 2-4 ölçüt (ör. 'kavramı doğru tanımlar', 'iki kavramı ayıran ölçütü söyler').\n" +
    "- modelAnswer: 2-5 cümlelik örnek cevap; expectedPoints'in hepsini içerir; hesapta adımlar ve birimli sonuç.\n" +
    "- hint: kısa bir ipucu ya da boş; cevabı vermez. learningObjective: soru neyi ölçüyor.\n" +
    "- Sorunun varsaydığı ilişki kaynakta kurulmuş olmalı.\n\n" +
    "YAZMA: 'Kaynak:', sayfa numarası, 'metne göre', 'belgede'.\n\n" +
    `${CONTENT_STYLE}\n\n` +
    'Yalnızca bu şemada JSON döndür: {"questions":[{"prompt":"…","hint":"…","learningObjective":"…","rubricCriteria":["…"],"expectedPoints":["…"],"modelAnswer":"…"}]}'
  );
}

export function oralTeacherSystem(mode: TeacherLessonMode = "document"): string {
  return oralSystem(mode);
}

export function oralVerifySystem(mode: TeacherLessonMode = "document"): string {
  return (
    "Sen titiz bir sözlü sınav denetçisisin. Soruları " +
    (mode === "topic" ? "doğruluk açısından denetliyorsun (belge yok). " : "KAYNAK ile karşılaştırıyorsun. ") +
    "Her soruyu önce kendin cevapla, sonra expectedPoints ve modelAnswer ile karşılaştır. Şunları bul:\n" +
    (mode === "topic"
      ? "A) expectedPoints ya da modelAnswer'da yanlış ya da tartışmalı bilgi.\n"
      : `A) expectedPoints ya da modelAnswer'da kaynakta dayanağı olmayan ya da kaynakla çelişen bilgi.${VERIFY_NUMBER_PRIORITY}\n`) +
    "B) Soru belirsiz ya da tek bir iyi cevabı yok; soru kaynakta kurulmamış bir ilişkiyi varsayıyor.\n" +
    "C) modelAnswer soruyu cevaplamıyor, expectedPoints'i içermiyor ya da hesabı yanlış.\n" +
    "D) expectedPoints soruyu tekrar ediyor, sorunun istemediği ek ayrıntıyı zorunlu sayıyor ya da puan etiketi.\n" +
    "E) Bozuk, anlamsız ya da yarım Türkçe cümle.\n" +
    "A-E 'high'. 'low': kolay soru.\n" +
    VERIFY_JSON
  );
}

export function parseOral(raw: unknown): OralItem[] | null {
  const list = (raw as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(list)) return null;
  const strings = (value: unknown) =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean) : [];
  const items = list.flatMap((entry): OralItem[] => {
    const row = (entry ?? {}) as Record<string, unknown>;
    const prompt = typeof row.prompt === "string" ? row.prompt.trim() : "";
    const modelAnswer = typeof row.modelAnswer === "string" ? row.modelAnswer.trim() : "";
    const expectedPoints = strings(row.expectedPoints).filter((point) => inQuestionScope(prompt, point)).slice(0, 6);
    if (prompt.length < 8 || !modelAnswer || !expectedPoints.length) return [];
    const hint = typeof row.hint === "string" ? row.hint.trim() : "";
    const objective = typeof row.learningObjective === "string" ? row.learningObjective.trim().slice(0, 200) : "";
    return [
      {
        prompt,
        ...(hint ? { hint } : {}),
        ...(objective ? { learningObjective: objective } : {}),
        rubricCriteria: strings(row.rubricCriteria).slice(0, 5),
        expectedPoints,
        modelAnswer,
      },
    ];
  });
  return items.length ? items : null;
}

const SCORE_LABEL = /^(tam|kısmen|kismen|yok)(\s+\d{1,2})?$|^\d{1,2}\s*puan$|^\d{1,2}\s*\/\s*\d{1,2}$/i;

/** Yapı denetimi (saf): puan etiketi, eksik ölçüt, kaynak notu. */
export function oralStructureIssues(item: OralItem): string[] {
  const issues: string[] = [];
  if (item.expectedPoints.some((point) => SCORE_LABEL.test(point))) issues.push("expectedPoints'te puan etiketi var.");
  if (!item.rubricCriteria.length) issues.push("rubricCriteria yok.");
  if (item.modelAnswer.length < 20) issues.push("modelAnswer çok kısa.");
  // Sözlü sınavın örnek cevabı ve beklenen noktaları puanlamanın anahtarıdır: yanlış işlem taşıyamaz (Faz 1-A §3).
  if (hasFalseArithmetic([item.modelAnswer, ...item.expectedPoints].join("\n"))) {
    issues.push(`${KEY_CONSISTENCY_PREFIX}: modelAnswer ya da expectedPoints içindeki işlem yanlış; hesabı düzelt.`);
  }
  if (/kaynak\s*:|\bs\.\s?\d+|\bsayfa\s+\d+|\bpdf\b|metne göre|belgede/i.test(item.prompt)) {
    issues.push("Soruda kaynak/sayfa notu ya da 'metne göre' var; çıkar.");
  }
  return issues;
}

export async function teacherOralLoop(ask: AskJson, input: PracticeSource & { count: number }, started = Date.now()) {
  void started;
  const mode = input.mode ?? "document";
  const loop = await singlePassItems<OralItem>({
    count: input.count,
    spare: 1,
    draft: async (n) => parseOral(await ask(oralSystem(mode), userPrompt(input, "SORU SAYISI", n))),
    // "Yeni Sorularla Üret" (kural D): önceki sözlünün kalıp kopyası soru yerine yenisi istenir.
    issues: (item) => {
      const problems = oralStructureIssues(item);
      if (problems.length) return problems;
      return dropTemplateClones([item], (row) => row.prompt, input.previousQuestions).length ? [] : [ANTI_CLONE_ISSUE];
    },
  });
  return { items: loop.items.slice(0, input.count), rejected: loop.rejected, rounds: loop.rounds };
}
