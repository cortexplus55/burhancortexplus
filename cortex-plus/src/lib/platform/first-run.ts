import { DEFAULT_STUDY_HOUR, STUDY_SLOTS, studySlotLabel, type StudyHour } from "@/lib/notifications/schedule";
import { CREDIT_COSTS, WELCOME_CREDITS, WELCOME_CTA } from "@/lib/credits/config";
import { CURRICULUM_LEVELS } from "@/lib/learning/exam-catalog";
import type { TutorStyle } from "@/lib/learning/tutor-style";
import { AYT_GOALS, GENERAL_LEARNING_GOAL, SUBJECT_OPTIONS, TYT_GOAL } from "@/lib/parity/signup";
import { DEFAULT_TEACHER_CHARACTER, isTeacherCharacterId, teacherCharacter, type TeacherCharacterId } from "@/lib/teacher/characters";

/**
 * Mobil uygulamanın ilk açılış akışı (v2: 6 Aralık 2026; 12 adım: 10 Aralık 2026). Saf: adımlar, seçenekler, metinler,
 * kurallar ve cevapların bildiğimiz alanlara eşlemesi burada; ekran `native-first-run.tsx`.
 *
 * Görünüm, geçişler ve yazı tipleri onaylanan kurdele tasarımından (6 Aralık 2026). 10 Aralık 2026'da ürün sahibinin
 * kararıyla akış 18 ekrandan 12 adıma indi: tanışma ve "hepsi bu kadar" ara ekranları kalktı (selam ad ekranındaki
 * baloncukta), "sınava kalan" ile "zorlandığın dersler" tek ekranda, "zorluklar" ve "öğrenme biçimi" anketleri kalktı,
 * "plan kuruluyor" plan hazır adımının girişi oldu. Çekirdek ekranlar (karşılama, ad, hedef, sınıf, hocanın kuralı,
 * günlük süre, hedefi kilitle, çalışma zamanı, plan hazır, planı kaydet) ve kurdele geçişleri aynen.
 *
 * Akış üründe olmayan bir şey vaat etmez: YDT seçeneği yok, "Plus" etiketi yok (merkezi kredi: işin Kredi bedeli
 * yazılır), hatırlatma cümlesi yalnız gerçekten kurulan yerel hatırlatmayı söyler; eski ücretsiz katman sözleri ve
 * teknoloji etiketi yazılmaz (bekçi: `mobil-acilis-5-duzeltme.test.ts`). Hesap açılmadan hiçbir şey yüklenmez ya da üretilmez:
 * "İlk adım" seçimi yalnız saklanır; hesap açılıp doğrulanınca (25 Kredi Hediye) giriş sonrası açılış o işi
 * kendiliğinden başlatır (`first-run-start.ts`, `native-onboarding.tsx`).
 *
 * Akış kayıttan ÖNCE çalışır (uygulamada oturumsuz `/kayit` ve `/giris` üstünde, cihaz başına bir kez). Cevaplar
 * cihazda saklanır ve bugün bildiğimiz yerlere gider:
 * - ad, sınıf, hedef, odak dersi, anlatım stili → kayıt sihirbazının taslağı (`signup-wizard.tsx`),
 * - çalışma saati → girişten sonra hatırlatma saati (`first-run-sync.ts`; ürünün hatırlatma saatleri 18:30–21:00,
 *   pencere bunlardan birini kapsıyorsa yazılır),
 * - ilk adım (fotoğraf, dosya, hazır müfredat) → doğrulanmış hesapta kendiliğinden başlayan ilk iş.
 */

export const FIRST_RUN_KEY = "cp.native.first-run.v2";
/** Eski üç ekranlı karşılamayı görmüş cihaz bu akışı da görmüş sayılır. */
export const LEGACY_GUEST_INTRO_KEY = "cp.native.guest-intro.v1";
export const FIRST_RUN_ANSWERS_KEY = "cp.native.first-run.answers.v2";
export const FIRST_RUN_DONE_EVENT = "cp:first-run:done";
export const FIRST_RUN_PATHS = ["/kayit", "/giris"] as const;

/**
 * On iki adım. `focus`: sınava kalan süre ve zorlandığın dersler tek ekranda. `ready`: önce plan kurulur (halka,
 * atlanabilir), halka dolunca kurdele perdesiyle plan kartı açılır; ikisi tek adımdır.
 */
export const STEP = {
  welcome: 0,
  name: 1,
  goal: 2,
  detail: 3,
  focus: 4,
  demo: 5,
  minutes: 6,
  commit: 7,
  time: 8,
  style: 9,
  source: 10,
  ready: 11,
} as const;
export const LAST_STEP = STEP.ready;
export const STEP_COUNT = LAST_STEP + 1;

/**
 * İlk açılış hunisi (10 Aralık 2026, L-1): kimliksiz günlük sayacın kabul ettiği adımlar. On iki adımın adı STEP'ten,
 * sonda "save" (planı kaydet sayfası açıldı). Sunucu bu listede olmayan adımı reddeder.
 */
export type FirstRunMetricStep = keyof typeof STEP | "save";
export const FIRST_RUN_METRIC_STEPS: readonly FirstRunMetricStep[] = [
  ...(Object.keys(STEP) as (keyof typeof STEP)[]),
  "save",
];

/** Adım numarasının huni adı (STEP'teki sırayla). */
export function firstRunStepKey(step: number): keyof typeof STEP | null {
  const entry = (Object.entries(STEP) as [keyof typeof STEP, number][]).find(([, value]) => value === step);
  return entry ? entry[0] : null;
}

export type GoalId = "okul" | "yks" | "uni" | "akad" | "genel";
export type StyleId = "sokr" | "adim" | "dogr";
export type SourceId = "foto" | "dosya" | "hazir";
export type Hue = "o" | "m" | "v" | "b" | "c";

export type FirstRunAnswers = {
  name: string;
  goal: GoalId | "";
  detail: string;
  examDate: string;
  subjects: string[];
  demoAnswer: string;
  minutes: number;
  /** Seçilen üç saatlik pencerenin başlangıcı (6–21, yarım saat adımı). */
  startHour: number;
  style: StyleId;
  source: SourceId | "";
  /** Kayıt sayfasında sorulan tek soru (10 Aralık 2026, PR-2): ayrıntı sınıfı söylemiyorsa (TYT/AYT) sınıf. */
  grade: string;
  /**
   * Öğretmen karakteri (10 Aralık 2026, PR-3): 10. adım artık bunu seçer. Anlatım yöntemi (`style`) varsayılanla kalır;
   * alan korunur (kayıt ön dolumu bozulmasın). Girişten sonra hesaba yazılır (`first-run-sync.ts`).
   */
  character: TeacherCharacterId;
};

export const EMPTY_ANSWERS: FirstRunAnswers = {
  name: "",
  goal: "",
  detail: "",
  examDate: "",
  subjects: [],
  demoAnswer: "",
  minutes: 45,
  startHour: 18,
  style: "adim",
  source: "",
  grade: "",
  character: DEFAULT_TEACHER_CHARACTER,
};

export const MINUTES_MIN = 5;
export const MINUTES_MAX = 120;
export const MINUTES_STEP = 5;
export const HOUR_MIN = 6;
export const HOUR_MAX = 21;
export const WINDOW_HOURS = 3;

type Option = { id: string; title: string; hint?: string; hue?: Hue };

export const GOALS: (Option & { id: GoalId })[] = [
  { id: "okul", title: "Lise & Yazılı", hint: "9–12. sınıf · dönem yazılıları", hue: "o" },
  { id: "yks", title: "YKS & LGS Kampı", hint: "TYT · AYT · LGS", hue: "m" },
  { id: "uni", title: "Üniversite Vize & Final", hint: "Ders slaytların ve çıkmış sorular", hue: "v" },
  { id: "akad", title: "KPSS · TUS · DUS · ALES", hint: "DGS · YDS · dosya yüklemeden başla", hue: "c" },
  { id: "genel", title: "Bir konu öğrenmek istiyorum", hint: "Sınavsız, kendi hızımda", hue: "b" },
];

/** `gradeLevel` yoksa (TYT / AYT: sınıf bilinmiyor) sınıf "Planını kaydet" sayfasında tek soru olarak sorulur (10 Aralık 2026). */
type Detail = Option & { gradeLevel?: string; learningGoal: string };

const SCHOOL = "Okul sınavları";
const UNI = { gradeLevel: "Üniversite", learningGoal: "Üniversite vize ve final" };

/** Her ayrıntı kayıttaki `GRADE_OPTIONS` ve `GOAL_OPTIONS` değerlerine yazılır; yeni alan yok. */
export const DETAILS: Record<GoalId, Detail[]> = {
  genel: [],
  okul: ["9", "10", "11", "12"].map((grade) => ({
    id: `s${grade}`,
    title: `${grade}. sınıf`,
    gradeLevel: `${grade}. sınıf`,
    learningGoal: SCHOOL,
  })),
  yks: [
    TYT_GOAL,
    ...AYT_GOALS,
    { id: "lgs", title: "LGS", gradeLevel: "8. sınıf", learningGoal: "LGS hazırlık" },
  ],
  uni: [
    { id: "tip", title: "Tıp", ...UNI },
    { id: "muh", title: "Mühendislik", ...UNI },
    { id: "huk", title: "Hukuk", ...UNI },
    { id: "iibf", title: "İİBF", ...UNI },
    { id: "egt", title: "Eğitim", ...UNI },
    { id: "dig", title: "Diğer", ...UNI },
  ],
  akad: [
    { id: "kpss", title: "KPSS", gradeLevel: "Mezun", learningGoal: "KPSS hazırlık" },
    { id: "tus", title: "TUS", gradeLevel: "Mezun", learningGoal: "TUS hazırlık" },
    { id: "dus", title: "DUS", gradeLevel: "Mezun", learningGoal: "DUS hazırlık" },
    { id: "ales", title: "ALES", gradeLevel: "Mezun", learningGoal: "ALES hazırlık" },
    { id: "dgs", title: "DGS", gradeLevel: "Mezun", learningGoal: "DGS hazırlık" },
    { id: "yds", title: "YDS", gradeLevel: "Mezun", learningGoal: "YDS hazırlık" },
  ],
};

export const DETAIL_HEADLINE: Record<Exclude<GoalId, "genel">, string> = {
  okul: "~Kaçıncı/*sınıftasın?*",
  yks: "~Hangi sınava/*giriyorsun?*",
  uni: "~Hangi/*bölümdesin?*",
  akad: "~Hangi sınava/*giriyorsun?*",
};

const DETAIL_SUB_TEXT = "Konuları tam buna göre açarız.";
export const DETAIL_SUB: Record<Exclude<GoalId, "genel">, string> = { okul: DETAIL_SUB_TEXT, yks: DETAIL_SUB_TEXT, uni: DETAIL_SUB_TEXT, akad: DETAIL_SUB_TEXT };

/** `short`: sınav & dersler ekranının hapı (küçük telefonda iki satıra sığsın; tam ad erişilebilir adda). */
export const EXAM_DATES: (Option & { days: string; short: string })[] = [
  { id: "hafta", title: "Bu hafta", short: "Bu hafta", days: "7" },
  { id: "ay", title: "2–4 hafta içinde", short: "2–4 hafta", days: "21" },
  { id: "uc", title: "1–3 ay içinde", short: "1–3 ay", days: "60" },
  { id: "uzun", title: "3 aydan sonra", short: "3 ay +", days: "90+" },
  { id: "bilmem", title: "Henüz belli değil", short: "Belli değil", days: "?" },
];

const list = (...titles: string[]): Option[] => titles.map((title) => ({ id: title, title }));
const SCHOOL_SUBJECTS = list("Matematik", "Fizik", "Kimya", "Biyoloji", "Edebiyat", "Tarih", "Coğrafya", "İngilizce", "Felsefe", "Diğer");
const UNI_SUBJECTS = list("Anatomi", "Fizyoloji", "Biyokimya", "Kalkülüs", "Fizik", "İstatistik", "Hukuk", "İktisat", "Muhasebe", "Diğer");
const ACADEMIC_SUBJECTS = list(
  "Genel Yetenek",
  "Genel Kültür",
  "Eğitim Bilimleri",
  "Temel Bilimler",
  "Klinik Bilimler",
  "Sayısal",
  "Sözel",
  "İngilizce",
  "Diğer",
);

/** Akademik sınav seçildiyse dersleri o sınavın mevcut müfredatından al. */
export function subjectsFor(goal: GoalId | "", detail?: string): Option[] {
  if (goal === "genel") return [];
  if (goal === "uni") return UNI_SUBJECTS;
  if (goal === "akad") {
    const subjects = DETAILS.akad.some(item => item.id === detail)
      ? CURRICULUM_LEVELS.find(level => level.id === detail)?.subjects
      : undefined;
    return subjects?.length ? list(...subjects, "Diğer") : ACADEMIC_SUBJECTS;
  }
  return SCHOOL_SUBJECTS;
}

/** "Hocanın kuralı" denemesi: notta g = 10 yazıyor; doğru cevap notun kuralıyla bulunan şık. */
export const DEMO = {
  question: "Kütlesi 5 kg olan cismin ağırlığı kaç N?",
  options: [
    { id: "A", title: "49 N" },
    { id: "B", title: "50 N" },
    { id: "C", title: "45 N" },
  ],
  correct: "B",
  right: "Doğru bildin. Derste, testte ve öğretmende hep senin notundaki kural geçerli.",
  wrong: "Notunda g = 10 yazıyor: 5 × 10 = 50 N. Cortex hep senin notundaki kuralı kullanır.",
} as const;

export const STYLES: { id: StyleId; title: string; short: string; body: string; reply: string; chip: string; tutorStyle: TutorStyle }[] = [
  {
    id: "sokr",
    title: "Sokratik",
    short: "Önce ipucu",
    body: "Cevabı hemen vermez. İpucu ve sorularla seni doğruya götürür.",
    reply: "Güzel soru. Notunda g için ne yazıyordu? Onu bulursan ağırlığı tek çarpmayla çıkarırsın.",
    chip: "İpucu ver",
    tutorStyle: "hints_first",
  },
  {
    id: "adim",
    title: "Adım adım",
    short: "Sen dedikçe ilerler",
    body: "Çözümü tek seferde dökmez. Sen “devam” dedikçe sıradaki adıma geçer.",
    reply: "1. adım: verilenleri yazalım. m = 5 kg, notuna göre g = 10. Hazır olunca devam edelim.",
    chip: "Devam et",
    tutorStyle: "step_by_step",
  },
  {
    id: "dogr",
    title: "Doğrudan çöz",
    short: "Tek mesajda",
    body: "Bütün işlem adımları ve sonuç tek mesajda.",
    reply: "G = m · g = 5 · 10 = 50 N. Notundaki g = 10 kuralını kullandım.",
    chip: "",
    tutorStyle: "direct_solve",
  },
];

export const SOURCES: (Option & { id: SourceId })[] = [
  { id: "foto", title: "Fotoğraf çek", hint: "Defterin ya da takıldığın soru", hue: "o" },
  { id: "dosya", title: "Dosya yükle", hint: "PDF, PPTX, DOCX · 80+ sayfa olur", hue: "v" },
  { id: "hazir", title: "Hazır müfredattan seç", hint: "Dosya yüklemeden tek dokunuşla", hue: "c" },
];

/** Başlık biçimi: "/" satır, "~" gri satır, "*kelime*" tırnaklı italik vurgu. */
export const HEADLINES: Partial<Record<number, string>> = {
  [STEP.welcome]: "~Notunu yükle./Hocan gibi *öğretsin.*",
  [STEP.name]: "~Sana nasıl/hitap *edelim?*",
  [STEP.goal]: "~Neye/*odaklanalım?*",
  [STEP.focus]: "~Sınavın ne zaman,/hangi ders *zor?*",
  [STEP.demo]: "~Hocanın kuralı/her şeyin *önünde.*",
  [STEP.minutes]: "~Günde ne kadar/*ayırabilirsin?*",
  [STEP.time]: "~Genelde ne zaman/*çalışırsın?*",
  [STEP.style]: "~Öğretmenin/nasıl biri *olsun?*",
  [STEP.source]: "~İlk dersin için/neyle *başlayalım?*",
};

export const SUBS: Partial<Record<number, string>> = {
  [STEP.name]: "Öğretmenin seni adınla çağıracak.",
  [STEP.goal]: "Bir konu seçebilir veya sınava hazırlanabilirsin.",
  [STEP.focus]: "Planı kalan güne sığdırır, zor dersi öne alırız.",
  [STEP.minutes]: "Halkayı sürükle. Küçük başla, düzenli gel.",
  [STEP.commit]: "Plan, günün her dakikasını bir işe bağlar.",
  [STEP.time]: "Şeridi sürükle, çalışma saatini seç.",
  [STEP.style]: "Sesini dinle, sana uyanı seç. İstediğin an değiştirirsin.",
  [STEP.source]: "Seçimini saklarız. Hesabın açılıp doğrulanınca ilk dersin bununla başlar.",
};

export const COPY = {
  brand: "Cortex Plus",
  welcomeBody: "Slaytın, defterin, çıkmış sorular. Hocanın kuralı neyse ders de o.",
  start: WELCOME_CTA,
  haveAccount: "Hesabın var mı?",
  login: "Giriş yap",
  next: "Devam",
  skip: "Atla",
  back: "Geri",
  namePlaceholder: "Adını yaz",
  nameLabel: "Adın",
  teacherHello: "Ben senin özel öğretmeninim. Notunu getir, birlikte çözelim.",
  teacherMet: "tanıştığımıza sevindim. Planını birlikte kuralım, bir dakika sürer.",
  examLabel: "Sınava kalan",
  subjectsLabel: "Zorlandığın dersler",
  subjectsHint: "Birden fazla seçebilirsin",
  daysLeft: "gün kaldı",
  daysUnknown: "belli olunca güncellersin",
  demoTag: "20 saniyede dene",
  demoNote: "Senin notun · sayfa 4",
  demoGeneric: "Sıradan çözümler · 49 N",
  demoGenericHint: "Ezberden g = 9,8 alır",
  demoOurs: "Cortex Plus · 50 N",
  demoOursHint: "Notundaki g = 10 kuralını kullanır",
  perDay: "dk / gün",
  weekly: "Haftada",
  weeklyTail: "eder",
  minutesLabel: "Günlük çalışma süresi, dakika",
  commitNote: "Süre kısa olabilir. Her dakikası senin notundan, senin eksiğine gider.",
  slide: "Hedefimi kilitlemek için kaydır",
  slideLabel: "Hedefimi kilitle",
  locked: "Hedef kilitlendi",
  timeLabel: "Çalışma saati",
  styleLabel: "Anlatım stili",
  characterLabel: "Öğretmenin",
  characterListen: "Sesini dinle",
  characterStop: "Durdur",
  styleQuestion: "5 kg’lık cismin ağırlığı kaç N?",
  firstStep: "İlk adım",
  firstStepWait: "Hesabın doğrulanınca başlar",
  plan: "Planımı hazırla",
  building: "Planın kuruluyor",
  buildingLabel: "Plan hazırlanıyor",
  examSheetCost: `${CREDIT_COSTS.cram_sheet} Kredi`,
  examSheet: "Sınav sabahı kağıdı",
  waiting: "Beklerken · öğretmenin neler yapar",
  readyTag: "Hazır",
  studyTime: "Çalışma zamanı",
  teacher: "Öğretmen",
  dailyGoal: "Günlük hedef",
  lockedTag: "Kilitlendi",
  focus: "Odak",
  allSubjects: "Tüm dersler",
  save: "Planımı kaydet",
  sampleLead: "Kaydetmeden önce",
  sampleStrong: "örnek dersi incele",
  generalSaveTitle: "~Öğrenmeye/*başla.*",
  generalSaveLabel: "Öğrenmeye başla",
  generalSaveBody: `Hesabın doğrulanınca ${WELCOME_CREDITS} Kredi Hediye yüklenir. Konunu sen seçersin.`,
  sheetTitle: "~Çalışma planını/*kaydet.*",
  sheetBody: `Planın ve ilerlemen tüm cihazlarında seninle olsun. Hesabın doğrulanınca ${WELCOME_CREDITS} Kredi Hediye yüklenir.`,
  loginTitle: "~Tekrar/*hoş* *geldin.*",
  loginBody: "Hesabınla devam et. Planın ve ilerlemen yerinde.",
  saveLabel: "Planını kaydet",
  exitLabel: "Çıkış onayı",
  withApple: "Apple ile devam et",
  withGoogle: "Google ile devam et",
  withEmail: "E-posta ile devam et",
  legalLead: "Devam ederek",
  legalTerms: "Kullanım Koşulları",
  legalAnd: "ve",
  legalPrivacy: "Gizlilik Politikası",
  legalTail: "’nı kabul etmiş olursun.",
  authFailed: "Giriş başlatılamadı. Bağlantını kontrol edip yeniden dene.",
  authUpdate: "Bu giriş için uygulamanın yeni sürümü gerekiyor. E-postanla devam edebilirsin.",
  exitTitle: "~Planını kaydetmeden/*çıkıyor* *musun?*",
  exitBody: "Çıkarsan seçimlerin silinir, bir dahaki sefere baştan başlarsın.",
  exitStay: "Planımı kaydet",
  exitLeave: "Yine de çık",
  close: "Kapat",
  // Uygulama içinde e-postayla giriş (10 Aralık 2026, PR-1): "Giriş yap" sayfasının ikinci görünümü; web giriş
  // sayfasına düşülmez.
  // Kayıt sayfası (10 Aralık 2026, PR-2): kayıt sayfanın içinde biter; sihirbaz açılmaz.
  gradeQuestion: "Kaçıncı sınıftasın?",
  gradeHint: "Kayıt için tek soru; konuları buna göre açarız.",
  consentHeading: "Kaydetmeden önce",
  signupTitle: "~E-postanla/*hesap* *aç.*",
  signupBody: "Şifre en az 8 karakter; büyük harf, küçük harf ve rakam içersin. Doğrulama bağlantısı e-postana gelir.",
  createAccount: "Hesabımı aç",
  creatingAccount: "Hesabın açılıyor…",
  otherSignupWays: "Diğer kayıt yolları",
  accountCreatedLogin: "Hesabın açıldı ama giriş yapılamadı. E-posta ve şifrenle giriş yap.",
  emailTitle: "~E-postanla/*giriş* *yap.*",
  emailBody: "Hesabının e-postası ve şifresi.",
  emailLabel: "E-posta",
  passwordLabel: "Şifre",
  showPassword: "Şifreyi göster",
  hidePassword: "Şifreyi gizle",
  forgot: "Şifremi unuttum",
  signIn: "Giriş yap",
  signingIn: "Giriş yapılıyor…",
  otherWays: "Diğer giriş yolları",
  unconfirmedLead: "E-postanı doğrulaman gerekiyor.",
  unconfirmedLink: "Doğrulama e-postasını yeniden gönder",
} as const;

export const SEGMENTS: { from: number; to: number; name: string }[] = [
  { from: STEP.name, to: STEP.name, name: "Sen" },
  { from: STEP.goal, to: STEP.demo, name: "Hedef" },
  { from: STEP.minutes, to: STEP.time, name: "Ritim" },
  { from: STEP.style, to: STEP.source, name: "Öğretmen" },
];

export const SKIPPABLE: readonly number[] = [STEP.focus, STEP.demo, STEP.source];
/**
 * Kurdele perdesiyle girilen adım: plan adımı (önce "plan kuruluyor"). Halka dolunca plan kartı da aynı perdeyle
 * açılır (`native-first-run.tsx`).
 */
export const WIPE_INTO: readonly number[] = [STEP.ready];

export type HeadlineWord = { text: string; dim: boolean; serif: boolean; lineBreak: boolean; delay: number };

export function headlineWords(source: string): HeadlineWord[] {
  const words: HeadlineWord[] = [];
  let order = 0;
  source.split("/").forEach((rawLine, lineIndex) => {
    const dim = rawLine.startsWith("~");
    const line = dim ? rawLine.slice(1) : rawLine;
    line.split(" ").forEach((raw, wordIndex) => {
      const serif = raw.startsWith("*");
      words.push({
        text: raw.replace(/\*/g, ""),
        dim,
        serif,
        lineBreak: lineIndex > 0 && wordIndex === 0,
        delay: 60 + order * 55,
      });
      order += 1;
    });
  });
  return words;
}

export function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first ? first.charAt(0).toLocaleUpperCase("tr") + first.slice(1) : "";
}

export function headlineFor(step: number, answers: FirstRunAnswers): string {
  if (step === STEP.detail) return answers.goal === "genel" ? "" : DETAIL_HEADLINE[answers.goal || "okul"];
  if (step === STEP.commit) return `~${answers.minutes} dakikanı/boşa *harcatmayız.*`;
  if (step === STEP.ready) {
    const name = firstName(answers.name);
    return name ? `~${name}, planın/*hazır.*` : "~Planın/*hazır.*";
  }
  return HEADLINES[step] ?? "";
}

export function subFor(step: number, answers: FirstRunAnswers): string {
  if (step === STEP.detail) return answers.goal === "genel" ? "" : DETAIL_SUB[answers.goal || "okul"];
  return SUBS[step] ?? "";
}

/** Ana düğme kapalı mı (zorunlu seçim yapılmadıysa). */
export function nextBlocked(step: number, answers: FirstRunAnswers): boolean {
  if (answers.goal === "genel" && step > STEP.goal) return false;
  switch (step) {
    case STEP.name:
      return answers.name.trim().length < 2;
    case STEP.goal:
      return !answers.goal;
    case STEP.detail:
      return !answers.detail;
    case STEP.focus:
      return !answers.examDate;
    case STEP.demo:
      return !answers.demoAnswer;
    case STEP.source:
      return !answers.source;
    default:
      return false;
  }
}

/**
 * U1 (17 Aralık 2026, bayrak `ui.v2.ilkdeneyim`): beş adım (karşılama, ad, hedef, ayrıntı, sınav ve dersler); sonra
 * doğrudan "Planını kaydet". Çıkanların yerini kayıttan sonraki ilk ekran tutar ("Notunu yükle", "Örneği dene", konu
 * kutusu); öğretmen, günlük süre ve saat varsayılanla kalır, sonradan değişir.
 */
export const FIRST_RUN_SHORT_STEPS: readonly number[] = [STEP.welcome, STEP.name, STEP.goal, STEP.detail, STEP.focus];

const FULL_STEPS: readonly number[] = Object.values(STEP);
const GENERAL_STEPS: readonly number[] = [STEP.welcome, STEP.name, STEP.goal];

/** Sınavsız öğrenci iki sürümde de konusunu kayıt sonrasında seçer. Adım kimlikleri değişmez. */
export function firstRunSteps(shortFlow: boolean, goal: FirstRunAnswers["goal"] = ""): readonly number[] {
  if (goal === "genel") return GENERAL_STEPS;
  return shortFlow ? FIRST_RUN_SHORT_STEPS : FULL_STEPS;
}

/** Sonraki adım yoksa kayıt sayfası açılır. */
export function nextStep(step: number, goal: FirstRunAnswers["goal"], shortFlow: boolean): number | null {
  const steps = firstRunSteps(shortFlow, goal);
  const index = steps.indexOf(step);
  return index < 0 ? null : steps[index + 1] ?? null;
}

export function shortNextStep(step: number, goal: FirstRunAnswers["goal"] = ""): number | null {
  return nextStep(step, goal, true);
}

/** Karşılamada geri yok. Plan hazırda geri çıkış onayını açar. */
export function previousStep(step: number, goal: FirstRunAnswers["goal"] = ""): number | null {
  if (step === STEP.ready) return null;
  const steps = firstRunSteps(false, goal);
  const index = steps.indexOf(step);
  return index > 0 ? steps[index - 1]! : null;
}

/** Kısa akışın ilerleme çubuğu: adım başına bir parça. */
export function shortSegmentFill(step: number, goal: FirstRunAnswers["goal"] = ""): { fills: number[]; name: string; index: number } {
  const steps = firstRunSteps(true, goal);
  const index = Math.max(0, steps.indexOf(step));
  const current = goal === "genel" && step === STEP.goal ? 100 : 60;
  return {
    fills: steps.map((_, i) => (i < index ? 100 : i === index ? current : 0)),
    name: SEGMENTS.find(({ from, to }) => step >= from && step <= to)?.name ?? "Plan",
    index,
  };
}

export function segmentFill(step: number, goal: FirstRunAnswers["goal"] = ""): { fills: number[]; name: string } {
  if (goal === "genel") return shortSegmentFill(step, goal);
  let name = "Plan";
  const fills = SEGMENTS.map((segment) => {
    if (step >= segment.from && step <= segment.to) name = segment.name;
    if (step > segment.to) return 100;
    if (step < segment.from) return 0;
    return Math.round(((step - segment.from + 0.6) / (segment.to - segment.from + 1)) * 100);
  });
  return { fills, name };
}

export function clampMinutes(value: number): number {
  const stepped = Math.round(value / MINUTES_STEP) * MINUTES_STEP;
  return Math.max(MINUTES_MIN, Math.min(MINUTES_MAX, stepped));
}

/** Halkada açıdan dakika: 0 üstte, saat yönünde; uçta sarmayı önler (120'den 5'e atlamaz). */
export function minutesFromAngle(fraction: number, previous: number, guard: boolean): number {
  let minutes = Math.round((fraction * MINUTES_MAX) / MINUTES_STEP) * MINUTES_STEP;
  if (guard) {
    if (previous >= 90 && minutes <= 30) minutes = MINUTES_MAX;
    else if (previous <= 30 && minutes >= 90) minutes = MINUTES_MIN;
  }
  return Math.max(MINUTES_MIN, Math.min(MINUTES_MAX, minutes));
}

const REACTIONS: [number, string][] = [
  [15, "Küçük ama düzenli"],
  [30, "Sağlam bir başlangıç"],
  [50, "Tam kıvamında"],
  [75, "Ciddi tempo"],
  [100, "Sınav haftası modu"],
  [Infinity, "Maraton"],
];

export function minutesReaction(minutes: number): { index: number; text: string } {
  const index = REACTIONS.findIndex(([limit]) => minutes <= limit);
  return { index, text: REACTIONS[index][1] };
}

export function durationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} dk`;
  return rest ? `${hours} sa ${rest} dk` : `${hours} sa`;
}

export const DAY_PARTS = [
  { title: "Konu anlatımı", color: "#FFA45C", share: 0.34 },
  { title: "Akıllı kartlar", color: "#F0508A", share: 0.22 },
  { title: "Konu testi", color: "#A78BFA", share: 0.33 },
  { title: "Yanlışlarının tekrarı", color: "#38BDF8", share: 0 },
] as const;

/** Örnek günün dağılımı; parçaların toplamı her zaman seçilen dakikadır. */
export function dayParts(minutes: number): { title: string; color: string; minutes: number }[] {
  const parts = DAY_PARTS.map((part) => ({ title: part.title, color: part.color, minutes: Math.round(minutes * part.share) }));
  const used = parts.slice(0, 3).reduce((sum, part) => sum + part.minutes, 0);
  parts[3].minutes = Math.max(0, minutes - used);
  return parts;
}

export function clampHour(value: number): number {
  return Math.max(HOUR_MIN, Math.min(HOUR_MAX, Math.round(value * 2) / 2));
}

export type DaySlot = { id: string; title: string; color: string; icon: "sun" | "set" | "moon"; preset: number };

export function daySlots(goal: GoalId | ""): DaySlot[] {
  const afternoon = goal === "uni" || goal === "akad" ? "İkindi" : "Okul çıkışı";
  return [
    { id: "sabah", title: "Sabah", color: "#FFA94D", icon: "sun", preset: 7 },
    { id: "ogle", title: "Öğle", color: "#7DD3FC", icon: "sun", preset: 11.5 },
    { id: "ikindi", title: afternoon, color: "#5B9DF9", icon: "sun", preset: 15 },
    { id: "aksam", title: "Akşam", color: "#F0508A", icon: "set", preset: 18 },
    { id: "gece", title: "Gece", color: "#6D4BE0", icon: "moon", preset: 21 },
  ];
}

export function slotIndex(startHour: number): number {
  if (startHour < 9.5) return 0;
  if (startHour < 13.5) return 1;
  if (startHour < 17) return 2;
  if (startHour < 20) return 3;
  return 4;
}

function clock(hour: number): string {
  const whole = Math.floor(hour) % 24;
  return `${String(whole).padStart(2, "0")}:${hour % 1 ? "30" : "00"}`;
}

export function hourRange(startHour: number): string {
  return `${clock(startHour)} – ${clock(startHour + WINDOW_HOURS)}`;
}

/**
 * Seçilen pencere ürünün hatırlatma saatlerinden (18:30, 19:00, 20:00, 21:00) birini kapsıyorsa o saat; kapsamıyorsa
 * null (hatırlatma saati değişmez; gece 22:00–08:00 sessizdir).
 */
export function reminderHourFor(startHour: number): StudyHour | null {
  const end = startHour + WINDOW_HOURS;
  const inside = STUDY_SLOTS.filter((slot) => {
    const at = slot.hour + slot.minute / 60;
    return at >= startHour && at < end;
  });
  if (inside.length === 0) return null;
  const preferred = inside.find((slot) => slot.hour === DEFAULT_STUDY_HOUR) ?? inside[0];
  return preferred.hour;
}

/**
 * Saat ekranındaki hatırlatma satırı: yalnız gerçekten kurulan yerel hatırlatmayı söyler. Pencere ürünün hatırlatma
 * saatlerinden birini kapsıyorsa o saat (girişten sonra tercihe yazılır, bildirim izni verilirse gelir); kapsamıyorsa
 * hatırlatma yok denir ve saatler söylenir.
 */
export function reminderLine(startHour: number): string {
  const hour = reminderHourFor(startHour);
  if (hour === null) {
    const first = STUDY_SLOTS[0].label;
    const last = STUDY_SLOTS[STUDY_SLOTS.length - 1].label;
    return `Bu saatlerde hatırlatma gelmez. Hatırlatmalar akşam ${first}–${last} arası.`;
  }
  return `Hatırlatma ${studySlotLabel(hour)} · bildirimlere izin verirsen gelir.`;
}

export function buildItems(minutes: number): { at: number; text: string }[] {
  return [
    { at: 18, text: "Müfredatın ve soru tipin eşleniyor" },
    { at: 42, text: "Zorlandığın dersler öne alınıyor" },
    { at: 68, text: `Günlük ${minutes} dakikan yerleşiyor` },
    { at: 92, text: "Öğretmeninin anlatım stili ayarlanıyor" },
  ];
}

export const GOAL_SHORT: Record<GoalId, string> = { okul: "Lise", yks: "YKS & LGS", uni: "Üniversite", akad: "Sınav hazırlığı", genel: "Genel öğrenme" };

/** Hedefini YKS olarak anlatan öğrenciye TYT veya AYT varsayımı yapma. */
export function goalDetail(goal: GoalId, id: string): Detail | null {
  if (goal === "okul" && /^s[5-8]$/.test(id)) {
    const title = `${id.slice(1)}. sınıf`;
    return { id, title, gradeLevel: title, learningGoal: SCHOOL };
  }
  if (goal === "yks" && id === "yks") return { id, title: "YKS", learningGoal: "YKS hazırlık" };
  return DETAILS[goal].find(item => item.id === id) ?? null;
}

export function detailOf(answers: FirstRunAnswers): Detail | null {
  if (!answers.goal) return null;
  return goalDetail(answers.goal, answers.detail);
}

export function profileLine(answers: FirstRunAnswers): string {
  if (!answers.goal) return "Hedef seçilmedi";
  const detail = detailOf(answers);
  return detail ? `${GOAL_SHORT[answers.goal]} · ${detail.title}` : GOAL_SHORT[answers.goal];
}

export function styleOf(answers: FirstRunAnswers) {
  return STYLES.find((style) => style.id === answers.style) ?? STYLES[1];
}

export function sourceOf(answers: FirstRunAnswers) {
  if (answers.goal === "genel") return null;
  return SOURCES.find((source) => source.id === answers.source) ?? null;
}

/**
 * Kurulumun ön dolu sınav tarihi (10 Aralık 2026, T-1 D8): ilk açılışta seçilen aralığın gün sayısı ("Bu hafta" 7,
 * "2–4 hafta" 21, "1–3 ay" 60, "3 aydan sonra" 90). "Henüz belli değil" ya da cevap yoksa null (varsayılan 30 gün).
 * Öğrenci tarih adımında değiştirir; uydurma tarih değil, kendi seçtiği aralığın gün sayısı.
 */
export function firstRunExamLeadDays(
  answers: { examDate: string; goal?: FirstRunAnswers["goal"] } | null | undefined,
): number | null {
  if (answers?.goal === "genel") return null;
  const option = EXAM_DATES.find((item) => item.id === answers?.examDate);
  const days = option ? Number.parseInt(option.days, 10) : Number.NaN;
  return Number.isFinite(days) && days > 0 ? days : null;
}

export function examDateOf(answers: FirstRunAnswers) {
  if (answers.goal === "genel") return null;
  return EXAM_DATES.find((item) => item.id === answers.examDate) ?? null;
}

/** Ad ekranındaki öğretmen baloncuğu: ad yazılınca tanışma cümlesi (eski tanışma ekranının yerine). */
export function teacherGreeting(name: string): string {
  const first = firstName(name);
  return first.length >= 2 ? `Merhaba ${first}, ${COPY.teacherMet}` : `Merhaba! ${COPY.teacherHello}`;
}

/** Odak ekranının ana düğmesi: seçilen ders sayısını söyler. */
export function focusCtaLabel(answers: FirstRunAnswers): string {
  return answers.subjects.length ? `${COPY.next} · ${answers.subjects.length} ders` : COPY.next;
}

/** Genel öğrenmede yalnız ad ve hedef sorulur. Önceki sınavın saklı yanıtları yeni kayda taşınmaz. */
export function withGoal(answers: FirstRunAnswers, goal: GoalId): FirstRunAnswers {
  if (goal === "genel") return { ...EMPTY_ANSWERS, name: answers.name, goal };
  if (answers.goal === goal) return answers;
  return { ...answers, goal, detail: "", grade: "", examDate: "", subjects: [], source: "", demoAnswer: "" };
}

export function toggled<T extends string>(items: readonly T[], id: T): T[] {
  return items.includes(id) ? items.filter((item) => item !== id) : [...items, id];
}

export type FirstRunSignupPreset = {
  fullName: string;
  gradeLevel?: string;
  learningGoal?: string;
  focusSubject?: string;
  tutorStyle: TutorStyle;
};

/** Kayıt sihirbazına giden ön dolum: yalnız kayıttaki bildiğimiz değerler. */
/**
 * Ayrıntı sınıfı söylemiyorsa (YKS'de TYT/AYT) kayıt sayfasında tek soru (10 Aralık 2026, PR-2). Seçenekler kayıttaki
 * bildiğimiz değerler (`GRADE_OPTIONS`); YKS'ye giren 11, 12 ya da mezun.
 */
export const SIGNUP_GRADE_CHOICES = ["11. sınıf", "12. sınıf", "Mezun"] as const;

/** Cevaplardan çıkmayan zorunlu kayıt alanı (yoksa null). */
export function missingSignupField(answers: FirstRunAnswers): "grade" | null {
  if (answers.goal === "genel") return null;
  return signupPresetFrom(answers).gradeLevel ? null : "grade";
}

/**
 * Kayıt sayfası sınıfı sorar mı: seçilen ayrıntı sınıfı söylemiyorsa (YKS'de TYT ve AYT). Öğrenci sınıfı seçince de
 * soru görünür kalır (seçtiğini görür, değiştirebilir); `missingSignupField` ise yalnız henüz seçilmediyse "grade" der.
 */
export function signupAsksGrade(answers: FirstRunAnswers): boolean {
  return answers.goal !== "genel" && !detailOf(answers)?.gradeLevel;
}

export function signupPresetFrom(answers: FirstRunAnswers): FirstRunSignupPreset {
  if (answers.goal === "genel") {
    return { fullName: answers.name.trim(), learningGoal: GENERAL_LEARNING_GOAL, tutorStyle: styleOf(EMPTY_ANSWERS).tutorStyle };
  }
  const detail = detailOf(answers);
  const known = new Set(SUBJECT_OPTIONS.map((subject) => subject.label));
  return {
    fullName: answers.name.trim(),
    gradeLevel: detail?.gradeLevel ?? ((SIGNUP_GRADE_CHOICES as readonly string[]).includes(answers.grade) ? answers.grade : undefined),
    learningGoal: detail?.learningGoal,
    focusSubject: answers.subjects.find((subject) => known.has(subject)),
    tutorStyle: styleOf(answers).tutorStyle,
  };
}

/** Saklanan cevapları doğrular; bozuk ya da eski kayıt null. */
export function parseAnswers(raw: string | null | undefined): FirstRunAnswers | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<FirstRunAnswers> | null;
    if (!value || typeof value !== "object") return null;
    const goal = GOALS.some((item) => item.id === value.goal) ? (value.goal as GoalId) : "";
    const name = typeof value.name === "string" ? value.name.slice(0, 40) : "";
    if (goal === "genel") return { ...EMPTY_ANSWERS, name, goal };
    const strings = (input: unknown) => (Array.isArray(input) ? input.filter((item): item is string => typeof item === "string").slice(0, 12) : []);
    return {
      ...EMPTY_ANSWERS,
      name,
      goal,
      detail: goal && goalDetail(goal, String(value.detail)) ? String(value.detail) : "",
      examDate: EXAM_DATES.some((item) => item.id === value.examDate) ? String(value.examDate) : "",
      subjects: strings(value.subjects),
      minutes: clampMinutes(Number(value.minutes) || EMPTY_ANSWERS.minutes),
      startHour: clampHour(Number(value.startHour) || EMPTY_ANSWERS.startHour),
      style: STYLES.some((item) => item.id === value.style) ? (value.style as StyleId) : EMPTY_ANSWERS.style,
      source: SOURCES.find((item) => item.id === value.source)?.id ?? "",
      grade: typeof value.grade === "string" && (SIGNUP_GRADE_CHOICES as readonly string[]).includes(value.grade) ? value.grade : "",
      character: isTeacherCharacterId(value.character) ? value.character : DEFAULT_TEACHER_CHARACTER,
    };
  } catch {
    return null;
  }
}

/** Seçili öğretmen karakteri (10. adım; 10 Aralık 2026). */
export function characterOf(answers: FirstRunAnswers) {
  return teacherCharacter(answers.character);
}
