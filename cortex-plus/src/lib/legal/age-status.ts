import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AGE_DECLARATION } from "@/lib/legal/versions";

/**
 * Öğrenci 18 yaşından büyük olduğunu beyan etti mi (11 Aralık 2026, L-3 ve L-4 ortak). Son yaş beyanı kaydından
 * (`consent_records`, `yas_beyani`). Beyan yoksa, 18 altıysa ya da okunamazsa false: ad gösterilmez, yorumda saklanmaz.
 */
export async function declaredAdult(service: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { data, error } = await service
      .from("consent_records")
      .select("evidence, accepted_at")
      .eq("user_id", userId)
      .eq("consent_type", AGE_DECLARATION.type)
      .order("accepted_at", { ascending: false })
      .limit(1);
    if (error) return false;
    const evidence = (data?.[0] as { evidence?: { minor?: unknown } | null } | undefined)?.evidence ?? null;
    return evidence?.minor === false;
  } catch {
    return false;
  }
}
