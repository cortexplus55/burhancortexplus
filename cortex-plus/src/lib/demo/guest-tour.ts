import type { LessonV3 } from "@/lib/learning/lesson-v3";
import type { PublicQuizQuestion } from "@/lib/learning/exam-quiz";
import type { SketchScene } from "@/lib/learning/video-lesson";

/**
 * Ana sayfadaki tanıtım turunun örnek verisi (11 Kasım 2026).
 *
 * Ürün sahibi: "Şu an örnek olarak köklü sayıları veriyoruz. Sistemde nasıl bir ekranla karşılaşacaklar, onu
 * göstermemiz lazım. Kodlama kurgusunu iyi yap; görsel olarak da sisteme uysun."
 *
 * Kurgu: tur kendi ekranlarını çizmez. Buradaki veri **ürünün kendi veri biçimindedir** (LessonV3, konu testi
 * sorusu, kart, doğru/yanlış önermesi) ve turda **ürünün kendi bileşenleri** çizer (`ExamLessonSteps`,
 * `ExamQuizPlay`, `FlashCard`, `TrueFalseFocusCard`). Ziyaretçinin gördüğü ekran, kayıt olunca göreceği ekranın
 * aynısıdır; üründe bir ekran değişince tur da kendiliğinden değişir. Fark yalnız verinin kaynağıdır: üründe
 * öğrencinin notundan yazılır ve sunucuda notlanır, burada sabittir ve aynı notlandırma işleviyle tarayıcıda
 * notlanır (hiç ağ isteği yok).
 *
 * İçerik evrensel matematik (kök dışına çıkarma); bekçi test şemaları ve hesapları doğrular.
 *
 * Faz 7 (20 Kasım 2026): bu dosya turun "Lise & YKS · Matematik" branşıdır. Öbür üç branş (mühendislik, TUS, hukuk)
 * `guest-tracks/` altında aynı biçimde durur; dördü `guest-tour-tracks.ts`te toplanır.
 */

export const TOUR_PREP = {
  title: "Matematik: Köklü Sayılar",
  topic: "Köklü ifadelerde kök dışına çıkarma",
} as const;

export const TOUR_LESSON: LessonV3 = {
  format: 3,
  title: "Kök dışına çıkarma: tek ve çift derece",
  objective: "Bir sayıyı kökün dışına çıkarırken işaretin ne zaman korunduğunu, ne zaman mutlak değer geldiğini ayırt etmek.",
  overview: "Tek dereceli kök işareti korur; çift dereceli kökten sayı mutlak değerle çıkar. Sınav soruları bu ayrımdan gelir.",
  screens: [
    {
      heading: "Kare ile kök birbirini götürür mü?",
      concept: "Çift dereceli kök",
      lead: "Kuralı oku, sonra soruda dene.",
      blocks: [
        {
          type: "text",
          text: "Köklü sayı şu sorunun cevabıdır: hangi sayının karesi (ya da n. kuvveti) kökün içindeki sayıyı verir? **Çift dereceli** kökte bu cevap negatif olamaz. Bu yüzden ==sayı kökten mutlak değerle çıkar==.",
        },
        {
          type: "formula",
          formula: {
            title: "Çift dereceli kök",
            expression: "$\\sqrt[2n]{a^{2n}} = |a|$",
            symbols: [
              { symbol: "a", meaning: "kökün içindeki taban" },
              { symbol: "2n", meaning: "çift derece (2, 4, 6…)" },
            ],
          },
        },
        {
          type: "exam_trap_card",
          trap: {
            title: "Eksiyi dışarı taşıma",
            wrong: "√((−5)²) = −5",
            right: "√((−5)²) = |−5| = 5",
            tell: "Kökün derecesi çiftse sonucu mutlak değer içinde yaz, sonra işarete karar ver.",
          },
        },
        {
          type: "check",
          check: {
            type: "trueFalse",
            // Soru anlatımdaki sayıyı değil kuralı sorar: aynı kural yeni bir sayıya uygulanır.
            prompt: "√((−7)²) işleminin sonucu −7'dir.",
            options: ["Doğru", "Yanlış"],
            answerIndex: 1,
            explanation: "(−7)² = 49 ve √49 = 7. Çift dereceli kökün sonucu negatif olamaz; sayı kökten mutlak değerle çıkar.",
            corrected: "√((−7)²) = |−7| = 7",
            whyWrong: "Kare ile kökü birbirini götürür saymak eksiyi dışarı taşır; çift dereceli kök bunu yapmaz.",
            misconception: "Kare ile kök her zaman birbirini götürür",
          },
        },
      ],
    },
    {
      heading: "Tek derecede işaret korunur",
      concept: "Tek dereceli kök",
      blocks: [
        {
          type: "text",
          text: "**Tek dereceli** kökte negatif sayının kuvveti yine negatiftir; bu yüzden işaret korunur ve mutlak değere gerek kalmaz.",
        },
        {
          type: "formula",
          formula: {
            title: "Tek dereceli kök",
            expression: "$\\sqrt[2n+1]{a^{2n+1}} = a$",
            symbols: [
              { symbol: "a", meaning: "kökün içindeki taban" },
              { symbol: "2n+1", meaning: "tek derece (3, 5, 7…)" },
            ],
          },
        },
        {
          type: "example",
          example: {
            prompt: "√((−3)²) + ³√(−27) işleminin sonucu kaçtır?",
            steps: ["Çift derece: √((−3)²) = |−3| = 3", "Tek derece: ³√(−27) = −3", "Topla: 3 + (−3) = 0"],
            // Ürünün şeması çözümü en az 8 karakter ister; tek karakterlik "0" çözümlü örneği şemadan düşürüyordu.
            solution: "Sonuç: 0",
          },
        },
        {
          type: "memory_hook_card",
          hook: {
            kind: "shortcut",
            title: "Çift derece, çift muhafız",
            body: "Çift dereceli kökten çıkan sayının iki yanında mutlak değer çizgisi durur: | |. Tek derecede muhafız yok, eksi serbestçe çıkar.",
          },
        },
        {
          type: "check",
          check: {
            type: "mcq",
            prompt: "x < 0 olmak üzere √(x²) ifadesi aşağıdakilerden hangisine eşittir?",
            options: ["x", "−x", "x²", "0", "1/x"],
            answerIndex: 1,
            explanation: "√(x²) = |x|. x negatif olduğu için |x| = −x olur; −x pozitif bir sayıdır.",
            optionWhy: [
              "x negatiftir; çift dereceli kökün sonucu negatif olamaz.",
              "√(x²) = |x| ve x negatifken |x| = −x'tir.",
              "Kök alındı; kare yerinde kalmaz.",
              "x sıfır değil; x² pozitiftir ve kökü de pozitiftir.",
              "Kök alma, sayının tersini almak değildir.",
            ],
            whyRight: "x negatifken −x pozitiftir ve mutlak değerin kendisidir.",
            hint: "√(x²) = |x|. x negatifken mutlak değer neye eşit olur?",
          },
        },
      ],
    },
  ],
  summary: [
    "Çift dereceli kökten sayı mutlak değerle çıkar: √(a²) = |a|.",
    "Tek dereceli kök işareti korur: ³√(a³) = a.",
    "x negatifken |x| = −x'tir ve bu pozitif bir sayıdır.",
  ],
};

/** Konu testinden bir soru: dersin kuralını iki derecede birden yoklar. Lise düzeyi: beş şık (A–E). */
export const TOUR_QUIZ: PublicQuizQuestion[] = [
  {
    text: "√((−4)²) + ³√(−8) işleminin sonucu kaçtır?",
    options: ["−6", "−2", "2", "6", "12"],
    multi: false,
    correct: ["2"],
    explanation: "√((−4)²) = |−4| = 4 ve ³√(−8) = −2. Toplam: 4 + (−2) = 2.",
    optionWhy: [
      "İlk terimi −4 saymak: çift dereceli kökten negatif sonuç çıkmaz.",
      "Yalnız ikinci terim; ilk terim unutulmuş.",
      "|−4| = 4 ve ³√(−8) = −2; toplam 2.",
      "İkinci terimi +2 saymak: tek dereceli kök işareti korur.",
      "Kökler alınmadan toplanmış: 16 + (−8) değil, önce kök alınır.",
    ],
    steps: ["√((−4)²) = |−4| = 4", "³√(−8) = −2", "4 + (−2) = 2"],
  },
];

/**
 * "İki şık arasında kaldım": üründe sunucu, seçilen iki şıkkın arasındaki kavramsal farkı tek cümleyle hatırlatır ve
 * cevabı söylemez. Turda aynı bileşen bu işlevden beslenir; cümle hangi iki şık seçilirse seçilsin doğru şıkkı
 * söylemez ve hesabı vermez.
 */
export function tourTwoOptionHint(pair: readonly string[]): string {
  const both = (a: string, b: string) => pair.includes(a) && pair.includes(b);
  if (both("−6", "2") || both("−2", "2") || both("−6", "−2")) {
    return "Bu iki şıkkı ayıran, ilk terimin kök dışına hangi işaretle çıktığı. Kökün derecesi çift mi, tek mi? Çift derecede sonuç negatif olabilir mi?";
  }
  if (both("2", "6") || both("6", "−2")) {
    return "Bu iki şıkkı ayıran, ikinci terimin işareti. Tek dereceli kök, içindeki sayının işaretini korur mu?";
  }
  return "Önce her terimin kökünü ayrı ayrı al: çift derecede mutlak değer, tek derecede işaret korunur. Sonra topla.";
}

/** Akıllı kartlar: derste geçen iki kural. */
export const TOUR_CARDS: { front: string; back: string }[] = [
  {
    front: "a negatifken √(a²) kök dışına nasıl çıkar?",
    back: "**|a|** olarak çıkar; a negatif olduğu için bu **−a**'dır. Çift dereceli kökün sonucu negatif olamaz.",
  },
  {
    front: "³√(−27) kaçtır? İşarete ne olur?",
    back: "**−3**. Tek dereceli kök işareti korur: (−3)³ = −27.",
  },
];

/** Doğru / Yanlış: ince nokta ve klasik yanılgı. Ürünün önerme biçimi (`correctedStatement` yanlış önermede). */
export const TOUR_TRUE_FALSE: { text: string; correct: boolean; explanation: string; correctedStatement?: string }[] = [
  {
    text: "x < 0 olmak üzere, √(x²) ifadesi kök dışına −x olarak çıkar.",
    correct: true,
    explanation: "x zaten negatif (örneğin x = −3). Sonucun pozitif çıkması için önüne eksi alır: −x = −(−3) = 3.",
  },
  {
    text: "³√(−8) işleminin sonucu 2'dir, çünkü kökün sonucu negatif olamaz.",
    correct: false,
    explanation: "\"Negatif olamaz\" kuralı yalnız çift dereceli kökler içindir; tek derecede işaret korunur.",
    correctedStatement: "³√(−8) = −2",
  },
];

/* ---------- Hoca uyarısının izi (A4, 13 Kasım 2026) ---------- */

/**
 * Örnek notun hoca uyarısı karenin karekökü üzerinedir ("√(x²) sorusunda x'in işaretine dikkat edin"). Kalıp: kökün
 * içinde tek bir terimin karesi; √(x²), √(a²), √((−5)²). Bekçi test uyarının kendisinin bu kalıba uyduğunu tutar.
 */
export const WARNING_FORMULA = /√\(\(?[^()²]+\)?²\)/;

/**
 * Uyarıdan çıkan tur adımları, örnek veriden: hangi ürün ekranının verisi uyarının kalıbını taşıyorsa o adım uyarının
 * izini taşır. Tur bileşeni bu dosyayı ilk yükte içe aktarmaz (örnek veri ayrı parçada); listesi
 * `landing-journey.ts`teki `JOURNEY_WARNING_STEPS`te durur ve bekçi test ikisinin aynı olduğunu tutar.
 */
export function tourWarningSteps(): ("lesson" | "question" | "cards" | "check")[] {
  const fixtures = { lesson: TOUR_LESSON, question: TOUR_QUIZ, cards: TOUR_CARDS, check: TOUR_TRUE_FALSE } as const;
  return (Object.keys(fixtures) as (keyof typeof fixtures)[]).filter((step) =>
    WARNING_FORMULA.test(JSON.stringify(fixtures[step])),
  );
}

/* ---------- 7. adım: Plus önizlemeleri (11 Kasım 2026, kokpit) ---------- */

/*
  Podcast önizlemesi (13 Kasım 2026; Faz 7, 20 Kasım 2026): kesitler tek yerde, `demo-podcasts.ts` (`DEMO_PODCASTS`).
  Ürünün kendi podcast motoru turdaki dersten iki sesli bir bölüm yazdı (bölümün tamamı `tour-podcast.json`ta); kesit
  o bölümün hoca uyarısını karşılayan ardışık iki satırı, ürünün kendi sesleriyle. Uydurma diyalog ya da tarayıcının
  robot sesi yok. Bekçi test `DEMO_PODCASTS.lise` satırlarını ve sürelerini `tour-podcast.json` ile karşılaştırır.
*/

/**
 * Çizimli video önizlemesi: ürünün çizimli video sahnesi biçiminde (`SketchScene`) iki sahne; turdaki dersin iki
 * kuralı. Tahtayı ürünün kendi çizim tahtası çizer; önizleme sessizdir (anlatım alt yazı olarak akar), sahne süresi
 * bu yüzden sabittir. Formül adımları ok işaretinden bölünür ve sırayla belirir.
 */
export const TOUR_SKETCH: { title: string; sceneMs: number; scenes: (SketchScene & { diagram: NonNullable<SketchScene["diagram"]> })[] } = {
  title: "Kök dışına çıkarma",
  sceneMs: 7000,
  scenes: [
    {
      sceneTitle: "Kare ile kök birbirini götürür mü?",
      narration: "Eksi dördün karesinin kökü eksi dört değildir. Çift dereceli kökten sayı **mutlak değerle** çıkar: sonuç **dört**.",
      formula: "\\sqrt{(-4)^2} → |−4| → 4",
      keyFact: "Çift derece: mutlak değer",
      voice: "ada",
      diagram: {
        diagramKind: "number_line",
        title: "|−4| = 4: sıfıra uzaklık",
        items: [
          { label: "−4", value: -4 },
          { label: "0", value: 0 },
          { label: "4", value: 4, highlight: true },
        ],
      },
    },
    {
      sceneTitle: "Tek derecede işaret korunur",
      narration: "Tek dereceli kökte eksi dışarı çıkar: eksi sekizin küp kökü **eksi iki** eder.",
      formula: "\\sqrt[3]{-8} → −2",
      keyFact: "Tek derece: işaret korunur",
      voice: "kerem",
      diagram: {
        diagramKind: "number_line",
        title: "³√(−8) = −2: işaret korunur",
        items: [
          { label: "−8", value: -8 },
          { label: "−2", value: -2, highlight: true },
          { label: "0", value: 0 },
        ],
      },
    },
  ],
};
