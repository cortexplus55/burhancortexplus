/**
 * Stage 5 — shared teaching-standard contract for pdf_learning_v2.
 * Schemas, prompt constraints, and deterministic pedagogy validators.
 * Legacy paths stay untouched when the flag is OFF.
 */

import { sourceCorrectionWarningSchema } from "@/lib/learning/source-correction";
import { parseSubtopicList } from "@/lib/learning/subtopic-list";
import { z } from "zod";
import { lessonCheckHasAnswerKey } from "@/lib/learning/answer-key";
import { diagramIssues, lessonDiagramSchema } from "@/lib/learning/lesson-diagram";
import { lessonV3SectionsView } from "@/lib/learning/lesson-v3-view";
import type { PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import { cardAnswerCredit } from "@/lib/learning/flashcard-round";
import { foldTr } from "@/lib/documents/page-analysis";
import { repairTruncatedJson } from "@/lib/ai/json-repair";
import { exponentKeyWrong } from "@/lib/learning/exponent-key";
import { mathKeyWrong, mathOptionsAmbiguous } from "@/lib/learning/math-key";
import { preserveSubscriptLetters } from "@/lib/learning/lesson-board";
import { mathIdentifierIssues, normalizeMathIdentifiers } from "@/lib/learning/math-identifiers";
import { sameOptionSet, selectedOptions, type QuizQuestion } from "@/lib/learning/exam-quiz";
import { isBareAnswerText } from "@/lib/learning/answer-tally";
import { contentSpansTopics } from "@/lib/learning/topic-identity";
import type { PodcastChapter } from "@/lib/learning/podcast-script";
import { unsupportedAbsoluteClaims } from "@/lib/learning/absolute-claims";
import {
  contentStems,
  isContextlessFragment,
  isCopiedFromPrior,
  isEchoOfPriorText,
  stemsOverlap,
  turkishSurfaceIssues,
} from "@/lib/learning/learner-fluency";
import { optionWhyUniqueIssues } from "@/lib/learning/lesson-play";
import { isPromptEcho } from "@/lib/learning/oral-review";
import { auditQuantitative, isQuantitativeContext } from "@/lib/learning/quantitative-audit";
import {
  acceptReviewVariant,
  reviewQuestionFor,
  type MaterialLanguage,
} from "@/lib/learning/teacher-brain";
import { gradeOralExam, oralMisconceptionDrafts } from "@/lib/learning/oral-exam";

export type TeachingActivity =
  | "intro_qa"
  | "lesson"
  | "quiz"
  | "true_false"
  | "podcast"
  | "flashcards"
  | "oral"
  | "written";

export type SessionTeachingMeta = {
  topicId?: string;
  topicTitle?: string;
  objective?: string;
  sourcePages?: number[];
  durationMinutes?: number;
  role?: "learn" | "practice" | "review" | "mock";
  calendarDate?: string;
  /** Kavram biriminin adı: ders bu birimi anlatır (2 Ekim 2026). */
  unitTitle?: string;
  /** Konunun kaçıncı testi (0, 1, 2); yoksa ilk test sayılır (25 Ekim 2026). */
  practiceVariant?: number;
  /** Öğrenciye yazılan süre. Yol, kapı ve ders çubuğu aynı sayıyı okur. */
  activityMinutes?: number;
  /**
   * Ana ünite dersinin alt başlıkları (Faz 10, 20 Kasım 2026). Yalnız ünite modelli hazırlığın ders düğümünde. Bölünmüş
   * ünitede bu derse düşen alt başlıklar; ders motoru `lessonSubtopics ?? exam_prep_topics.subtopics` okur, ikisi de
   * yoksa ders bugünkü gibi yazılır.
   */
  lessonSubtopics?: string[];
  /** Ana ünite oturumunun belge başına sayfaları (Faz 10): çekirdek belge + öbür belgelerin yardımcı sayfaları. */
  unitSources?: { documentId: string; pages: number[] }[];
};

/** Oturum alanındaki belge başına sayfa listesini güvenle okur (bozuk satır atlanır). */
export function parseUnitSources(raw: unknown): { documentId: string; pages: number[] }[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as { documentId?: unknown; pages?: unknown };
    if (typeof row.documentId !== "string" || !row.documentId || !Array.isArray(row.pages)) return [];
    const pages = [...new Set(row.pages.filter((page): page is number => Number.isInteger(page) && (page as number) > 0))].sort(
      (a, b) => a - b,
    );
    return pages.length ? [{ documentId: row.documentId, pages }] : [];
  });
}

export type MisconceptionDraft = {
  claim: string;
  corrected: string | null;
  wrongType: string;
  sourceKind: string;
  topicLabel: string | null;
  questionPreview: string | null;
};

/** Map exam-prep node kinds onto teaching activities. */
export function teachingActivityForKind(kind: PlanNodeKind): TeachingActivity {
  if (kind === "qa") return "intro_qa";
  if (kind === "lesson") return "lesson";
  if (kind === "podcast") return "podcast";
  if (kind === "true_false") return "true_false";
  if (kind === "oral") return "oral";
  if (kind === "flashcards" || kind === "spaced") return "flashcards";
  if (kind === "written_exam") return "written";
  return "quiz";
}

export function parseSessionMeta(raw: unknown): SessionTeachingMeta | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const sourcePages = Array.isArray(row.sourcePages)
    ? row.sourcePages.filter((n): n is number => typeof n === "number" && n > 0)
    : undefined;
  const role =
    row.role === "learn" ||
    row.role === "practice" ||
    row.role === "review" ||
    row.role === "mock"
      ? row.role
      : undefined;
  const lessonSubtopics = parseSubtopicList(row.lessonSubtopics);
  const unitSources = parseUnitSources(row.unitSources);
  return {
    topicId: typeof row.topicId === "string" ? row.topicId : undefined,
    topicTitle: typeof row.topicTitle === "string" ? row.topicTitle : undefined,
    objective: typeof row.objective === "string" ? row.objective : undefined,
    sourcePages,
    durationMinutes:
      typeof row.durationMinutes === "number" ? row.durationMinutes : undefined,
    role,
    calendarDate: typeof row.calendarDate === "string" ? row.calendarDate : undefined,
    unitTitle: typeof row.unitTitle === "string" && row.unitTitle.trim() ? row.unitTitle.trim() : undefined,
    practiceVariant:
      typeof row.practiceVariant === "number" && Number.isInteger(row.practiceVariant) && row.practiceVariant >= 0
        ? Math.min(2, row.practiceVariant)
        : undefined,
    activityMinutes:
      typeof row.activityMinutes === "number" && Number.isFinite(row.activityMinutes) && row.activityMinutes > 0
        ? Math.round(row.activityMinutes)
        : undefined,
    // Ana ünite alanları yalnız varsa (eski düğümün okunuşu değişmez).
    ...(lessonSubtopics.length ? { lessonSubtopics } : {}),
    ...(unitSources.length ? { unitSources } : {}),
  };
}

/** Bind topic / objective / pages into the generation prompt (Stage 2–4 meta). */
export function teachingSessionContext(
  meta: SessionTeachingMeta | null,
  topicLabel: string,
): string {
  const topic = meta?.topicTitle?.trim() || topicLabel;
  const objective = meta?.objective?.trim();
  const pages = meta?.sourcePages?.length
    ? `Kaynak sayfalar: ${meta.sourcePages.join(", ")}.`
    : "";
  const role = meta?.role ? `Oturum rolü: ${meta.role}.` : "";
  const duration =
    typeof meta?.durationMinutes === "number"
      ? `Hedef süre: ~${meta.durationMinutes} dk.`
      : "";
  return [
    `Öğretim konusu: ${topic}.`,
    objective ? `Öğrenme hedefi: ${objective}.` : "",
    pages,
    role,
    duration,
    "Yalnızca bu konu ve hedefe bağlı kal; başka konulara sapma.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Prompt constraints per §7 activity type. */
export function teachingStandardConstraints(activity: TeachingActivity): string {
  switch (activity) {
    case "intro_qa":
      return (
        "Soru-cevap öğretimi: tek kavram/problemle başla. Öğrenci düşünmeden cevabı verme. " +
        "Yanlışı sınıflandır (tanım / işlem / kavram yanılgısı). İpuçlarını kademeli ver. " +
        "Doğru sonra kısa kavram kontrolü. Döngüde sıkıştırma: yeterince deneme veya " +
        "öğrenci isterse çözümü göster. Her soruda learningObjective ve misconceptionTag yaz. " +
        "Açıklama en az bir yanlış şıkkın gerçekte ne olduğunu söylesin. Filler yok."
      );
    case "lesson":
      return (
        "Ders şunları kapsamalı: öğrenme hedefi, konuyu açan anlatım, kaynağa dayalı " +
        "çözümlü örnek, gerekirse adımlar, yaygın hata (commonMistake), bilgi kontrolü " +
        "(infoCheck), kapanış ve sonraki adım. " +
        // Bu maddeler bölüm BAŞLIĞI olarak kopyalanıyordu: üretilen bir derste
        // başlıklar "Kısa Açıklama / Kaynağa Dayalı Örnek / Yaygın Hata / Orta
        // Bilgi Kontrolü / Kısa Kapanış" çıktı. Öğrenci başlıktan ne
        // öğreneceğini değil, ders şablonunun iskeletini görüyor.
        "BÖLÜM BAŞLIKLARI KONUNUN KENDİSİNDEN GELSİN: o bölümde ne öğretiliyorsa onu " +
        "adlandır (ör. \"Su Tablası Yükselince Ne Değişir\", \"Ayrışma Türleri\"). " +
        "\"Kısa açıklama\", \"Kaynağa dayalı örnek\", \"Yaygın hata\", \"Bilgi kontrolü\", " +
        "\"Kapanış\", \"Giriş\", \"Bölüm 1\" gibi yapı adlarını başlık yapma. " +
        // Hedef ve genel bakış başlığı tekrar ediyordu: "Efektif Gerilme İlkesi
        // konusunu öğren." bir hedef değil, başlığın kopyası.
        "objective ve overview başlığı tekrarlamasın: hedef öğrencinin ne YAPABİLİR " +
        "olacağını söylesin, genel bakış konunun özünü bir cümlede versin. " +
        "\"Bu derste X konusunu öğreneceğiz\" gibi içi boş cümleler yasak. " +
        "Anlamlı bölümler; duvar metin yok. Her bölüm kısa tut. " +
        // Üretilen bir derste "(2/3)⁻³ = 3²/2³ = 27/8" çıktı: sonuç doğru, ara
        // adım yanlış (3² değil 3³). Öğrenci ara adımı ezberliyor; sonucun
        // tutması hatayı görünmez kılıyor.
        "Çözümde her ara adımı yaz ve her adımın kendi içinde doğru olduğunu denetle: " +
        "bir önceki satırdan bu satıra hangi kuralla geçildiği tutarlı olmalı. " +
        "Sonucun doğru çıkması ara adımı doğrulamaz — yanlış bir ara adımla doğru sonuca varma. " +
        // Sınava iki gün kala dersi yeniden okuyan öğrenci düz paragraftan
        // neye bakacağını çıkaramıyordu.
        "ANAHTAR TERİMLERİ İŞARETLE: sınavda çıkacak terim ve tanımları bölüm metninde " +
        "**iki yıldız** arasına al (**boşluk oranı**, **likit limit**). Cümlenin tamamını " +
        "değil, terimi işaretle. Her terim ders boyunca bir kez koyulaşır; her cümlenin " +
        "ilk sözcüğünü koyulaştırma. " +
        "Formülü ve çözülmüş örneğin her adımını kendi satırına yaz; tek paragrafta yığma. " +
        "Bağıntı satırına cümle ekleme ve satır sonuna noktalı virgül koyma. " +
        "Kontrol sorusu bölüm cümlesini tekrar etmesin: öğrenciden dönüşümü, yönü veya " +
        "başka bir kaynak sayısını uygulamasını iste. " +
        "Cümleyi 'Bu ifade doğru mudur?' diye uzatma. Doğru/yanlış yargısı kendi başına " +
        "anlaşılsın; 'Bu sayı', 'Böylece' gibi göndereni olmayan sözcükle başlama. " +
        "Yanlışın açıklaması nedeni, yanılgının adını ve bir ipucunu söylesin. " +
        "overview, konunun neden işe yaradığını söyleyen bir gerekçe olsun. " +
        "Kaynakta günlük bir benzetme varsa onu koru; kaynakta yoksa benzetme uydurma. " +
        "Tanım cümlesini note kutusuna yaz; başlık terimin kendi adı olsun, 'Tanım' yazma. " +
        "Kaynakta bağıntı veya madde listesi varsa onu ayrı bir note olarak yaz. " +
        "Sayısal örnekte verilen, bağıntı, yerine koyma ve sonuç ayrı satır olsun. " +
        "Sözel konuda kaynağın olayını, belgesini veya hükmünü somut bir vaka olarak yaz. " +
        "Çoktan seçmeli çeldiriciler aynı kaynaktaki başka terimler veya yanılgılar olsun. " +
        "optionWhy her şık için bir cümle taşısın: doğru şıkta gerekçe, diğerlerinde o şıkkın neden uymadığı. " +
        "Kaynak künyesini (dosya adı, sayfa numarası) bölüm gövdesine yazma; bu ayrı kaydedilir, " +
        "'Kaynak:' diye başlayan bir cümle ekleme. " +
        "Bölüm gövdesi 35-60 kelime, en fazla 70 kelime olsun; en fazla 2-3 temel fikir anlat. " +
        "Aynı bilgiyi gövdede iki kez ya da hem gövdede hem özet/note'ta birebir tekrar etme. " +
        "Gereksiz giriş ('Bu konu önemlidir') veya sonuç cümlesi ('Özetlemek gerekirse') yazma. " +
        "Özet, bölüm cümlelerini yeniden sıralamasın; tanımı, gerekçeyi ve uygulamayı birleştirsin. " +
        // Yanılgı dersin sonunda tek adımdı; öğrenci onu beş adım sonra
        // görüyordu. Okunduğu yerde kesilirse hiç yerleşmiyor.
        "TUZAĞI YERİNDE UYAR: bir bölümde karıştırılması kolay bir ayrım varsa o bölüme " +
        "note ekle — kısa başlık ve tek cümle (\"Havanın Ağırlığı: hacmi hesaba dahil, " +
        "ağırlığı değil\"). Her bölüme değil, gerçekten tuzak olan yere. " +
        "KESİN İDDİA YAZMA: kaynakta açıkça yoksa sadece, yalnızca, her zaman, asla, " +
        "hiçbir zaman, kesinlikle, mutlaka kullanma; iddiayı yumuşat ya da çıkar. " +
        "ÇÖZÜMLÜ ÖRNEK: Verilenler (her değer birimiyle), İstenen, numaralı adımlar ve " +
        "birimli Sonuç. Çözümdeki her sayı ya verilenlerde ya da önceki adımda olsun. " +
        "Hesaptan önce formülü ve başlangıç verilerini yaz. " +
        "ÖZET ders cümlelerinin kopyası olmasın: 3-5 madde, her biri tek başına anlaşılır; " +
        "ana kural ve en sık hata mutlaka bulunsun. " +
        "KONTROLLER: çoktan seçmeli, doğru/yanlış, kendi cümlelerinle açıkla, hatayı bul; " +
        "sayısal konuda bir de hesap. Doğru/yanlış sorusu ders cümlesinin aynısı olmasın. " +
        "explain türünde her expectedPoints maddesi için aynı sırada acceptedPhrasings içine en çok iki kısa " +
        "eşdeğer öğrenci ifadesinden oluşan bir liste yaz. Özneyi, koşulu, yönü, sayıyı ve birimi koru. Emin değilsen o listeyi boş bırak. " +
        "Her ölçüt tek başına doğrulanabilir bir yargı olsun. Bir ifadeyi günlük dille, diğerini farklı söz dizimiyle kur. " +
        "Yalnızca noktalama veya çekim eki değişen kopya yazma. Ölçütleri birbirine karıştırma. " +
        "Kaynak kaç kavram veriyorsa o kadar bölüm; en az bir kavram bölümü. " +
        "Sırf sayıyı doldurmak için yeni bölüm uydurma. " +
        "Kaynak en az üç kavram veriyorsa 3 ile 5 yanıtlı check yaz: her kavram bölümüne bir tane, beşi geçme. " +
        "Dar kaynakta en az bir check yeter. " +
        "Özet maddesi niteleyiciyi ve tam bağıntıyı düşürmesin. Yarım cümle yazma. " +
        "nextFocus yalnızca verilen sonraki konu başlıkları olsun; liste yoksa nextFocus yazma. " +
        "En az bir bölümde yanıtlı check olsun: " +
        "type trueFalse ekranda DOĞRU MU YANLIŞ, type mcq ekranda HIZLI SINAV. " +
        "explanation (AÇIKLAMA) yanlış seçeneğin neden çürük olduğunu yazsın; yalnızca doğruyu tekrarlama. " +
        "JSON anahtarları İngilizce kalır: objective, sections, example, commonMistake, infoCheck. " +
        "example, commonMistake veya objective yazamıyorsan alanı atla; uydurma. " +
        "commonMistake bu dersin kendi konusundan ve kaynak sayfalarından gelsin. " +
        "claim yanlış inanç, correction kaynağın doğrusu olsun. " +
        "Düzeltmeyi kaynak cümlesiyle yaz; yazamıyorsan commonMistake alanını atla. " +
        "Kaynakta olmayan formül, birim veya sayı yazma; emin değilsen materyalde geçtiği hâliyle söyle. " +
        "Hesaplanabilir bir bağıntı varsa formula alanına yaz (title, expression, note); gövdeye ikinci kez yazma. " +
        "Kaynakta sıralı bir işlem/hesaplama basamağı varsa (2-6 adım) procedure alanına numaralı adım olarak yaz; " +
        "her adımın detail'i kaynaktaki somut sayıyı taşısın, gövdede aynı adımları tekrar anlatma. " +
        "Kaynakta doğal bir karşılık ya da eşik tablosu varsa (kategori/değer çiftleri) table alanına yaz. " +
        "formula/procedure/table doldurulduğunda body yine de tek başına anlaşılır kısa bir açıklama olarak " +
        "kalır; bu üç alan body'nin özeti değil, body'nin anlatmadığı somut ayrıntıdır — aynı sayıyı veya " +
        "aynı cümleyi hem gövdede hem bu alanlarda tekrarlama. " +
        "checkFirst: bir bölümün check'i, gövdeyi okumadan önce sorulunca kavramı daha iyi oturtuyorsa " +
        "checkFirst: true yaz — ekranda önce soru, sonra anlatım gösterilir. Yalnızca gerçekten " +
        "öğrencinin önceden tahmin edebileceği bir soru için kullan, her bölüme değil. " +
        "Bir kavram tek paragrafa sığmayacak kadar derinse (somut mekanizma, çok basamaklı hesap) " +
        "AYNI heading'i art arda iki bölümde kullanabilirsin: birincisi kavramı tanıtır, ikincisi " +
        "mekanizmayı derinleştirir (procedure/formula/table ile). Bunu yalnızca kaynak gerçekten " +
        "o derinliği veriyorsa yap; bölüm sayısını doldurmak için tekrar heading uydurma."
      );
    case "quiz":
      return (
        "Her soruda net learningObjective. Yeterli bilgi ver. correct seçenekleri options içinde birebir. " +
        "Çeldiriciler gerçek yanılgılardan gelsin. misconceptionTag her soruda dolu olsun. Açıklama doğru kümesiyle uyumlu. " +
        // Üretilen beş sorunun beşinde de açıklama yalnızca doğruyu
        // tekrarlıyordu. Yanlışı çürütmek zorunda olan bir açıklama
        // ayrıca soruyu denetler: aynı beşlide "90° ve 270°'de tanımsız"
        // sorusunun Sec şıkkı da doğruydu ve kimse fark etmemişti.
        "AÇIKLAMA YANLIŞI DA ÇÜRÜTSÜN: en az bir çeldiricinin gerçekte ne olduğunu yaz " +
        "(\"Sin 90°'de 1'dir, tanımsız değildir\"). Bir çeldiriciyi çürütemiyorsan o şık " +
        "aslında doğrudur — soruyu düzelt. " +
        "Her yanlış şık için optionReasons[şık] alanında o şıkka özgü hata nedeni yaz; aynı cümleyi kopyalama. " +
        "Açıklamadaki aritmetik doğru şıkla tutarlı olsun. " +
        "Eşdeğer tekrar şık yok. Seviyeye uygun. multi=true yalnızca birden fazla bağımsız doğru varken; " +
        "'hepsi/hiçbiri' şıkkı yok. " +
        "Kaynakta olmayan kesin iddiayı (sadece, her zaman, asla) doğru cevap yapma. " +
        "Açıklama tam ve düzgün bir Türkçe cümle olsun; cümle parçasından şablon kurma."
      );
    case "true_false":
      return (
        "Her madde tek iddia. Belirsiz genellemelerden kaçın. Yanlışsa correctedStatement zorunlu. " +
        "explanation nedeni anlatsın ve yanlış iddiayı çürütsün. misconceptionTag her maddede dolu olsun (Stage 6). " +
        "Doğru işaretlenen maddede kaynakta olmayan sadece/her zaman/asla iddiası kurma. " +
        "Yanlış madde yaygın bir yanılgıyı ölçsün; ders cümlesinin kopyası olmasın. " +
        "Açıklama yargının neden doğru ya da yanlış olduğunu tam bir cümleyle söylesin."
      );
    case "podcast":
      return (
        "Tek öğretmen anlatır; iki kişi diyalog kurmaz. Bütün anlatımda: ne olduğu, neden önemli, " +
        "kaynaktaki somut örnek, öğrencinin gerçekten yaptığı bir iki hata; her bölümde aynı sırayla dizilmez, " +
        "tekrar yalnız son bölümde. " +
        "Benzetme açıklamanın yerine geçmez. Sınavda çıkan noktayı vurgula. " +
        "Formüller konuşulabilir Unicode. Kaynak dışı sayı ve iddia yok. " +
        "Her satır tek anlatıcıda (ada) ve TTS öncesi doğrulanabilir kısa cümle."
      );
    case "flashcards":
      return (
        "Kart başına tek olgu/beceri. Ön yüz cevabı sızdırmasın. 'Biliyorum' sınav ustalığı değildir. " +
        "Zor kartlar (difficulty=hard) önce gelsin. Tekrarlı işaretleme sahte ustalık üretmesin."
      );
    case "oral":
      return (
        "Her soruda rubrik (rubricCriteria) ve beklenen noktalar (expectedPoints). " +
        "Eşdeğer doğru kabul edilir. Gerekçesiz uzun metin doğru sayılmaz. " +
        "Sınav kipinde yardım sınırlı; skor gerekçesi ve eksik hedefler kayda hazır olsun."
      );
    case "written":
      return (
        "Yazılı deneme: yardım/ipucu yok. Her soruda learningObjective + rubrik. " +
        "Eşdeğer doğrular kabul; kısmi puan gerekçeye bağlı. Uzun ilgisiz metin = yanlış. " +
        "Skor gerekçesi ve kaçırılan hedefler için explanation net olsun."
      );
    default:
      return "";
  }
}

/**
 * Bölüm sonu kontrolü.
 *
 * Ders tek akış hâlinde okunurken öğrenci anlayıp anlamadığını ancak en sonda
 * öğreniyordu. Her bölümün kendi kontrolü olunca yanlış anlama okunduğu yerde
 * yakalanıyor. `answerIndex` seçenek dizisine bakar; `explanation` cevabı
 * bölümün metnine bağlar.
 */
const reviewVariantSchema = z.object({
  /** 400 (önce 180): durum anlatan kök uzun; sınır aşılınca `.catch` bütün tekrarı sessizce düşürüyordu. */
  prompt: z.string().min(8).max(400),
  /**
   * Yanlıştan sonra sorulan ikinci soru 20 Ekim 2026'dan beri tam öğe: kendi şıkları, anahtarı ve açıklaması
   * (`reviewItemProblems`, teacher-brain.ts). Kabul kuralı çalışma anında bakar; bozuk tek alan öğeyi düşürmez,
   * yalnız o alan atılır. Eski taslaklar yalnız kök ya da ana sorunun şıklarını taşıyordu.
   */
  options: z.array(z.string().min(1).max(200)).min(2).max(4).optional().catch(undefined),
  answerIndex: z.number().int().min(0).max(3).optional().catch(undefined),
  explanation: z
    .preprocess((value) => (typeof value === "string" ? value.slice(0, 600) : value), z.string().min(8).max(600))
    .optional()
    .catch(undefined),
  /** Doğru/yanlış tekrarında ifade yanlışsa doğrusu. */
  corrected: z.string().max(300).optional().catch(undefined),
});

// Parallel to expectedPoints. Invalid optional variants must never invalidate a good question.
const phrasingSchema = z.array(z.array(z.string().trim().min(2).max(200)).max(2)).min(1).max(4);

export const sectionCheckSchema = z.object({
  /** Ana sorunun yanıtından önce açılmaz. Kaynak veya örnek eksikse ders onsuz oynar. */
  repairExample: z.object({
    concept: z.string().trim().min(1).max(120),
    file: z.string().trim().min(1).max(200),
    page: z.number().int().min(1).max(9999),
    prompt: z.string().trim().min(8).max(300),
    solution: z.string().trim().min(12).max(450),
  }).optional().catch(undefined),
  type: z.enum(["mcq", "trueFalse", "numerical", "explain", "findError"]),
  prompt: z.string().min(8).max(400),
  // mcq tarihsel olarak 6 şıkka kadar üretiliyordu; yeni tipler (numerical,
  // explain, findError) 4'te kalıyor ama şema hepsini paylaşıyor, o yüzden
  // üst sınır eskisi gibi geniş kalıyor.
  options: z.array(z.string().min(1).max(200)).min(2).max(6).optional(),
  answerIndex: z.number().int().min(0).max(5).optional(),
  explanation: z.preprocess(
    (value) => (typeof value === "string" ? value.slice(0, 600) : ""),
    z.string().min(8).max(600),
  ),
  /** Sayısal kontrolün beklenen sonucu, birimiyle. */
  answer: z.string().min(1).max(80).optional(),
  /** "Kendi cümlelerinle" kontrolünde gösterilen beklenen noktalar. */
  expectedPoints: z.array(z.string().min(2).max(200)).min(1).max(4).optional(),
  acceptedPhrasings: phrasingSchema.optional().catch(undefined),
  /** Hatayı bul: bozuk ifade. */
  faultyText: z.string().min(8).max(400).optional(),
  /** Doğru cevapta kısa gerekçe. Yoksa explanation gösterilir. */
  whyRight: z.string().max(300).optional().catch(undefined),
  /** Yanlış cevapta neden. Yoksa explanation gösterilir. */
  whyWrong: z.string().max(300).optional().catch(undefined),
  /** Yanlışın adı. Öğrenciye "yanılgı" olarak yazılır. */
  misconception: z.string().max(140).optional().catch(undefined),
  /** Yanlıştan sonra tek ipucu. Çözümü vermez. */
  hint: z.string().max(200).optional().catch(undefined),
  /**
   * Her şık için bir cümle. Doğru şık gerekçeyi, çeldirici ise o yanılgının
   * neden uymaz olduğunu söyler. Uzunluk seçeneklerle aynı olmalıdır.
   */
  // Koçluk satırı 1-2 cümle (29 Kasım 2026, yanlış şıkta koçluk): test sorusunun sınırıyla aynı (400).
  optionWhy: z.array(z.string().max(400)).max(6).optional().catch(undefined),
  /**
   * Doğru/yanlış kontrolünde ifade yanlışsa doğru hâli, tek cümle. Cevaptan
   * sonra "Doğrusu" satırında gösterilir (9 Ekim 2026, Faz 5 kararı).
   */
  corrected: z.string().max(300).optional().catch(undefined),
  /**
   * Aynı üretim çağrısında yazılan tekrar. Bozuk varyant dersi düşürmez;
   * ekran o zaman şık kaydırma + önek kullanır.
   */
  review: reviewVariantSchema.optional().catch(undefined),
}).superRefine((check, ctx) => {
  // Faz 2 (madde 7.2): anahtarı geçerli olmayan kontrol kaydedilmez. Ders bozulmaz: bölümde kontrol düşer
  // (`.catch(undefined)`), ekranda yalnız o blok atılır (`blocksSchema`).
  if (!lessonCheckHasAnswerKey(check)) {
    ctx.addIssue({ code: "custom", message: "Kontrolün cevap anahtarı geçersiz (answerIndex şıkların içinde olmalı)." });
  }
});

export type SectionCheck = z.infer<typeof sectionCheckSchema>;

/**
 * Bölümün içindeki uyarı kutusu.
 *
 * Referans ürün tuzağı kavramın hemen yanında veriyor: üç fazlı model anlatılırken
 * "Havanın Ağırlığı — hacmi hesaba dahil, ağırlığı değil" diye küçük bir
 * kutu çıkıyor. Bizde yanılgı dersin en sonunda tek bir adımdı; öğrenci
 * onu, üzerinden beş adım geçtikten sonra görüyordu. Yanılgı okunduğu
 * yerde kesilirse hiç yerleşmiyor.
 */
export const sectionNoteSchema = z.object({
  title: z.string().min(3).max(80),
  body: z.string().min(10).max(400),
  /**
   * warn = kırmızı uyarı, info = altın bilgi, unit = turuncu birim,
   * general = belgede olmayan, denetlenmiş genel bilgi (16 Ekim 2026; yalnız belgeli ders),
   * exam = "Sınav ipucu", remember = "Akılda tut", mnemonic = "Ezber kodu" (18 Ekim 2026).
   */
  tone: z.enum(["warn", "info", "unit", "general", "exam", "remember", "mnemonic"]).optional().catch(undefined),
});

export const looseText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined),
    z.string().max(max).optional().catch(undefined),
  );

/*
  Ders parçalarının şemaları. LessonV2'de bölümün sabit alanları, LessonV3'te
  (lesson-v3.ts) ekranın blokları olarak kullanılıyor; ikisi aynı kuralı paylaşsın
  diye burada tek yerde duruyorlar.
*/

/** Kardeş kavramlar (Kapalı sistem / Açık sistem) yatay kart olarak gelir. */
export const lessonCardsSchema = z
  .array(
    z.object({
      title: z.string().min(2).max(80),
      body: z.string().min(4).max(320),
    }),
  )
  .min(2)
  .max(6);

/** Hesaplanabilir bağıntı: gövdeye gömülmez, ayrı kart. */
export const lessonFormulaSchema = z.object({
  title: z.string().min(2).max(60),
  expression: z.string().min(2).max(200),
  note: z.string().min(2).max(200).optional().catch(undefined),
  /**
   * Simgelerin anlamı (25 Ekim 2026): formül kartında küçük etiketler ("v · hız (m/s)"). Bozuk liste formülü
   * düşürmez; yoksa kart `note`'u gösterir.
   */
  symbols: z
    .array(z.object({ symbol: z.string().min(1).max(24), meaning: z.string().min(2).max(80) }))
    .min(1)
    .max(8)
    .optional()
    .catch(undefined),
});

/** Sıralı, uygulanabilir işlem (hesaplama, tanı basamağı): numaralı adımlar. */
export const lessonProcedureSchema = z.object({
  title: z.string().min(2).max(80).optional().catch(undefined),
  steps: z
    .array(
      z.object({
        label: z.string().min(2).max(80),
        detail: z.string().min(2).max(200),
      }),
    )
    .min(2)
    .max(6),
});

/**
 * Karşılık/eşik tablosu (persentil↔SD gibi). Sınırlar kaynak tablolarına göre: 18 Ekim 2026'da
 * Canlı bir belgenin basamak tablosu (7 satır, 4 sütun) eski
 * "en çok 6 satır, hücre 60 karakter" sınırına takıldı. Şema tabloyu sessizce düşürdü, metin
 * "aşağıdaki tabloda" diye kaldı, düzeltme 3 turda aynı tabloyu yazdı ve sınavın en önemli
 * kavramı dersten atıldı. Ekran tabloyu yatay kaydırır; uzun tablo sorun değil.
 */
export const lessonTableSchema = z.object({
  caption: z.string().min(2).max(100).optional().catch(undefined),
  columns: z.array(z.string().min(1).max(40)).min(2).max(5),
  rows: z.array(z.array(z.string().min(1).max(120)).min(1).max(5)).min(2).max(14),
});

/** Çözümlü örnek: verilenler, istenen, adımlar, sonuç. */
export const lessonExampleSchema = z.object({
  prompt: z.string().min(8).max(800),
  solution: z.string().min(8).max(1500),
  givens: z.array(z.string().min(1).max(160)).max(8).optional(),
  unknown: z.string().min(2).max(200).optional(),
  steps: z.array(z.string().min(2).max(400)).max(8).optional(),
  /**
   * Tahtada çözümlü örnek (29 Kasım 2026, Özel Ders Hocası Yükseltmesi): `steps` ile aynı sırada, her adımın "neden"i
   * (tek kısa satır). İsteğe bağlı; bozuk ya da eksik dizi örneği düşürmez, yalnız gerekçeler gösterilmez.
   */
  reasons: z.array(z.string().max(240)).max(8).optional().catch(undefined),
  result: z.string().min(1).max(200).optional(),
});

export const lessonSourceSchema = z.object({
  file: z.string().min(1).max(200),
  page: z.number().int().min(1).max(9999).optional().catch(undefined),
});

export const lessonV2Schema = z.object({
  title: z.string().min(2).max(160),
  objective: looseText(400),
  overview: looseText(1500),
  sections: z
    .array(
      z.object({
        heading: z.string().min(2).max(160),
        // Giriş kartındaki "Bu derste neler var" listesinde başlığın altında
        // duran tek cümle (3 Ekim 2026, kıyas ürünü). Eski derslerde yok.
        lead: z.string().max(200).optional().catch(undefined),
        // Anahtar terimler **iki yıldız** arasında gelir; ekranda koyu
        // görünür. Sınava iki gün kala dersi yeniden okuyan öğrenci neye
        // bakacağını düz paragraftan çıkaramıyordu.
        body: z.string().min(20).max(2500),
        // Kaynak künyesi (dosya adı + sayfa) ayrı alan: gövde metninin bir
        // parçası olarak okunmaz, ekranda küçük bir "Kaynak" rozeti/butonu
        // besler. Model bunu yazmıyor — attachCitations/weaveUnusedSources
        // (lesson-teach.ts) veya legacy gövdeden ayrıştırma
        // (stripInlineSourceLine) dolduruyor. Yoksa rozet render edilmez.
        source: lessonSourceSchema.optional().catch(undefined),
        check: sectionCheckSchema.optional().catch(undefined),
        // true ise ekranda check gövdeden ÖNCE gösterilir (geri getirme /
        // "önce dene" — kıyas ürünü kıyasında bu sıranın kavramı daha iyi
        // oturttuğu görüldü). check yoksa etkisi yok; .catch ile bozuk
        // değer sessizce false sayılır, dersi düşürmez.
        checkFirst: z.boolean().optional().catch(undefined),
        // Süs alanlar dersi düşürmemeli.
        //
        // diagram eklenince ders üretimi tamamen durdu: model kurala
        // uymayan tek bir çizim yazdığında (alan dışı koordinat, uydurma
        // renk) lessonV2Schema tümden başarısız oluyor ve elde ders
        // kalmıyordu. Oysa çizim isteğe bağlı bir ek — yokluğu dersi
        // bozmaz, bozuğu da bozmamalı. `.catch` bozuk olanı düşürüyor,
        // dersin geri kalanı ayakta kalıyor.
        note: sectionNoteSchema.optional().catch(undefined),
        // Kardeş kavramlar (Kapalı sistem / Açık sistem) yatay kart olarak
        // gelir. Bozuk dizi dersi düşürmez.
        cards: lessonCardsSchema.optional().catch(undefined),
        // Şekille anlaşılan konularda çizim; model tarifini veriyor,
        // SVG'yi biz kuruyoruz (bkz. lesson-diagram.ts).
        diagram: lessonDiagramSchema.optional().catch(undefined),
        // Hesaplanabilir bir bağıntı varsa gövdeye gömülmez, ayrı bir
        // kart olarak durur — kıyas ürünü karşılaştırmasında gövdeye sıkışan
        // formüllerin okunaksızlaştığı görüldü (bkz. docs kıyas notu).
        formula: lessonFormulaSchema.optional().catch(undefined),
        // Kaynakta sıralı, uygulanabilir bir işlem varsa (hesaplama,
        // tanı basamağı) düz paragraf yerine numaralı adım listesi.
        procedure: lessonProcedureSchema.optional().catch(undefined),
        // Kaynakta doğal bir karşılık/eşik tablosu varsa (persentil↔SD
        // gibi) küçük bir referans tablosu. Satır uzunluğu columns'la
        // tutmuyorsa render katmanı kırpar/doldurur; şema burada katı
        // değil — bozuk tablo dersi düşürmemeli.
        table: lessonTableSchema.optional().catch(undefined),
      }),
    )
    // Alt sınır bir: dar kaynak iki kavram da taşımayabilir ve uydurulan
    // örnek kesilince geriye tek sağlam bölüm kalabilir. İki bölüm hâlâ
    // istenen hedeftir; sayı tek başına dersi düşürmez. (Şablon adlı bölüm
    // ayıklanınca [dropScaffoldSections] geriye iki kavram bölümü kalması da
    // bu alt sınırla zaten geçer.)
    .min(1)
    .max(8),
  // Yalnızca prompt/solution olduğu sürece geri uyumlu: `lesson.example &&`
  // ile korunan onlarca çağrı yeri (lesson-repair.ts, lesson-teach.ts,
  // lesson-coherence.ts …) bunu opsiyonel bir nesne sanıyor. Yapılandırılmış
  // alanlar (givens/unknown/steps/result) yalnızca ders kalite kapısının
  // kendi çözümlü-örnek denetiminde kullanılıyor, isteğe bağlı kalmalı.
  example: lessonExampleSchema.optional().catch(undefined),
  commonMistake: z
    .object({
      claim: z.string().min(8).max(400),
      correction: z.string().min(8).max(400),
    })
    .optional()
    .catch(undefined),
  infoCheck: z
    .object({
      prompt: z.string().min(8).max(400),
      answer: z.string().min(2).max(400),
    })
    .optional()
    .catch(undefined),
  findError: z
    .object({
      prompt: z.string().min(8).max(300),
      faultyText: z.string().min(8).max(400),
      options: z.array(z.string().min(1).max(200)).min(2).max(4),
      answerIndex: z.number().int().min(0).max(3),
      explanation: z.string().min(8).max(500),
    })
    .optional(),
  numericalCheck: z
    .object({
      prompt: z.string().min(8).max(300),
      answer: z.string().min(1).max(80),
      explanation: z.string().min(8).max(500),
    })
    .optional(),
  summary: z.array(z.string().min(2).max(240)).max(8).optional().catch(undefined),
  nextFocus: z.array(z.string().min(2).max(200)).max(6).optional().catch(undefined),
  /** Kaynak düzeltme uyarısı (19 Kasım 2026, Faz 1-A §2.1); bozuksa düşer, eski derslerde yok. */
  sourceCorrectionWarning: sourceCorrectionWarningSchema.nullable().optional().catch(undefined),
});

export type LessonV2 = z.infer<typeof lessonV2Schema>;

export const podcastV2Schema = z.object({
  title: z.string().min(1),
  objective: z.string().min(8).optional(),
  sourcePoints: z.array(z.string().min(4)).min(2).max(8).optional(),
  chapters: z
    .array(
      z.object({
        title: z.string().min(1),
        lines: z
          .array(
            z.object({
              speaker: z.enum(["ada", "kerem"]),
              text: z.string().min(4).max(180),
            }),
          )
          .min(2)
          .max(14),
      }),
    )
    .min(4)
    // Üst sınır 5 idi ve eski beş evreli tasarımdan (Tanım→Neden→Örnek→
    // Hata→Özet) kalmıştı. Podcast artık dersi izliyor: ders 3-6 bölüm,
    // üstüne çözümlü örnek, yaygın hata ve kapanış. Dersten türeyen ilk
    // podcast 7 bölüm üretti ve 32 denemenin 32'sinde bu sınıra takıldı.
    .max(8),
});

function wallOfText(body: string) {
  return body.trim().length > 700 || body.split(/\n+/).length > 8;
}

/**
 * Ders şablonunun iskeleti başlık olarak kullanılamaz.
 *
 * Kısıt metni bölümleri sayınca model onları başlığa çeviriyordu: bir zemin
 * dersinde başlıklar "Kısa Açıklama / Kaynağa Dayalı Örnek / Yaygın Hata /
 * Orta Bilgi Kontrolü / Kısa Kapanış" çıktı. Öğrenci içindekilerden ne
 * öğreneceğini değil, üretim şablonunu okuyor.
 */
const SCAFFOLD_HEADINGS = [
  "kisa aciklama",
  "aciklama",
  "kaynaga dayali ornek",
  "ornek",
  "yaygin hata",
  "yaygin hatalar",
  "bilgi kontrolu",
  "orta bilgi kontrolu",
  // Canlı bir derste bu çıktı: dört başlığın üçü kavramdı, dördüncüsü
  // yine şablonun adıydı. Liste sızdıkça büyüyor.
  "kontrol noktasi",
  "kontrol",
  "kisa kontrol",
  "degerlendirme",
  "uygulama",
  "kisa kapanis",
  "kapanis",
  "giris",
  "ozet",
  "adimlar",
  // Podcast'in beş evresi de aynı tuzağa düşüyordu: bölüm adları
  // "TANIM / NEDEN / ÖRNEK / YAYGIN HATA / ÖZET" çıkıyordu.
  "tanim",
  "neden",
  "nicin",
  "sonuc",
  "tekrar",
  // 16 Ekim 2026 canlı podcast: son bölüm "Tekrar edelim: …" adını aldı.
  "tekrar edelim",
];

/**
 * Başına konunun adı eklenmiş şablon adı: "Üslü Sayılar Özet", "Üslü
 * Sayılarla İlgili Yaygın Hata", "Üslü Sayılar Bilgi Kontrolü". 29 Eylül'de
 * belgesiz derste üçü birden çıktı; yalnızca tam eşleşme arandığı için
 * kavram bölümü sayıldılar, sonra "başlığı karşılamıyor" hatasıyla bütün
 * dersi kurtarma yoluna soktular. Kavram adıyla da biten "kontrol",
 * "uygulama", "tekrar" bilerek listede yok.
 */
const SCAFFOLD_SUFFIXES = [
  "ozet",
  "yaygin hata",
  "yaygin hatalar",
  "yaygin yanlis",
  "yaygin yanlislar",
  "sik hata",
  "sik hatalar",
  "sik yapilan hata",
  "sik yapilan hatalar",
  "sik yapilan yanlis",
  "sik yapilan yanlislar",
  "sik karsilasilan hata",
  "sik karsilasilan hatalar",
  "karsilasilan hatalar",
  "bilgi kontrolu",
  "kontrol noktasi",
  "kisa kontrol",
  "kapanis",
  "degerlendirme",
];

/** Şablon adı mı, yoksa konunun kendi adı mı? */
export function isScaffoldHeading(heading: string): boolean {
  // "Bilgi Kontrolü: Üslü Sayı İşlemleri", "Üslü Sayılarda Yaygın Hata:
  // Toplama ve Çarpma Karışıklığı" — iki noktanın bir yanı şablon adıdır.
  const parts = heading.split(":").map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) return parts.some((part) => isScaffoldHeading(part));
  const folded = foldTr(heading).replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  if (/^bolum\s+\d+\b/.test(folded)) return true;
  const bare = folded.replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
  if (SCAFFOLD_HEADINGS.includes(bare)) return true;
  // "Kapanış ve Sonraki Konu", "Özet ve Tekrar": şablon adıyla başlayan başlık.
  if (/^(?:kapanis|ozet ve|sonraki konu)\b/.test(bare) || /\bsonraki (?:konu|adim)$/.test(bare)) return true;
  return SCAFFOLD_SUFFIXES.some((suffix) => bare.endsWith(` ${suffix}`));
}

const SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹ⁿⁱ⁺⁻⁽⁾";

/**
 * Yarım kalmış üst simge dizisi.
 *
 * Üretilen bir derste "2³+⁴" geçti: model 2⁽³⁺⁴⁾ demek istemiş ama üssün
 * ortasında normal satıra düşmüş. Ekranda "2 üssü 3, artı 4" okunuyor ve
 * anlam tersine dönüyor. Üst simgeden sonra normal bir işleç gelip ardından
 * yeniden üst simgeye dönülüyorsa üs bölünmüş demektir.
 */
export function brokenSuperscript(text: string): boolean {
  return new RegExp(`[${SUPERSCRIPTS}]\\s*[+\\-*/×÷]\\s*[${SUPERSCRIPTS}]`).test(
    text,
  );
}

/**
 * Bölünmüş üssü birleştirir: iki üst simge arasındaki düz işleç üst simge
 * işlece döner. "2³+⁴" → "2³⁺⁴", "(3²)³ = 3²×³" → "3²ˣ³".
 *
 * 29 Eylül'de canlıda belgesiz ders iki taslakta da "Üs bölünmüş" diye
 * reddedildi ve öğrenci ders alamadı. Model üssün üssünü "(aᵐ)ⁿ = aᵐ×ⁿ",
 * "(3²)³ = 3²×³" diye yazıyor; bu satır genellikle çözümlü örnekte duruyor.
 * Kapının istediği okuma da bu (üssün tamamı üst simge); dersi düşürmek
 * yerine yazım düzeltilir.
 */
export function joinSplitSuperscripts(text: string): string {
  const map: Record<string, string> = { "+": "⁺", "-": "⁻", "−": "⁻", "×": "ˣ", "*": "ˣ", "·": "ˣ" };
  return text.replace(
    new RegExp(`([${SUPERSCRIPTS}ᵐ])\\s*([+\\-−×*·])\\s*(?=[${SUPERSCRIPTS}ᵐ])`, "g"),
    (_, left: string, op: string) => `${left}${map[op] ?? op}`,
  );
}

function joinSplitSuperscriptsDeep(value: unknown): unknown {
  if (typeof value === "string") return joinSplitSuperscripts(value);
  if (Array.isArray(value)) return value.map(joinSplitSuperscriptsDeep);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, child]) => [key, joinSplitSuperscriptsDeep(child)]),
    );
  }
  return value;
}

/** $…$ / \(…\) dışında kalan ham LaTeX komutları. */
export function hasUndelimitedLatex(text: string): boolean {
  const stripped = text
    .replace(/\$\$[\s\S]+?\$\$/g, "")
    .replace(/\$[^$\n]+\$/g, "")
    .replace(/\\\([\s\S]+?\\\)/g, "")
    .replace(/\\\[[\s\S]+?\\\]/g, "");
  return /\\\(|\\\[|\\frac|\\geq|\\leq|\\cdot|\$\$/.test(stripped);
}

/**
 * Bölümler yalnızca kavram; şablon adlı bölümler atılır.
 *
 * Referans ürünün dersinde "Yaygın Hata" ya da "Bilgi Kontrolü" diye bir bölüm
 * yok: bölümlerin hepsi kavram, yanılgı bölümün içinde kutu, kontrol
 * bölümün içinde soru, özet ayrı adım.
 *
 * Bizim şemamızda da commonMistake, infoCheck ve summary ayrı alanlar.
 * Ama model onları bir kez daha bölüm olarak yazıyordu — üretilen bir
 * derste beş bölümün üçü "Yaygın Hata", "Bilgi Kontrolü", "Kapanış"tı ve
 * öğrenci aynı içeriği iki kez görüyordu. Bu kozmetik bir kusur değil,
 * tekrar.
 *
 * Prompta bir talimat daha eklemek bugün defalarca ters tepti; ikna
 * etmek yerine atıyoruz. Atmak içerik kaybettirmiyor çünkü karşılığı
 * zaten kendi alanında duruyor.
 *
 * Eşik ikide, üçte değil. Model şemanın alt sınırı olan üç bölümü
 * yazıp üçüncüyü şablonla dolduruyor; eşik üç olunca ayıklama hiç
 * çalışmıyor, ders şablon başlıkla yayına gidiyordu. İki kavram bölümü
 * + örnek + yanılgı + kontrol + özet zaten bir ders; tek kavram
 * kalacaksa dokunmuyoruz.
 */
/**
 * Tekrarı şemadan ayır.
 *
 * Bozuk bir `review` zod'da zaten düşüyor. Yine de üretim kapısı onu
 * görmeden dersi okusun: dev bir dizi, yanlış tür veya yarım nesne
 * bölümü de beraberinde götürmesin. Geçerli cümle ayrıştırma bitince geri
 * konur; uymayanı `sanitizeReviewVariants` atar.
 */
function splitReviews(raw: unknown): { body: unknown; reviews: unknown[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { body: raw, reviews: [] };
  }
  const lesson = raw as { sections?: unknown };
  if (!Array.isArray(lesson.sections)) return { body: raw, reviews: [] };
  const reviews: unknown[] = [];
  const sections = lesson.sections.map((section) => {
    if (!section || typeof section !== "object" || Array.isArray(section)) {
      reviews.push(undefined);
      return section;
    }
    const row = section as { check?: unknown };
    if (!row.check || typeof row.check !== "object" || Array.isArray(row.check)) {
      reviews.push(undefined);
      return section;
    }
    const check = { ...(row.check as Record<string, unknown>) };
    reviews.push(check.review);
    delete check.review;
    return { ...(section as Record<string, unknown>), check };
  });
  return { body: { ...(raw as Record<string, unknown>), sections }, reviews };
}

function looseReview(
  value: unknown,
): { prompt: string; options?: string[]; answerIndex?: number } | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  if (typeof row.prompt !== "string") return undefined;
  const prompt = row.prompt.trim().slice(0, 180);
  if (prompt.length < 8) return undefined;
  const options = Array.isArray(row.options)
    ? row.options
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .map((item) => item.trim().slice(0, 160))
        .slice(0, 4)
    : undefined;
  const answerIndex =
    typeof row.answerIndex === "number" && Number.isInteger(row.answerIndex)
      ? row.answerIndex
      : undefined;
  return {
    prompt,
    ...(options && options.length >= 2 ? { options, answerIndex } : {}),
  };
}

/**
 * JSON kaçışına çarpan LaTeX komutları.
 * `\frac` içindeki `\f` geçerli bir kaçıştır; ayrıştırıcı formülü bozar
 * ya da `\(` yüzünden tüm metni geçersiz sayar. İkisi de `invalid_json` değil.
 */
const LATEX_COMMANDS = new Set([
  "frac", "forall", "flat", "beta", "bar", "begin", "binom", "boxed",
  "boldsymbol", "text", "textbf", "textit", "textrm", "times", "theta",
  "tau", "tan", "tilde", "neq", "nabla", "nu", "not", "newline", "rho",
  "right", "rightarrow", "vec", "hat", "sqrt", "sum", "sin", "cos", "ln",
  "log", "left", "leq", "geq", "infty", "alpha", "gamma", "delta", "Delta",
  "cdot", "pm", "div", "pi", "sigma", "omega", "phi", "partial", "mu",
  "lambda", "quad", "qquad", "mathrm", "mathbf", "operatorname", "overline",
  "underline", "circ", "approx", "subset", "int", "lim", "to",
]);

function escapeLatexInJson(input: string): string {
  let out = "";
  let i = 0;
  while (i < input.length) {
    if (input[i] !== "\\") {
      out += input[i];
      i += 1;
      continue;
    }
    const next = input[i + 1];
    if (next === "\\") {
      out += "\\\\";
      i += 2;
      continue;
    }
    const name = /^[A-Za-z]+/.exec(input.slice(i + 1))?.[0] ?? "";
    if (name && LATEX_COMMANDS.has(name)) {
      out += "\\\\";
      i += 1;
      continue;
    }
    if (!next || !"\"\\/bfnrtu".includes(next)) {
      out += "\\\\";
      i += 1;
      continue;
    }
    if (next === "u" && !/^[0-9a-fA-F]{4}/.test(input.slice(i + 2, i + 6))) {
      out += "\\\\";
      i += 1;
      continue;
    }
    out += `\\${next}`;
    i += 2;
  }
  return out;
}

function jsonHasLatexEscapes(input: string): boolean {
  if (/\\[()[\]]/.test(input)) return true;
  for (const name of LATEX_COMMANDS) {
    if (input.includes(`\\${name}`)) return true;
  }
  return false;
}

function jsonCandidates(raw: string): string[] {
  const trimmed = raw.trim().replace(/^\uFEFF/, "");
  const fenced = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const seeds = trimmed === fenced ? [trimmed] : [trimmed, fenced];
  const candidates: string[] = [];
  for (const seed of seeds) {
    const repaired = escapeLatexInJson(seed);
    const loose = (value: string) => value.replace(/,\s*([}\]])/g, "$1");
    const ordered = jsonHasLatexEscapes(seed)
      ? [repaired, loose(repaired), seed, loose(seed)]
      : [seed, loose(seed), repaired, loose(repaired)];
    for (const candidate of ordered) {
      if (!candidates.includes(candidate)) candidates.push(candidate);
    }
  }
  // Yarım kalan çıktı (31 Ekim 2026, Paket J2 #8): son aday; sona dokunur, ortayı tahmin etmez (json-repair.ts).
  for (const seed of [...candidates]) {
    const truncatedFix = repairTruncatedJson(seed);
    if (truncatedFix && !candidates.includes(truncatedFix)) candidates.push(truncatedFix);
  }
  return candidates;
}

/**
 * Model JSON'unu ayrıştır.
 * Çit, sondaki virgül ve LaTeX ters bölüleri onarılır. Ancak onarım da
 * okuyamazsa null döner; çağıran bunu `invalid_json` sayabilir.
 */
export function parseModelJson(raw: string): unknown | null {
  for (const candidate of jsonCandidates(raw)) {
    try {
      return JSON.parse(candidate);
    } catch {
      /* sıradaki aday */
    }
  }
  return null;
}

const SUBSCRIPTS = "₀₁₂₃₄₅₆₇₈₉";
const SUPERSCRIPT_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

const LATEX_SYMBOLS: Record<string, string> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  Delta: "Δ",
  epsilon: "ε",
  theta: "θ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  phi: "φ",
  omega: "ω",
  cdot: "·",
  times: "×",
  div: "÷",
  pm: "±",
  geq: "≥",
  leq: "≤",
  neq: "≠",
  infty: "∞",
  rightarrow: "→",
  to: "→",
  partial: "∂",
  approx: "≈",
  circ: "°",
};

function toDigitScript(value: string, table: string): string {
  return value.replace(/\d/g, (digit) => table[Number(digit)] ?? digit);
}

/** Ham LaTeX'i öğrencinin okuduğu düz yazıma çevirir. Yeni olgu eklemez.
 * $…$ / \(…\) içindeki LaTeX korunur; dışındaki flatten edilir.
 */
export function normalizeMathNotation(text: string): string {
  const out = normalizeMathIdentifiers(text);
  // Sınırlı LaTeX bloklarını koru, dışını düzleştir.
  const parts: string[] = [];
  const re = /\$\$[\s\S]+?\$\$|\$[^$\n]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]/g;
  let last = 0;
  for (const match of out.matchAll(re)) {
    const start = match.index ?? 0;
    if (start > last) parts.push(flattenUndelimitedLatex(out.slice(last, start)));
    parts.push(match[0]);
    last = start + match[0].length;
  }
  if (last < out.length) parts.push(flattenUndelimitedLatex(out.slice(last)));
  return parts.join("");
}

function flattenUndelimitedLatex(text: string): string {
  let out = preserveSubscriptLetters(text);
  out = out.replace(/\\frac\s*\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)");
  out = out.replace(/_\{([^{}]+)\}/g, (_match, inner: string) => toDigitScript(inner, SUBSCRIPTS));
  out = out.replace(/\^\{([^{}]+)\}/g, (_match, inner: string) =>
    toDigitScript(inner, SUPERSCRIPT_DIGITS),
  );
  out = out.replace(/_(\d)/g, (_match, digit: string) => SUBSCRIPTS[Number(digit)] ?? digit);
  out = out.replace(/\^(\d)/g, (_match, digit: string) => SUPERSCRIPT_DIGITS[Number(digit)] ?? digit);
  out = out.replace(/\\([A-Za-z]+)/g, (full, name: string) => LATEX_SYMBOLS[name] ?? full);
  return out;
}

function overviewFromBody(body: string): string {
  const flat = body.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const sentence = flat.split(/(?<=[.!?])\s/)[0] ?? flat;
  const picked = sentence.length >= 20 ? sentence : flat;
  return picked.slice(0, 380);
}

function isTermEdge(text: string, index: number): boolean {
  const ch = text[index];
  return !ch || !/[\p{L}\p{N}]/u.test(ch);
}

/**
 * Listelenen terimi gövdede bir kez koyulaştırır.
 * Yeni terim yazmaz; metinde geçmeyen adı eklemez.
 */
export function emphasizeTerms(text: string, terms: string[]): string {
  let out = text;
  const ordered = [...new Set(terms.map((term) => term.trim()))]
    .filter((term) => term.length >= 3 && term.length <= 60)
    .sort((a, b) => b.length - a.length);
  for (const term of ordered) {
    const lower = out.toLocaleLowerCase("tr");
    const needle = term.toLocaleLowerCase("tr");
    let from = 0;
    while (from < lower.length) {
      const idx = lower.indexOf(needle, from);
      if (idx < 0) break;
      const end = idx + needle.length;
      if (!isTermEdge(lower, idx - 1) || !isTermEdge(lower, end)) {
        from = end;
        continue;
      }
      if (out.slice(Math.max(0, idx - 2), idx) === "**" || out.slice(end, end + 2) === "**") {
        from = end;
        continue;
      }
      const found = out.slice(idx, end);
      out = `${out.slice(0, idx)}**${found}**${out.slice(end)}`;
      break;
    }
  }
  return out;
}

/** Aynı terimin ikinci koyu yazımı düz yazıya iner. İlki kalır. */
function collapseRepeatedBold(text: string): string {
  const seen = new Set<string>();
  return text.replace(/\*\*([^*\n]{1,80})\*\*/g, (full, inner: string) => {
    const key = inner.trim().toLocaleLowerCase("tr");
    if (!key || seen.has(key)) return inner;
    seen.add(key);
    return full;
  });
}

/** Başlık tam ifadesi ve anahtar terim listesi gövdede geçiyorsa bir kez koyulaşır. */
function boldExistingTerm(heading: string, body: string, keyTerms: string[] = []): string {
  return collapseRepeatedBold(emphasizeTerms(body, [heading, ...keyTerms]));
}

/**
 * Eksik giriş, özet ve koyu terim dersin olgusunu değiştirmez.
 * Kaynakta olmayan örnek veya formül burada üretilmez.
 */
function normalizeLessonField(value: unknown): unknown {
  return typeof value === "string" ? normalizeMathNotation(value) : value;
}

function asLessonRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function foldedKey(key: string): string {
  return foldTr(key).replace(/[^a-z0-9]/g, "");
}

function renameFields(
  row: Record<string, unknown>,
  aliases: Record<string, string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    const next = aliases[foldedKey(key)] ?? key;
    if (out[next] == null) out[next] = value;
  }
  return out;
}

const LESSON_KEY_ALIASES: Record<string, string> = {
  title: "title",
  baslik: "title",
  objective: "objective",
  hedef: "objective",
  amac: "objective",
  ogrenmehedefi: "objective",
  learningobjective: "objective",
  goal: "objective",
  overview: "overview",
  giris: "overview",
  introduction: "overview",
  sections: "sections",
  bolumler: "sections",
  chapters: "sections",
  example: "example",
  ornek: "example",
  workedexample: "example",
  cozumluornek: "example",
  commonmistake: "commonMistake",
  yayginhata: "commonMistake",
  misconception: "commonMistake",
  yanilgi: "commonMistake",
  infocheck: "infoCheck",
  bilgikontrolu: "infoCheck",
  bilgikontrol: "infoCheck",
  knowledgecheck: "infoCheck",
  summary: "summary",
  ozet: "summary",
  nextfocus: "nextFocus",
  sonraki: "nextFocus",
  sonrakiadim: "nextFocus",
  nextstep: "nextFocus",
};

const SECTION_KEY_ALIASES: Record<string, string> = {
  heading: "heading",
  baslik: "heading",
  title: "heading",
  body: "body",
  metin: "body",
  content: "body",
  anlatim: "body",
  text: "body",
  check: "check",
  kontrol: "check",
  soru: "check",
  quiz: "check",
  note: "note",
  not: "note",
  cards: "cards",
  kartlar: "cards",
  diagram: "diagram",
  cizim: "diagram",
};

const PAIR_KEY_ALIASES: Record<string, string> = {
  prompt: "prompt",
  soru: "prompt",
  question: "prompt",
  problem: "prompt",
  solution: "solution",
  cozum: "solution",
  answer: "answer",
  cevap: "answer",
  correct: "answer",
  dogru: "answer",
  claim: "claim",
  iddia: "claim",
  yanlis: "claim",
  mistake: "claim",
  correction: "correction",
  duzeltme: "correction",
  explanation: "explanation",
  aciklama: "explanation",
  options: "options",
  siklar: "options",
  secenekler: "options",
  choices: "options",
  answerindex: "answerIndex",
  dogruindeks: "answerIndex",
  correctindex: "answerIndex",
  type: "type",
  tur: "type",
};

function clipText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, max);
}

function stringList(value: unknown, maxItems: number, maxLen: number): string[] | undefined {
  if (typeof value === "string") {
    const parts = value
      .split(/\n+|;\s+/)
      .map((item) => item.trim())
      .filter((item) => item.length >= 2);
    const list = (parts.length ? parts : [value.trim()]).filter((item) => item.length >= 2);
    return list.length ? list.slice(0, maxItems).map((item) => item.slice(0, maxLen)) : undefined;
  }
  if (!Array.isArray(value)) return undefined;
  const list = value
    .map((item) => (typeof item === "string" ? item.trim().slice(0, maxLen) : ""))
    .filter((item) => item.length >= 2);
  return list.length ? list.slice(0, maxItems) : undefined;
}

function toArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  const row = asLessonRecord(value);
  if (!row) return [];
  const values = Object.values(row);
  if (values.length && values.every((item) => item && typeof item === "object")) return values;
  return [row];
}

function normalizeCheckType(value: unknown, options: string[]): "mcq" | "trueFalse" {
  const folded = foldTr(String(value ?? ""));
  if (/truefalse|true_false|dogruyanlis|^dy$|^tf$/.test(folded.replace(/[^a-z_]/g, ""))) {
    return "trueFalse";
  }
  const foldedOptions = options.map((option) => foldTr(option));
  if (
    foldedOptions.length === 2 &&
    foldedOptions.includes("dogru") &&
    foldedOptions.includes("yanlis")
  ) {
    return "trueFalse";
  }
  return "mcq";
}

/**
 * Kontrolün öğreten alanları: şık gerekçesi, ipucu, yanılgı adı.
 *
 * 25 Eylül'den (#88) 29 Eylül'e kadar bu fonksiyon yalnızca type, prompt,
 * options, answerIndex ve explanation'ı taşıyordu. Model bu alanları
 * yazıyor, ekran da gösteriyordu; ikisinin arasında siliniyorlardı.
 * Öğrenci yanlış şıkkı seçtiğinde "neden yanlış" yerine yalnızca genel
 * açıklamayı görüyordu. Şema alanları tek tek `.catch` ile düşürür; burada
 * yalnızca uzunluk kırpılır ki tek bir taşkın alan bütün kontrolü götürmesin.
 */
function checkTeachingFields(
  named: Record<string, unknown>,
  optionCount: number,
  optionsIntact: boolean,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const whyRight = clipText(named.whyRight, 300);
  const whyWrong = clipText(named.whyWrong, 300);
  const misconception = clipText(named.misconception, 140);
  const hint = clipText(named.hint, 200);
  if (whyRight) out.whyRight = whyRight;
  if (whyWrong) out.whyWrong = whyWrong;
  if (misconception) out.misconception = misconception;
  if (hint) out.hint = hint;
  // Gerekçe şıkla sırayla eşleşir. Boş şık elendiyse sıra kaymıştır;
  // yanlış şıkka yanlış gerekçe göstermektense hiç gösterme.
  if (
    optionsIntact &&
    Array.isArray(named.optionWhy) &&
    named.optionWhy.length === optionCount &&
    named.optionWhy.every((reason) => typeof reason === "string")
  ) {
    out.optionWhy = (named.optionWhy as string[]).map((reason) => reason.trim().slice(0, 400));
  }
  return out;
}

/** Şıksız kontrol türleri: sayısal cevap ve "kendi cümlelerinle". */
function normalizeOpenCheck(
  named: Record<string, unknown>,
  prompt: string,
): Record<string, unknown> | undefined {
  const kind = foldTr(String(named.type ?? "")).replace(/[^a-z]/g, "");
  const explanation = clipText(named.explanation, 600) ?? "";
  if (kind === "numerical") {
    const answer = clipText(named.answer, 80);
    // 80 karakteri aşan "sayısal cevap" bir sayı değil, bir açıklamadır.
    if (!answer || String(named.answer).trim().length > 80) return undefined;
    return { type: "numerical", prompt, answer, explanation, ...checkTeachingFields(named, 0, false) };
  }
  if (kind === "explain") {
    const points = Array.isArray(named.expectedPoints)
      ? named.expectedPoints
          .map((point) => (typeof point === "string" ? point.trim().slice(0, 200) : ""))
          .filter((point) => point.length >= 2)
          .slice(0, 4)
      : [];
    if (!points.length) return undefined;
    const phrases = phrasingSchema.safeParse(named.acceptedPhrasings);
    const aligned = phrases.success && phrases.data.length === points.length &&
      Array.isArray(named.expectedPoints) && named.expectedPoints.length === points.length ? phrases.data : undefined;
    return {
      ...(aligned ? { acceptedPhrasings: aligned } : {}),
      type: "explain",
      prompt,
      expectedPoints: points,
      explanation,
      ...checkTeachingFields(named, 0, false),
    };
  }
  return undefined;
}

function normalizeCheck(value: unknown): Record<string, unknown> | undefined {
  const row = asLessonRecord(value);
  if (!row) return undefined;
  const named = renameFields(row, PAIR_KEY_ALIASES);
  const prompt = clipText(named.prompt ?? named.text, 400);
  if (!prompt || prompt.length < 8) return undefined;
  const rawOptions = Array.isArray(named.options) ? named.options : [];
  if (rawOptions.length < 2) {
    const open = normalizeOpenCheck(named, prompt);
    if (open) return open;
  }
  const cleaned = rawOptions.map((option) =>
    typeof option === "string" ? option.trim().slice(0, 200) : "",
  );
  let options = cleaned.filter((option) => option.length >= 1);
  const optionsIntact = options.length === rawOptions.length;
  // Boş şık elenince answerIndex eski diziyi gösterir: ["6", "", "9", "8"]
  // içinde 2 "9"du, elemeden sonra "8" olurdu — yanlış cevap anahtarı.
  // Sırayı elenmiş diziye taşı; boş şıkkı gösteriyorsa kontrol düşer.
  let answerIndex: number | undefined;
  if (typeof named.answerIndex === "number") {
    const picked = cleaned[named.answerIndex];
    answerIndex = picked
      ? cleaned.slice(0, named.answerIndex).filter((option) => option.length >= 1).length
      : -1;
  }
  const answer = named.answer;
  if (typeof answer === "string" && answer.trim()) {
    const folded = foldTr(answer);
    const found = options.findIndex((option) => foldTr(option) === folded);
    if (found >= 0) answerIndex = found;
  }
  if (typeof answer === "boolean" && options.length >= 2) {
    const yes = options.findIndex((option) => foldTr(option) === "dogru");
    const no = options.findIndex((option) => foldTr(option) === "yanlis");
    if (yes >= 0 && no >= 0) answerIndex = answer ? yes : no;
  }
  if (options.length < 2 && (foldTr(prompt).includes("dogru") || named.type)) {
    if (foldTr(String(answer ?? "")) === "yanlis" || answer === false) {
      options = ["Doğru", "Yanlış"];
      answerIndex = 1;
    } else if (foldTr(String(answer ?? "")) === "dogru" || answer === true) {
      options = ["Doğru", "Yanlış"];
      answerIndex = 0;
    }
  }
  if (options.length < 2 || answerIndex == null || answerIndex < 0 || answerIndex >= options.length) {
    return undefined;
  }
  const explanation = clipText(named.explanation, 600) ?? "";
  const faultyText = clipText(named.faultyText, 400);
  const findError =
    foldTr(String(named.type ?? "")).replace(/[^a-z]/g, "") === "finderror" &&
    Boolean(faultyText && faultyText.length >= 8);
  const kept = options.slice(0, 6);
  const check: Record<string, unknown> = {
    type: findError ? "findError" : normalizeCheckType(named.type, options),
    prompt,
    options: kept,
    answerIndex,
    explanation,
    ...checkTeachingFields(named, kept.length, optionsIntact && kept.length === options.length),
  };
  if (findError) check.faultyText = faultyText;
  if (named.review != null) check.review = named.review;
  return check;
}

function normalizePair(
  value: unknown,
  left: "prompt" | "claim",
  right: "solution" | "correction" | "answer",
): Record<string, unknown> | undefined {
  if (typeof value === "string") {
    const split = value.split(/\s+(?:doğrusu|cozum|çözüm|çünkü)\s*:\s*/i);
    if (split.length >= 2 && split[0].trim().length >= 8 && split[1].trim().length >= 4) {
      return { [left]: split[0].trim().slice(0, 700), [right]: split[1].trim().slice(0, 700) };
    }
    return undefined;
  }
  const row = asLessonRecord(value);
  if (!row) return undefined;
  const named = renameFields(row, PAIR_KEY_ALIASES);
  const a = clipText(named[left] ?? named.prompt ?? named.claim, 800);
  const b = clipText(named[right] ?? named.solution ?? named.correction ?? named.answer, 1500);
  if (!a || !b || a.length < 8 || b.length < (right === "answer" ? 2 : 8)) return undefined;
  if (foldTr(a) === foldTr(b)) return undefined;
  return { [left]: a, [right]: b };
}

/**
 * Çözümü `solution` yerine `steps` + `result` alanlarına yazan örnek.
 * normalizePair `solution` bulamayınca örneği tümden atıyordu. Adımlar
 * çözüm METNİNE çevrilir: sayı ve aritmetik denetimi yalnızca metne
 * baktığı için adımlar da o denetimden geçmiş olur.
 */
function withSolutionFromSteps(value: unknown): unknown {
  const row = asLessonRecord(value);
  if (!row) return value;
  const given = typeof row.solution === "string" ? row.solution.trim() : "";
  // "Verilen: 4³ ve 4⁻²" gibi eşitliksiz çözüm yarımdır; işlem adımlardadır.
  if (given && /[=≈]/.test(given)) return value;
  const steps = Array.isArray(row.steps)
    ? row.steps
        .filter((step): step is string => typeof step === "string" && step.trim().length > 0)
        .map((step) => step.replace(/\s+/g, " ").trim().replace(/[.;]+$/, ""))
    : [];
  if (!steps.length) return value;
  const result = typeof row.result === "string" ? row.result.trim() : "";
  // Son adım "Sonuç: 2⁵" ise sonuç onunla birleşir: "Sonuç: 2⁵ = 32".
  const last = steps[steps.length - 1]?.match(/^sonuç\s*:\s*(.+)$/i);
  const work = last ? steps.slice(0, -1) : steps;
  const stated = last?.[1]?.trim() ?? "";
  const final = stated && result && foldTr(stated) !== foldTr(result)
    ? `Sonuç: ${stated} = ${result}`
    : stated || result
      ? `Sonuç: ${stated || result}`
      : "";
  const solution = [given.replace(/[.;]+$/, ""), ...work, final].filter(Boolean).join(". ");
  return { ...row, solution: `${solution}.` };
}

function unwrapLesson(raw: unknown): Record<string, unknown> | null {
  const row = asLessonRecord(raw);
  if (!row) return null;
  const named = renameFields(row, LESSON_KEY_ALIASES);
  if (named.sections) return named;
  for (const key of ["lesson", "ders", "content", "data", "result"]) {
    const inner = unwrapLesson(row[key] ?? named[key]);
    if (inner?.sections) return inner;
  }
  return named;
}

function normalizeSection(value: unknown): Record<string, unknown> | undefined {
  const row = asLessonRecord(value);
  if (!row) return undefined;
  const named = renameFields(row, SECTION_KEY_ALIASES);
  const heading = clipText(named.heading, 160);
  const body = clipText(named.body, 2500);
  if (!heading || heading.length < 2 || !body || body.length < 20) return undefined;
  const check = normalizeCheck(named.check);
  const section: Record<string, unknown> = { heading, body };
  if (check) section.check = check;
  else {
    const namedCheck = renameFields(asLessonRecord(named.check) ?? {}, PAIR_KEY_ALIASES);
    const prompt = clipText(namedCheck.prompt ?? namedCheck.text, 400);
    const answer = clipText(namedCheck.answer, 400);
    if (prompt && answer && prompt.length >= 8 && answer.length >= 2 && foldTr(prompt) !== foldTr(answer)) {
      section.freeCheck = { prompt, answer };
    }
  }
  // Not başlığı ekranda düz metin; "**Üslü sayı**" yıldızlarıyla görünüyordu.
  const noteRow = asLessonRecord(named.note);
  if (noteRow && typeof noteRow.title === "string") {
    section.note = { ...noteRow, title: noteRow.title.replace(/\*\*/g, "").trim() };
  } else if (named.note) section.note = named.note;
  if (named.cards) section.cards = named.cards;
  if (named.diagram) section.diagram = named.diagram;
  // Formül kartı, adım listesi, tablo ve "önce dene" ders kuralında
  // isteniyor (LESSON_TEACH_RULE) ve ekranda çiziliyor; bu satırlara kadar
  // burada siliniyorlardı. Bozuk olanı şema tek başına düşürür.
  // `source` bilerek taşınmıyor: künyeyi model değil attachCitations yazar.
  for (const key of ["formula", "procedure", "table", "checkFirst"] as const) {
    if (named[key] != null) section[key] = named[key];
  }
  return section;
}

export type LessonShapeGap = {
  field: string;
  problem: string;
  core: boolean;
};

/**
 * Modelin sık yazdığı şekil varyantlarını v2 alanlarına çevirir.
 * Türkçe anahtar, tek nesne, bir seviye iç içe sarmalama, cevap
 * metni. Yeni olgu yazılmaz; eşlenemeyen isteğe bağlı alan düşer.
 */
export function normalizeLessonShape(raw: unknown): unknown {
  const named = unwrapLesson(raw);
  if (!named) return raw;
  const rawSections = toArray(named.sections);
  const exampleHost =
    named.example == null
      ? rawSections.findIndex((item) => asLessonRecord(item)?.example != null)
      : -1;
  const hostRow = exampleHost >= 0 ? asLessonRecord(rawSections[exampleHost]) : null;
  const hostHeading = foldTr(String(renameFields(hostRow ?? {}, SECTION_KEY_ALIASES).heading ?? ""));
  // Örneği taşımak için açılmış "… Problem Çözümü / Örnek" bölümü örnek
  // üste alınınca boş vaade döner ("problemlerde hızlı hesap yapılır") ve
  // sectionMissesTitle onu başlığı karşılamıyor diye işaretleyip dersi
  // kurtarmaya sokar. Örnek kendi adımında gösterildiği için bölüm çıkar.
  const dropHost = exampleHost >= 0 && /ornek|cozum/.test(hostHeading);
  const normalized = rawSections.map(normalizeSection);
  const kept = normalized.filter((section, index) => section && !(dropHost && index === exampleHost));
  const sections = kept.length >= 2 ? kept : normalized.filter(Boolean);
  /*
    gpt-4.1-mini çözümlü örneği ve sık hatayı çoğu zaman bir bölümün
    İÇİNE yazıyor ("Problem Çözümü" bölümünde example, "Yaygın Hata"
    bölümünde commonMistake). normalizeSection bunları taşımadığı için
    belgesiz derslerde örnek ve sık hata hiç yayına çıkmıyordu (29 Eylül,
    yerelde üç üretimin üçünde de). Üst düzeyde yoksa ilk bölümdekini al.
  */
  const fromSection = (key: "example" | "commonMistake") =>
    rawSections
      .map((item) => asLessonRecord(item)?.[key])
      .find((value) => value != null);
  const example =
    normalizePair(withSolutionFromSteps(named.example), "prompt", "solution") ??
    normalizePair(withSolutionFromSteps(fromSection("example")), "prompt", "solution");
  const commonMistake =
    normalizePair(named.commonMistake, "claim", "correction") ??
    normalizePair(fromSection("commonMistake"), "claim", "correction");
  let infoCheck = normalizePair(named.infoCheck, "prompt", "answer");
  if (!infoCheck) {
    const donor = sections.find((section) => section?.check) as
      | { check?: { prompt?: string; options?: string[]; answerIndex?: number }; freeCheck?: { prompt: string; answer: string } }
      | undefined;
    const free = sections.find((section) => section?.freeCheck) as
      | { freeCheck?: { prompt: string; answer: string } }
      | undefined;
    const check = donor?.check;
    const answer = check?.options?.[check.answerIndex ?? -1];
    if (check?.prompt && typeof answer === "string" && answer.trim().length >= 2) {
      infoCheck = { prompt: check.prompt.slice(0, 400), answer: answer.trim().slice(0, 400) };
    } else if (free?.freeCheck) {
      infoCheck = free.freeCheck;
    }
  }
  for (const section of sections) {
    if (section && "freeCheck" in section) delete section.freeCheck;
  }
  const objective = clipText(named.objective, 400);
  const firstHeading = sections.find((section) => typeof section?.heading === "string")?.heading;
  const title = clipText(named.title, 160) ?? clipText(firstHeading, 160);
  const overview = clipText(named.overview, 1500);
  const summary = stringList(named.summary, 8, 240);
  const nextFocus = stringList(named.nextFocus, 6, 200);
  const lesson: Record<string, unknown> = {
    ...(title ? { title } : {}),
    ...(objective ? { objective } : {}),
    ...(overview ? { overview } : {}),
    sections,
  };
  // Örneğin givens/steps yapısı bilerek taşınmıyor: ekran adımlar varken
  // çözüm metnini gizliyor, sayı ve aritmetik denetimi ise yalnızca
  // prompt/solution'a bakıyor. Denetlenmemiş adımı öğrenciye gösterme.
  if (example) lesson.example = example;
  if (commonMistake) lesson.commonMistake = commonMistake;
  if (infoCheck) lesson.infoCheck = infoCheck;
  if (summary?.length) lesson.summary = summary;
  if (nextFocus?.length) lesson.nextFocus = nextFocus;
  // findError/numericalCheck yalnızca kendi şeklinde gelir; example/commonMistake
  // gibi eski alan adlarıyla normalize edilecek bir geçmişleri yok — olduğu gibi
  // taşınmazsa ders kalite kapısının kendi alanları prepareLessonDraft'tan sonra
  // sessizce kaybolur.
  if (named.findError && typeof named.findError === "object") {
    lesson.findError = named.findError;
  }
  if (named.numericalCheck && typeof named.numericalCheck === "object") {
    lesson.numericalCheck = named.numericalCheck;
  }
  return lesson;
}

function sectionHasAnswer(section: Record<string, unknown> | undefined): boolean {
  const check = asLessonRecord(section?.check);
  if (!check) return false;
  const prompt = typeof check.prompt === "string" ? check.prompt.trim() : "";
  if (prompt.length < 8) return false;
  const options = Array.isArray(check.options) ? check.options : [];
  const index = check.answerIndex;
  if (typeof index === "number" && typeof options[index] === "string" && String(options[index]).trim()) {
    return true;
  }
  return typeof check.answer === "string" && check.answer.trim().length >= 2;
}

/** En az bir kavram bölümü ve yanıtlı bir kontrol. İsteğe bağlı alanlar sayılmaz. */
export function lessonHasTeachingCore(raw: unknown): boolean {
  const named = asLessonRecord(normalizeLessonShape(raw));
  if (!named || !Array.isArray(named.sections)) return false;
  const sections = named.sections.filter((section) => {
    const row = asLessonRecord(section);
    const body = typeof row?.body === "string" ? row.body.trim() : "";
    const heading = typeof row?.heading === "string" ? row.heading.trim() : "";
    return heading.length >= 2 && body.length >= 20;
  }) as Record<string, unknown>[];
  if (!sections.length) return false;
  if (sections.some(sectionHasAnswer)) return true;
  const info = asLessonRecord(named.infoCheck);
  const prompt = typeof info?.prompt === "string" ? info.prompt.trim() : "";
  const answer = typeof info?.answer === "string" ? info.answer.trim() : "";
  return prompt.length >= 8 && answer.length >= 2 && foldTr(prompt) !== foldTr(answer);
}

/** Hangi alanın eksik ya da bozuk olduğunu söyler. Çekirdek olanlar dersi düşürür. */
export function describeLessonShapeGaps(raw: unknown): LessonShapeGap[] {
  const named = asLessonRecord(normalizeLessonShape(raw));
  const gaps: LessonShapeGap[] = [];
  if (!named) {
    return [{ field: "lesson", problem: "JSON nesnesi değil", core: true }];
  }
  if (typeof named.title !== "string" || named.title.trim().length < 2) {
    gaps.push({ field: "title", problem: "başlık yok", core: false });
  }
  const sections = Array.isArray(named.sections) ? named.sections : [];
  const real = sections.filter((section) => {
    const row = asLessonRecord(section);
    return typeof row?.body === "string" && row.body.trim().length >= 20;
  });
  if (!real.length) {
    gaps.push({ field: "sections", problem: "metinli kavram bölümü yok", core: true });
  }
  const hasQuestion = lessonHasTeachingCore({ ...named, sections: real.length ? real : sections });
  if (!hasQuestion) {
    gaps.push({
      field: "sections.check",
      problem: "yanıtlı kontrol sorusu yok (prompt + answerIndex veya infoCheck.answer)",
      core: true,
    });
  }
  if (!named.objective) gaps.push({ field: "objective", problem: "öğrenme hedefi yok", core: false });
  if (!named.overview) gaps.push({ field: "overview", problem: "genel bakış yok", core: false });
  if (!named.example) gaps.push({ field: "example", problem: "çözümlü örnek yok", core: false });
  if (!named.commonMistake) {
    gaps.push({ field: "commonMistake", problem: "yaygın hata yok", core: false });
  }
  if (!named.infoCheck) gaps.push({ field: "infoCheck", problem: "bilgi kontrolü yok", core: false });
  return gaps;
}

export function coerceLessonCosmetics(raw: unknown, keyTerms: string[] = []): unknown {
  const shaped = joinSplitSuperscriptsDeep(normalizeLessonShape(raw));
  if (!shaped || typeof shaped !== "object" || Array.isArray(shaped)) return shaped;
  const row = { ...(shaped as Record<string, unknown>) };
  for (const key of ["title", "objective", "overview"] as const) {
    row[key] = normalizeLessonField(row[key]);
  }
  if (row.example && typeof row.example === "object" && !Array.isArray(row.example)) {
    const example = { ...(row.example as Record<string, unknown>) };
    example.prompt = normalizeLessonField(example.prompt);
    example.solution = normalizeLessonField(example.solution);
    // Kural metnindeki "Sonuç: … birimle" kalıbı aynen kopyalanıyordu:
    // "Sonuç: 3² = 9 birimle". Satır sonundaki tek başına "birimle" atılır.
    if (typeof example.solution === "string") {
      example.solution = example.solution.replace(/\s+birimle(?=\s*(?:[.\n]|$))/gi, "");
    }
    row.example = example;
  }
  if (row.commonMistake && typeof row.commonMistake === "object" && !Array.isArray(row.commonMistake)) {
    const mistake = { ...(row.commonMistake as Record<string, unknown>) };
    mistake.claim = normalizeLessonField(mistake.claim);
    mistake.correction = normalizeLessonField(mistake.correction);
    row.commonMistake = mistake;
  }
  const sections = Array.isArray(row.sections)
    ? row.sections.map((section) => {
        if (!section || typeof section !== "object" || Array.isArray(section)) return section;
        const item = { ...(section as Record<string, unknown>) };
        if (typeof item.heading === "string") item.heading = normalizeMathNotation(item.heading);
        if (typeof item.body === "string") item.body = normalizeMathNotation(item.body);
        if (typeof item.heading === "string" && typeof item.body === "string") {
          item.body = boldExistingTerm(item.heading, item.body, keyTerms).slice(0, 2500);
        }
        return item;
      })
    : row.sections;
  row.sections = sections;
  const firstBody = Array.isArray(sections)
    ? (sections
        .map((section) =>
          section && typeof section === "object"
            ? String((section as { body?: unknown }).body ?? "")
            : "",
        )
        .find((body) => body.trim().length >= 20) ?? "")
    : "";
  const overview = typeof row.overview === "string" ? row.overview.trim() : "";
  if (overview.length < 20 && firstBody) row.overview = overviewFromBody(firstBody);
  const objective = typeof row.objective === "string" ? row.objective.trim() : "";
  const summary = Array.isArray(row.summary)
    ? row.summary.filter((item) => typeof item === "string" && item.trim().length >= 2)
    : [];
  if (summary.length < 2) {
    const fromOverview = typeof row.overview === "string" ? row.overview.trim().slice(0, 160) : "";
    if (fromOverview.length >= 2 && objective.length >= 2) row.summary = [fromOverview, objective];
  }
  const focus = Array.isArray(row.nextFocus)
    ? row.nextFocus.filter((item) => typeof item === "string" && item.trim().length >= 2)
    : [];
  if (!focus.length && objective.length >= 2) {
    row.nextFocus = [objective.slice(0, 180)];
  }
  const info = row.infoCheck;
  const infoOk =
    info &&
    typeof info === "object" &&
    typeof (info as { prompt?: unknown }).prompt === "string" &&
    (info as { prompt: string }).prompt.trim().length >= 8 &&
    typeof (info as { answer?: unknown }).answer === "string" &&
    (info as { answer: string }).answer.trim().length >= 4;
  if (!infoOk && Array.isArray(sections)) {
    for (const section of sections) {
      const check =
        section && typeof section === "object"
          ? (section as { check?: { prompt?: string; options?: string[]; answerIndex?: number } }).check
          : undefined;
      if (!check?.prompt || check.prompt.trim().length < 8 || !Array.isArray(check.options)) continue;
      const answer = check.options[check.answerIndex ?? 0] ?? check.options[0];
      if (typeof answer !== "string" || answer.trim().length < 4) continue;
      row.infoCheck = {
        prompt: check.prompt.trim().slice(0, 240),
        answer: answer.trim().slice(0, 240),
      };
      break;
    }
  }
  return row;
}

/** Şema geçerse şablon başlıklarını ayıkla. Üretim kapısı bundan sonra bakar. */
export function prepareLessonDraft(raw: unknown, keyTerms: string[] = []): LessonV2 | null {
  try {
    const { body, reviews } = splitReviews(coerceLessonCosmetics(raw, keyTerms));
    const parsed = lessonV2Schema.safeParse(body).data;
    if (!parsed) return null;
    const withReviews: LessonV2 = {
      ...parsed,
      sections: parsed.sections.map((section, index) => {
        const review = looseReview(reviews[index]);
        if (!section.check || !review) return section;
        return { ...section, check: { ...section.check, review } };
      }),
    };
    return sanitizeReviewVariants(dropScaffoldSections(withReviews));
  } catch {
    const parsed = lessonV2Schema.safeParse(raw).data;
    return parsed ? sanitizeReviewVariants(dropScaffoldSections(parsed)) : null;
  }
}

/**
 * Geçersiz tekrar varyantını saklama. Yeni şık veya orijinal cümle,
 * dersin kendisini düşürmeden atılır.
 */
export function sanitizeReviewVariants(lesson: LessonV2): LessonV2 {
  return {
    ...lesson,
    sections: lesson.sections.map((section) => {
      const check = section.check;
      if (!check?.review) return section;
      // review yalnızca çoktan seçmeli/doğru-yanlış şıkları için anlamlı;
      // sayısal/açık uçlu/hatayı bul kontrolünde acceptReviewVariant'ın
      // beklediği şekil yok.
      if (
        (check.type !== "mcq" && check.type !== "trueFalse") ||
        !check.options ||
        check.answerIndex == null
      ) {
        return section;
      }
      if (acceptReviewVariant({ ...check, type: check.type, options: check.options, answerIndex: check.answerIndex })) {
        return section;
      }
      // Yalnız tekrar atılır; şık gerekçeleri ve "doğrusu" kalır (20 Ekim 2026: yalnız kök tekrar artık
      // reddediliyor, eskiden burada sorunun öbür alanları da gidiyordu).
      const { review: _review, ...rest } = check;
      void _review;
      return { ...section, check: rest };
    }),
  };
}

export function dropScaffoldSections<T extends { sections: { heading: string }[] }>(
  lesson: T,
): T {
  const concepts = lesson.sections.filter((s) => !isScaffoldHeading(s.heading));
  if (concepts.length === lesson.sections.length) return lesson;
  if (concepts.length < 2) return lesson;
  // "Bilgi Kontrolü" bölümü düşerken sorusu da gidiyordu; çoğu zaman
  // dersin en iyi çoktan seçmelisi oydu. Sorusu olmayan en yakın önceki
  // kavram bölümüne taşınır. Boş yer yoksa soru da düşer.
  const kept = lesson.sections.map((section) => ({ ...section })) as (T["sections"][number] & {
    check?: unknown;
  })[];
  const scaffold = new Set(kept.filter((s) => isScaffoldHeading(s.heading)));
  kept.forEach((section, index) => {
    if (!scaffold.has(section) || !section.check) return;
    const before = kept.slice(0, index).reverse();
    const after = kept.slice(index + 1);
    const host = [...before, ...after].find((other) => !scaffold.has(other) && !other.check);
    if (host) host.check = section.check;
  });
  return { ...lesson, sections: kept.filter((section) => !scaffold.has(section)) };
}

/** Deterministic lesson pedagogy checks (structure → pedagogy). */
export function validateLessonPedagogy(
  raw: unknown,
  options: { minSections?: number; sourceExcerpt?: string } = {},
): string[] {
  const parsed = lessonV2Schema.safeParse(raw);
  if (!parsed.success) {
    return ["Ders v2 şemasını karşılamıyor (hedef, bölümler, örnek, yaygın hata, bilgi kontrolü)."];
  }
  const lesson = parsed.data;
  const issues: string[] = [];
  if (lesson.overview && wallOfText(lesson.overview)) {
    issues.push("Genel bakış çok uzun; kısa tut.");
  }
  // İstenen alt sınır ikidir; kaynak omurgası daha uzunsa o kadar.
  // Tek başına bölüm sayısı dersi düşürmez — yayım kapısı bu cümleyi eler.
  const minSections = options.minSections ?? 2;
  if (lesson.sections.length < minSections) {
    issues.push(
      `Ders en az ${minSections} bölüm istiyor; konunun kavramlarını ayır.`,
    );
  }
  // Başlık, o bölümde ne öğretildiğini söylemeli; şablonun adını değil.
  const scaffold = lesson.sections.filter((s) => isScaffoldHeading(s.heading));
  if (scaffold.length) {
    issues.push(
      `Bölüm başlığı şablon adı: ${scaffold.map((s) => s.heading).join(", ")} — konuyu adlandır.`,
    );
  }

  // "X konusunu öğren." bir hedef değil, başlığın kopyası.
  const titleFolded = foldTr(lesson.title);
  const objectiveFolded = foldTr(lesson.objective ?? "");
  if (lesson.objective && objectiveFolded.includes(titleFolded)) {
    // Başlık çıkınca geriye kalan: gerçek bir hedef mi, yoksa "…konusunu
    // öğren" gibi kalıp mı?
    const rest = objectiveFolded.replace(titleFolded, "").trim();
    const stock = /^(konusunu|konusu|konuyu|yi|yu)?\s*(ogren|anla|kavra|incele|calis)/.test(
      rest,
    );
    if (stock || rest.replace(/[^a-z]/g, "").length < 12) {
      issues.push("Öğrenme hedefi başlığı tekrarlıyor; ne yapabilir olacağını yaz.");
    }
  }
  // İçi boş genel bakışın işareti açılış cümlesi değil, EDİLGEN GELECEK:
  // "açıklanacak", "pekiştirilecektir" dersi tarif eder, konuyu anlatmaz.
  // Önceki hâli "bu derste" ile başlayan her şeyi reddediyordu; oysa
  // "Bu derste aşı takvimini yaşa göre okumayı öğreneceksin" iyi bir
  // genel bakış ve o da eleniyordu.
  if (
    lesson.overview &&
    /(aciklanacak|anlatilacak|ele alinacak|pekistirilecek|incelenecek|islenecek)/.test(
      foldTr(lesson.overview),
    )
  ) {
    issues.push("Genel bakış dersi tarif ediyor; konunun özünü bir cümlede ver.");
  }

  // Tek soruluk ders kavramı yoklamıyor. Üç kavram varsa en az üç kontrol.
  // Aynı üretim çağrısının ikinci taslağı bunu düzeltir; yeni bir ücret yok.
  const conceptCount = lesson.sections.filter((section) => !isScaffoldHeading(section.heading)).length;
  const checks = lesson.sections.filter((section) => section.check).length;
  if (conceptCount >= 3 && checks < 3) {
    issues.push("En az 3 kontrol sorusu olmalı; her kavram kendi sorusunu taşısın.");
  }

  // Anahtar terim işaretlenmemiş ders, sınav öncesi taranamıyor. Kural
  // set bazında: her bölümde terim aramak yerine dersin genelinde en az
  // birkaç tanesi işaretli olsun.
  const boldTerms = lesson.sections.reduce(
    (sum, s) => sum + (s.body.match(/\*\*[^*\n]{2,60}\*\*/g)?.length ?? 0),
    0,
  );
  if (boldTerms < 2) {
    issues.push(
      "Anahtar terimler işaretlenmemiş; sınavda çıkacak terimleri **iki yıldız** arasına al.",
    );
  }

  // Çizim isteğe bağlı ama varsa okunabilir olmalı: etiketsiz bir şema
  // öğrenciye hangi parçanın ne olduğunu söylemiyor.
  for (const section of lesson.sections) {
    if (!section.diagram) continue;
    for (const issue of diagramIssues(section.diagram)) {
      issues.push(`${section.heading}: ${issue}`);
    }
  }

  const mathTexts = [
    lesson.overview ?? "",
    ...lesson.sections.map((s) => s.body),
    lesson.example?.prompt ?? "",
    lesson.example?.solution ?? "",
    lesson.commonMistake?.correction ?? "",
  ];
  if (mathTexts.some(brokenSuperscript)) {
    issues.push(
      "Üs bölünmüş (ör. 2³+⁴): üssün tamamını üst simgeyle yaz ya da sonucu hesapla.",
    );
  }

  for (const section of lesson.sections) {
    if (wallOfText(section.body)) {
      issues.push(`Bölüm duvar metin: ${section.heading}`);
    }
    // Kontrolün bütünlüğü (dolgu şık, cevap indeksi, tekrar) artık
    // blockingLessonIssues'ta; oradan aşağıda ekleniyor.
  }
  if (
    lesson.commonMistake &&
    lesson.commonMistake.claim === lesson.commonMistake.correction
  ) {
    issues.push("Yaygın hata ile düzeltme aynı olamaz.");
  }
  if (lesson.example && isPromptEcho(lesson.example.solution, lesson.example.prompt)) {
    issues.push("Çözümlü örnek çözüm kutusu sorunun kopyası / kırpığı.");
  }
  if (!(lesson.objective ?? "").trim()) {
    issues.push("Öğrenme hedefi zorunlu.");
  }
  issues.push(...lessonFluencyIssues(lesson));
  issues.push(...lessonSummaryIssues(lesson));
  issues.push(...lessonCoverageIssues(lesson));
  if (lesson.example) {
    issues.push(
      ...auditQuantitative({
        example: lesson.example,
        sections: lesson.sections.map((section) => section.body),
      }),
    );
  }
  if (options.sourceExcerpt?.trim()) {
    const asserted = [
      lesson.overview ?? "",
      ...lesson.sections.map((section) => section.body),
      lesson.example?.solution ?? "",
      lesson.commonMistake?.correction ?? "",
      ...(lesson.summary ?? []),
    ].join("\n");
    issues.push(...unsupportedAbsoluteClaims(asserted, options.sourceExcerpt));
  }
  return [...issues, ...blockingLessonIssues(lesson)];
}

function lessonFluencyIssues(lesson: LessonV2): string[] {
  const texts = [
    lesson.overview ?? "",
    ...lesson.sections.map((section) => section.body),
    lesson.example?.prompt ?? "",
    lesson.example?.solution ?? "",
    lesson.commonMistake?.correction ?? "",
    ...(lesson.summary ?? []),
    ...lesson.sections.flatMap((section) =>
      section.check ? [section.check.prompt, section.check.explanation] : [],
    ),
  ];
  const issues: string[] = [];
  for (const text of texts) {
    for (const message of turkishSurfaceIssues(text)) {
      issues.push(message);
      break;
    }
  }
  for (const section of lesson.sections) {
    const check = section.check;
    if (!check || check.type !== "trueFalse") continue;
    if (isEchoOfPriorText(check.prompt, [section.body, lesson.overview ?? ""])) {
      issues.push(`Kontrol ders cümlesinin kopyası: ${section.heading}`);
    }
  }
  for (const section of lesson.sections) {
    if (!section.check) continue;
    for (const message of optionWhyUniqueIssues(section.check)) {
      issues.push(`${section.heading}: ${message}`);
    }
  }
  return [...new Set(issues)];
}

function lessonSummaryIssues(lesson: LessonV2): string[] {
  const issues: string[] = [];
  const summary = lesson.summary ?? [];
  if (summary.length < 3 || summary.length > 5) {
    issues.push("Özet 3 ile 5 madde arasında olmalı.");
  }
  const prior = [lesson.overview ?? "", ...lesson.sections.map((section) => section.body)];
  for (const point of summary) {
    if (isContextlessFragment(point)) {
      issues.push("Özet maddesi tek başına anlaşılmıyor.");
    }
    if (isCopiedFromPrior(point, prior)) {
      issues.push("Özet ders cümlesinin kopyası.");
    }
  }
  if (lesson.commonMistake) {
    const summaryStems = contentStems(summary.join(" "));
    const ruleStems = contentStems(
      `${lesson.commonMistake.claim} ${lesson.commonMistake.correction}`,
    );
    if (!stemsOverlap(summaryStems, ruleStems)) {
      issues.push("Özet ana kuralı veya en sık hatayı içermiyor.");
    }
  }
  return [...new Set(issues)];
}

function lessonCoverageIssues(lesson: LessonV2): string[] {
  const types = new Set<string>();
  for (const section of lesson.sections) {
    if (section.check?.type) types.add(section.check.type);
  }
  if (lesson.infoCheck?.prompt) types.add("explain");
  if (lesson.findError?.prompt) types.add("findError");
  if (lesson.numericalCheck?.prompt) types.add("numerical");
  const issues: string[] = [];
  // En az 3 farklı tür (kısa derste en az 2). Zorla numerical eklenmez.
  const floor = lesson.sections.length >= 5 ? 3 : 2;
  if (types.size < floor && types.size > 0) {
    issues.push(`Kontrol türü çeşitliliği yetersiz: ${types.size} (en az ${floor}).`);
  }
  const blob = [
    lesson.overview,
    ...lesson.sections.map((section) => section.body),
    lesson.example?.prompt ?? "",
    lesson.example?.solution ?? "",
  ].join("\n");
  if (isQuantitativeContext(blob) && !types.has("numerical")) {
    issues.push("Sayısal konuda hesap kontrolü yok.");
  }
  return issues;
}

function isSectionCountIssue(issue: string): boolean {
  const folded = foldTr(issue);
  return /en az \d+/.test(folded) && /bolum/.test(folded);
}

function solutionIsJustified(solution: string): boolean {
  const folded = foldTr(solution);
  if (folded.length < 24) return false;
  return /cunku|bu yuzden|dolayisiyla|yani|adim|once|sonra/.test(folded);
}

function quantityOption(option: string): boolean {
  const text = option.trim();
  // "3⁵", "2⁻²", "10⁸": üslü sayı da sayı şıkkıdır.
  if (/^-?\d+(?:[.,]\d+)?[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+$/.test(text)) return true;
  return /^-?\d+(?:[.,]\d+)?(?:\s*[A-Za-z°µ/%³²·.]+)?$/.test(text);
}

/**
 * Her yanlış şık kendi gerekçe satırında çürütülüyor mu?
 *
 * Kapı çürütmeyi yalnızca `explanation` içinde arıyordu. Model ise onu
 * şık başına `optionWhy` satırlarına yazıyor ("3⁶ yanlış: üsler çarpılmaz")
 * ve ekran bu satırı öğrencinin seçtiği şıkkın altında gösteriyor. 29
 * Eylül'de belgesiz derste iki çoktan seçmeli de bu yüzden düştü; yerlerine
 * ders cümlesinin kopyası doğru/yanlış soruları geldi.
 */
function optionWhyRefutes(check: SectionCheck): boolean {
  if (!check.options || check.answerIndex == null) return false;
  if (check.optionWhy?.length !== check.options.length) return false;
  const reasons = check.optionWhy
    .filter((_, index) => index !== check.answerIndex)
    .map((line) => foldTr(line).replace(/\s+/g, " ").trim());
  return reasons.every((line) => line.length >= 12) && new Set(reasons).size === reasons.length;
}

function sectionCheckTeaches(check: SectionCheck): boolean {
  const explanation = foldTr(check.explanation);
  if (explanation.length < 12) return false;
  if (check.type === "trueFalse") {
    return explanation !== foldTr(check.prompt);
  }
  // numerical/explain şıksızdır; açıklama uzunluğu zaten yukarıda süzüldü.
  if (!check.options || check.answerIndex == null) return true;
  if (check.answerIndex < 0 || check.answerIndex >= check.options.length) return false;
  if (optionWhyRefutes(check)) return true;
  // "-6 kJ" gibi kısa sayı şıklarında çeldirici sözcük yoktur.
  // Açıklama doğru değeri hesaplıyorsa soru öğretir.
  if (check.options.length >= 3 && check.options.every(quantityOption)) {
    const digits = (check.options[check.answerIndex] ?? "").replace(/\D/g, "");
    if (digits.length >= 1 && explanation.replace(/\D/g, "").includes(digits)) return true;
  }
  const correctTokens = new Set(
    foldTr(check.options[check.answerIndex] ?? "")
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  );
  return check.options.some((option, index) => {
    if (index === check.answerIndex) return false;
    return foldTr(option)
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 3 && !correctTokens.has(token))
      .some((token) => explanation.includes(token));
  });
}

/**
 * Ders üretim kapısı. İstenen hedef en az iki kavram bölümüdür; kaynak
 * daha uzunsa o kadar. Bölüm sayısı tek başına reddetmez.
 */
export function validateLessonV2(
  raw: unknown,
  options: { minSections?: number } = {},
): string[] {
  const prepared = prepareLessonDraft(raw) ?? raw;
  const issues = validateLessonPedagogy(prepared, options);
  const lesson = lessonV2Schema.safeParse(prepared).data;
  if (!lesson) return issues;
  const floor = options.minSections ?? 2;
  if (lesson.sections.length < floor && !issues.some((issue) => issue.includes("en az"))) {
    issues.push(`Ders en az ${floor} kavram bölümü istiyor.`);
  }
  if ((lesson.overview ?? "").trim().length > 400) {
    issues.push("Genel bakış 400 karakteri aşıyor; konunun özünü kısa yaz.");
  }
  if (lesson.example && lesson.example.solution.trim() === lesson.example.prompt.trim()) {
    issues.push("Çözüm, sorunun tekrarı olamaz; adım ve gerekçe yaz.");
  } else if (lesson.example && !solutionIsJustified(lesson.example.solution)) {
    issues.push("Çözüm adım adım ve gerekçeli olmalı; yalnızca sonucu yazma.");
  }
  if (
    lesson.infoCheck &&
    foldTr(lesson.infoCheck.answer) === foldTr(lesson.infoCheck.prompt)
  ) {
    issues.push("Bilgi kontrolünün yanıtı sorunun tekrarı olamaz.");
  }
  for (const section of lesson.sections) {
    if (!/\*\*[^*\n]{2,60}\*\*/.test(section.body)) {
      issues.push(
        `Anahtar terim koyu değil: ${section.heading}. Sınav terimini **iki yıldız** arasına al.`,
      );
    }
    if (!section.check) {
      issues.push(
        `Bölümün kontrolü yok: ${section.heading}. DOĞRU MU YANLIŞ veya HIZLI SINAV ekle.`,
      );
      continue;
    }
    if (!sectionCheckTeaches(section.check)) {
      issues.push(
        `Kontrol açıklaması yanlış seçeneği çürütmüyor: ${section.heading}.`,
      );
    }
  }
  return issues;
}

function sectionCheckPublishable(check: SectionCheck): boolean {
  if (!sectionCheckTeaches(check)) return false;
  if (!check.options || check.answerIndex == null) return true;
  if (check.answerIndex < 0 || check.answerIndex >= check.options.length) return false;
  const normalized = check.options.map((option) => option.trim().toLocaleLowerCase("tr"));
  if (new Set(normalized).size !== normalized.length) return false;
  if (normalized.some((option) => option === "hiçbiri" || option === "hepsi")) return false;
  if (check.type === "trueFalse" && check.options.length !== 2) return false;
  return true;
}

/**
 * Öğretmeyen ya da şıkkı bozuk kontrol çıkarılır. Ders kalır.
 * Kalan kontrol sayısı eşiğin altındaysa `lessonPublishIssues` reddeder.
 */
export function publishLessonDraft(
  raw: unknown,
  options: { keyTerms?: string[] } = {},
): LessonV2 | null {
  const prepared = prepareLessonDraft(raw, options.keyTerms ?? []);
  if (!prepared) return null;
  // Cevap anahtarı hesapla çelişen soru hiçbir yoldan geri gelmez:
  // "(3⁴)²" için 3¹²'yi doğru sayan soru canlıda öğrenciye gitti.
  const wrongKey = (check: SectionCheck) =>
    exponentKeyWrong(check) === true || mathKeyWrong(check) === true || mathOptionsAmbiguous(check);
  const sections = prepared.sections.map((section) => {
    if (!section.check || (sectionCheckPublishable(section.check) && !wrongKey(section.check))) return section;
    const rest = { ...section };
    delete rest.check;
    return rest;
  });
  /*
    Açıklaması çeldiriciyi adıyla çürütmeyen ama şıkları gerçek yanılgı
    olan çoktan seçmeli, düşünce yerine gelen şeyden iyidir: ders üç
    kontrolün altında kalınca ensureThreeChecks boşluğu ders cümlesinin
    kopyası doğru/yanlış sorularıyla dolduruyor (29 Eylül, belgesiz ders).
    Üçe kadar yapısı sağlam çoktan seçmeli geri konur. Zayıf doğru/yanlış
    geri konmaz: zayıf doğru/yanlış tam olarak o kopya sorudur.
  */
  const restored = sections.slice();
  const target = Math.min(3, prepared.sections.filter((section) => section.check).length);
  let count = restored.filter((section) => section.check).length;
  prepared.sections.forEach((section, index) => {
    if (count >= target || restored[index]?.check || !section.check) return;
    if (!structurallySoundChoice(section.check) || wrongKey(section.check)) return;
    restored[index] = section;
    count += 1;
  });
  // Hepsi düştüyse birini geri koy: sıfır kontrol dersi boşaltır.
  if (!count) {
    const fallback = prepared.sections.findIndex((section) => section.check && !wrongKey(section.check));
    if (fallback >= 0) restored[fallback] = prepared.sections[fallback];
  }
  return { ...prepared, sections: restored };
}

function structurallySoundChoice(check: SectionCheck): boolean {
  if (check.type !== "mcq" || !check.options || check.options.length < 3) return false;
  if (check.answerIndex == null || check.answerIndex < 0 || check.answerIndex >= check.options.length) {
    return false;
  }
  // "Doğru yanıt budur." gerekçe değildir; geri konan soru en azından
  // kuralı söylemeli ("taban aynıysa çarpmada üsler toplanır …").
  if (check.explanation.trim().split(/\s+/).length < 6) return false;
  const normalized = check.options.map((option) => option.trim().toLocaleLowerCase("tr"));
  if (new Set(normalized).size !== normalized.length) return false;
  return !normalized.some((option) => option === "hiçbiri" || option === "hepsi");
}

/**
 * Yayına gidecek dersin kapısı. Tek bir zayıf kontrol dersi düşürmez;
 * ikincisi zorunlu değildir, en az bir kontrol kalır.
 * LaTeX düz yazıma çevrilir, çözümü tek cümle olan örnek dersi düşürmez.
 * Şema, bölünmüş üs ve doldurulamayan zorunlu alan hâlâ düşürür.
 */
function publishIssueBlocks(issue: string): boolean {
  const folded = foldTr(issue);
  if (/us bolun/.test(folded)) return true;
  if (/secenek disinda|secenekleri tekrar|dolgu sik|iki secenekli olmali/.test(folded)) return true;
  if (/cekirdegi yok/.test(folded)) return true;
  /**
   * Hiç kontrol kalmadıysa ders düşer. Üç kavramda üçüncü sorunun
   * eksikliği dersi düşürmez: soru eksik kalabilir, ders kalır.
   * Pedagoji notu (`En az 3 kontrol sorusu`) durur; yayın kapısı yutmaz.
   */
  if (/kontrol sorusu/.test(folded) && !/en az 3/.test(folded)) return true;
  return false;
}

function formatShapeGaps(gaps: LessonShapeGap[], coreOnly: boolean): string {
  const picked = coreOnly ? gaps.filter((gap) => gap.core) : gaps;
  return picked.map((gap) => `${gap.field} (${gap.problem})`).join("; ");
}

export function lessonPublishIssues(
  raw: unknown,
  options: { minSections?: number; keyTerms?: string[] } = {},
): string[] {
  const published = publishLessonDraft(raw, { keyTerms: options.keyTerms });
  if (!published) {
    const gaps = describeLessonShapeGaps(raw);
    console.error("lesson_schema_gaps", {
      missing: gaps.map((gap) => `${gap.field}: ${gap.problem}`),
    });
    const core = formatShapeGaps(gaps, true);
    if (core) return [`Ders v2 çekirdeği yok: ${core}.`];
    const all = formatShapeGaps(gaps, false);
    return [`Ders v2 çekirdeği yok: ${all || "bölüm metni ve yanıtlı soru yok"}.`];
  }
  const issues = validateLessonV2(published, options).filter(
    (issue) =>
      !issue.includes("kontrolü yok") &&
      !issue.includes("çürütmüyor") &&
      !issue.includes("Anahtar terim koyu değil") &&
      !issue.includes("Anahtar terimler işaretlenmemiş") &&
      !issue.includes("adım adım ve gerekçeli") &&
      !issue.includes("Ham LaTeX") &&
      !issue.includes("Kod gibi değişken adı") &&
      !isSectionCountIssue(issue),
  );
  const teaching =
    published.sections.filter((section) => section.check).length +
    (published.infoCheck?.prompt && published.infoCheck.answer ? 1 : 0);
  if (teaching < 1) {
    issues.push("En az 1 kontrol sorusu ve yanıtı kalmalı; öğretmeyenler çıkarıldı.");
  }
  // Onarılabilir ama yayın engeli değil: kimlik uyarıları raporda kalsın diye
  // validateLessonPedagogy içinde durur; burada publish kapısı yutmaz.
  return issues.filter(publishIssueBlocks);
}

/**
 * Yayına asla çıkmaması gereken kusurlar.
 *
 * `validateLessonPedagogy` her şeyi topluyor ve taslağı yeniden yazdırmak
 * için doğru araç. Ama hiçbir taslak geçmezse elimizdeki en iyi taslakla
 * devam ediyoruz (#34) — yoksa öğrencinin okuyacak bir şeyi kalmıyor. O
 * yedek canlıda şunu geçirdi:
 *
 *   - "Hepsi" şıkkı (dolgu, elemesi bedava)
 *   - soru PI soruyor, şıklar LI: cevaplanamaz
 *   - ders metninde ham LaTeX: \( C_u = \frac{D_{60}}{D_{10}} \)
 *
 * Başlığın adı hoş olmaması ile sorunun cevaplanamaz olması aynı şey
 * değil. Birincisi kusurlu ders, ikincisi yanlış ders. Yedek yalnızca
 * birincisini geçirebilir.
 */
export function blockingLessonIssues(raw: unknown): string[] {
  const parsed = lessonV2Schema.safeParse(raw);
  if (!parsed.success) return ["Ders v2 şemasını karşılamıyor."];
  const lesson = parsed.data;
  const issues: string[] = [];

  // Sınırlandırılmamış LaTeX ekranda ham kalır. $…$ / \(…\) içindeki serbest.
  const texts = [
    lesson.overview,
    ...lesson.sections.map((s) => s.body),
    lesson.example?.prompt,
    lesson.example?.solution,
    lesson.commonMistake?.correction,
  ].filter((item): item is string => typeof item === "string" && item.length > 0);
  if (texts.some((t) => hasUndelimitedLatex(t))) {
    issues.push("Ham LaTeX var; formülleri konuşulabilir Unicode ile yaz.");
  }
  if (texts.some(brokenSuperscript)) {
    issues.push("Üs bölünmüş; üssün tamamını üst simgeyle yaz.");
  }
  for (const text of texts) {
    for (const issue of mathIdentifierIssues(text, lesson.title)) {
      if (!issues.includes(issue)) issues.push(issue);
    }
  }

  for (const section of lesson.sections) {
    const check = section.check;
    if (!check) continue;
    const label = section.heading;
    const needsOptions = check.type === "mcq" || check.type === "trueFalse" || check.type === "findError";
    if (needsOptions && (!check.options || check.answerIndex == null)) {
      issues.push(`Kontrol seçenekleri eksik: ${label}`);
      continue;
    }
    if (!check.options || check.answerIndex == null) continue;
    if (check.answerIndex >= check.options.length || check.answerIndex < 0) {
      issues.push(`Kontrol cevabı seçenek dışında: ${label}`);
    }
    const normalized = check.options.map((o) => o.trim().toLocaleLowerCase("tr"));
    if (new Set(normalized).size !== normalized.length) {
      issues.push(`Kontrol seçenekleri tekrar ediyor: ${label}`);
    }
    if (normalized.some((o) => o === "hiçbiri" || o === "hepsi")) {
      issues.push(`Dolgu şık kullanılmış: ${label}`);
    }
    if (check.type === "trueFalse" && check.options.length !== 2) {
      issues.push(`Doğru/yanlış kontrolü iki seçenekli olmalı: ${label}`);
    }
  }
  return issues;
}

/**
 * Podcast bölüm adı, dinleyicinin duyduğu tek gezinme işareti.
 *
 * Buradaki kontrol eskiden evre adlarını ARIYORDU; model de en kolay yolu
 * seçip bölümlere "TANIM / NEDEN / ÖRNEK / YAYGIN HATA / ÖZET" adını verdi.
 * Zemin podcast'inde dinleyici beş başlıktan hiçbirinde konunun adını
 * duymuyordu. Evre sırası dursun, adı görünmesin: başlık kavramı söylemeli.
 */
export function validatePodcastPedagogy(
  input: { title?: string; chapters: PodcastChapter[] | { title: string; lines: { text: string }[] }[] },
): string[] {
  const issues: string[] = [];
  const chapters = input.chapters ?? [];
  if (chapters.length < 4) {
    issues.push("Podcast en az 4 bölüm olmalı (tanım → neden → örnek → hata → özet akışı).");
  }
  const scaffold = chapters.filter((c) => isScaffoldHeading(c.title ?? ""));
  if (scaffold.length) {
    issues.push(
      `Bölüm başlığı şablon adı: ${scaffold.map((c) => c.title).join(", ")} — o bölümde konuşulan kavramı adlandır.`,
    );
  }
  const advice: string[] = [];
  for (const chapter of chapters) {
    if (!chapter.lines?.length) {
      issues.push(`Boş bölüm: ${chapter.title || "?"}`);
      continue;
    }
    for (const line of chapter.lines) {
      if (/\^|\\frac|\$\$/.test(line.text)) {
        issues.push("Formül konuşulabilir Unicode olmalı; LaTeX yok.");
      }
      // Sesli okunduğunda "2 üssü 3 artı 4" duyulur; kastedilen 2⁽³⁺⁴⁾ ise
      // öğrenci yanlış formülü duyar.
      if (brokenSuperscript(line.text)) {
        issues.push("Üs bölünmüş; üssün tamamı üst simge olmalı ya da hesaplanmalı.");
      }
      if (emptyMistake(line.text)) advice.push(line.text);
      for (const message of turkishSurfaceIssues(line.text)) {
        issues.push(message);
      }
    }
  }
  // Tek bir öğüt cümlesi podcast'i bozmuyor; sorun bölümün TAMAMININ öğüde
  // dönmesiydi (zemin podcast'inde üç maddenin üçü de böyleydi). Her satırı
  // ayrı ayrı reddetmek üretimi tümden düşürdü: bir podcast üst üste
  // iki denemede "oluşturulamadı" verdi, çünkü tek cümlenin takılması bütün
  // taslağı çöpe atıyordu.
  if (advice.length >= 2) {
    issues.push(
      `Yaygın hata değil, öğüt: ${advice.map((t) => `"${t}"`).join(" ")} — öğrencinin gerçekten yaptığı yanlış adımı söyle.`,
    );
  }
  return issues;
}

/**
 * "Yaygın hata" diye sunulan ama hata olmayan cümle.
 *
 * Zemin podcast'inde üç maddenin üçü de böyleydi: "Dane boyu dağılımını
 * anlamadan zemin sınıflandırması yapmak yanlıştır." Bu bir hata değil,
 * "dikkatli ol" öğüdü — dinleyici neyi yanlış yaptığını öğrenmiyor.
 * Gerçek hata somut olur: hangi değeri, hangi yerine koyuyor.
 */
export function emptyMistake(text: string): boolean {
  const folded = foldTr(text);
  const advice =
    /(anlamadan|bilmeden|dikkate almadan|goz ardi et|onemsemem|hesaba katmadan)/.test(
      folded,
    );
  const verdict = /(yanlis|hatali|dogru degil|eksik olur|sorun yaratir)/.test(folded);
  // Somut bir dayanak (sayı ya da sembol) varsa öğüt değil, gerçek hatadır.
  const concrete = /[0-9]|[=<>±×÷√]/.test(text);
  return advice && verdict && !concrete;
}

/**
 * Flashcard completion under v2: finishing the deck is participation,
 * not exam mastery. Known marks are recorded separately for Stage 6.
 */
export function scoreFlashcardsV2(
  cardCount: number,
  answers: Record<string, unknown>,
): { score: number; total: number; knownCount: number; partialCount: number; masteryClaim: false } {
  // Kart puanı tam sayı: bilinen kart / kart sayısı (30 Ekim 2026, Paket I #7). Önceden "Zorlandım" 0,6
  // kredi sayılıyor, kayıt 68/80, sonuç ekranı 6.8/8 diyordu; yoldaki yüzde başka, ekrandaki x/y başka
  // sayıdan çıkıyordu. "Zorlandım" artık ayrı sayılır (kısmen) ve puana girmez: 5 Bildim + 3 Zorlandım = 5/8.
  // Sayım `answer-tally.ts` ile aynı karar: Bildim doğru, Zorlandım kısmen, Bilemedim yanlış.
  let knownCount = 0;
  let partialCount = 0;
  for (let i = 0; i < cardCount; i += 1) {
    const credit = cardAnswerCredit(answers[String(i)]);
    if (credit == null) continue;
    if (credit >= 1) knownCount += 1;
    else if (credit > 0) partialCount += 1;
  }
  return {
    score: knownCount,
    total: Math.max(1, cardCount),
    knownCount,
    partialCount,
    masteryClaim: false,
  };
}

export type LessonReviewCard = { front: string; back: string };

/**
 * Dersin kısa tekrarında kaçırılan soru, aralıklı tekrara varyantıyla gider.
 * Soru metni istemciden değil, saklı dersten kurulur.
 */
export function lessonMissDrafts(input: {
  lesson: Pick<LessonV2, "sections">;
  missedSectionIndexes: number[];
  topicLabel?: string | null;
  language?: MaterialLanguage;
}): MisconceptionDraft[] {
  const seen = new Set<number>();
  const out: MisconceptionDraft[] = [];
  for (const index of input.missedSectionIndexes) {
    if (!Number.isInteger(index) || seen.has(index)) continue;
    seen.add(index);
    const section = input.lesson.sections[index];
    const check = section?.check;
    // Tekrar sorusu yalnızca çoktan seçmeli/doğru-yanlış şıkları için kurulur.
    if (!check || (check.type !== "mcq" && check.type !== "trueFalse") || !check.options || check.answerIndex == null) {
      continue;
    }
    // Öğrencinin gördüğü ikinci soru (ders tekrarıyla aynı bayrak); kartın arkası o sorunun cevabı ve
    // açıklaması — yazarın tam öğesinde kendi açıklaması (20 Ekim 2026).
    const variant = reviewQuestionFor(
      { ...check, type: check.type, options: check.options, answerIndex: check.answerIndex },
      input.language ?? "tr",
      section.body,
      { sameFactOnly: true },
    );
    const correct = variant.options[variant.answerIndex]?.trim();
    if (!correct || !variant.prompt.trim()) continue;
    out.push({
      claim: section.heading,
      corrected: `${correct}. ${variant.explanation?.trim() || check.explanation}`.slice(0, 400),
      wrongType: "lesson_check_miss",
      sourceKind: "lesson_review",
      topicLabel: input.topicLabel ?? null,
      questionPreview: variant.prompt.slice(0, 300),
    });
  }
  return out.slice(0, 8);
}

/** Aralıklı tekrar destesinin sonuna eklenecek kartlar. Aynı yüz iki kez girmez. */
function reviewTopicKey(value: string | null | undefined): string {
  return (value ?? "").trim().toLocaleLowerCase("tr").replace(/\s+/g, " ");
}

/**
 * `topicLabel` verilirse yalnız o konunun dersinde kaçırılan sorular karta döner; konusu yazılmamış
 * satır da girmez. K4'te kaçırılan soru K5–K8'in kart düğümüne eklenmesin.
 */
export function cardsFromLessonReviews(
  rows: {
    question_preview?: string | null;
    questionPreview?: string | null;
    corrected?: string | null;
    claim?: string | null;
    source_kind?: string | null;
    sourceKind?: string | null;
    topic_label?: string | null;
    topicLabel?: string | null;
  }[],
  topicLabel?: string | null,
): LessonReviewCard[] {
  const cards: LessonReviewCard[] = [];
  const seen = new Set<string>();
  const wanted = reviewTopicKey(topicLabel);
  for (const row of rows) {
    const kind = row.sourceKind ?? row.source_kind;
    if (kind && kind !== "lesson_review") continue;
    if (wanted && reviewTopicKey(row.topicLabel ?? row.topic_label) !== wanted) continue;
    const front = (row.questionPreview ?? row.question_preview ?? "").trim();
    const back = (row.corrected ?? row.claim ?? "").trim();
    if (front.length < 8 || back.length < 2) continue;
    const key = front.toLocaleLowerCase("tr");
    if (seen.has(key)) continue;
    seen.add(key);
    cards.push({ front: front.slice(0, 280), back: back.slice(0, 400) });
  }
  return cards.slice(0, 8);
}

/**
 * Üretilmiş kartların indeksi bozulmasın diye tekrar kartları sona eklenir.
 * Başa koymak, kayıtlı cevabın başka karta yazılmasına yol açardı.
 */
export function appendLessonReviewCards<T extends { front: string }>(
  cards: T[],
  extra: LessonReviewCard[],
): Array<T | (LessonReviewCard & { difficulty: "hard" })> {
  const seen = new Set(cards.map((card) => card.front.trim().toLocaleLowerCase("tr")));
  const tail = extra
    .filter((card) => !seen.has(card.front.trim().toLocaleLowerCase("tr")))
    .map((card) => ({ ...card, difficulty: "hard" as const }));
  return [...cards, ...tail];
}

/**
 * Öğrencinin gördüğü kart listesi — TEK işlev (30 Ekim 2026). Ekran, notlandırma, sonuç sayfası ve günü gelen tekrar
 * bunu okur. Canlı tur: dersin kaçırılan soruları yalnız ekrana giden kopyaya ekleniyordu (10 kart), kayıt ve not
 * üretilen 8 kartla yapılıyordu; oturum "8/10 · %80", sonuç ve yol "6/8 · %75" dedi. Liste kayda yazılınca
 * (`reviewCardsFrozen`) bir daha değişmez; dondurulmamış eski kayıtta ekleme her okumada aynı işlevle yapılır.
 */
export function cardsAsShown<T extends Record<string, unknown>>(payload: T, reviewCards: readonly LessonReviewCard[]): T {
  if (!payload || payload.type !== "cards" || payload.reviewCardsFrozen === true || !reviewCards.length) return payload;
  const cards = Array.isArray(payload.cards) ? (payload.cards as { front: string }[]) : [];
  return { ...payload, cards: appendLessonReviewCards(cards, [...reviewCards]) };
}

/** Kayda yazılırken: gösterilecek liste kayda geçer ve donar. Kart dışı içerik olduğu gibi döner. */
export function freezeShownCards<T extends Record<string, unknown>>(payload: T, reviewCards: readonly LessonReviewCard[]): T {
  if (!payload || payload.type !== "cards" || payload.reviewCardsFrozen === true) return payload;
  return { ...cardsAsShown(payload, reviewCards), reviewCardsFrozen: true };
}

/** Collect misconception hooks from a completed attempt (cheap Stage 6 prep). */
export function extractMisconceptions(input: {
  kind: PlanNodeKind;
  payload: unknown;
  answers: Record<string, unknown>;
  topicLabel?: string | null;
  language?: MaterialLanguage;
}): MisconceptionDraft[] {
  const data = (input.payload ?? {}) as Record<string, unknown>;
  const out: MisconceptionDraft[] = [];
  const stamped = typeof data.testedTopic === "string" ? data.testedTopic.trim() : "";
  const topicLabel = stamped || input.topicLabel || null;

  if (data.type === "true_false") {
    const items =
      (data.items as {
        text: string;
        correct: boolean;
        correctedStatement?: string;
        misconceptionTag?: string;
        explanation?: string;
      }[]) ?? [];
    items.forEach((item, index) => {
      const value = input.answers[String(index)];
      const ok = value === item.correct || value === String(item.correct);
      if (ok) return;
      // Cevapsız önerme yanılgı değildir (Paket I #7).
      if (value == null || String(value).trim() === "") return;
      out.push({
        claim: item.text,
        corrected: item.correctedStatement ?? item.explanation ?? null,
        wrongType: item.misconceptionTag?.trim() || "true_false_miss",
        sourceKind: "true_false",
        topicLabel,
        questionPreview: item.text.slice(0, 160),
      });
    });
  }

  if (data.type === "quiz") {
    const questions =
      (data.questions as (QuizQuestion & { misconceptionTag?: string; learningObjective?: string })[]) ??
      [];
    questions.forEach((question, index) => {
      const selected = selectedOptions(input.answers[String(index)]).filter((item) => item.trim());
      // Boş bırakılan soru yanılgı değildir (30 Ekim 2026, Paket I #7): satırı "(boş)" diye yazılıyor,
      // Bilgi eksikleri'nde anlamsız bir kayıt olarak duruyordu. Kanıtta yine yanlış sayılır.
      if (!selected.length) return;
      if (sameOptionSet(selected, question.correct ?? [])) return;
      out.push({
        claim: (question.learningObjective?.trim() || question.text || "Bu soru").slice(0, 400),
        corrected: question.correct.join(", "),
        wrongType: question.misconceptionTag?.trim() || "quiz_miss",
        sourceKind: input.kind,
        // Hazır sorularla açılan odaklı pratik / son kontrol birden çok zayıf konudan soru taşır; yanılgı
        // kanıtla aynı konuya yazılır (22 Ekim 2026 inceleme: düğümün devraldığı 1. konuya yazılıyordu).
        topicLabel: (question as { topic?: string }).topic?.trim() || topicLabel,
        // Önizleme öğrencinin cevabı (P2 kararı: alt satır öğrencinin cevabı). Tek başına anlam taşımayan cevap
        // ("Doğru", "B", "12") yazılmaz (Paket I #7): satır "Bilgi eksikleri"nde anlamsız duruyordu.
        questionPreview: isBareAnswerText(selected.join(", ")) ? null : selected.join(", ").slice(0, 160),
      });
    });
  }

  if (data.type === "oral") {
    const questions =
      (data.questions as {
        prompt?: string;
        expectedPoints?: string[];
        learningObjective?: string;
        sourceFile?: string | null;
        sourcePage?: string | null;
      }[]) ?? [];
    const stored = data.gradeMeta as { items?: unknown } | undefined;
    const report =
      stored && Array.isArray(stored.items)
        ? (stored as ReturnType<typeof gradeOralExam>)
        : gradeOralExam(questions, input.answers);
    for (const draft of oralMisconceptionDrafts(report)) {
      out.push({
        claim: draft.claim,
        corrected: draft.corrected,
        wrongType: draft.wrongType,
        sourceKind: "oral",
        // "Tüm sınav" (Paket I #8) ve birden çok konu seçilen sözlüde (30 Ekim 2026) konu bilinmiyor: satır düğümün
        // konusuna yazılmaz.
        topicLabel: contentSpansTopics(data) ? null : topicLabel,
        questionPreview: draft.questionPreview,
      });
    }
  }

  if (data.type === "lesson") {
    // V3 ders (16 Ekim 2026): ekran i = bölüm i, ekranın sorusu bölümün sorusu.
    const screens = lessonV3SectionsView(data.lesson);
    const lesson = screens
      ? ({ sections: screens } as unknown as Pick<LessonV2, "sections">)
      : lessonV2Schema.safeParse(data.lesson).data;
    if (lesson) {
      const raw = input.answers.lessonMisses;
      const indexes = Array.isArray(raw)
        ? raw.filter((value): value is number => typeof value === "number" && Number.isInteger(value))
        : [];
      out.push(
        ...lessonMissDrafts({
          lesson,
          missedSectionIndexes: indexes,
          topicLabel,
          language: input.language,
        }),
      );
    }
  }

  return out.filter(meaningfulMisconception).slice(0, 20);
}

/**
 * Bilgi eksiği satırı bir şey söylemeli (30 Ekim 2026, Paket I #7): iddiası tek başına şık ya da "(boş)" olan
 * satır yazılmaz; önizleme anlamsızsa boşaltılır. Ders bağımsız: yalnız biçim (`isBareAnswerText`).
 */
export function meaningfulMisconception(draft: MisconceptionDraft): boolean {
  const claim = (draft.claim ?? "").trim();
  if (claim.length < 4 || isBareAnswerText(claim)) return false;
  if (draft.questionPreview && isBareAnswerText(draft.questionPreview)) draft.questionPreview = null;
  return true;
}
