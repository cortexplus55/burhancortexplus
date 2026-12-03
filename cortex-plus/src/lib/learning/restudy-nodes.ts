import type { SupabaseClient } from "@supabase/supabase-js";
import { FREE_RESTUDY_KINDS, type RestudyNode } from "@/lib/learning/free-restudy";

/**
 * Yeniden çalışma turunun adımları (1 Aralık 2026): yolun düğümleri ve her bitmiş adımın kayıttan açılabilir bir
 * gövdesi olup olmadığı. "Karışık sırayla çöz" ve "Yolu yeniden çalış" yönlendiricisi ile düğüm sayfasının
 * "sıradaki adım"ı aynı listeyi okur; ikisi aynı işlevle (`restudySequence`) aynı sırayı bulur.
 *
 * Gövdesi olmayan bitmiş adım (en sık: "Öğrendin" ile atlanan tekrar adımı, kaydı `{type: "skipped"}`) kayıttan
 * açılamaz; açılınca yeni üretim ister (ücretsiz hesapta Plus kapısı). Bu yüzden `saved: false` olur ve tura girmez.
 * Gövde okuması `exam_prep_node_attempts.payload` sütunundan, cevap anahtarı taşıdığı için yalnız sunucu
 * anahtarıyla ve öğrencinin kendi kayıtlarıyla (`user_id`); gövdenin kendisi okunmaz, yalnız türü.
 * Okuma düşerse `saved` yazılmaz: tur bugünkü gibi bütün bitmiş adımları sayar (düğüm sayfası kayıt yoksa 404 der).
 */
export async function loadRestudyNodes(
  service: SupabaseClient,
  input: { prepId: string; userId: string },
): Promise<RestudyNode[]> {
  const { data: rows } = await service
    .from("exam_prep_nodes")
    .select("id, kind, status, sort_order")
    .eq("exam_prep_id", input.prepId)
    .order("sort_order");
  const nodes: RestudyNode[] = (rows ?? []).map((row) => ({
    id: String(row.id),
    kind: String(row.kind),
    status: String(row.status),
    sortOrder: Number(row.sort_order ?? 0),
  }));
  const doneIds = nodes.filter((node) => node.status === "done" && FREE_RESTUDY_KINDS.has(node.kind)).map((node) => node.id);
  if (!doneIds.length) return nodes;
  const { data: attempts, error } = await service
    .from("exam_prep_node_attempts")
    .select("node_id, body_type:payload->>type, building:payload->>building")
    .eq("exam_prep_id", input.prepId)
    .eq("user_id", input.userId)
    .in("status", ["completed", "active"])
    .in("node_id", doneIds);
  if (error) return nodes;
  const saved = savedNodeIds(attempts ?? []);
  return nodes.map((node) => (doneIds.includes(node.id) ? { ...node, saved: saved.has(node.id) } : node));
}

/** Kayıttan açılabilir gövdesi olan düğümler: türü yazılı, atlama kaydı değil, yazımı sürmüyor. Saf (test edilir). */
export function savedNodeIds(
  attempts: ReadonlyArray<{ node_id?: unknown; body_type?: unknown; building?: unknown }>,
): Set<string> {
  const saved = new Set<string>();
  for (const row of attempts) {
    const type = typeof row.body_type === "string" ? row.body_type.trim() : "";
    if (!type || type === "skipped") continue;
    if (String(row.building ?? "") === "true") continue;
    if (row.node_id != null) saved.add(String(row.node_id));
  }
  return saved;
}
