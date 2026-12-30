import { arithmeticExample, generatedTopics } from "./guest-arithmetic";
import { goalDetail, GOALS, type FirstRunAnswers } from "./first-run";

// Guest data is local, short-lived, and restricted to catalog IDs. Never persist a name,
// transcript, answer text, PDF or credential before the student decides to save.
export const GUEST_DRAFT_KEY = "cp.guest.plan.1";
export const GUEST_SOUND_KEY = "cp.guest.sound.1";
export const GUEST_TTL = 7 * 86_400_000;

export type Sample = {
  subject: string;
  topic: string;
  minutes: number;
  follow: [string, string];
  lines: [string, string, string];
  notes: [string, string, string];
  options: [string, string, string];
  answer: number;
  hint: string;
  explanation: string;
};

const prepared = {
  math: {
    subject: "Matematik", topic: "Yüzde hesabı", minutes: 6,
    follow: ["İndirimli fiyatı bul", "İki indirimi karşılaştır"],
    lines: ["Yüzde 10, bir miktarın onda biridir. 80’i 10’a bölersek 8 buluruz.",
      "Yüzde 20 için iki tane yüzde 10 alalım. 80’in yüzde 20’si 16 eder.",
      "80 liranın yüzde 30’u kaç liradır?"],
    notes: ["80 ÷ 10 = 8", "2 × 8 = 16", "3 × 8 = ?"],
    options: ["16", "24", "56"], answer: 1,
    hint: "İndirim tutarını arıyoruz. Üç tane 8’i topla.", explanation: "Üç tane 8, 24 eder. 56 lira ise indirimden sonra kalan tutardır.",
  },
  physics: {
    subject: "Fizik", topic: "Kütle ve ağırlık", minutes: 5,
    follow: ["Yer çekimini değiştir", "İki ağırlığı karşılaştır"],
    lines: ["Bir kutunun kütlesi bir kilogram. Yer çekimi ivmesini on alırsak ağırlığı on newton olur.",
      "Beş kutunun toplam ağırlığı beş çarpı on, yani elli newton.",
      "İki kutuyu çıkarırsan kalan üç kutunun toplam ağırlığı kaç newton olur?"],
    notes: ["1 × 10 = 10 N", "5 × 10 = 50 N", "3 × 10 = ?"],
    options: ["3 N", "13 N", "30 N"], answer: 2,
    hint: "Üç kutunun her biri 10 N. Ağırlıklarını topla.", explanation: "Üç kutu için 3 × 10 = 30 N.",
  },
  english: {
    subject: "İngilizce", topic: "Geçmiş zaman", minutes: 5,
    follow: ["Bir anını anlat", "Düzensiz fiilleri pekiştir"],
    lines: ["Dün bitmiş bir eylemi anlatırken fiilin geçmiş zaman biçimini kullanırız.",
      "Gitmek anlamındaki go, geçmiş zamanda went olur.",
      "Dün okula gittim cümlesinde boşluğa hangisi gelir?"],
    notes: ["Today → Yesterday", "I go → I went", "Yesterday I … to school."],
    options: ["went", "go", "goes"], answer: 0,
    hint: "Yesterday, geçmiş zamanı işaret ediyor.", explanation: "Yesterday I went to school. Geçmiş zamanda go yerine went kullandık.",
  },
  future: {
    subject: "İngilizce", topic: "Gelecek zaman", minutes: 5,
    follow: ["Bir tahminde bulun", "Will ile soru sor"],
    lines: [
      "Yarın için bir tahmin yapalım. İngilizcede tahminimizi will ile anlatabiliriz. Will’den sonra fiilin yalın biçimi gelir.",
      "Bence yarın yağmur yağacak derken I think it will rain tomorrow deriz. Will’den sonra rains yerine rain kullandık.",
      "Arkadaşının yarın arayacağını tahmin ediyorsun. Will’den sonra hangi sözcük gelir?",
    ],
    notes: ["will + fiil", "It will rain.", "She will … me."],
    options: ["calls", "call", "called"], answer: 1,
    hint: "She calls deriz. Ama will varsa fiile s veya geçmiş zaman eki ekleme.",
    explanation: "She will call me tomorrow. Will’den sonra call yalın kaldı.",
  },
  stats: {
    subject: "İstatistik", topic: "Ortanca değer", minutes: 6,
    follow: ["Çift sayıda veriyi sırala", "Ortalama ile karşılaştır"],
    lines: ["Ortanca değeri bulmak için önce sayıları küçükten büyüğe sıralarız.",
      "Üç değer olduğunda sıranın ortasındaki ikinci değeri alırız. Burada ortanca beş.",
      "Dokuz, iki ve yedi sayılarının ortancası kaçtır?"],
    notes: ["8, 3, 5 → 3, 5, 8", "3 < 5 < 8", "9, 2, 7 → ?"],
    options: ["2", "7", "9"], answer: 1,
    hint: "Önce en küçük ve en büyük sayıyı bul. Aralarında hangisi kalıyor?", explanation: "Sıralama 2, 7, 9. Ortadaki değer 7.",
  },
  anatomy: {
    subject: "Anatomi", topic: "Anatomik yönler", minutes: 5,
    follow: ["Kol üzerinde göster", "İki yapıyı karşılaştır"],
    lines: ["Bir uzuvda, gövdeye bağlanma noktasına yakın olan yapıya proksimal deriz.",
      "Dirsek, el bileğine göre gövdeye daha yakındır. Bu yüzden bileğe göre proksimaldir.",
      "Aynı kolda hangisi dirseğe göre daha proksimaldir?"],
    notes: ["Yakın → proksimal", "Dirsek → el bileği", "? → dirsek → el"],
    options: ["El", "Bilek", "Omuz"], answer: 2,
    hint: "Kolun gövdeyle birleştiği noktayı düşün.", explanation: "Omuz, gövdeye dirsekten daha yakındır.",
  },
} satisfies Record<string, Sample>;

export const SAMPLES = { ...prepared, ...generatedTopics };
export type SampleId = keyof typeof SAMPLES;
export type GuestDraft = Pick<FirstRunAnswers, "goal" | "detail"> & { sample: SampleId };

export function guestSubjects({ goal, detail }: Pick<FirstRunAnswers, "goal" | "detail">): SampleId[] {
  if (detail === "yds") return ["english"];
  if (["tus", "dus", "tip"].includes(detail)) return ["anatomy", "stats"];
  if (["ales", "kpss", "dgs"].includes(detail)) return ["math", "stats"];
  if (goal === "uni") return ["stats", "physics", "english"];
  if (detail === "lgs") return ["math", "english"];
  return ["math", "physics", "english"];
}

export function allowedSample(subjects: SampleId[], id: SampleId, general = false) {
  if (id === "rank") return general;
  if (id === "future") return subjects.includes("english");
  return subjects.includes(id) || (subjects.includes("math") && (id === "fraction" || id === "ratio"));
}

export function previewLesson(id: SampleId, seed: number): Sample {
  if (id === "fraction" || id === "ratio" || id === "rank") return arithmeticExample(id, seed);
  return prepared[id];
}

// One small random number for the free examples, never the chosen topic or the transcript.
// A replay after closing the sheet or the tab keeps the board, hint and answer together.
export function guestExampleSeed() {
  const key = "cp.guest.seed.1";
  const now = Date.now();
  const next = Math.floor(Math.random() * 256);
  try {
    const raw = localStorage.getItem(key);
    if (raw && raw.length < 80) {
      const [seed, at] = raw.split(":").map(Number);
      if (Number.isInteger(seed) && seed >= 0 && seed < 256 && at <= now && now - at < GUEST_TTL) return seed;
    }
    localStorage.setItem(key, next + ":" + now);
  } catch { /* Storage is optional. Generation stays local. */ }
  return next;
}

export function readGuest(raw: string | null, now: number): GuestDraft | null {
  try {
    if (!raw || raw.length > 500) return null;
    const { goal, detail, sample, at } = JSON.parse(raw);
    if (!Number.isSafeInteger(at) || at > now || now - at >= GUEST_TTL) return null;
    if (!GOALS.some(g => g.id === goal)) return null;
    if (goal === "genel" ? detail !== "" : !goalDetail(goal, detail)) return null;
    if (!allowedSample(guestSubjects({ goal, detail }), sample, goal === "genel")) return null;
    return { goal, detail, sample };
  } catch { return null; }
}

export function rememberGuest(draft: GuestDraft | null) {
  try {
    if (!draft) localStorage.removeItem(GUEST_DRAFT_KEY);
    else localStorage.setItem(GUEST_DRAFT_KEY, JSON.stringify({
      goal: draft.goal, detail: draft.detail, sample: draft.sample, at: Date.now(),
    }));
  } catch { /* Storage may be disabled. This session still works. */ }
}

export function resumeGuest() {
  try {
    const draft = readGuest(localStorage.getItem(GUEST_DRAFT_KEY), Date.now());
    if (!draft) rememberGuest(null);
    return draft;
  } catch { return null; }
}
