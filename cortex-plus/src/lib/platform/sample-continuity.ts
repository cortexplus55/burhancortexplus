import type { GuestDraft, SampleId } from "./guest-lesson";

// Yalnız bu sekmede sunum ipucu. Cevap, puan, seviye veya öğrenme kanıtı kaydedilmez.
const PREVIEW = "cp.guest.example.1";
const NEXT = "cp.lesson.example.1";
const LIFE = 30 * 60 * 1000;
const fresh = (at: number) => Number.isSafeInteger(at) && at <= Date.now() && Date.now() - at < LIFE;

export function notePreview(draft: GuestDraft | null, correct: boolean) {
  try {
    sessionStorage.removeItem(PREVIEW);
    sessionStorage.removeItem(NEXT);
    if (draft && correct) {
      const { goal, detail, sample } = draft;
      sessionStorage.setItem(PREVIEW, JSON.stringify({goal, detail, sample, at:Date.now()}));
    }
  } catch { /* İsteğe bağlı ipucu. */ }
}

export function bindPreview(draft: GuestDraft, owner: string) {
  try {
    const hint = JSON.parse(sessionStorage.getItem(PREVIEW) ?? "null");
    sessionStorage.removeItem(PREVIEW);
    sessionStorage.removeItem(NEXT);
    if (!owner || !hint || !fresh(hint.at) || hint.goal !== draft.goal ||
        hint.detail !== draft.detail || hint.sample !== draft.sample) return;
    sessionStorage.setItem(NEXT, JSON.stringify({sample:draft.sample, owner, at:Date.now()}));
  } catch { /* Dersi engelleme. */ }
}

export type ExampleLink = { connection: string; example: string };
const examples: Record<SampleId, ExampleLink & { topics: string[] }> = {
  rank: {
    topics:["matrisin rankı", "matris rankı"],
    connection:"Pozitif tekil değerleri saymıştın. Şimdi eşit olan iki değeri düşün.",
    example:"Tekil değerler 5, 5 ve 0 ise iki ayrı pozitif değer sayılır. Rank 2 olur.",
  },
  ratio: {
    topics:["doğru orantı", "oran ve orantı", "oran orantı"],
    connection:"Tarifte kişi başına düşeni buldun. Şimdi aynı yolu birim fiyat için deneyelim.",
    example:"4 kalem 28 TL ise bir kalem 7 TL olur. 6 kalemin fiyatı 6 × 7 = 42 TL.",
  },
  fraction: {
    topics:["bir çokluğun kesrini bulma", "kesirler", "bir sayının kesrini bulma"],
    connection:"Bilyeleri eş gruplara ayırdın. Şimdi aynı yolu kitap sayfalarında deneyelim.",
    example:"40 sayfanın beşte ikisini okumak için önce 40 ÷ 5 = 8, sonra 2 × 8 = 16 sayfa buluruz.",
  },
  math: {
    topics:["yüzde hesabı", "yüzde hesaplama", "yüzdeler", "yüzde problemleri"],
    connection:"Örnekte tutarın bir yüzdesini buldun, şimdi indirimden sonra kalanı bulalım.",
    example:"120 TL’nin %25’i 30 TL. Etiketteki fiyat 120 − 30 = 90 TL olur.",
  },
  physics: {
    topics:["kütle ve ağırlık", "kütle ve ağırlık ilişkisi"],
    connection:"Kutuların ağırlığını buldun, şimdi aynı kütleyi Ay’a götürelim.",
    example:"2 kg’lık çanta Ay’da da 2 kg. Yer çekimi yaklaşık 1,6 m/s² olduğu için ağırlığı 2 × 1,6 = 3,2 N.",
  },
  english: {
    topics:["geçmiş zaman", "simple past", "simple past tense", "past simple", "ingilizce geçmiş zaman"],
    connection:"Örnekte “go” fiilinin geçmişini buldun, bu kez “eat” fiiline bakalım.",
    example:"I eat an apple every day. → Yesterday I ate an apple.",
  },
  future: {
    topics:["gelecek zaman", "simple future", "future simple", "ingilizce gelecek zaman"],
    connection:"Tahmininde will’den sonra yalın fiil kullandın. Şimdi bir soru soralım.",
    example:"She will call. → Will she call? Will başa gelir, call yine yalın kalır.",
  },
  stats: {
    topics:["ortanca değer", "medyan", "medyan (ortanca)"],
    connection:"Üç sayının ortancasını buldun, şimdi dört sayı kullanalım.",
    example:"1, 3, 7, 9 dizisinde iki orta değer var. Ortanca (3 + 7) ÷ 2 = 5.",
  },
  anatomy: {
    topics:["anatomik yönler", "anatomik yön terimleri"],
    connection:"Kolda gövdeye yakın olanı buldun, bu kez bacakta uzağa bakalım.",
    example:"Ayak bileği dize göre gövdeden daha uzaktadır. Bu yüzden dize göre distaldir.",
  },
};

const normalize = (s?: string | null) => (s ?? "").normalize("NFC").toLocaleLowerCase("tr-TR").replace(/\s+/g," ").trim();

/** İlk yeni ders işareti tüketir. Yakın sözcükler veya başka bir hesabın dersi eşleşmez. */
export function takeExample(owner: string, topic?: string | null, subject?: string | null): ExampleLink | null {
  try {
    const raw = sessionStorage.getItem(NEXT);
    sessionStorage.removeItem(NEXT);
    if (!raw || !owner) return null;
    const hint = JSON.parse(raw);
    if (!hint || !fresh(hint.at) || hint.owner !== owner || !Object.hasOwn(examples, hint.sample)) return null;
    const line = examples[hint.sample as SampleId];
    const label = normalize(topic);
    if (!line.topics.includes(label)) return null;
    if ((label === "geçmiş zaman" || label === "gelecek zaman") && !/ingilizce|english|yds/.test(normalize(subject))) return null;
    return { connection: line.connection, example:line.example };
  } catch { return null; }
}
