"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Pin, PinOff, FolderPlus } from "lucide-react";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { markKey, readMarks, updateMark, type LibraryMark } from "@/lib/learning/library-marks";
import { RUNNING_JOBS_EVENT, RUNNING_JOBS_KEY } from "@/lib/learning/running-jobs";
import { libraryTerms, type LibraryEntry, type LibraryGroup } from "@/lib/learning/library";
import { podcastPosition, podcastPositionKey, PODCAST_POSITION_EVENT } from "@/lib/learning/podcast-position";
import { formatClock } from "@/lib/learning/podcast-script";
import { StudyPrint } from "@/components/learning/study-print";
import { OfflineOpen } from "@/components/native/offline-study";
import { SourcePageButton } from "@/components/parity/source-page-drawer";
import "@/styles/library-search.css";

function PodcastTime({scope,episode}:{scope:string;episode:string}) {
  const subscribe = useCallback((refresh:()=>void)=>{
    const key = podcastPositionKey(scope,episode);
    const legacy = podcastPositionKey("",episode);
    const watch = (event:Event)=>{
      const changed = event instanceof StorageEvent ? event.key : (event as CustomEvent).detail;
      if (!changed || changed===key || changed===legacy) refresh();
    };
    window.addEventListener("storage",watch);
    window.addEventListener(PODCAST_POSITION_EVENT,watch);
    return ()=>{
      window.removeEventListener("storage",watch);
      window.removeEventListener(PODCAST_POSITION_EVENT,watch);
    };
  },[scope,episode]);
  const position = useSyncExternalStore(subscribe,()=>podcastPosition(scope,episode),()=>0);
  return position>800 ? <> · Kaldığın yer {formatClock(position)}</> : null;
}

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
      <SourcePageButton documentId={note.doc} page={note.page} fileName={note.file}
        citation={note.start != null && note.end != null ? { start: note.start, end: note.end, text: item.title } : undefined} />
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

function LibraryActions({ item, mark, save }: { item: LibraryEntry; mark?: LibraryMark; save: (change: LibraryMark) => boolean }) {
  const [editing, setEditing] = useState(false);
  const [folder, setFolder] = useState("");
  const PinIcon = mark?.pinned ? PinOff : Pin;
  return <>
    <button type="button" title={mark?.pinned ? "Sabitlemeyi kaldır" : "Sabitle"}
      aria-label={(mark?.pinned ? "Sabitlemeyi kaldır · " : "Sabitle · ") + item.title}
      aria-pressed={Boolean(mark?.pinned)} onClick={() => save({ pinned: !mark?.pinned })}><PinIcon size={17} aria-hidden /></button>
    <button type="button" title="Klasör" aria-label={"Klasör · " + item.title} aria-expanded={editing}
      onClick={() => { setEditing(!editing); setFolder(mark?.folder ?? ""); }}><FolderPlus size={17} aria-hidden /></button>
    {mark?.folder && !editing ? <small>{mark.folder}</small> : null}
    {editing ? <form onSubmit={e => {
      e.preventDefault();
      if (save({ folder: folder.trim() })) setEditing(false);
    }}>
      <input aria-label="Klasör adı" placeholder="Klasör adı" list="cx-saved-folders" maxLength={36}
        value={folder} onChange={e => setFolder(e.target.value)} />
      <button type="submit" disabled={!mark?.folder && !folder.trim()}>{folder.trim() ? "Kaydet" : "Klasörden çıkar"}</button>
      <small>Klasörler ve sabitlenenler yalnız bu cihazda tutulur.</small>
    </form> : null}
  </>;
}

export function LibrarySearch() {
  const scope = useStudentShellAccount()?.draftScope ?? "";
  return <LibraryContents key={scope} scope={scope} />;
}

function LibraryContents({ scope }: { scope: string }) {
  const [marks, setMarks] = useState(() => readMarks(scope));
  const [filter, setFilter] = useState("");
  const [storageError, setStorageError] = useState(false);
  const folders = Array.from(new Set(Array.from(marks.values()).flatMap(m => m.folder ? [m.folder] : [])));
  useEffect(() => {
    if (!scope) return;
    const sync = (event: StorageEvent) => {
      if (!event.key || event.key === markKey(scope)) setMarks(readMarks(scope));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [scope]);
  function save(key: string, change: LibraryMark) {
    const next = updateMark(scope, key, change);
    setStorageError(!next);
    if (!next) return false;
    setMarks(next);
    return true;
  }
  const [value, setValue] = useState("");
  const [view, setView] = useState<"search" | "notes" | "ready" | "saved">("search");
  const [reload, setReload] = useState(0);
  const [results, setResults] = useState<{ groups: LibraryGroup[]; partial?: boolean } | null>(null);
  const [error, setError] = useState(false);
  const query = value.trim();
  const topic = libraryTerms(query)[0];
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
        const res = await fetch("/api/learning/library?" + new URLSearchParams({ q: query, saved: view === "saved" ? "1" : "0", ready: view === "ready" ? "1" : "0" }), {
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

  const pinned = (item: LibraryEntry) => Number(Boolean(marks.get(item.key)?.pinned));
  const groups = results?.groups.map(group => ({
    ...group,
    items: group.items.filter(item => {
      if (view !== "saved") return true;
      const mark = marks.get(item.key);
      return filter ? mark?.folder === filter : Boolean(mark?.pinned);
    }).sort((a, b) => pinned(b) - pinned(a)),
  })).filter(group => group.items.length) ?? [];

  return (
    <section className="cx-lib-search" aria-label="Kayıtlı çalışmalar">
      <div>
        <input type="search" aria-label="Derslerinde ara" placeholder="Derslerinde ara" maxLength={100} value={value}
          onChange={event => { setValue(event.target.value); setView("search"); }} />
        <button type="button" aria-pressed={view === "notes"} onClick={() => { setView(view === "notes" ? "search" : "notes"); setValue(""); }}>Konu defterim</button>
        <button type="button" aria-pressed={view === "ready"} onClick={() => { setView(view === "ready" ? "search" : "ready"); setValue(""); }}>Hazır olanlar</button>
        {scope && (marks.size || view === "saved") ? (
          <select aria-label="Sabitlenenler ve klasörler" value={view === "saved" ? (filter ? "folder:" + filter : "pinned") : ""}
            onChange={e => {
              const choice = e.target.value;
              setView(choice ? "saved" : "search");
              setValue("");
              setFilter(choice.startsWith("folder:") ? choice.slice(7) : "");
            }}>
            <option value="">Sabitlenenler ve klasörler</option>
            <option value="pinned">Sabitlenenler</option>
            {folders.concat(filter && !folders.includes(filter) ? [filter] : []).map(name =>
              <option key={name} value={"folder:" + name}>{name}</option>)}
          </select>
        ) : null}
      </div>
      {scope ? <datalist id="cx-saved-folders">{folders.map(name => <option key={name} value={name} />)}</datalist> : null}
      {storageError ? <p role="alert">Bu cihaza kaydedilemedi. Depolama iznini ve boş alanı kontrol et.</p> : null}
      {view === "ready" ? <OfflineOpen /> : null}
      {active ? error ? <p role="alert">Kayıtlar açılamadı. Tekrar deneyebilirsin.</p>
        : !results ? <p role="status">Aranıyor…</p> : (
          <>
            {results.partial ? <p role="status">Bazı kayıtlar listelenemedi.</p> : null}
            {!groups.length && !results.partial ? <p role="status">{view === "notes" ? "Henüz bir alıntı kaydetmedin." : view === "ready" ? "Henüz hazır içerik yok." : "Eşleşen içerik yok."}</p> : null}
            {view === "notes" && groups.length > 0 && <StudyPrint title="Konu defterim" items={groups.flatMap(group =>
              group.items.filter(item => !!item.quote).map(item => ({
                id: item.key, title: group.name + " · " + item.type + " · " + item.source, text: item.title,
              })))} />}
            {view === "search" && groups.length > 1 && <h2 className="font-semibold">
              {topic[0].toLocaleUpperCase("tr-TR") + topic.slice(1)} · {groups.length} ders · {groups.reduce((n, group) => n + group.items.length, 0)} içerik
            </h2>}
            {groups.map((group, i) => (
              <section key={group.id}>
                <h3>{group.name}</h3>
                {group.last && i === 0 ? <small>En son çalıştığın eşleşme</small> : null}
                {group.items.map(item => <div className="cx-lib-item" key={item.key}>
                  {item.quote
                    ? <NotebookItem item={item} />
                    : <Link href={item.href!} prefetch={false}>
                        <span>{item.title}</span><small>{item.type} · {item.source}{scope && item.resumeKey && <PodcastTime scope={scope} episode={item.resumeKey}/>}{item.repeated ? " · Çevrimdışı tekrar tamamlandı" : ""}</small>
                      </Link>}
                  {scope ? <LibraryActions item={item} mark={marks.get(item.key)} save={change => save(item.key, change)} /> : null}
                </div>)}
              </section>
            ))}
          </>
        ) : null}
    </section>
  );
}
