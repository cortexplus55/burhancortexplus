"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Share2, X } from "lucide-react";
import {
  SHARE_FORMAT_LABEL,
  SHARE_SIZES,
  shareCaption,
  shareFileName,
  type ShareCard,
  type ShareFormat,
} from "@/lib/share/share-card";
import { canvasToPng, renderShareCard } from "@/lib/share/share-card-render";
import { SHARE_OUTCOME_COPY, shareCardImage } from "@/lib/share/share-image";
import { cn } from "@/lib/utils";
import "@/styles/share-card.css";

/** Sunucunun verdiği üç bilgi (`/api/share/profile`); fikstür doğrudan verir. */
export type ShareProfile = { inviteUrl: string; name: string | null; nameAllowed: boolean };

export const SHARE_PROFILE_URL = "/api/share/profile";

async function loadProfile(): Promise<ShareProfile> {
  const fallback: ShareProfile = {
    inviteUrl: typeof window === "undefined" ? "/" : `${window.location.origin}/`,
    name: null,
    nameAllowed: false,
  };
  try {
    const response = await fetch(SHARE_PROFILE_URL, { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) return fallback;
    const data = (await response.json()) as Partial<ShareProfile>;
    const inviteUrl = typeof data.inviteUrl === "string" && /^https?:\/\//.test(data.inviteUrl) ? data.inviteUrl : fallback.inviteUrl;
    const name = typeof data.name === "string" && data.name ? data.name : null;
    return { inviteUrl, name, nameAllowed: Boolean(data.nameAllowed && name) };
  } catch {
    return fallback;
  }
}

/**
 * Paylaşım kartı önizlemesi (11 Aralık 2026, L-3). Biçim (hikâye / gönderi), "Adımı göster" (yalnız ad
 * gösterilebiliyorsa; varsayılan kapalı) ve tek ana düğme "Paylaş". Kart cihazda çizilir; sunucuya yalnız davet
 * bağlantısı ve ad için bir okuma gider. Esc ve kapat düğmesi kapatır, odak içeride döner ve açan düğmeye geri verilir.
 */
export function ShareCardDialog({
  card,
  profile: givenProfile = null,
  onClose,
}: {
  card: ShareCard;
  profile?: ShareProfile | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const nameId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [format, setFormat] = useState<ShareFormat>("story");
  const [showName, setShowName] = useState(false);
  const [profile, setProfile] = useState<ShareProfile | null>(givenProfile);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (givenProfile) return;
    let alive = true;
    void loadProfile().then((value) => {
      if (alive) setProfile(value);
    });
    return () => {
      alive = false;
    };
  }, [givenProfile]);

  // Esc yalnız bu pencereyi kapatsın (alttaki seri penceresi de pencerede Esc dinliyor): yakalama aşamasında durdur.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const name = profile?.nameAllowed && showName ? profile.name : null;
  useEffect(() => {
    if (!profile) return;
    let alive = true;
    void renderShareCard({ card, format, qrData: profile.inviteUrl, name }).then((rendered) => {
      if (!alive) return;
      if (!rendered) {
        setPreview(null);
        setNote(SHARE_OUTCOME_COPY.unavailable);
        return;
      }
      canvasRef.current = rendered.canvas;
      try {
        setPreview(rendered.canvas.toDataURL("image/png"));
      } catch {
        setPreview(null);
      }
    });
    return () => {
      alive = false;
    };
  }, [card, format, name, profile]);

  async function share() {
    const canvas = canvasRef.current;
    if (!canvas || !profile || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const blob = await canvasToPng(canvas);
      if (!blob) {
        setNote(SHARE_OUTCOME_COPY.unavailable);
        return;
      }
      const outcome = await shareCardImage(blob, {
        fileName: shareFileName(card, format),
        caption: shareCaption(card),
        inviteUrl: profile.inviteUrl,
      });
      setNote(SHARE_OUTCOME_COPY[outcome]);
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab") return;
    const items = [
      ...(rootRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled])") ?? []),
    ];
    if (!items.length) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const { width, height } = SHARE_SIZES[format];
  const ready = Boolean(preview);
  const dialog = (
    <div className="cx-share" role="presentation" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={rootRef}
        {...studioScreen(121)} className="cx-share-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        data-format={format}
      >
        <div className="cx-share-head">
          <h2 id={titleId} className="cx-share-title">
            Kartını paylaş
          </h2>
          <button ref={closeRef} type="button" className="cx-share-close" aria-label="Kapat" onClick={onClose}>
            <X aria-hidden />
          </button>
        </div>

        <div className="cx-share-preview" style={{ aspectRatio: `${width} / ${height}` }} aria-busy={!ready}>
          {preview ? (
            // Tuvalden üretilen görsel (yerel veri adresi); next/image gerekmez.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt={card.summary} width={width} height={height} data-testid="share-preview" />
          ) : (
            <span className="cx-share-wait">Kart hazırlanıyor…</span>
          )}
        </div>

        <div className="cx-share-formats" role="radiogroup" aria-label="Biçim">
          {(Object.keys(SHARE_FORMAT_LABEL) as ShareFormat[]).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={format === option}
              className={cn("cx-share-format", format === option && "is-on")}
              onClick={() => setFormat(option)}
            >
              {SHARE_FORMAT_LABEL[option]}
              <span className="cx-share-format-size">{option === "story" ? "9:16" : "4:5"}</span>
            </button>
          ))}
        </div>

        {profile?.nameAllowed ? (
          <label className="cx-share-name" htmlFor={nameId}>
            <input
              id={nameId}
              type="checkbox"
              checked={showName}
              onChange={(event) => setShowName(event.target.checked)}
            />
            <span>Adımı göster</span>
          </label>
        ) : null}

        <button type="button" className="cx-share-go" disabled={!ready || busy} aria-busy={busy} onClick={() => void share()}>
          <Share2 aria-hidden />
          {busy ? "Hazırlanıyor…" : "Paylaş"}
        </button>
        {note ? (
          <p className="cx-share-note" role="status">
            {note}
          </p>
        ) : null}
      </div>
    </div>
  );
  return typeof document === "undefined" ? dialog : createPortal(dialog, document.body);
}
