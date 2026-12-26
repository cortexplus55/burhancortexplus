"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, PencilLine, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { actionCreditCost, creditLabel } from "@/lib/credits/config";
import { solveUploadFile, SolveImageError } from "@/lib/solve/solve-client";
import { useDismiss } from "@/lib/ui/use-dismiss";
import {
  WEEKDAYS,
  WEEKLY_SCHEDULE_MAX,
  normalizeEntry,
  scheduleByDay,
  type ScheduleEntry,
  type Weekday,
} from "@/lib/schedule/weekly-schedule";
import "@/styles/weekly-schedule.css";

type DraftRow = { key: number; day: Weekday; start: string; end: string; subject: string };

export const WEEKLY_SCHEDULE_COPY = {
  title: "Haftalık ders programı",
  emptyLead:
    "Ders programını ekle. Ders adı bir sınav hazırlığınla eşleşirse uygulamada dersten önceki akşam o hazırlığın sıradaki adımını hatırlatırız.",
  photo: "Fotoğrafla ekle",
  manual: "Elle gir",
  edit: "Düzenle",
  remove: "Programı sil",
  reading: "Ders programın okunuyor…",
  editorTitle: "Programını kontrol et",
  editorLeadPhoto: "Fotoğraftan okundu. Kaydetmeden önce satırları düzelt.",
  editorLeadManual: "Gün, saat ve ders adını yaz.",
  privacy: "Öğretmen adı ve sınıf bilgisi saklanmaz; yalnız ders adı, gün ve saat.",
  addRow: "Satır ekle",
  save: "Kaydet",
  cancel: "Vazgeç",
  saved: "Ders programın kaydedildi.",
  removed: "Ders programın silindi.",
} as const;

const PHOTO_COST = actionCreditCost("SCHEDULE_PHOTO_READ") ?? 0;

function toDraft(entries: readonly ScheduleEntry[], start = 0): DraftRow[] {
  return entries.map((entry, index) => ({ key: start + index, ...entry }));
}

function newRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Takvimim → "Haftalık ders programı" (11 Aralık 2026, L-5). Fotoğrafla (2 Kredi, okunamazsa iade) ya da elle;
 * okunan tablo onay ekranında düzenlenir, ancak "Kaydet"le saklanır. Kayıtlı program günlere göre görünür.
 */
export function WeeklyScheduleSection({ initialEntries }: { initialEntries: ScheduleEntry[] }) {
  const router = useRouter();
  const [entries, setEntries] = useState<ScheduleEntry[]>(initialEntries);
  const [draft, setDraft] = useState<DraftRow[] | null>(null);
  const [fromPhoto, setFromPhoto] = useState(false);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Set<number>>(new Set());
  const [confirmRemove, setConfirmRemove] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const firstFieldRef = useRef<HTMLSelectElement | null>(null);
  const removeRef = useRef<HTMLButtonElement | null>(null);
  const nextKey = useRef(1000);

  useDismiss(draft !== null && !saving, () => setDraft(null), { initialFocus: firstFieldRef });

  function openEditor(rows: readonly ScheduleEntry[], photo: boolean) {
    setFromPhoto(photo);
    setRowErrors(new Set());
    setError(null);
    const base = toDraft(rows, nextKey.current);
    nextKey.current += base.length + 1;
    setDraft(base.length ? base : [{ key: nextKey.current++, day: 1, start: "08:30", end: "09:10", subject: "" }]);
  }

  async function readPhoto(file: File) {
    setError(null);
    setReading(true);
    try {
      const prepared = await solveUploadFile(file);
      const form = new FormData();
      form.set("file", prepared);
      form.set("requestId", newRequestId());
      const response = await fetch("/api/schedule/read", { method: "POST", body: form });
      const payload = (await response.json().catch(() => ({}))) as { entries?: ScheduleEntry[]; error?: string; code?: string };
      if (!response.ok || !Array.isArray(payload.entries)) {
        // Kredi yetmiyorsa "Yetersiz Kredi" penceresi istek gözlemcisinden kendiliğinden açılır.
        setError(response.status === 402 ? "Kredin bu iş için yetmiyor." : (payload.error ?? "Ders programı okunamadı. Elle girebilirsin."));
        return;
      }
      openEditor(payload.entries, true);
    } catch (caught) {
      setError(caught instanceof SolveImageError ? caught.message : "Bağlantı hatası. Yeniden dene.");
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function updateRow(key: number, patch: Partial<DraftRow>) {
    setDraft((rows) => (rows ?? []).map((row) => (row.key === key ? { ...row, ...patch } : row)));
    setRowErrors((current) => {
      if (!current.has(key)) return current;
      const next = new Set(current);
      next.delete(key);
      // Bütün hatalı satırlar düzeltilmeye başlandıysa ileti de kalkar; "Kaydet" yeniden denetler.
      if (!next.size) setError(null);
      return next;
    });
  }

  async function save() {
    if (!draft) return;
    const invalid = new Set(draft.filter((row) => !normalizeEntry(row)).map((row) => row.key));
    if (invalid.size) {
      setRowErrors(invalid);
      setError(`${invalid.size} satır eksik ya da hatalı: gün, saat (bitiş başlangıçtan sonra) ve ders adını kontrol et.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/schedule", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: draft.map(({ day, start, end, subject }) => ({ day, start, end, subject })) }),
      });
      const payload = (await response.json().catch(() => ({}))) as { entries?: ScheduleEntry[]; error?: string };
      if (!response.ok || !Array.isArray(payload.entries)) {
        setError(payload.error ?? "Program kaydedilemedi. Yeniden dene.");
        return;
      }
      setEntries(payload.entries);
      setDraft(null);
      toast.success(WEEKLY_SCHEDULE_COPY.saved);
      router.refresh();
    } catch {
      setError("Bağlantı hatası. Yeniden dene.");
    } finally {
      setSaving(false);
    }
  }

  async function removeAll() {
    setSaving(true);
    try {
      const response = await fetch("/api/schedule", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: [] }),
      });
      if (!response.ok) throw new Error("remove");
      setEntries([]);
      setConfirmRemove(false);
      toast.success(WEEKLY_SCHEDULE_COPY.removed);
      router.refresh();
    } catch {
      toast.error("Program silinemedi. Yeniden dene.");
    } finally {
      setSaving(false);
    }
  }

  const days = scheduleByDay(entries);

  return (
    <section {...studioScreen(34)} className="cx-ws" aria-labelledby="cx-ws-title" data-testid="weekly-schedule">
      <div className="cx-ws-head">
        <span aria-hidden="true" className="v2-gem v2-gem-10 exam-orbit" />
        <h2 id="cx-ws-title" className="cp-cal-section-title">
          {WEEKLY_SCHEDULE_COPY.title}
        </h2>
        {entries.length ? (
          <div className="cx-ws-head-actions">
            <button type="button" className="cx-ws-btn" onClick={() => openEditor(entries, false)}>
              <PencilLine aria-hidden />
              {WEEKLY_SCHEDULE_COPY.edit}
            </button>
            <button
              ref={removeRef}
              type="button"
              className="cx-ws-btn cx-ws-btn--quiet"
              aria-label={WEEKLY_SCHEDULE_COPY.remove}
              onClick={() => setConfirmRemove(true)}
            >
              <Trash2 aria-hidden />
            </button>
          </div>
        ) : null}
      </div>

      {entries.length ? (
        <div className="cx-ws-week">
          {days.map((group) => (
            <div key={group.day} className="cx-ws-day">
              <h3 className="cx-ws-day-name">{group.label}</h3>
              <ul className="cx-ws-list">
                {group.entries.map((entry) => (
                  <li key={`${entry.day}-${entry.start}-${entry.subject}`} className="cx-ws-item">
                    <span className="cx-ws-time">
                      {entry.start}–{entry.end}
                    </span>
                    <span className="cx-ws-subject">{entry.subject}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <div className="cx-ws-empty">
          <p>{WEEKLY_SCHEDULE_COPY.emptyLead}</p>
          <div className="cx-ws-empty-actions">
            <button type="button" className="cx-ws-btn cx-ws-btn--primary" disabled={reading} onClick={() => fileRef.current?.click()}>
              <Camera aria-hidden />
              {reading ? WEEKLY_SCHEDULE_COPY.reading : `${WEEKLY_SCHEDULE_COPY.photo} · ${creditLabel(PHOTO_COST)}`}
            </button>
            <button type="button" className="cx-ws-btn" disabled={reading} onClick={() => openEditor([], false)}>
              <PencilLine aria-hidden />
              {WEEKLY_SCHEDULE_COPY.manual}
            </button>
          </div>
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        aria-hidden
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void readPhoto(file);
        }}
      />
      {error && draft === null ? (
        <p className="cx-ws-error" role="alert">
          {error}
        </p>
      ) : null}
      {reading ? (
        <p className="cx-ws-status" role="status">
          {WEEKLY_SCHEDULE_COPY.reading}
        </p>
      ) : null}

      {draft ? (
        <div className="cx-ws-backdrop" onClick={() => (saving ? undefined : setDraft(null))}>
          <div className="cx-ws-sheet" role="dialog" aria-modal="true" aria-labelledby="cx-ws-editor-title" onClick={(event) => event.stopPropagation()}>
            <header className="cx-ws-sheet-head">
              <div>
                <h2 id="cx-ws-editor-title" className="cx-ws-sheet-title">
                  {WEEKLY_SCHEDULE_COPY.editorTitle}
                </h2>
                <p className="cx-ws-sheet-lead">{fromPhoto ? WEEKLY_SCHEDULE_COPY.editorLeadPhoto : WEEKLY_SCHEDULE_COPY.editorLeadManual}</p>
              </div>
              <button type="button" className="cx-ws-close" aria-label="Kapat" disabled={saving} onClick={() => setDraft(null)}>
                <X aria-hidden />
              </button>
            </header>
            <ul className="cx-ws-rows">
              {draft.map((row, index) => {
                const invalid = rowErrors.has(row.key);
                return (
                  <li key={row.key} className="cx-ws-row" data-invalid={invalid || undefined}>
                    <select
                      ref={index === 0 ? firstFieldRef : undefined}
                      aria-label={`${index + 1}. satır günü`}
                      aria-invalid={invalid || undefined}
                      value={row.day}
                      onChange={(event) => updateRow(row.key, { day: Number(event.target.value) as Weekday })}
                    >
                      {WEEKDAYS.map((weekday) => (
                        <option key={weekday.day} value={weekday.day}>
                          {weekday.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="time"
                      aria-label={`${index + 1}. satır başlangıç saati`}
                      aria-invalid={invalid || undefined}
                      value={row.start}
                      onChange={(event) => updateRow(row.key, { start: event.target.value })}
                    />
                    <input
                      type="time"
                      aria-label={`${index + 1}. satır bitiş saati`}
                      aria-invalid={invalid || undefined}
                      value={row.end}
                      onChange={(event) => updateRow(row.key, { end: event.target.value })}
                    />
                    <input
                      type="text"
                      className="cx-ws-row-subject"
                      aria-label={`${index + 1}. satır ders adı`}
                      aria-invalid={invalid || undefined}
                      placeholder="Ders adı"
                      maxLength={60}
                      value={row.subject}
                      onChange={(event) => updateRow(row.key, { subject: event.target.value })}
                    />
                    <button
                      type="button"
                      className="cx-ws-row-remove"
                      aria-label={`${index + 1}. satırı sil`}
                      onClick={() => setDraft((rows) => (rows ?? []).filter((item) => item.key !== row.key))}
                    >
                      <Trash2 aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              className="cx-ws-btn cx-ws-add"
              disabled={draft.length >= WEEKLY_SCHEDULE_MAX}
              onClick={() =>
                setDraft((rows) => {
                  const last = rows?.[rows.length - 1];
                  return [...(rows ?? []), { key: nextKey.current++, day: last?.day ?? 1, start: last?.end ?? "08:30", end: "", subject: "" }];
                })
              }
            >
              <Plus aria-hidden />
              {WEEKLY_SCHEDULE_COPY.addRow}
            </button>
            <p className="cx-ws-privacy">{WEEKLY_SCHEDULE_COPY.privacy}</p>
            {error ? (
              <p className="cx-ws-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="cx-ws-sheet-actions">
              <button type="button" className="cx-ws-btn" disabled={saving} onClick={() => setDraft(null)}>
                {WEEKLY_SCHEDULE_COPY.cancel}
              </button>
              <button type="button" className="cx-ws-btn cx-ws-btn--primary" disabled={saving} onClick={() => void save()}>
                {saving ? "Kaydediliyor…" : WEEKLY_SCHEDULE_COPY.save}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Ders programın silinsin mi?"
        description="Haftalık program ve ders akşamı hatırlatmaları kalkar. İstediğin zaman yeniden ekleyebilirsin."
        confirmLabel={WEEKLY_SCHEDULE_COPY.remove}
        pendingLabel="Siliniyor…"
        pending={saving}
        onConfirm={() => void removeAll()}
        returnFocusRef={removeRef}
      />
    </section>
  );
}
