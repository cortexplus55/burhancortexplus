"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LevelCheckRunner, type LevelResult } from "./level-check-runner";
import type { UnitRating } from "@/lib/curriculum/official-setup-select";
import { foldResponses, masteryLabel, scanRating } from "@/lib/level-check/mastery";
import { httpLevelApi, type LevelApi } from "@/lib/level-check/types";
import { reportResult } from "@/lib/level-check/first-lesson";
import { readReport } from "@/lib/level-check/report-reader";
import "@/styles/level-check.css";

const RATING_LABEL = { iyi: "İyi", orta: "Orta", zayif: "Zayıf" };
type ScanUnitResult = { setupId: string; title: string; right: number; total: number; rating: UnitRating | null; label: string };

/** Tarama yanıtlarından ünite başına tahmin (eşikler: mastery.ts `scanRating`). */
function scanSummary(results: LevelResult[]): ScanUnitResult[] {
  const byUnit = new Map<string, LevelResult[]>();
  for (const r of results) byUnit.set(r.item.unitId, [...(byUnit.get(r.item.unitId) ?? []), r]);
  return [...byUnit.entries()].map(([poolId, list]) => {
    const state = foldResponses(list.map((r) => ({ correct: r.correct, difficulty: r.item.difficulty })));
    return {
      setupId: poolId,
      title: list[0]!.item.unitTitle,
      right: list.filter((r) => r.correct).length,
      total: list.length,
      rating: scanRating(state),
      label: masteryLabel(state).text,
    };
  });
}

export function FirstLessonLevel({ prepId, units, api = httpLevelApi }: { prepId: string; units: string[]; api?: LevelApi }) {
  const router = useRouter();
  const key = `cp-first-lesson-level:${prepId}`;
  const [stage, setStage] = useState<"hidden" | "offer" | "scan" | "result" | "report">("hidden");
  const [summary, setSummary] = useState<ScanUnitResult[]>([]);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try { if (window.localStorage.getItem(key)) return; } catch { /* bellekle sürdür */ }
    setStage("offer");
  }, [key]);
  function close(refresh = false) {
    try { window.localStorage.setItem(key, "1"); } catch { /* işlemi engelleme */ }
    setStage("hidden");
    if (refresh) router.refresh();
  }
  async function read(file: File) {
    setBusy(true);
    setMessage("");
    try {
      const value = await readReport(file);
      if (!value) throw new Error("no_result");
      setResult(value);
      setStage("report");
    } catch {
      setMessage("Tek bir toplam net veya başarı yüzdesi okuyamadım. Toplam netini kendin yazabilir veya başka bir dosya seçebilirsin.");
    } finally { setBusy(false); }
  }
  async function adapt(direction: "easier" | "harder") {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/learning/exam-prep/level", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prepId, direction }),
      });
      if (!res.ok) throw new Error("save");
      close(true);
    } catch { setMessage("Düzey değiştirilemedi. Yeniden deneyebilirsin."); }
    finally { setBusy(false); }
  }
  if (!units.length || stage === "hidden") return null;
  return <section className="lc-box" data-testid="after-first-lesson" aria-label="İlk dersin ardından">
    {stage === "offer" && <>
      <p className="lc-kicker">İlk ders tamam · İsteğe bağlı</p>
      <h2 className="lc-q">Sonraki derslerin düzeyini birlikte ayarlayalım mı?</h2>
      <p className="lc-note">PDF, fotoğraf veya TXT yalnızca cihazında okunur (en çok 8 MB, 8 sayfa). İstersen kısa bir çalışma yapabilirsin.</p>
      <input ref={fileInput} type="file" hidden accept=".pdf,.txt,.jpg,.jpeg,.png,.webp,.heic,.heif" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void read(file);
      }} />
      {message && <label className="cp-field">
        Toplam net
        <input type="text" inputMode="decimal" maxLength={8} value={manual} onChange={e => setManual(e.target.value)} />
        <button disabled={busy} type="button" className="lc-skip" onClick={() => {
          const value = /^-?\d{1,3}(?:[.,]\d{1,3})?$/.test(manual.trim()) && reportResult("Toplam Net: " + manual);
          if (value) { setResult(value); setMessage(""); setStage("report"); }
          else setMessage("Belgendeki toplam neti sayı olarak yaz.");
        }}>Neti kontrol et</button>
      </label>}
      <div className="lc-actions">
        <button className="lc-cta" type="button" disabled={busy} onClick={() => fileInput.current?.click()}>{busy ? "Okunuyor…" : "Sonuç belgesi yükle"}</button>
        <button className="lc-skip" type="button" disabled={busy} onClick={() => { setStage("scan"); setMessage(""); }}>Kısa seviye çalışması</button>
      </div>
    </>}
    {stage === "scan" && <LevelCheckRunner api={api} request={{ mode: "quick_scan", units, prepId }}
      title="Kısa seviye çalışması" onSkip={() => close()} onEmpty={() => {
        setStage("offer"); setMessage("Bu konularda henüz yeterli doğrulanmış soru yok. Belgenle veya atlayarak ilerleyebilirsin.");
      }} onFinish={(results, meta) => {
        setSummary(scanSummary(results));
        if (!meta.persisted) setMessage("Sonuçlar bu oturumda gösteriliyor. İlerlemen kaydedilemedi.");
        setStage("result");
      }} />}
    {stage === "report" && <>
      <p className="lc-kicker">Kontrol edilecek sonuç</p>
      <h2 className="lc-q">{result}</h2>
      <p>Sonuç doğruysa bu hazırlıktaki tüm konuların düzeyini bir basamak değiştirebilirsin.</p>
      <div className="lc-actions">
        <button className="lc-cta" type="button" disabled={busy} onClick={() => void adapt("easier")}>Kolaylaştır</button>
        <button className="lc-skip" type="button" disabled={busy} onClick={() => void adapt("harder")}>Zorlaştır</button>
      </div>
      <button className="lc-skip" type="button" disabled={busy} onClick={() => { setResult(null); setMessage(""); setStage("offer"); }}>Başka belge seç</button>
    </>}
    {stage === "result" && <>
      <p className="lc-kicker">İlk tahmin · Birkaç soruya dayanıyor</p>
      <ul className="lc-results" data-testid="scan-result">
        {summary.map(u => <li key={u.setupId}>
          <b>{u.title}</b> · {u.total} sorudan {u.right} doğru
          {u.rating ? ` → ${RATING_LABEL[u.rating]} (${u.label})` : ""}
        </li>)}
      </ul>
    </>}
    {message && <p role="status">{message}</p>}
    {stage !== "scan" && <button className="lc-skip" type="button" disabled={busy} onClick={() => close(stage === "result")}>
      {stage === "offer" ? "Atla" : stage === "report" ? "Düzeyi koru" : "Devam et"}
    </button>}
  </section>;
}
