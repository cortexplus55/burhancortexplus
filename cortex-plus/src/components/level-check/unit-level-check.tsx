"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LevelCheckRunner, type LevelResult } from "@/components/level-check/level-check-runner";
import { foldResponses, masteryLabel } from "@/lib/level-check/mastery";
import { ReinforceBox } from "@/components/level-check/reinforce-box";
import { isWeakOutcome } from "@/lib/mastery-map/plan";
import { httpLevelApi, type LevelApi } from "@/lib/level-check/types";
import { withoutOutcomeCode } from "@/lib/learning/path-labels";
import "@/styles/level-check.css";

type OutcomeLine = { code: string; text: string; right: number; total: number; label: string; weak: boolean };

function outcomeLines(results: LevelResult[]): OutcomeLine[] {
  const by = new Map<string, LevelResult[]>();
  for (const r of results) by.set(r.item.outcomeId, [...(by.get(r.item.outcomeId) ?? []), r]);
  return [...by.values()].map((list) => {
    const state = foldResponses(list.map((r) => ({ correct: r.correct, difficulty: r.item.difficulty })));
    const label = masteryLabel(state);
    return {
      code: list[0]!.item.outcomeCode,
      text: withoutOutcomeCode(list[0]!.item.outcomeText ?? ""),
      right: list.filter((r) => r.correct).length,
      total: list.length,
      label: label.kind === "no_data" ? label.text : `${label.text}, ustalık ≈ %${Math.round(label.mastery * 100)}`,
      weak: isWeakOutcome(state),
    };
  });
}

/**
 * Ünite Seviye Kontrolü (Plan PR 3, Aşama 2): öğrenci yolda bir üniteye başlarken havuzdan 3–4 doğrulanmış soru.
 * Yalnız sunucu ünitede en az 3 soru gördüğünde ve bu hazırlıkta daha önce yapılmadıysa gösterilir. Atlanabilir.
 */
export function UnitLevelCheck({
  prepId,
  unitId,
  unitTitle,
  api = httpLevelApi,
  autoStart = false,
  onClose,
}: {
  prepId: string;
  unitId: string;
  unitTitle: string;
  api?: LevelApi;
  /** "Seviyeyi ölç" düğmesinden açıldı: öneri ekranı atlanır, kontrol hemen başlar; "Atla" kalıcı gizlemez. */
  autoStart?: boolean;
  /** Kontrol kapanınca (atla, soru yok, sonuç kapatıldı) çağıran kendi görünümüne döner. */
  onClose?: () => void;
}) {
  const router = useRouter();
  const skipKey = `cp-unit-check-skip:${prepId}:${unitId}`;
  const [phase, setPhaseState] = useState<"offer" | "run" | "result" | "hidden" | "empty">(autoStart ? "run" : "offer");
  const setPhase = (next: "offer" | "run" | "result" | "hidden" | "empty") => {
    setPhaseState(next);
    if (next === "hidden") onClose?.();
  };
  const [lines, setLines] = useState<OutcomeLine[]>([]);
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    if (autoStart) return;
    try {
      if (window.localStorage.getItem(skipKey)) setPhaseState("hidden");
    } catch {
      /* depolama yok: öneri görünür kalır */
    }
  }, [skipKey, autoStart]);

  function skip() {
    if (autoStart) {
      setPhase("hidden");
      return;
    }
    try {
      window.localStorage.setItem(skipKey, "1");
    } catch {
      /* yok say */
    }
    setPhase("hidden");
  }

  if (phase === "hidden") return null;

  return (
    <section {...studioScreen(35)} className="lc-box" aria-label="Ünite Seviye Kontrolü" data-testid="unit-check">
      {phase === "offer" ? (
        <>
          <span aria-hidden="true" className="v2-gem v2-gem-8 exam-orbit" />
          <p className="lc-kicker">Ünite Seviye Kontrolü · 3–4 soru</p>
          <p className="lc-q">
            <b>{unitTitle}</b> ünitesine başlamadan önce kısa bir kontrol: hangi kazanımı bildiğini görelim.
          </p>
          <div className="lc-actions">
            <button type="button" className="lc-cta" onClick={() => setPhase("run")}>
              Kontrolü başlat
            </button>
            <button type="button" className="lc-skip" onClick={skip}>
              Atla
            </button>
          </div>
        </>
      ) : null}
      {phase === "run" ? (
        <LevelCheckRunner
          api={api}
          request={{ mode: "unit_check", unit: unitId, prepId }}
          title="Ünite Seviye Kontrolü"
          onSkip={skip}
          onEmpty={() => setPhase("hidden")}
          onFinish={(results, meta) => {
            setLines(outcomeLines(results));
            setSaved(meta.persisted);
            setPhase("result");
            // Harita, plan ve pekiştirme önerisi sunucu verisinden gelir: kayıt sonrası yenile (tam sayfa gezintisi gerekmesin).
            if (meta.persisted) router.refresh();
          }}
        />
      ) : null}
      {phase === "result" ? (
        <>
          <p className="lc-kicker">Ünite Seviye Kontrolü · sonuç</p>
          <ul className="lc-results" data-testid="unit-check-result">
            {lines.map((l) => (
              <li key={l.code} data-code={l.code}>
                {l.text ? `${l.text.slice(0, 90)}${l.text.length > 90 ? "…" : ""}` : "Kazanım"}: {l.total} sorudan {l.right} doğru ({l.label})
              </li>
            ))}
          </ul>
          <p className="lc-status">
            Kazanım başına 1–2 soru olduğu için bu sonuçlar tahmini; çalıştıkça netleşir.
            {saved ? "" : " Sonuç bu sefer kaydedilemedi."}
          </p>
          {saved && lines.some((l) => l.weak) ? <ReinforceBox
              prepId={prepId}
              unitId={unitId}
              unitTitle={unitTitle}
              api={api}
              onDone={() => router.refresh()}
            /> : null}
          <button
            type="button"
            className="lc-skip"
            onClick={() => {
              setPhase("hidden");
              router.refresh();
            }}
          >
            Kapat
          </button>
        </>
      ) : null}
    </section>
  );
}
