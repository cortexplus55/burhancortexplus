import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, CornerDownLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Düğme ve bağlantının yön oku: tek kaynak (1 Aralık 2026, `src/lib/ui/cta-arrow.ts`). Düğme metninde ham ok
 * yazılmaz; yön burada seçilir. Simge ekran okuyucuya okunmaz (`aria-hidden`), odaklanmaz.
 *
 * - `forward` / `back`: sayfa ya da adım geçişi (ok).
 * - `next` / `prev`: aynı ekranda sıradaki / önceki öğe, ay ve satır (köşeli ok).
 * - `enter`: klavyeli cihazda "Enter ile ilerle" ipucu.
 */
export type CtaDirection = "forward" | "back" | "next" | "prev" | "enter";

const ICONS = {
  forward: ArrowRight,
  back: ArrowLeft,
  next: ChevronRight,
  prev: ChevronLeft,
  enter: CornerDownLeft,
} as const;

export function CtaArrow({
  direction = "forward",
  className,
}: {
  direction?: CtaDirection;
  className?: string;
}) {
  const Icon = ICONS[direction];
  return (
    <Icon
      className={cn("cx-cta-arrow inline-block h-4 w-4 shrink-0 align-[-0.125em]", className)}
      data-cta-arrow={direction}
      aria-hidden
      focusable={false}
    />
  );
}
