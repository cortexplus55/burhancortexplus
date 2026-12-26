"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useRef, useState } from "react";
import { Camera, Smartphone, Upload, X } from "lucide-react";
import { useDocumentLimits } from "@/lib/student/student-shell-context";
import { CHAT_UPLOAD_ACCEPT } from "@/lib/documents/upload-accept";
import { useDismiss } from "@/lib/ui/use-dismiss";

export function UploadModal({
  open,
  onClose,
  onPick,
  onRemote,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (file: File) => void;
  onRemote?: (doc: { documentId: string; fileName: string }) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  const onRemoteRef = useRef(onRemote);
  const { freePdfCap } = useDocumentLimits();
  const [over, setOver] = useState(false);
  const [uploadUrl, setUploadUrl] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  onCloseRef.current = onClose;
  onRemoteRef.current = onRemote;
  useDismiss(open, onClose);

  useEffect(() => {
    if (!open) {
      setUploadUrl(null);
      setQr(null);
      setPhoneError(null);
      setCopied(false);
      return;
    }

    let cancelled = false;
    let poll: ReturnType<typeof setInterval> | undefined;

    fetch("/api/uploads/phone-session", { method: "POST" })
      .then(async (res) => {
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload.error ?? "session");
        if (cancelled) return;
        setUploadUrl(payload.uploadUrl as string);
        setQr((payload.qr as string) ?? null);
        const token = payload.token as string;
        poll = setInterval(async () => {
          const statusRes = await fetch(`/api/uploads/phone-session/${token}`);
          const status = await statusRes.json().catch(() => ({}));
          if (!statusRes.ok) return;
          if (status.expired) {
            setPhoneError("Kodun süresi doldu. Kapatıp yeniden aç.");
            if (poll) clearInterval(poll);
            return;
          }
          if (status.ready && status.documentId) {
            onRemoteRef.current?.({
              documentId: status.documentId as string,
              fileName: (status.fileName as string) ?? "Telefon yüklemesi",
            });
            if (poll) clearInterval(poll);
            onCloseRef.current();
          }
        }, 2000);
      })
      .catch(() => {
        if (!cancelled) {
          setPhoneError("QR şu an oluşturulamadı. Dosyayı buradan seçebilirsin.");
        }
      });

    return () => {
      cancelled = true;
      if (poll) clearInterval(poll);
    };
  }, [open]);

  if (!open) return null;

  async function copyLink() {
    if (!uploadUrl) return;
    try {
      await navigator.clipboard.writeText(uploadUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function takeFile(file: File | undefined) {
    if (!file) return;
    onPick(file);
    onClose();
  }

  return (
    <div
      className="cp-hub-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cp-upload-title"
      onClick={onClose}
    >
      <div {...studioScreen(74)} className="cp-upload-panel" onClick={(e) => e.stopPropagation()}>
        <div className="cp-hub-head">
          {/* 30 Kasım 2026 (Sor ekranı orkestrasyonu): pencere yalnız ödev resmi değil, PDF ve ders notu da alıyor. */}
          <h2 id="cp-upload-title" className="cp-hub-title">
            Fotoğraf, PDF veya ders notu yükle
          </h2>
          <button
            type="button"
            className="cp-hub-close"
            aria-label="Kapat"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          className={over ? "cp-upload-drop cp-upload-drop--over" : "cp-upload-drop"}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            takeFile(e.dataTransfer.files?.[0]);
          }}
        >
          <Upload className="h-8 w-8 opacity-70" aria-hidden />
          <p>Dosyalarını buraya bırak</p>
          <p className="cp-upload-hint">
            Görseller, PDF, Word, PowerPoint
            {freePdfCap !== null ? ` · aylık taranmış sayfa hakkı: ${freePdfCap}` : ""}
          </p>
          <button
            type="button"
            className="cp-upload-pick"
            onClick={() => inputRef.current?.click()}
          >
            Dosya seç
          </button>
          <button type="button" className="st-camera" onClick={() => cameraRef.current?.click()}>
            <Camera size={18} aria-hidden /> Fotoğraf çek
          </button>
        </div>

        <div className="cp-upload-or">
          <span>veya</span>
        </div>

        <div className="cp-upload-phone">
          <Smartphone className="h-8 w-8 shrink-0 opacity-70" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Telefonundan yükle</p>
            <p className="cp-upload-hint">
              QR’ı telefonunla tara; kamera veya galeriden görseli gönder.
            </p>
            {/* QR yuvası sabit boyda (30 Kasım 2026): kod gelince pencere 186 px uzayıp zıplıyordu. Yerinde iskelet,
                kopyala düğmesi baştan yerinde (hazır olana kadar kapalı). */}
            <div className="cp-upload-qr" aria-busy={!qr && !phoneError}>
              <div className="cp-upload-qr-box" data-state={qr && uploadUrl ? "ready" : phoneError ? "error" : "loading"}>
                {qr && uploadUrl ? (
                  /* Sunucuda üretilen data URI — token dış servise gitmez. */
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={qr} alt="Yükleme QR kodu" width={168} height={168} />
                ) : phoneError ? (
                  <p className="cp-upload-qr-error">{phoneError}</p>
                ) : (
                  <span className="cp-upload-qr-skeleton" aria-hidden />
                )}
              </div>
              <button
                type="button"
                className="cp-copy-link"
                disabled={!uploadUrl || Boolean(phoneError)}
                onClick={() => void copyLink()}
              >
                {copied ? "Kopyalandı" : "Bağlantıyı kopyala"}
              </button>
              <span className="sr-only" role="status">
                {phoneError ? "" : qr ? (copied ? "Bağlantı kopyalandı" : "QR hazır") : "QR hazırlanıyor"}
              </span>
            </div>
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={CHAT_UPLOAD_ACCEPT}
          onChange={(e) => {
            takeFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <input
          ref={cameraRef}
          type="file"
          hidden
          capture="environment"
          accept="image/*"
          onChange={(event) => {
            takeFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
