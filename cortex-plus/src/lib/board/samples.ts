import { layoutBoard } from "@/lib/board/layout";
import type { BoardModel } from "@/lib/board/model";
import type { BoardScript } from "@/lib/board/script";

/**
 * Elle yazılmış beş örnek tahta (11 Aralık 2026): "Tahta demosunu izle" (0 Kredi) ve uçtan uca örnek ekranlar
 * (`/e2e/tahta`) aynı senaryolardan. Model çağrısı yok; yerleşim sunucudakiyle aynı işlevden geçer.
 */

export const BOARD_SAMPLE_IDS = ["hucre", "newton", "fotosentez", "turev", "iklim"] as const;
export type BoardSampleId = (typeof BOARD_SAMPLE_IDS)[number];

export const BOARD_SAMPLE_TITLES: Record<BoardSampleId, string> = {
  hucre: "Hücre",
  newton: "Newton'un 2. yasası",
  fotosentez: "Fotosentez",
  turev: "Türev",
  iklim: "Türkiye'nin iklim tipleri",
};

const SAMPLES: Record<BoardSampleId, BoardScript> = {
  hucre: {
    question: "Hücre nasıl çalışır?",
    title: "Hücre",
    summary: ["Çekirdek hücreyi yönetir; DNA burada saklanır.", "Mitokondri besinden ATP üretir.", "Ribozom protein üretir, Golgi paketleyip gönderir."],
    steps: [
      { type: "say", text: "Hücreyi küçük bir fabrikaya benzetebiliriz: her organelin ayrı bir görevi var." },
      { type: "draw", id: "cell", asset: "cell", params: { type: "animal" } },
      { type: "say", text: "Yönetim merkezi çekirdek. DNA burada saklanır ve hücrenin hangi proteini üreteceğini belirler." },
      { type: "label", id: "lbl-nucleus", target: "cell", anchor: "nucleus", text: "çekirdek" },
      { type: "highlight", target: "lbl-nucleus", style: "underline", color: "red" },
      { type: "say", text: "Mitokondri hücrenin enerji santralidir; besinlerdeki enerjiyi ATP'ye çevirir." },
      { type: "label", id: "lbl-mito", target: "cell", anchor: "mitochondria", text: "mitokondri" },
      { type: "say", text: "Ribozomlar proteinleri üretir. Granüllü endoplazmik retikulum bu proteinleri taşır, Golgi cisimciği de paketleyip gönderir." },
      { type: "label", id: "lbl-ribo", target: "cell", anchor: "ribosome", text: "ribozom" },
      { type: "label", id: "lbl-er", target: "cell", anchor: "er", text: "granüllü ER" },
      { type: "label", id: "lbl-golgi", target: "cell", anchor: "golgi", text: "Golgi" },
      { type: "highlight", target: "lbl-golgi", style: "underline", color: "red" },
      {
        type: "ask",
        id: "soru1",
        question: "Hücrede proteinleri paketleyip gideceği yere gönderen organel hangisidir?",
        options: ["Golgi cisimciği", "Mitokondri", "Ribozom"],
        correct: 0,
        hint: "Biri proteini üretir, biri paketler. Üretmek ile paketlemeyi birbirinden ayır.",
        explanation: "Golgi cisimciği proteinleri paketler ve gönderir; ribozom ise proteini üretir.",
      },
      { type: "say", text: "Özetle: çekirdek yönetir, mitokondri enerji üretir, ribozom üretir, Golgi paketler." },
      { type: "write", text: "Çekirdek → yönetir", color: "indigo" },
      { type: "write", text: "Mitokondri → ATP üretir", color: "indigo" },
    ],
  },
  newton: {
    question: "Newton'un ikinci yasası nedir?",
    title: "Newton'un 2. Yasası",
    summary: ["Net kuvvet = kütle × ivme.", "Kuvvet artarsa ivme artar.", "Kütle artarsa aynı kuvvetle ivme azalır."],
    steps: [
      { type: "say", text: "Bir cisme net bir kuvvet etki ederse cisim ivme kazanır." },
      { type: "draw", id: "kutu", asset: "force_block", params: { forces: ["applied", "friction", "weight", "normal"], mass: "m" } },
      { type: "say", text: "Cisme sağa doğru F kuvveti uyguluyoruz. Sürtünme ise hareketin tersine etki eder." },
      { type: "label", id: "lbl-f", target: "kutu", anchor: "applied", text: "Uygulanan kuvvet" },
      { type: "label", id: "lbl-s", target: "kutu", anchor: "friction", text: "Sürtünme" },
      { type: "say", text: "Ağırlık ile yerin tepki kuvveti birbirini dengeler; bu yüzden cisim yalnız yatayda hızlanır." },
      { type: "label", id: "lbl-g", target: "kutu", anchor: "weight", text: "Ağırlık" },
      { type: "label", id: "lbl-n", target: "kutu", anchor: "normal", text: "Tepki kuvveti" },
      { type: "say", text: "Yasa şöyle der: net kuvvet, kütle ile ivmenin çarpımına eşittir." },
      { type: "formula", id: "f1", tex: "F_{net} = m \\cdot a" },
      { type: "highlight", target: "f1", style: "box", color: "red" },
      {
        type: "ask",
        id: "soru1",
        question: "Kütlesi 2 kg olan bir cisme 10 N net kuvvet etki ediyor. Cismin ivmesi kaç m/s² olur?",
        options: ["5 m/s²", "20 m/s²", "0,2 m/s²"],
        correct: 0,
        hint: "Formülü ivmeyi yalnız bırakacak biçimde düzenle: kuvveti kütleyle çarpmak mı, kütleye bölmek mi gerekir?",
        explanation: "İvme, net kuvvetin kütleye bölümüdür: 10 bölü 2, yani 5 metre bölü saniye kare.",
      },
      { type: "say", text: "Aklında kalsın: kuvvet artarsa ivme artar, kütle artarsa aynı kuvvetle ivme azalır." },
      { type: "write", text: "F artar → a artar", color: "green" },
      { type: "write", text: "m artar → a azalır", color: "indigo" },
    ],
  },
  fotosentez: {
    question: "Fotosentez nasıl gerçekleşir?",
    title: "Fotosentez",
    summary: ["Bitki güneş ışığıyla kendi besinini üretir.", "Karbondioksit ve su girer; glikoz ve oksijen çıkar.", "Işığı kloroplasttaki klorofil yakalar."],
    steps: [
      { type: "say", text: "Bitkiler güneş ışığının enerjisini kullanarak kendi besinlerini üretir. Buna fotosentez denir." },
      { type: "draw", id: "yaprak", asset: "leaf" },
      { type: "say", text: "Yaprak havadan karbondioksiti alır; su da köklerden gelir." },
      { type: "label", id: "lbl-co2", target: "yaprak", anchor: "co2", text: "Karbondioksit (CO₂)" },
      { type: "label", id: "lbl-su", target: "yaprak", anchor: "water", text: "Su (H₂O)" },
      { type: "say", text: "Kloroplasttaki klorofil güneş ışığını yakalar." },
      { type: "label", id: "lbl-klor", target: "yaprak", anchor: "chloroplast", text: "Kloroplast" },
      { type: "say", text: "Sonuçta glikoz üretilir ve oksijen havaya verilir." },
      { type: "label", id: "lbl-o2", target: "yaprak", anchor: "o2", text: "Oksijen (O₂)" },
      { type: "formula", id: "f1", tex: "6CO_2 + 6H_2O \\rightarrow C_6H_{12}O_6 + 6O_2" },
      {
        type: "ask",
        id: "soru1",
        question: "Fotosentez sonucunda havaya verilen gaz hangisidir?",
        options: ["Oksijen", "Karbondioksit", "Azot"],
        correct: 0,
        hint: "Fotosentezde bir gaz kullanılır, bir gaz üretilir. Girenle çıkanı ayır.",
        explanation: "Bitki karbondioksiti kullanır, oksijeni havaya verir.",
      },
      { type: "say", text: "Özetle: ışık ve klorofil sayesinde karbondioksit ile su, glikoza ve oksijene dönüşür." },
      { type: "write", text: "Giren: CO₂ + su + ışık", color: "cyan" },
      { type: "write", text: "Çıkan: glikoz + O₂", color: "green" },
    ],
  },
  turev: {
    question: "Türev nedir?",
    title: "Türev",
    summary: ["Türev, bir noktadaki anlık değişim hızıdır.", "Grafikte o noktadaki teğetin eğimidir.", "f(x) = x² için f'(x) = 2x."],
    steps: [
      { type: "say", text: "Türev, bir fonksiyonun bir noktadaki anlık değişim hızıdır." },
      { type: "draw", id: "graf", asset: "plane", params: { plot: "parabola", tangentAt: 2 } },
      { type: "say", text: "Grafikte bu, o noktadaki teğet doğrusunun eğimi demektir." },
      { type: "label", id: "lbl-p", target: "graf", anchor: "point", text: "x = 2 noktası" },
      { type: "label", id: "lbl-t", target: "graf", anchor: "tangent", text: "Teğet doğrusu" },
      { type: "say", text: "Tanımı limitle yazılır: aralık sıfıra yaklaşırken ortalama değişim hızının limiti." },
      { type: "formula", id: "f1", tex: "f'(a) = \\lim_{h \\to 0} \\frac{f(a+h) - f(a)}{h}" },
      { type: "say", text: "Bu grafikteki fonksiyon için türev f üssü x eşittir x olur; x eşit 2 noktasında eğim 2'dir." },
      { type: "formula", id: "f2", tex: "f'(x) = x" },
      {
        type: "ask",
        id: "soru1",
        question: "f(x) = x² fonksiyonunun x = 3 noktasındaki türevi kaçtır?",
        options: ["6", "9", "3"],
        correct: 0,
        hint: "Önce türevi bul: üs başa gelir, üs bir azalır. Sonra x yerine 3 koy; fonksiyonun değerini değil eğimini arıyorsun.",
        explanation: "f üssü x eşittir 2x olduğundan, x eşit 3 noktasında türev 6'dır.",
      },
      { type: "say", text: "Aklında kalsın: eğim pozitifse fonksiyon artar, negatifse azalır." },
      { type: "write", text: "Eğim > 0 → artan", color: "green" },
      { type: "write", text: "Eğim < 0 → azalan", color: "red" },
    ],
  },
  iklim: {
    question: "Türkiye'de hangi iklim tipleri görülür?",
    title: "Türkiye'nin İklimleri",
    summary: ["Karadeniz iklimi: her mevsim yağışlı.", "Akdeniz iklimi: yazlar sıcak ve kurak, kışlar ılık ve yağışlı.", "Karasal iklim: yazlar sıcak ve kurak, kışlar soğuk ve karlı."],
    steps: [
      { type: "say", text: "Türkiye'de üç ana iklim tipi görülür: Karadeniz, Akdeniz ve karasal iklim." },
      { type: "draw", id: "harita", asset: "turkey_map", params: { climate: true } },
      { type: "say", text: "Karadeniz kıyılarında her mevsim yağışlı Karadeniz iklimi görülür." },
      { type: "label", id: "lbl-kd", target: "harita", anchor: "karadeniz", text: "Karadeniz iklimi", color: "green" },
      { type: "say", text: "Akdeniz ve Ege kıyılarında yazlar sıcak ve kurak, kışlar ılık ve yağışlıdır." },
      { type: "label", id: "lbl-ak", target: "harita", anchor: "akdeniz", text: "Akdeniz iklimi", color: "indigo" },
      { type: "say", text: "İç ve doğu bölgelerde ise yazları sıcak ve kurak, kışları soğuk ve karlı karasal iklim görülür." },
      { type: "label", id: "lbl-ka", target: "harita", anchor: "dogu_anadolu", text: "Karasal iklim" },
      {
        type: "ask",
        id: "soru1",
        question: "Türkiye'de her mevsim yağış alan iklim tipi hangisidir?",
        options: ["Karadeniz iklimi", "Akdeniz iklimi", "Karasal iklim"],
        correct: 0,
        hint: "Yazın kurak geçen iklimleri ele. Hangisinde kurak bir mevsim yok?",
        explanation: "Karadeniz ikliminde her mevsim yağış görülür; Akdeniz ve karasal iklimde yazlar kuraktır.",
      },
      { type: "say", text: "Özetle: yağışın mevsimlere dağılımı iklim tipini ayırmanın anahtarıdır." },
      { type: "write", text: "Her mevsim yağış → Karadeniz", color: "green" },
      { type: "write", text: "Yaz kurak, kış ılık → Akdeniz", color: "indigo" },
      { type: "write", text: "Yaz kurak, kış soğuk → Karasal", color: "chalk" },
    ],
  },
};

export function isBoardSampleId(value: unknown): value is BoardSampleId {
  return typeof value === "string" && (BOARD_SAMPLE_IDS as readonly string[]).includes(value);
}

export function boardSampleScript(id: BoardSampleId): BoardScript {
  return SAMPLES[id];
}

export function boardSampleModel(id: BoardSampleId): BoardModel {
  return layoutBoard(SAMPLES[id]).model;
}
