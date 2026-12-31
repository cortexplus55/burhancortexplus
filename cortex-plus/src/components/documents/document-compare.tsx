"use client";

import Link from "next/link";
import { useState } from "react";
import { RevisionDeck } from "./revision-deck";
import { SourcePageButton } from "@/components/parity/source-page-drawer";
import type { Revision, PageDelta } from "@/lib/documents/revision";
import "@/styles/document-compare.css";

type SavedPdf = { id: string; name: string; date: string; prepId?: string };
const states: Record<PageDelta["state"], string> = {
  added: "Eklendi", changed: "Metin değişti", removed: "Kaldırıldı", unknown: "Karşılaştırılamadı",
};

export function DocumentCompare({ pdfs }: { pdfs: SavedPdf[] }) {
  const [before, setBefore] = useState(pdfs[1]?.id ?? "");
  const [after, setAfter] = useState(pdfs[0]?.id ?? "");
  const [report, setReport] = useState<Revision | null>(null);
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState(0);
  const [error, setError] = useState(false);
  const oldFile = pdfs.find(row => row.id === before);
  const newFile = pdfs.find(row => row.id === after);
  if (pdfs.length < 2) return null;

  const picker = (label: string, value: string, change: (v: string) => void) => (
    <label>{label}
      <select value={value} disabled={busy} onChange={event => {
        change(event.target.value);
        setReport(null);
        setError(false);
      }}>
        {pdfs.map((file, index) => <option key={file.id} value={file.id}>{file.name} · {file.date} · {index + 1}</option>)}
      </select>
    </label>
  );

  async function compare() {
    if (busy || !oldFile || !newFile || before === after) return;
    setError(false);
    setBusy(true);
    setBatch(0);
    setReport(null);
    try {
      const res = await fetch("/api/documents/compare?" + new URLSearchParams({ before, after }), { cache: "no-store" });
      if (!res.ok) throw new Error();
      setReport(await res.json());
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="cx-doc-compare">
      <summary>PDF sürümlerini karşılaştır</summary>
      <div>
        {picker("Önceki PDF", before, setBefore)}
        {picker("Yeni PDF", after, setAfter)}
        {before === after ? <small>İki farklı kayıt seç.</small> : null}
        <button type="button" className="cx-page-btn cx-glass" disabled={busy || !oldFile || !newFile || before === after}
          onClick={() => void compare()}>{busy ? "Karşılaştırılıyor…" : "Karşılaştır · 0 Kredi"}</button>
        <small>Mevcut kayıtlar okunur. İlerlemen ve kaynak bağlantıların korunur. Karşılaştırma içerik üretmez.</small>
        {error ? <p role="alert">Sürümler açılamadı. Her iki PDF’nin de hazır olduğunu kontrol et.</p> : null}
        {report && oldFile && newFile ? (
          <>
            <p role="status">{report.identical ? "İki PDF aynı. Kayıtlı çalışmana devam edebilirsin." :
              `${report.pages.filter(page => page.state !== "unknown").length} sayfada fark var. ${report.same} sayfanın metni aynı.`}</p>
            {!report.identical ? <small>Sayfa numarasına göre metin karşılaştırması. Resimler ve sayfa düzeni karşılaştırılmaz.</small> : null}
            {report.partial ? <p role="status">Bazı sayfalar veya kaynak bağlantıları doğrulanamadı. Liste eksik olabilir.</p> : null}
            {report.topics.length || report.citations.length ? (
              <section>
                <h3>Kontrol edilecek çalışmalar</h3>
                {report.topics.map((topic, index) => (
                  <p key={index}><strong>{topic.title}</strong> · s. {topic.pages.join(", ")}
                    {topic.outputs.length ? <small>{topic.outputs.join(" · ")}</small> : null}</p>
                ))}
                {report.citations.map((citation, index) => (
                  <p key={index}>{citation.label} · s. {citation.page}</p>
                ))}
                <small>Yalnızca bağlantısı bulunan çalışmalar gösterilir. Alıntılar kendi sürümünde kalır.</small>
              </section>
            ) : null}
            {report.pages.length ? <details>
              <summary>Sayfa farklarını incele</summary>
              {report.pages.length > 5 ? (
                <div>
                  <span>{batch + 1} / {Math.ceil(report.pages.length / 5)}</span>
                  <div className="cx-doc-nav">
                    <button type="button" disabled={batch === 0} onClick={() => setBatch(batch - 1)}>Önceki</button>
                    <button type="button" disabled={(batch + 1) * 5 >= report.pages.length} onClick={() => setBatch(batch + 1)}>Sonraki</button>
                  </div>
                </div>
              ) : null}
              {report.pages.slice(batch * 5, (batch + 1) * 5).map(page => (
                <div key={page.number}>
                  <strong>s. {page.number} · {states[page.state]}</strong>
                  {page.formula && <>
                    <div className="grid min-w-0 grid-cols-2 gap-2">
                      <div>Önceki formül<code dir="ltr" className="block">{page.formula.left}<mark>{page.formula.previous}</mark>{page.formula.right}</code></div>
                      <div>Yeni formül<code dir="ltr" className="block">{page.formula.left}<mark>{page.formula.current}</mark>{page.formula.right}</code></div>
                    </div>
                    <small>İşaret farkı yazımdan veya tanım seçiminden kaynaklanabilir. Nedeni doğrulanamadı.</small>
                  </>}
                  {page.state !== "added" ? <div>Önceki PDF <SourcePageButton documentId={oldFile.id} page={page.number} fileName={oldFile.name} compact /></div> : null}
                  {page.state !== "removed" ? <div>Yeni PDF <SourcePageButton documentId={newFile.id} page={page.number} fileName={newFile.name} compact /></div> : null}
                </div>
              ))}
            </details> : null}
            {process.env.NEXT_PUBLIC_PDF_REVISION_DECK === "on" &&
              <RevisionDeck key={before + ":" + after} before={before} after={after} report={report} />}
            {oldFile.prepId ? <Link href={`/deneme-sinavlari/${oldFile.prepId}`} className="cx-page-btn cx-glass">Çalışmama dön</Link> : null}
          </>
        ) : null}
      </div>
    </details>
  );
}
