import { actionCreditCost } from "@/lib/credits/config";
import type { ActionCode } from "@/lib/env";
import { joinTopicLabels, STUDIO_MAX_TOPICS, topicsDisplayLabel } from "@/lib/learning/studio-topics";

/**
 * "Ne hakkında olsun?" akışı (10 Aralık 2026, mobil kalite paketi PR-6): uygulamada çipten ya da "+" sayfasından
 * podcast, kartlar, konu testi, doğru/yanlış ve video başlatılınca üç ekran (kaynak → konular → materyal özeti).
 * Akış yeni bir üretim yolu açmaz: son düğme bugünkü stüdyo sayfasını (ya da hazırlığın video sayfasını) seçimle ve
 * kendiliğinden başlatmayla açar; uç, kredi ve bekleme ekranı aynı.
 *
 * Konular çoklu seçilir (10 Aralık 2026, ürün sahibinin kararı): stüdyo uçları `topics` listesini alır (2–6 konu,
 * `studio-topics.ts`); belgeyle her konunun sayfaları birleşir, toplam sayfa "belgenin tamamı" sınırını geçmez (bedel
 * aynı). Video tek konudan (1 dakikalık özet; uç `topicId` ister).
 */

/** Bir seferde seçilebilecek en çok konu (uçların sınırı). */
export const FLOW_MAX_TOPICS = STUDIO_MAX_TOPICS;

/** Video tek konu, öbür işler çoklu seçim. */
export function multiTopic(job: FlowJob): boolean {
  return job !== "video";
}

/** Konular ekranının alt düğmesi: hiç seçim yokken hazırlığın tamamı; seçim varsa sayısıyla. */
export function topicsButtonLabel(job: FlowJob, selected: number): string {
  if (!multiTopic(job)) return selected ? "Seçileni kullan" : "Bir konu seç";
  return selected ? `Seçilenleri kullan (${selected})` : "Hazırlığın tamamını kullan";
}

/** Stüdyo ucunun "belgenin tamamı" ifadesi (`studio-setup.tsx` ile aynı; sunucu `isWholeDocumentRequest` ile tanır). */
export const WHOLE_DOCUMENT_TOPIC = "Belgenin tamamı";

export const FLOW_JOBS = [
  "podcast",
  "kartlar",
  "test",
  "dogru-yanlis",
  "video",
  "sozlu",
  "yazili",
  "anlat",
] as const;
export type FlowJob = (typeof FLOW_JOBS)[number];

type FlowJobInfo = {
  /** `STUDIOS` kimliği (simge, renk, bedel aynı kaynaktan). */
  studioId: string;
  /** Ekrandaki ad. */
  name: string;
  /** Son düğmenin fiili: "{fiil} · X Kredi". */
  create: string;
  /** Kredi kodu (`config.ts`). */
  action: ActionCode;
  /** Stüdyo sayfası; video hazırlığın video sayfasındadır (null). */
  studioPath: string | null;
  /**
   * Stüdyo açılınca üretim kendiliğinden başlar mı (`baslat=1`). Anlatarak Öğren'de önce öğrenci yazar; ücret anlatım
   * değerlendirilince düşer, bu yüzden başlatma işareti gitmez.
   */
  autoStart?: boolean;
};

export const FLOW_JOB_INFO: Record<FlowJob, FlowJobInfo> = {
  podcast: {
    studioId: "podcast",
    name: "Podcast",
    create: "Podcast oluştur",
    action: "PODCAST_GENERATE",
    studioPath: "/studio/podcast",
  },
  kartlar: {
    studioId: "flashcard",
    name: "Kartlar",
    create: "Kartları oluştur",
    action: "FLASHCARD_GENERATE",
    studioPath: "/studio/flashcard",
  },
  test: {
    studioId: "quiz",
    name: "Konu testi",
    create: "Testi oluştur",
    action: "QUIZ_GENERATE",
    studioPath: "/studio/quiz",
  },
  "dogru-yanlis": {
    studioId: "dogru-yanlis",
    name: "Doğru / Yanlış",
    create: "Önermeleri oluştur",
    action: "TRUE_FALSE_GENERATE",
    studioPath: "/studio/dogru-yanlis",
  },
  video: {
    studioId: "video",
    name: "1 Dk Çizimli Video",
    create: "Videoyu oluştur",
    action: "SKETCH_VIDEO_GENERATE",
    studioPath: null,
  },
  // 10 Aralık 2026: çoklu konu bu üç stüdyoya da geldi; akış onları da açar.
  sozlu: {
    studioId: "sozlu",
    name: "Sözlü Sınav",
    create: "Sözlü sınavı başlat",
    action: "ORAL_EXAM_GENERATE",
    studioPath: "/studio/sozlu",
  },
  yazili: {
    studioId: "yazili",
    name: "Yazılı deneme",
    create: "Yazılıyı oluştur",
    action: "PRACTICE_EXAM_GENERATE",
    studioPath: "/studio/yazili",
  },
  anlat: {
    studioId: "anlat",
    name: "Anlatarak Öğren",
    create: "Anlatmaya başla",
    action: "ORAL_EXAM_GENERATE",
    studioPath: "/studio/anlat",
    autoStart: false,
  },
};

/** Stüdyo kimliğinden akışın işi (çip ve "+" sayfası bunu sorar); akışı olmayan stüdyoda null. */
export function flowJobForStudio(studioId: string): FlowJob | null {
  return (
    FLOW_JOBS.find((job) => FLOW_JOB_INFO[job].studioId === studioId) ?? null
  );
}

export function isFlowJob(value: unknown): value is FlowJob {
  return (
    typeof value === "string" &&
    (FLOW_JOBS as readonly string[]).includes(value)
  );
}

/** Akışın adresi. */
export function flowHref(job: FlowJob): string {
  return `/uret/${job}`;
}

/** İşin bedeli, ekrandaki biçimde ("15 Kredi"). */
export function flowCost(job: FlowJob): number {
  return actionCreditCost(FLOW_JOB_INFO[job].action) ?? 0;
}

/** Son düğmenin yazısı: "Podcast oluştur · 15 Kredi". */
export function flowCreateLabel(job: FlowJob): string {
  return `${FLOW_JOB_INFO[job].create} · ${flowCost(job)} Kredi`;
}

export type FlowTopicStatus = "unlearned" | "weak" | "learned";

export const FLOW_TOPIC_STATUS_LABEL: Record<FlowTopicStatus, string> = {
  unlearned: "Öğrenilmemiş",
  weak: "Zayıf",
  learned: "Öğrenildi",
};

export type FlowTopic = {
  id: string;
  label: string;
  /** Ünitenin alt başlıkları (ana ünite modeli); yoksa boş. */
  subtopics: string[];
  /** Yalnız ölçüm varsa; hiç ölçüm yoksa null. */
  status: FlowTopicStatus | null;
};

export type FlowPrep = {
  id: string;
  title: string;
  progressPct: number;
  /** Kalan gün; tarih yoksa null; geçmişse negatif. */
  daysLeft: number | null;
  /** Hazırlığın ana belgesi; stüdyoya "belgemden" diye gider. Belgesiz hazırlıkta null. */
  documentId: string | null;
  topics: FlowTopic[];
};

export type FlowMaterial =
  | {
      kind: "prep-all";
      prepId: string;
      prepTitle: string;
      documentId: string | null;
    }
  | {
      kind: "prep-topic";
      prepId: string;
      prepTitle: string;
      topicId: string;
      topicLabel: string;
      documentId: string | null;
    }
  | {
      kind: "prep-topics";
      prepId: string;
      prepTitle: string;
      topics: { id: string; label: string }[];
      documentId: string | null;
    }
  | { kind: "document"; documentId: string; fileName: string }
  | { kind: "text"; topic: string };

/** Materyal özetindeki kartın başlığı ve alt satırı. */
export function materialCard(material: FlowMaterial): {
  title: string;
  detail: string;
} {
  switch (material.kind) {
    case "prep-all":
      return { title: material.prepTitle, detail: "Hazırlığın tamamı" };
    case "prep-topic":
      return { title: material.topicLabel, detail: material.prepTitle };
    case "prep-topics":
      return {
        title: `${material.topics.length} konu`,
        detail: `${joinTopicLabels(material.topics.map((topic) => topic.label))} · ${material.prepTitle}`,
      };
    case "document":
      return { title: material.fileName, detail: "Yüklediğin belge" };
    case "text":
      return { title: material.topic, detail: "Yazdığın konu" };
  }
}

/**
 * Materyal özetinin kartları: birden çok konuda her konu ayrı numaralı kart (tek tek çıkarılır); öbür türlerde tek kart.
 */
export function materialCards(material: FlowMaterial): { key: string; title: string; detail: string }[] {
  if (material.kind === "prep-topics") {
    return material.topics.map((topic) => ({ key: topic.id, title: topic.label, detail: material.prepTitle }));
  }
  return [{ key: material.kind, ...materialCard(material) }];
}

/** Bir kartı çıkarınca kalan materyal: iki konudan biri çıkınca tek konu, son kart çıkınca materyal yok. */
export function withoutMaterialCard(material: FlowMaterial, key: string): FlowMaterial | null {
  if (material.kind !== "prep-topics") return null;
  const rest = material.topics.filter((topic) => topic.id !== key);
  if (rest.length >= 2) return { ...material, topics: rest };
  if (rest.length === 1) {
    return {
      kind: "prep-topic",
      prepId: material.prepId,
      prepTitle: material.prepTitle,
      topicId: rest[0].id,
      topicLabel: rest[0].label,
      documentId: material.documentId,
    };
  }
  return null;
}

/** Yazılan konu stüdyo ucunun kabul ettiği uzunlukta mı (3–500). */
export function validTypedTopic(value: string): boolean {
  const topic = value.trim();
  return topic.length >= 3 && topic.length <= 500;
}

/** Video yalnız bir hazırlığın tek konusundan üretilir (uç `topicId` ister). */
export function materialAllowed(job: FlowJob, material: FlowMaterial): boolean {
  if (job === "video") return material.kind === "prep-topic";
  return true;
}

/**
 * Son düğmenin gittiği adres: bugünkü stüdyo sayfası seçimle ve `baslat=1` ile (stüdyo bir kez kendiliğinden başlatır,
 * sonra parametreyi siler; yenilemede ikinci kredi yok). Video: hazırlığın video sayfası, konu ve çizimli kip.
 */
export function flowLaunchHref(
  job: FlowJob,
  material: FlowMaterial,
): string | null {
  if (!materialAllowed(job, material)) return null;
  if (job === "video") {
    if (material.kind !== "prep-topic") return null;
    // Video sayfası konu ve çizimli kiple açılınca üretimi bir kez kendisi başlatır (çalışan iş varsa ona bağlanır).
    const params = new URLSearchParams({
      topicId: material.topicId,
      mode: "sketch_reel",
    });
    return `/deneme-sinavlari/${material.prepId}/video?${params.toString()}`;
  }
  const path = FLOW_JOB_INFO[job].studioPath;
  if (!path) return null;
  const params = new URLSearchParams();
  switch (material.kind) {
    case "prep-all":
      params.set(
        "topic",
        material.documentId ? WHOLE_DOCUMENT_TOPIC : material.prepTitle,
      );
      if (material.documentId) params.set("documentId", material.documentId);
      break;
    case "prep-topic":
      params.set("topic", material.topicLabel);
      if (material.documentId) params.set("documentId", material.documentId);
      break;
    case "prep-topics": {
      // Uç listeyi `topics` diye alır; `topic` kutuda görünen ad (300 harf sınırına sığar).
      const labels = material.topics.map((topic) => topic.label);
      params.set("topic", topicsDisplayLabel(labels));
      for (const label of labels) params.append("topics", label);
      if (material.documentId) params.set("documentId", material.documentId);
      break;
    }
    case "document":
      params.set("topic", WHOLE_DOCUMENT_TOPIC);
      params.set("documentId", material.documentId);
      break;
    case "text":
      params.set("topic", material.topic.trim());
      break;
  }
  if (FLOW_JOB_INFO[job].autoStart !== false) params.set("baslat", "1");
  return `${path}?${params.toString()}`;
}

/** Konu listesinin süzgeci: durum yalnız ölçüm varsa; hiç ölçüm yoksa yalnız "Tümü". */
export type FlowTopicFilter = "all" | "unlearned" | "weak";

export function topicFilters(topics: readonly FlowTopic[]): FlowTopicFilter[] {
  return topics.some((topic) => topic.status !== null)
    ? ["unlearned", "weak", "all"]
    : ["all"];
}

export function filterTopics(
  topics: readonly FlowTopic[],
  filter: FlowTopicFilter,
): FlowTopic[] {
  if (filter === "all") return [...topics];
  return topics.filter((topic) => topic.status === filter);
}

export const FLOW_FILTER_LABEL: Record<FlowTopicFilter, string> = {
  unlearned: "Öğrenilmemiş",
  weak: "Zayıf",
  all: "Tümü",
};

/** Hazırlık satırının alt bilgisi: "12 gün kaldı · %34". */
export function prepLine(
  prep: Pick<FlowPrep, "daysLeft" | "progressPct">,
): string {
  const pct = `%${Math.max(0, Math.min(100, Math.round(prep.progressPct)))}`;
  if (prep.daysLeft === null) return pct;
  if (prep.daysLeft < 0) return `Sınav geçti · ${pct}`;
  if (prep.daysLeft === 0) return `Sınav bugün · ${pct}`;
  return `${prep.daysLeft} gün kaldı · ${pct}`;
}
