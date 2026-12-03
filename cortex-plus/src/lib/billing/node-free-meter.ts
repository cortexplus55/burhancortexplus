import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/*
  Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): paket bazlı özellik kilidi YOK. Bu modül eskiden ücretsiz hesabın
  yol sayacını (`nodeFreeMeter`, "derse dahil" / ders sayacı), paket kilitli adımları (podcast, sözlü, yazılı deneme) ve
  paket kilitli sayfayı (sınav sabahı kâğıdı, `plusOnlyLocked`) belirliyordu. Hepsi kalktı: her adım kredisi yeten herkese
  açık, adımı açan tek koşul kredi ayırmasıdır (`reserveCredits` → 402 `INSUFFICIENT_CREDITS`). SQL tarafı da aynı
  kuralda (göç 20261203121000: tamamlama Plus adımını artık atlamaz).

  Kalan işlevler yalnız eski çağıranlar (yol görünümü, hatırlatma e-postası, önceden yazım) derlensin diye duruyor ve
  her hesapta boş küme / false döner. Çağıranlar temizlenince modül silinir.
*/

const NO_SKIP: ReadonlySet<string> = new Set();

/** @deprecated Merkezi Kredi: atlanan adım türü yok (her zaman boş küme). */
export async function pathSkipKinds(_service: SupabaseClient, _userId: string): Promise<ReadonlySet<string>> {
  return NO_SKIP;
}

/** @deprecated Merkezi Kredi: atlanan adım türü yok (her zaman boş küme). */
export async function pathSkipKindsForView(
  _service: SupabaseClient,
  _userId: string,
  _client?: SupabaseClient,
): Promise<ReadonlySet<string>> {
  return NO_SKIP;
}

/** @deprecated Merkezi Kredi: paket kilitli sayfa yok (her zaman false). */
export async function plusOnlyLocked(_service: SupabaseClient, _userId: string): Promise<boolean> {
  return false;
}

/** PostgREST `not in` süzgeci için tür listesi: `(podcast,oral,written_exam)`. */
export function kindListFilter(kinds: ReadonlySet<string>): string {
  return `(${[...kinds].join(",")})`;
}
