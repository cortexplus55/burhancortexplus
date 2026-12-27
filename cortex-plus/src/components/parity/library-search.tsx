"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RUNNING_JOBS_EVENT, RUNNING_JOBS_KEY } from "@/lib/learning/running-jobs";
import type { LibraryEntry, LibraryGroup } from "@/lib/learning/library";
import { OfflineOpen } from "@/components/native/offline-study";
import { SourcePageButton } from "@/components/parity/source-page-drawer";
import "@/styles/library-search.css";

function NotebookItem({ item }: { item: LibraryEntry }) {
  const note = item.quote!;
  const [destination, setDestination] = useState(String(note.target));
  const [page, setPage] = useState(note.target);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function move() {
    setBusy(true);
    try {
      const res = await fetch("/api/learning/library", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: note.id, target: Number(destination) }),
      });
      if (!res.ok || !(await res.json()).moved) throw new Error();
      setPage(Number(destination));
      setMessage("Yeni sayfaya taşındı.");
    } catch {
      setMessage("Taşınamadı. Alıntı eski sayfasında kaldı.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="cx-quote-row">
      <summary>{item.type} · Defter s. {page}<small>{item.source}</small></summary>
      <blockquote>{item.title}</blockquote>
      <SourcePageButton documentId={note.doc} page={note.page} fileName={note.file} />
      <div className="cx-quote">
        <label>Hedef sayfa
          <input type="number" inputMode="numeric" min={1} max={999} value={destination}
            onChange={(event) => setDestination(event.target.value)} disabled={busy} />
        </label>
        <button type="button" disabled={busy || Number(destination) === page || !/^[1-9]\d{0,2}$/.test(destination)}
          onClick={() => void move()}>Taşı</button>
      </div>
      {message ? <p role="status">{message}</p> : null}
    </details>
  );
}

export function LibrarySearch() {
  const [value, setValue] = useState("");
  const [view, setView] = useState<"search" | "notes" | "ready">("search");
  const [reload, setReload] = useState(0);
  const [results, setResults] = useState<{ groups: LibraryGroup[]; partial?: boolean } | null>(null);
  const [error, setError] = useState(false);
  const query = value.trim();
  const active = view !== "search" || query.length >= 2;
  useEffect(() => {
    const changed = () => setReload(previous => previous + 1);
    window.addEventListener("cp:quote-saved", changed);
    window.addEventListener("cp:offline-synced", changed);
    const updatedInAnotherTab = (event: StorageEvent) => { if (event.key === RUNNING_JOBS_KEY) changed(); };
    window.addEventListener(RUNNING_JOBS_EVENT, changed);
    window.addEventListener("storage", updatedInAnotherTab);
    return () => {
      window.removeEventListener("cp:quote-saved", changed);
      window.removeEventListener("cp:offline-synced", changed);
      window.removeEventListener(RUNNING_JOBS_EVENT, changed);
      window.removeEventListener("storage", updatedInAnotherTab);
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    setResults(null);
    setError(false);
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/learning/library?" + new URLSearchParams({ q: query, ready: view === "ready" ? "1" : "0" }), {
          cache: "no-store", signal: controller.signal,
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!controller.signal.aborted) setResults(data);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }, 300);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [active, query, reload, view]);

  return (
    <section className="cx-lib-search" aria-label="Kayıtlı çalışmalar">
      <div>
        <input type="search" aria-label="Derslerinde ara" placeholder="Derslerinde ara" maxLength={100} value={value}
          onChange={event => { setValue(event.target.value); setView("search"); }} />
        <button type="button" aria-pressed={view === "notes"} onClick={() => { setView(view === "notes" ? "search" : "notes"); setValue(""); }}>Konu defterim</button>
        <button type="button" aria-pressed={view === "ready"} onClick={() => { setView(view === "ready" ? "search" : "ready"); setValue(""); }}>Hazır olanlar</button>
      </div>
      {view === "ready" ? <OfflineOpen /> : null}
      {active ? error ? <p role="alert">Kayıtlar açılamadı. Tekrar deneyebilirsin.</p>
        : !results ? <p role="status">Aranıyor…</p> : (
          <>
            {results.partial ? <p role="status">Bazı kayıtlar listelenemedi.</p> : null}
            {!results.groups.length && !results.partial ? <p role="status">{view === "notes" ? "Henüz bir alıntı kaydetmedin." : view === "ready" ? "Henüz hazır içerik yok." : "Eşleşen içerik yok."}</p> : null}
            {results.groups.map((group, i) => (
              <section key={group.id}>
                <h3>{group.name}</h3>
                {group.last && i === 0 ? <small>En son çalıştığın eşleşme</small> : null}
                {group.items.map(item => item.quote
                  ? <NotebookItem key={item.key} item={item} />
                  : <Link key={item.key} href={item.href!} prefetch={false}>
                      <span>{item.title}</span><small>{item.type} · {item.source}{item.repeated ? " · Çevrimdışı tekrar tamamlandı" : ""}</small>
                    </Link>)}
              </section>
            ))}
          </>
        ) : null}
    </section>
  );
}
