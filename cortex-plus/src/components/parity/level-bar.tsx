import { levelInfo } from "@/lib/stars/level";
import { cn } from "@/lib/utils";
import "@/styles/celebration.css";

const number = new Intl.NumberFormat("tr-TR");

/**
 * Seviye satırı (5 Aralık 2026): "Seviye 4" rozeti ve bir sonraki seviyeye çubuk. Yıldızlar penceresi ve profil
 * panelinde. Çubuk ilerleme çubuğudur (ekran okuyucuya "Seviye 4 ilerlemesi, 120 / 250").
 */
export function LevelBar({ total, compact = false, className }: { total: number; compact?: boolean; className?: string }) {
  const info = levelInfo(total);
  const left = info.next - Math.max(0, Math.floor(total));
  return (
    <div className={cn("cp-level", compact && "cp-level--compact", className)} data-level={info.level}>
      <div className="cp-level-row">
        <span className="cp-level-badge">Seviye {info.level}</span>
        <span className="cp-level-next">Sonraki seviyeye {number.format(left)} yıldız</span>
      </div>
      <div
        className="cp-level-track"
        role="progressbar"
        aria-label={`Seviye ${info.level} ilerlemesi`}
        aria-valuemin={0}
        aria-valuemax={info.span}
        aria-valuenow={info.into}
        aria-valuetext={`${number.format(info.into)} / ${number.format(info.span)} yıldız`}
      >
        <span style={{ width: `${info.pct}%` }} />
      </div>
    </div>
  );
}
