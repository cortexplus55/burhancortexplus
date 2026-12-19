"use client";

import Link from "next/link";
import { clearGuestDocuments, readGuestMarker, takeGuestDocuments } from "@/lib/documents/guest-handoff";
import { useEffect, useState } from "react";
import { CtaArrow } from "@/components/ui/cta-arrow";

export function GeneralPdfUpload() {
  const [selection, select] = useState<{ file: File; id: string; markerId?: string }>();
  const [page, setPage] = useState("1");
  const [level, setLevel] = useState("unsure");
  function revise() {
    setError("");
    if (selection) select({ ...selection, id: crypto.randomUUID() });
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(true);

  // Both home pickers use the same tab-local handoff. Never pick the first of several files.
  useEffect(() => {
    let mounted = true;
    const marker = readGuestMarker();
    void takeGuestDocuments().then(files => {
      if (!mounted) return;
      if (marker && files?.length === 1 && marker.names.length === 1 && /\.pdf$/i.test(files[0].name)) {
        select({ file: files[0], markerId: marker.id, id: marker.id.startsWith("g-") ? crypto.randomUUID() : marker.id });
      } else if (marker) {
        setError("Bekleyen dosya kullanılamıyor. Bu pilot için tek bir PDF seç.");
      }
      setReading(false);
    });
    return () => { mounted = false; };
  }, []);

  async function start() {
    if (!selection || busy) return;
    setBusy(true);
    setError("");
    try {
      const { file, id } = selection;
      if (file.size > 512 * 1024) {
        setError("Bu dosya pilot için fazla büyük. 512 KB veya daha küçük bir dosya seç.");
        setBusy(false);
        return;
      }
      const held = readGuestMarker();
      const response = await fetch("/api/learning/general-lesson", {
        method: "POST", body: file, redirect: "error",
        headers: { "Content-Type": "application/pdf", "x-upload-id": id, "x-pdf-page": page, "x-lesson-level": level,
           "x-pdf-name": encodeURIComponent(file.name) },
      });
      if ([413, 415, 422].includes(response.status)) {
        const reason = response.json ? (await response.json().catch(() => null))?.reason : null;
        const detail = reason === "page_missing" ? "Bu sayfa dosyada yok. Sayfa numarasını kontrol et." :
          reason === "no_text" ? "Sayfada okunabilir metin yok. Tarama için metin katmanı gerekiyor." :
          reason === "too_dense" ? "Bu sayfa çok yoğun. Daha kısa bir bölüm seç." :
          "Yeterli açıklama ve doğrulanabilir örnek bulamadım. Başka bir sayfa seçebilirsin.";
        setError("Bu PDF henüz desteklenmiyor. " + detail);
      } else if (response.status === 409) {
        setError("Bu seçim değişmiş. Dosyayı yeniden seç.");
      } else if (response.status === 400) {
        setError("Dosya adını kısaltıp .pdf uzantısıyla yeniden seç.");
      } else {
        if (!response.ok) throw new Error();
        const { prepId } = await response.json();
        if (typeof prepId !== "string" || !/^[0-9a-f-]{36}$/.test(prepId)) throw new Error();
        if (held && held.id === selection.markerId && readGuestMarker()?.id === held.id) await clearGuestDocuments();
        window.location.assign("/deneme-sinavlari/" + prepId);
        return;
      }
    } catch {
      setError("Yükleme doğrulanamadı. Aynı dosyayla yeniden dene.");
    }
    setBusy(false);
  }

  return (
    <section className="apw-step">
      <h1>Sınavsız öğren</h1>
      <p className="apw-lead">Yerel pilotta ışık ve fotosentez ya da sabit oran notundan tek sayfa çalış. En çok 512 KB.  <a className="underline" href="/ornek/fotosentez-ders-notu.pdf" download>
        Örnek PDF’yi indir</a>.</p>
      {/* The shared file-input rule sets width:100% even for a visually hidden picker. */}
      <input id="lesson-pdf" className="peer sr-only" style={{ width: 1, padding: 0, border: 0 }}
        type="file" accept=".pdf,application/pdf" disabled={busy || reading}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          setPage("1");
          select(file ? { file, id: crypto.randomUUID() } : undefined);
          setError("");
        }} />
      <label className="apw-tile flex min-h-11 items-center justify-center peer-focus-visible:outline" htmlFor="lesson-pdf">
        {selection ? "Başka PDF seç" : "PDF seç"}
      </label>
      <p role="status" className="mt-3 break-words">{reading ? "Dosya kontrol ediliyor…" : selection?.file.name}</p>
      <label className="mt-3 block">PDF sayfası (1–100)
        <input type="number" min={1} max={100} inputMode="numeric" className="apw-tile min-h-11 w-full" value={page}
          disabled={busy} onChange={e => { revise(); setPage(e.target.value); }} />
      </label>
      <label className="mt-3 block">Konuyu ne kadar tanıyorsun?
        <select value={level} disabled={busy} className="apw-tile min-h-11 w-full"
          onChange={e => { revise(); setLevel(e.target.value); }}>
          <option value="unsure">Emin değilim</option>
          <option value="new">İlk kez öğreniyorum</option>
          <option value="familiar">Biraz biliyorum</option>
        </select>
      </label>
      {error && <p role="alert" className="mt-3">{error}</p>}
      <button type="button" className="apw-cta" disabled={!selection || busy || !Number.isInteger(+page) || +page < 1 || +page > 100} onClick={start}>
        {busy ? "Dosya doğrulanıyor…" : "PDF ile öğren"}
      </button>
      {!busy && <Link className="apw-back min-h-11" href="/deneme-sinavlari/olustur"><CtaArrow direction="back" />Geri dön</Link>}
    </section>
  );
}
