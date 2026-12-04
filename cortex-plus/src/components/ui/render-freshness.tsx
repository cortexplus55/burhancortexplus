"use client";

import { useRouter } from "next/navigation";
import { useRefreshCachedRender } from "@/lib/ui/route-freshness";

/**
 * Öğrenci kabuğu olmayan sunucu sayfaları için (yönetim paneli): istemci önbelleğinden yeniden gösterilen çizim
 * arkada tazelenir. Hiçbir şey çizmez. Kimliği sunucu verir (`randomUUID()`), her çizimde yeni.
 */
export function RenderFreshness({ renderId }: { renderId: string }) {
  const router = useRouter();
  useRefreshCachedRender(renderId, router);
  return null;
}
