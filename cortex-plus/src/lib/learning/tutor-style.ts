export type TutorStyle = "step_by_step" | "hints_first" | "direct_solve";

/**
 * Stil adları (P5, 17 Aralık 2026, denetim planı): ekranda her yerde aynı üç ad, tek sabitten. Seçiciler, açıklama
 * satırları, kayıt ve profil ekranları ve soru çözücünün görünümleri buradan okur. İstem metinleri bu adları kullanmaz
 * (`promptTitle`): model ne aldıysa onu almaya devam eder.
 */
export const TUTOR_STYLE_NAMES: Record<TutorStyle, string> = {
  hints_first: "Sokratik",
  step_by_step: "Adım Adım",
  direct_solve: "Doğrudan Çöz",
};

export const TUTOR_STYLE_OPTIONS: {
  id: TutorStyle;
  title: string;
  /** İstemdeki "Anlatım tercihi" satırının bugünkü ifadesi (değişmez; ekranda gösterilmez). */
  promptTitle: string;
  body: string;
  emoji: string;
}[] = [
  {
    id: "step_by_step",
    title: TUTOR_STYLE_NAMES.step_by_step,
    promptTitle: "Adım adım anlat",
    body: "Her adımı gerekçesiyle birlikte, sırayla ilerleriz.",
    emoji: "🪜",
  },
  {
    id: "hints_first",
    title: TUTOR_STYLE_NAMES.hints_first,
    promptTitle: "Önce ipucu ver",
    body: "Cevabı hemen vermeden düşünmen için ipuçlarıyla yönlendiririm.",
    emoji: "💡",
  },
  {
    id: "direct_solve",
    title: TUTOR_STYLE_NAMES.direct_solve,
    promptTitle: "Doğrudan çöz",
    body: "Net sorularda hızlıca tam çözüme gideriz.",
    emoji: "⚡",
  },
];

export const DEFAULT_TUTOR_STYLE: TutorStyle = "step_by_step";

/**
 * Sohbet yazı kutusunun üstündeki canlı anahtar; sıra Sokratik → adım adım → doğrudan.
 * `description` (10 Kasım 2026, güven paketi): modun ne yaptığını tek cümleyle söyler; ekrandaki açıklama, düğmenin
 * ipucu ve ekran okuyucu metni aynı kaynaktan okunur.
 */
export const LIVE_TUTOR_STYLE_OPTIONS: {
  id: TutorStyle;
  label: string;
  short: string;
  emoji: string;
  description: string;
}[] = [
  {
    id: "hints_first",
    label: TUTOR_STYLE_NAMES.hints_first,
    short: TUTOR_STYLE_NAMES.hints_first,
    emoji: "💡",
    description: "Cevabı hemen vermez; ipucu ve yönlendirici sorularla çözümü senin bulmanı sağlar.",
  },
  {
    id: "step_by_step",
    label: TUTOR_STYLE_NAMES.step_by_step,
    short: TUTOR_STYLE_NAMES.step_by_step,
    emoji: "🪜",
    description: "Çözümü tek seferde dökmez; 1. adımdan başlar ve sen 'Devam et' dedikçe sıradaki adıma geçer.",
  },
  {
    id: "direct_solve",
    label: TUTOR_STYLE_NAMES.direct_solve,
    // Yalnız telefonda hapın görünen kısaltması (375 px'te satır iki sırada kalsın); ad ve ekran okuyucu tam adı okur.
    short: "Çöz",
    emoji: "⚡",
    description: "Tüm işlem adımlarını ve nihai sonucu tek mesajda eksiksiz gösterir.",
  },
];

export function tutorStyleDescription(style: TutorStyle): string {
  return LIVE_TUTOR_STYLE_OPTIONS.find((option) => option.id === style)?.description ?? "";
}

/** Sokratik yanıtın altındaki tek tık eylemler. */
export const SOCRATIC_QUICK_CHIPS: { label: string; prompt: string }[] = [
  { label: "💡 Bir ipucu daha ver", prompt: "Bir ipucu daha ver; cevabı söyleme." },
  { label: "🤔 İlk adımı göster", prompt: "İlk adımı göster; sonrası ve cevap bende kalsın." },
  { label: "⚡ Tam çözümü göster", prompt: "Tam çözümü göster." },
];

/** Adım Adım modunun kapanış daveti ve tam çözüm isteği; istem, çipler ve takip tanıyıcı aynı sözü okur. */
export const STEP_CONTINUE_WORD = "Devam et";
export const STEP_FULL_SOLUTION_PROMPT = "Cevabı ve tüm adımları göster.";

/** Tırnak ya da vurgu içindeki davet ("'Devam et' yaz"); "devam etmek istersen" gibi düz cümle davet sayılmaz. */
const STEP_INVITE = /['"“”‘’«»*`]\s*devam et\s*['"“”‘’«»*`]/u;
/** Satır başındaki adım başlığı ("**2. adım:**"); çekimli biçim ("2. adıma geçelim") başlık değildir. */
const STEP_HEADING = /^[\s>#*_-]*(\d{1,2})\.\s*ad[ıi]m(?![\p{L}])/gimu;
const STEP_NEXT_MENTION = /(?<![\p{L}\p{N}])(\d{1,2})\.\s*ad[ıi]ma(?![\p{L}])/giu;

/** Yanıt, Adım Adım modunun "tek adım + Devam et daveti" biçiminde mi. */
export function isPacedStepReply(reply: string): boolean {
  return STEP_INVITE.test((reply ?? "").toLocaleLowerCase("tr"));
}

/**
 * Adımlı yanıtın kaçıncı adımda kaldığı. Davet yoksa (tam çözüm, kavram cevabı, selamlaşma) null. Adım, satır
 * başındaki en büyük "N. adım" başlığıdır; başlık yoksa davetin andığı sıradaki adımdan ("N. adıma") bir eksiği;
 * o da yoksa 0 (adımlı ama numarası okunamadı).
 */
export function pacedStepNumber(reply: string): number | null {
  const text = reply ?? "";
  if (!isPacedStepReply(text)) return null;
  let highest = 0;
  for (const match of text.matchAll(STEP_HEADING)) {
    const step = Number(match[1]);
    if (step >= 1 && step <= 30 && step > highest) highest = step;
  }
  if (highest) return highest;
  for (const match of text.matchAll(STEP_NEXT_MENTION)) {
    const next = Number(match[1]);
    if (next >= 2 && next <= 31 && next - 1 > highest) highest = next - 1;
  }
  return highest;
}

/** Adım Adım yanıtının altındaki tek tık eylemler: sıradaki adım ve tam çözüm. Adımlı yanıt değilse boş. */
export function stepQuickChips(reply: string): { label: string; prompt: string }[] {
  const step = pacedStepNumber(reply);
  if (step == null) return [];
  const forward = step > 0
    ? { label: `🪜 ${step + 1}. adıma geç`, prompt: `${STEP_CONTINUE_WORD}: ${step + 1}. adıma geç.` }
    : { label: "🪜 Sonraki adıma geç", prompt: `${STEP_CONTINUE_WORD}: sonraki adıma geç.` };
  return [forward, { label: "⚡ Cevabı ve tüm adımları göster", prompt: STEP_FULL_SOLUTION_PROMPT }];
}

export function parseTutorStyle(value: unknown): TutorStyle {
  if (
    value === "step_by_step" ||
    value === "hints_first" ||
    value === "direct_solve"
  ) {
    return value;
  }
  return DEFAULT_TUTOR_STYLE;
}

/**
 * Sohbet, sınav sohbeti ve düğüm koçu aynı disiplini kullanır.
 * Cevabı yapıştırmak yasak; yanlışta açıklama + yanılgı zorunlu.
 */
/** Soru-cevap düğümü quiz üretir; sohbet disiplininin soru hâli. */
export const QA_TEACHER_PROMPT =
  // 25 Ekim 2026 (P1-5): açıklama cevabı saklıyordu ("takılacağı yer, bir ipucu, sonra neden").
  "Soru-cevap öğretimi: explanation'ın ilk cümlesi doğru cevabı ve tek cümlelik nedenini söyler; sonra en güçlü yanlış şıkkın neden tutmadığı. " +
  "'Takıldığın nokta' gibi kalıp yazma. " +
  "Yanlış şık bir yanılgıdır; misconceptionTag dolu olur ve açıklama o şıkkı çürütür. Filler yok. Kaynak varsa ona bağlı kal. " +
  // 24 Ekim 2026 lansman testi: beş sorunun beşi "algılayan yapı ile düzeltici yanıtı eşleştiren seçenek" kalıbıydı.
  "Sorular farklı kalıplarda: aynı soru kökü kalıbı en çok iki soruda; tanım, durum (vaka), neden ve karşılaştırma " +
  "sorularını karıştır, her soru konunun başka bir noktasını yoklar.";

export const TUTOR_ANSWER_DISCIPLINE =
  "Doğrudan bir soruda ('nedir', 'hangisidir', 'doğrudan söyle', 'cevabı ver') ilk cümle tam cevaptır; gerekçe ve tek kontrol sorusu sonra gelir. " +
  "Öğrencinin nerede takıldığını ('Takıldığın nokta') yalnız öğrenci kendi çözümünü yazdıysa söyle. " +
  "Yanlış bir denemede AÇIKLAMA ver: tutan kısmı öv, hatayı adıyla söyle, doğru çözümü göster, benzer mini soru sor. Doğruyu tekrarlayıp geçme. " +
  "Türkçe, sınav dili, net cümle. Boş alkış yok; sıcak ama somut geribildirim var (Tam isabet / Neredeyse / Tekrar bakalım). " +
  "Etiket yığını yazma: Hüküm:, Doğru parça:, Yanlış parça: kullanma. " +
  "Formülleri $...$ veya $$...$$ ile yaz; kimya için \\ce{...} kullan. " +
  "RAG veya ders metni varsa ona bağlı kal; kaynakta yoksa uydurma, genel ilkeyi söyle ve notlarında ilgili başlığa bakmasını yaz.";

export function tutorStylePrompt(style: TutorStyle): string {
  switch (style) {
    case "hints_first":
      return `${TUTOR_ANSWER_DISCIPLINE} Öğrenci ipucu öncelikli stili seçti: problem çözümünde tam çözümü başta verme; kavram sorusunda yine ilk cümle cevaptır.`;
    case "direct_solve":
      return `${TUTOR_ANSWER_DISCIPLINE} Öğrenci doğrudan çözüm istedi: ilk cümlede sonucu ver, sonra kısa ve gerekçeli çözüm.`;
    default:
      return `${TUTOR_ANSWER_DISCIPLINE} Öğrenci adım adım stili seçti: ilk cümlede sonucu ver, sonra her adımı gerekçesiyle ayrı satırda yaz.`;
  }
}

export function tutorStyleLabel(style: TutorStyle): string {
  return (
    TUTOR_STYLE_OPTIONS.find((o) => o.id === style)?.title ?? TUTOR_STYLE_NAMES.step_by_step
  );
}

/** İstemdeki "Anlatım tercihi" ifadesi (P5'ten önceki adlar, bayt bayt aynı). */
export function tutorStylePromptLabel(style: TutorStyle): string {
  return TUTOR_STYLE_OPTIONS.find((o) => o.id === style)?.promptTitle ?? "Adım adım anlat";
}

/*
  Faz 13 PR-1 (teacher.v2, 15 Kasım 2026): "Rehberli" varsayılan anlatım. Seçim tarayıcıda durur: `profiles.tutor_style`
  CHECK'i yalnız üç değer kabul ediyor (göç yok). Öbür üç stil seçilince profile de yazılır (bugünkü gibi). Sunucu
  "guided"ı yalnız bayrak açıkken tanır (`teacher-v2-session.ts`).
*/
export type TeachStyle = TutorStyle | "guided";
export const GUIDED_TEACH_STYLE = "guided" as const;
export const TEACH_STYLE_STORAGE_KEY = "cp:teach-style:v2";

export const TEACH_STYLE_OPTIONS: { id: TeachStyle; label: string; short: string; emoji: string; description: string }[] = [
  {
    id: GUIDED_TEACH_STYLE,
    label: "Rehberli",
    short: "Rehberli",
    emoji: "🧭",
    description: "Kısa anlatır, tek soruyla bir sonraki adıma götürür; cevabı sen bulursun. Cevabı görmek bir dokunuş uzakta.",
  },
  ...LIVE_TUTOR_STYLE_OPTIONS.map((option) => ({
    id: option.id as TeachStyle,
    label: option.label,
    short: option.short,
    emoji: option.emoji,
    description: option.description,
  })),
];

export function parseTeachStyle(value: unknown): TeachStyle | null {
  return TEACH_STYLE_OPTIONS.some((option) => option.id === value) ? (value as TeachStyle) : null;
}

/** Rehberli ve Sokratik yanıtın altında her zaman: ipucu ve cevabı göster (öğrenci tutsak edilmez). */
export const LADDER_CHIPS: { label: string; prompt: string }[] = [
  { label: "💡 İpucu ver", prompt: "Bir ipucu ver; cevabı söyleme." },
  { label: "⚡ Cevabı göster", prompt: "Cevabı göster." },
];

/*
  Faz 11 (teacher.v2, 21 Kasım 2026, ürün sahibinin kararı): bayrak açıkken ana sohbette anlatım İKİ: "Adım Adım Öğret"
  (varsayılan; özel ders ritmi) ve "Hızlı Özet". Eski seçimler eşlenir: step_by_step, hints_first ve guided → Adım Adım
  Öğret; direct_solve → Hızlı Özet. Profile göç yok: yeni mod seçilince `profiles.tutor_style`'a en yakın eski değer
  yazılır (`profileStyleForTeachMode`). Bayrak kapalıyken bu tanımlar hiçbir yerde okunmaz (bugünkü dört/üç stil).
*/
export const TEACH_MODE_TUTOR = "tutor_steps" as const;
export const TEACH_MODE_SUMMARY = "quick_summary" as const;
export type TeachModeV2 = typeof TEACH_MODE_TUTOR | typeof TEACH_MODE_SUMMARY;
export const DEFAULT_TEACH_MODE_V2: TeachModeV2 = TEACH_MODE_TUTOR;

export const TEACH_MODE_V2_OPTIONS: { id: TeachModeV2; label: string; short: string; emoji: string; description: string }[] = [
  {
    id: TEACH_MODE_TUTOR,
    label: TUTOR_STYLE_NAMES.step_by_step,
    short: TUTOR_STYLE_NAMES.step_by_step,
    emoji: "🪜",
    description: "Özel ders gibi: kısa anlatır, tek soruyla seni bir sonraki adıma götürür. Takılırsan ipucu verir, istersen cevabı gösterir.",
  },
  {
    id: TEACH_MODE_SUMMARY,
    label: TUTOR_STYLE_NAMES.direct_solve,
    short: TUTOR_STYLE_NAMES.direct_solve,
    emoji: "⚡",
    description: "Doğrudan, kısa ve eksiksiz: çözümün ya da konunun özünü tek mesajda verir.",
  },
];

export function isTeachModeV2(value: unknown): value is TeachModeV2 {
  return value === TEACH_MODE_TUTOR || value === TEACH_MODE_SUMMARY;
}

/** Eski ya da yeni seçim → iki moddan biri. Tanınmayan ya da boş değer varsayılan (Adım Adım Öğret). */
export function teachModeFromStyle(value: unknown): TeachModeV2 {
  if (isTeachModeV2(value)) return value;
  if (value === "direct_solve") return TEACH_MODE_SUMMARY;
  return TEACH_MODE_TUTOR;
}

/** Profil sütununa yazılacak en yakın eski değer (`profiles.tutor_style` CHECK'i üç değer kabul ediyor). */
export function profileStyleForTeachMode(mode: TeachModeV2): TutorStyle {
  return mode === TEACH_MODE_SUMMARY ? "direct_solve" : "step_by_step";
}
