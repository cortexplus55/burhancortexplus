import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Yolun etkin adımı (3 Aralık 2026, sıralı ders yolu): sırayla ilk geçilmemiş (bitmemiş, atlanmamış, gizli olmayan)
 * adım. `activePathNode` ile aynı kural; SQL karşılığı `skip_exam_prep_node`. Okuma düşerse null (kilitli adım açılmaz).
 */
export async function activePathNodeId(service: SupabaseClient, prepId: string): Promise<string | null> {
  const { data, error } = await service
    .from("exam_prep_nodes")
    .select("id")
    .eq("exam_prep_id", prepId)
    .not("status", "in", "(done,skipped,hidden)")
    .order("sort_order")
    .order("id")
    .limit(1)
    .maybeSingle();
  if (error || !data?.id) return null;
  return String(data.id);
}
