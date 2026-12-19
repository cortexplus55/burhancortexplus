import { foldTr, type AcademicDomain } from "./archetype";
import type { ConceptItem, ConceptStructureData, VisualScene } from "./schema";

/** Bağın ucu: kimlik, etiket ya da 1'den sıra numarası. */
function itemIndex(items: ConceptItem[], ref: string): number {
  const key = foldTr(ref);
  const byId = items.findIndex((item) => item.id !== undefined && foldTr(item.id) === key);
  if (byId >= 0) return byId;
  const byLabel = items.findIndex((item) => foldTr(item.label) === key);
  if (byLabel >= 0) return byLabel;
  const n = Number(ref);
  return Number.isInteger(n) && n >= 1 && n <= items.length ? n - 1 : -1;
}

/** Bağları çözer ve her öğeye katman verir (en uzun yol); döngüdeki geri bağ atılır. Sıra tek başına bir neden ilişkisi değildir. */
export function causeGraph(items: ConceptItem[], links: ConceptStructureData["links"]): { layer: number[]; edges: { from: number; to: number; effect: "increase" | "decrease" | null }[] } {
  const edges = links
    .map((link) => ({ from: itemIndex(items, link.from), to: itemIndex(items, link.to), effect: link.effect ?? null }))
    .filter((edge) => edge.from >= 0 && edge.to >= 0 && edge.from !== edge.to);
  const layer = items.map(() => 0);
  // Döngüye karşı: kaynaktan büyük sıralı hedefe ya da daha önce görülmemiş bağ (en çok n tur).
  const kept: typeof edges = [];
  for (const edge of edges) {
    const reach = (from: number, target: number, seen = new Set<number>()): boolean =>
      from === target || kept.some((other) => other.from === from && !seen.has(other.to) && reach(other.to, target, new Set(seen).add(other.to)));
    if (!reach(edge.to, edge.from)) kept.push(edge);
  }
  for (let round = 0; round < items.length; round += 1) for (const edge of kept) layer[edge.to] = Math.max(layer[edge.to]!, layer[edge.from]! + 1);
  return { layer, edges: kept };
}


// A chain cannot express parallel substrates, energy and a pigment's role.
// Do not infer that changing a domain label makes those arrows reliable.
export function unsupportedTeachingGraph(scene: VisualScene, domain?: AcademicDomain, subject = "") {
  const concept = scene.archetype === "CONCEPT_STRUCTURE_VISUALIZER";
  if (!concept && scene.archetype !== "MEDICAL_BIOLOGY_PATHWAY") return false;
  const items = concept ? scene.items : scene.steps;
  const text = foldTr([subject, scene.title, ...items.map(item => item.label)].join(" ").normalize("NFKC"));
  const photosynthesis = /fotosente|photosynth/.test(text) ||
    (/karbon\s*dioksit|co\s*2/.test(text) && /klorofil|pigment|isik|light/.test(text) && /\b(su|water|h2o)\b/.test(text));
  if (!concept) return photosynthesis;
  if (domain === "history" && photosynthesis) return true;
  if (scene.structure !== "cause_effect" && scene.structure !== "process") return false;
  if (photosynthesis || domain === "biology") return true;
  if (scene.structure === "process") return false;
  // Never repair a missing reference, self-loop or cycle by inventing another graph.
  const graph = causeGraph(scene.items, scene.links);
  return graph.edges.length === 0 || graph.edges.length !== scene.links.length;
}
