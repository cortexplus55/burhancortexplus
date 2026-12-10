import { after } from "next/server";

/**
 * Yanıttan sonra çalışacak iş (10 Aralık 2026, G-3: Apple belirtecinin saklanması girişi bekletmesin). `after` yalnız
 * bir isteğin içinde kurulur; istek dışında (rotayı doğrudan çağıran birim testi) iş hemen başlatılır ve beklenmez.
 * İş hiçbir zaman asıl yanıtı etkilemez.
 */
export function runAfterResponse(task: () => Promise<unknown>): void {
  const guarded = () => task().catch(() => undefined);
  try {
    after(guarded);
  } catch {
    void guarded();
  }
}
