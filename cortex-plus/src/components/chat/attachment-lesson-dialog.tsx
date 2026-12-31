"use client";

import { useEffect, useRef, useState } from "react";
import { TeacherPdfStudy } from "@/components/parity/teacher-pdf-study";
import { GeneralPdfUpload, type PdfAttachment } from "@/components/parity/general-pdf-upload";

export function AttachmentLessonDialog({ attached, request, onClose, onExam, onReady }: {
  onReady?: (id: string) => void;
  attached: PdfAttachment; request: string; onClose: () => void; onExam: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [general, setGeneral] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-label="Ders yolunu seç" className="m-auto dark [color-scheme:dark] w-[min(92vw,28rem)] max-h-[85dvh] overflow-y-auto rounded-3xl bg-[#181835] p-5 text-white backdrop:bg-black/70"
      onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
      {request && <p className="mb-3 max-h-24 overflow-auto break-words text-sm text-indigo-100">{request}</p>}
      {general && onReady ? <TeacherPdfStudy attached={attached} onReady={onReady} close={onClose} onBusy={setBusy} /> : general ? <GeneralPdfUpload attached={attached} request={request} close={onClose} onBusy={setBusy} /> : (
        <section className="grid gap-3">
          <h2 className="text-xl font-bold">Ders yolunu seç</h2>
          <p className="break-words">{attached.fileName}</p>
          <button type="button" className="min-h-12 rounded-full bg-white font-semibold text-[#181835]" onClick={() => setGeneral(true)}>
            Sınavsız öğren
          </button>
          <p className="text-sm text-indigo-100">Tarih ve hedef puan gerekmez. Önce anlatım ve çözümlü örnek gelir.</p>
          <button type="button" className="min-h-12 rounded-full border border-white/40" onClick={onExam}>Sınav hazırlığı kur</button>
          <button type="button" className="min-h-11" onClick={onClose}>Sohbete dön</button>
        </section>
      )}
    </dialog>
  );
}
