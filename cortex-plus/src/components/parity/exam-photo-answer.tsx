"use client";

import { useEffect, useRef, useState } from "react";
import { jpegPayload, localImageCanvas } from "@/lib/upload/compress-image";

/** Fotoğraf yalnız bu soru açıkken bellekte durur. Yalnız onaylanan metin taslağa girer. */
export function ExamPhotoAnswer({ examId, questionId, questionIds, credentials, append }: {
  examId: string;
  questionId: string;
  questionIds: string[];
  credentials: () => { runnerId: string; lease: string; sequence: number } | null;
  append: (text: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [text, setText] = useState("");

  useEffect(() => () => active.current?.abort(), []);

  async function read(file: File) {
    if (busy) return;
    setText("");
    setMessage("");
    setPending(null);
    if (!navigator.onLine) {
      setPending(file);
      setMessage("Bağlantı yok. Fotoğraf yalnız bu soru açıkken bekler. Bağlanınca okutabilirsin.");
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    try {
      const canvas = await localImageCanvas(file, 1440);
      if (controller.signal.aborted) return;
      if (!canvas) throw new Error("photo");
      let payload = jpegPayload(canvas, 0.72);
      if (payload.length > 850000) payload = jpegPayload(canvas, 0.48);
      if (!payload || payload.length > 850000) throw new Error("photo");
      const session = credentials();
      if (!session) throw new Error("session");
      const response = await fetch("/api/learning/exam/paper-read", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({
          examId, ...session, questionIds, singleOpenId: questionId, photos: ["data:image/jpeg;base64," + payload],
        }),
      });
      const body = await response.json();
      if (!response.ok || body.questionId !== questionId || typeof body.text !== "string" || !body.text.trim()) {
        throw new Error("unreadable");
      }
      if (!controller.signal.aborted) setText(body.text);
    } catch {
      if (!controller.signal.aborted) setMessage("Yanıt okunamadı. Fotoğrafı tekrar seçebilir veya cevabını yazabilirsin.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <div className="min-w-0 text-sm">
    <input hidden ref={picker} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Yanıt fotoğrafı"
      onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void read(file);
      }} />
    <button type="button" disabled={busy} className="min-h-11 px-2 text-action"
      onClick={() => picker.current?.click()}>{busy ? "Okunuyor…" : "Fotoğraftan yaz"}</button>
    {message && <p role="status">{message}</p>}
    {pending && <button type="button" className="min-h-11 px-2 text-action" onClick={() => void read(pending)}>Fotoğrafı okut</button>}
    {text && <div>
      <p>Okunan metni kontrol et. Ekledikten sonra düzenleyebilirsin.</p>
      <p className="whitespace-pre-wrap break-words" dir="auto">{text}</p>
      <button type="button" className="min-h-11 px-2 text-action" onClick={() => { append(text); setText(""); }}>Yanıta ekle</button>
      <button type="button" className="min-h-11 px-2" onClick={() => setText("")}>Vazgeç</button>
    </div>}
  </div>;
}
