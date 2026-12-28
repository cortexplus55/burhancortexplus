"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  parseTutorMemoryNotes,
  TUTOR_MEMORY_COPY as COPY,
  TUTOR_MEMORY_ENDPOINT,
  TUTOR_NOTE_KIND_LABEL,
  type TutorMemoryNoteView,
} from "@/lib/tutor/memory-notes-view";
import "@/styles/tutor-memory-card.css";

type State =
  | { kind: "loading" }
  /** Bayrak kapalı ya da oturum yok: bölüm hiç çizilmez. */
  | { kind: "hidden" }
  | { kind: "error" }
  | { kind: "ready"; notes: TutorMemoryNoteView[] };

/**
 * Ayarlar · "Öğretmenin seni nasıl tanıyor" (öğretmen v3, teacher.v2, 21 Kasım 2026). Sayfanın sunucu sorgu bütçesine
 * girmez: notlar bileşen açılınca uçtan istenir; uç 404 dönerse (bayrak kapalı) bölüm görünmez. Her not tek tek
 * silinir; "Hepsini sil" onay penceresiyle. Öğrenci kayıt izni verir ve belirli dersler için notları düzeltebilir.
 */
export function TutorMemoryCard() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [enabled, setEnabled] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [edit, setEdit] = useState<{ id: string; topic: string; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const clearRef = useRef<HTMLButtonElement | null>(null);

  // Profil bağlantısı geldiğinde kart henüz sunucu yanıtını bekleyebilir.
  // Bölümü bir kez odakla. İzin anahtarının değerini asla değiştirme.
  const section = useRef<HTMLElement>(null);
  const visible = state.kind === "ready" || state.kind === "error";
  useEffect(() => {
    if (!visible || window.location.hash !== "#ogretmen-notlari") return;
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView?.({ block: "start" });
  }, [visible]);

  const load = useCallback(async () => {
    try {
      const response = await fetch(TUTOR_MEMORY_ENDPOINT, { cache: "no-store" });
      if (response.status === 404 || response.status === 401) {
        setState({ kind: "hidden" });
        return;
      }
      if (!response.ok) {
        setState({ kind: "error" });
        return;
      }
      const data = await response.json();
      setEnabled(data?.enabled === true);
      setVoiceEnabled(data?.enabled === true && data?.voiceEnabled === true);
      setState({ kind: "ready", notes: parseTutorMemoryNotes(data) });
    } catch {
      setState({ kind: "error" });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(body: { enabled: boolean } | { voiceEnabled: boolean } | NonNullable<typeof edit>) {
    if (busyId || clearing || state.kind !== "ready") return;
    setBusyId("id" in body ? body.id : "permission");
    try {
      const response = await fetch(TUTOR_MEMORY_ENDPOINT, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (!response.ok) {
        toast.error(response.status === 400 ? "Konu ve notu birlikte en fazla 12 sözcükle yaz. Kişisel bilgi ekleme." : "Kaydedilemedi. Yeniden dene.");
        return;
      }
      const data = await response.json();
      if ("enabled" in body && data?.enabled === body.enabled) {
        setEnabled(data.enabled);
        setVoiceEnabled(false);
      } else if ("voiceEnabled" in body && data?.voiceEnabled === body.voiceEnabled) setVoiceEnabled(body.voiceEnabled);
      else if ("id" in body && data?.id === body.id && typeof data.note === "string") {
        setState({ kind: "ready", notes: state.notes.map(row => row.id === body.id ? { ...row, note: data.note } : row) });
        setEdit(null);
        toast.success("Not güncellendi.");
      } else throw new Error();
    } catch {
      toast.error("Kaydedilemedi. Yeniden dene.");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(body: { id: string } | { all: true }): Promise<boolean> {
    try {
      const response = await fetch(TUTOR_MEMORY_ENDPOINT, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async function removeOne(note: TutorMemoryNoteView) {
    if (busyId || state.kind !== "ready") return;
    const before = state.notes;
    setBusyId(note.id);
    setState({ kind: "ready", notes: before.filter((item) => item.id !== note.id) });
    const ok = await remove({ id: note.id });
    setBusyId(null);
    if (ok) {
      toast.success(COPY.deletedOne);
    } else {
      setState({ kind: "ready", notes: before });
      toast.error(COPY.deleteFailed);
    }
  }

  async function removeAll() {
    if (clearing) return;
    setClearing(true);
    const ok = await remove({ all: true });
    setClearing(false);
    if (ok) {
      setConfirmOpen(false);
      setState({ kind: "ready", notes: [] });
      toast.success(COPY.deletedAll);
    } else {
      toast.error(COPY.deleteFailed);
    }
  }

  if (state.kind === "loading" || state.kind === "hidden") return null;

  return (
    <section id="ogretmen-notlari" ref={section} tabIndex={-1} className="cp-set-group cp-tmem" aria-labelledby="cp-tmem-title">
      <h2 id="cp-tmem-title" className="cp-set-group-title">
        {COPY.title}
      </h2>
      <p className="cp-set-group-desc">{COPY.description}</p>
      <div className="cp-set-group-body">
        {state.kind === "ready" && (
          <label className="cp-tmem-row">
            <input type="checkbox" checked={enabled} disabled={Boolean(busyId) || clearing}
              onChange={e => void change({ enabled: e.target.checked })} />
            <span className="cp-tmem-note">Öğretmenlerimin sohbet notlarını kaydetmesine ve kullanmasına izin veriyorum.</span>
          </label>
        )}
        {state.kind === "ready" && enabled && (
          <label className="cp-tmem-row">
            <input type="checkbox" checked={voiceEnabled} disabled={Boolean(busyId) || clearing}
              onChange={e => void change({ voiceEnabled: e.target.checked })} />
            <span className="cp-tmem-note">Sesli öğretmenler de ilgili notlarıma göre anlatım biçimini uyarlayabilsin.</span>
          </label>
        )}
        {state.kind === "error" ? (
          <div className="cp-tmem-state" role="status">
            <p>{COPY.loadError}</p>
            <button type="button" className="cp-set-inline-btn cp-tmem-retry" onClick={() => void load()}>
              {COPY.retry}
            </button>
          </div>
        ) : state.notes.length === 0 ? (
          <div className="cp-tmem-state">
            <strong>{COPY.emptyTitle}</strong>
            <p>{COPY.emptyText}</p>
          </div>
        ) : (
          <>
            <ul className="cp-set-rows cp-tmem-list">
              {state.notes.map((note) => (
                <li key={note.id} className="cp-tmem-row">
                  {edit?.id === note.id ? (
                    <form className="cp-tmem-text" onSubmit={event => { event.preventDefault(); void change(edit); }}>
                      <label className="cp-tmem-note">İlgili konu
                        <input className="block w-full min-h-11 rounded-lg px-2 bg-[var(--cp-surface-2)]" required
                          value={edit.topic} minLength={3} maxLength={48} placeholder="Ör. Kesirler"
                          onChange={e => setEdit({ ...edit, topic: e.target.value })} />
                      </label>
                      <label className="cp-tmem-note">Öğrenme notu
                        <textarea className="block w-full min-h-11 rounded-lg px-2 bg-[var(--cp-surface-2)]" required
                          value={edit.text} maxLength={150} onChange={e => setEdit({ ...edit, text: e.target.value })} />
                      </label>
                      <span className="cp-tmem-kind">Konu ve not toplam 12 sözcüğü geçmesin. Kişisel bilgi ekleme.</span>
                      <div className="flex flex-wrap gap-2">
                        <button className="cp-set-inline-btn cp-tmem-retry" disabled={Boolean(busyId)} type="submit">Kaydet</button>
                        <button className="cp-set-inline-btn cp-tmem-retry" disabled={Boolean(busyId)} type="button" onClick={() => setEdit(null)}>Vazgeç</button>
                      </div>
                    </form>
                  ) : <>
                  <span className="cp-tmem-text">
                    <span className="cp-tmem-kind">{TUTOR_NOTE_KIND_LABEL[note.kind]}</span>
                    <span className="cp-tmem-note">{note.note}</span>
                  </span>
                  <button type="button" className="cp-tmem-delete" disabled={Boolean(edit || busyId || clearing)}
                    aria-label={`Notu düzenle: ${note.note}`}
                    onClick={() => {
                      const parts = /^\[([^\]]+)\]\s*(.+)/u.exec(note.note);
                      setEdit({ id: note.id, topic: parts?.[1] ?? "", text: parts?.[2] ?? note.note });
                    }}>
                    <Pencil aria-hidden className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    className="cp-tmem-delete"
                    aria-label={`${COPY.deleteOne}: ${note.note}`}
                    title={COPY.deleteOne}
                    disabled={Boolean(busyId || edit || clearing)}
                    onClick={() => void removeOne(note)}
                  >
                    <Trash2 aria-hidden className="h-4 w-4" />
                  </button>
                  </>}
                </li>
              ))}
            </ul>
            <button
              ref={clearRef}
              disabled={Boolean(busyId || edit || clearing)}
              type="button"
              className="cp-set-inline-btn cp-tmem-clear"
              onClick={() => setConfirmOpen(true)}
            >
              {COPY.deleteAll}
            </button>
          </>
        )}
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={COPY.confirmTitle}
        description={COPY.confirmText}
        confirmLabel={COPY.confirmLabel}
        pendingLabel={COPY.pendingLabel}
        pending={clearing}
        onConfirm={() => void removeAll()}
        returnFocusRef={clearRef}
      />
    </section>
  );
}
