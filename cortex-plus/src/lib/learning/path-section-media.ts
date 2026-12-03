import { studySketchVideoHref } from "@/lib/learning/study-tools";

/**
 * Konu bloğunun medya kısayolu (1 Dk Çizimli Video Özeti), 1 Aralık 2026. Canlıda dört konulu hazırlıkta kısayol yalnız
 * ilk konunun bloğunda görünüyordu: bağlantı yalnız açık bölümde çiziliyor, konu kimliği bulunamayan blokta (belgeli
 * hazırlıkta düğüm belge konu düğümünün kimliğini taşır) hiç kurulmuyordu. Şimdi her konu bloğu kısayolu taşır; konu
 * önce kimlikle (konu satırı ya da belge konu düğümü), sonra adla bulunur; bulunamazsa video sayfası konu seçimiyle
 * açılır. Konu sayısından ve bölümün açık olmasından bağımsızdır. Konu bloğu olmayan bölümde (sınav finali, tarihli
 * tekrar) kısayol yoktur.
 */
export type SectionMediaTopic = { id: string; label: string; documentTopicNodeId?: string | null };

type SectionLike = {
  id: string;
  title: string;
  review?: boolean;
  nodes: readonly { sessionMeta?: { topicId?: string | null } | null }[];
};

function fold(value: string | null | undefined): string {
  return (value ?? "").trim().toLocaleLowerCase("tr-TR");
}

export function isTopicSection(section: Pick<SectionLike, "id" | "review">): boolean {
  return section.id.startsWith("topic:") && !section.review;
}

/** Bölümün konusu: düğümlerin taşıdığı kimlik (iki kimlik de tanınır), yoksa bölümün adı. */
export function sectionTopic(section: SectionLike, topics: readonly SectionMediaTopic[]): SectionMediaTopic | null {
  const ids = section.nodes.map((node) => node.sessionMeta?.topicId?.trim() ?? "").filter(Boolean);
  const byId = ids.length
    ? topics.find((topic) => ids.some((id) => id === topic.id || (topic.documentTopicNodeId && id === topic.documentTopicNodeId)))
    : undefined;
  if (byId) return byId;
  const wanted = fold(section.title);
  return wanted ? (topics.find((topic) => fold(topic.label) === wanted) ?? null) : null;
}

/** Konu bloğunun çizimli video bağlantısı; konu bloğu değilse null. */
export function sectionSketchHref(
  prepId: string,
  section: SectionLike,
  topics: readonly SectionMediaTopic[],
): string | null {
  if (!isTopicSection(section)) return null;
  const topic = sectionTopic(section, topics);
  return topic
    ? studySketchVideoHref(prepId, topic.label, [{ id: topic.id, label: topic.label }])
    : studySketchVideoHref(prepId, null);
}
