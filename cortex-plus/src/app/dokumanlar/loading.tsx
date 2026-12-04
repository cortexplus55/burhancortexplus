import { ShellSkeleton } from "@/components/parity/shell-skeleton";

/**
 * Anında iskelet (4 Aralık 2026): sayfa sunucudan gelene kadar kabuk ve sayfanın biçimi. Eşzamanlı, veri ve oturum
 * okumaz (bu projede Suspense yedeğinin kuralı; `tests/unit/loading-fallbacks.test.ts`).
 */
export default function Loading() {
  return <ShellSkeleton />;
}
