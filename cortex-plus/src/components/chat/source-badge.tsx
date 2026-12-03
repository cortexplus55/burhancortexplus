import type { HTMLAttributes } from "react";
import type { SourceBadgeKind } from "@/lib/markdown-core";
import { cn } from "@/lib/utils";
import "@/styles/chat-markdown.css";

/**
 * Kaynak ayracı rozeti (1 Aralık 2026): "Belgeden", "Genel bilgiden — kaynak gösterilmez", "Materyal dışı",
 * "Kaynaklar". Sohbet metnindeki ayraç satırını ortak çizici (`markdown-core` `sourceBadgeHtml`) aynı biçimde basar;
 * bu bileşen metin dışında duran ayraçlar içindir (öğretmen yanıtının üstündeki "Materyal dışı", öğretmen v3'ün
 * "Notunda geçmiyor · genel bilgi" satırı). `tone="quiet"`: hap değil, soluk satır (öğretmen v3 tasarımı).
 */
export function SourceBadge({
  kind,
  label,
  tone,
  className,
  ...rest
}: {
  kind: SourceBadgeKind;
  label: string;
  tone?: "quiet";
} & HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={cn("cx-source-line", className)} {...rest}>
      <span className="cx-source-badge" data-kind={kind} data-tone={tone}>
        {label}
      </span>
    </p>
  );
}
