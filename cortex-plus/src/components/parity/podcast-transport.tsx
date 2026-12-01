"use client";

import Link from "next/link";
import { Radio, RotateCcw, RotateCw } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { radioSpeedLabel } from "@/lib/learning/prep-radio";
import "@/styles/podcast-transport.css";

/**
 * Podcast denetimlerinin tek tasarımı (30 Kasım 2026 canlı test): Araçlar'daki podcast stüdyosu, hazırlığın podcast
 * oynatıcısı ve Sınav Radyosu aynı 15 sn geri/ileri düğmesini ve aynı hız düğmesini kullanır. Önceden üçü üç ayrı
 * biçimdeydi (stüdyoda yazılı hız çipleri ve yan yana "↺ 15", oynatıcıda 36-40 px'lik çizim ve "1x", radyoda cam
 * düğme ve "1,25×"). Düğmeler en az 44×44 px dokunma alanı; renkler temadan (`--cx-*`), iki temada okunur.
 */

export const PODCAST_SKIP_SECONDS = 15;

/** Sınav Radyosu sayfası (Kütüphane, stüdyo ve oynatıcıdan tek dokunuşla). */
export const SINAV_RADYOSU_PATH = "/sinav-radyosu";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sayfa adresi; hazırlık kimliği geçerliyse o hazırlığın radyosu seçili açılır (`?hazirlik=`). */
export function sinavRadyosuHref(prepId?: string | null): string {
  return prepId && UUID.test(prepId) ? `${SINAV_RADYOSU_PATH}?hazirlik=${prepId}` : SINAV_RADYOSU_PATH;
}

/** Hazırlığın adresinden (`/deneme-sinavlari/<kimlik>/…`) hazırlık kimliği; yoksa null. */
export function prepIdFromPath(pathname: string | null | undefined): string | null {
  const match = /^\/deneme-sinavlari\/([0-9a-f-]{36})(?:\/|$)/i.exec(pathname ?? "");
  return match && UUID.test(match[1]!) ? match[1]! : null;
}

/** "1×", "1,25×": üç yüzeyde aynı Türkçe yazım. */
export const podcastSpeedLabel = radioSpeedLabel;

/** Ok + içinde "15": radyonun cam düğmesindeki çizim; üç yüzeyin ortak simgesi. */
export function PodcastSeekGlyph({ direction }: { direction: "back" | "forward" }) {
  return (
    <>
      {direction === "back" ? <RotateCcw aria-hidden /> : <RotateCw aria-hidden />}
      <span className="cx-pod-seek-num" aria-hidden>
        {PODCAST_SKIP_SECONDS}
      </span>
    </>
  );
}

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "children">;

/** 15 sn geri / ileri. Erişilebilir ad çağıranın (`aria-label`), yoksa "15 saniye geri/ileri". */
export function PodcastSeekButton({
  direction,
  className,
  "aria-label": ariaLabel,
  title,
  ...rest
}: ButtonProps & { direction: "back" | "forward" }) {
  const label = ariaLabel ?? `${PODCAST_SKIP_SECONDS} saniye ${direction === "back" ? "geri" : "ileri"}`;
  return (
    <button
      type="button"
      className={cn("cx-pod-seek cx-glass", className)}
      data-direction={direction}
      aria-label={label}
      title={title ?? label}
      {...rest}
    >
      <PodcastSeekGlyph direction={direction} />
    </button>
  );
}

/** Hız düğmesi: dokununca sıradaki hıza geçer (sırayı çağıran tutar). */
export function PodcastSpeedButton({
  speed,
  className,
  ...rest
}: ButtonProps & { speed: number }) {
  const label = podcastSpeedLabel(speed);
  return (
    <button
      type="button"
      className={cn("cx-pod-speed cx-glass", className)}
      aria-label={`Hız: ${label}`}
      title="Hızı değiştir"
      {...rest}
    >
      {label}
    </button>
  );
}

/** Sınav Radyosu'na küçük ikincil bağlantı (stüdyo girişi ve oynatıcılar). */
export function SinavRadyosuLink({ prepId, className }: { prepId?: string | null; className?: string }) {
  return (
    <Link href={sinavRadyosuHref(prepId)} className={cn("cx-radio-link", className)} data-testid="sinav-radyosu-link">
      <Radio aria-hidden />
      Sınav Radyosu
    </Link>
  );
}
