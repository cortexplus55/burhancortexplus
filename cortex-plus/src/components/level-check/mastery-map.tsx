"use client";

import { studioScreen } from "@/lib/studio-screen";
import { NET_MIN_RESPONSES, NET_NO_DATA, type NetEstimate } from "@/lib/mastery-map/net";
import { type ReactNode, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Gauge } from "lucide-react";
import { ReinforceBox, NEW_TEST_LABEL, NO_EXTRA_LEFT_TEXT } from "@/components/level-check/reinforce-box";
import { UnitLevelCheck } from "@/components/level-check/unit-level-check";
import { httpLevelApi, type LevelApi } from "@/lib/level-check/types";
import { masteryValue } from "@/lib/level-check/mastery";
import { withoutOutcomeCode } from "@/lib/learning/path-labels";
import { requestPrepView } from "@/lib/learning/prep-view";
import {
  buildMapUnit,
  buildPlan,
  capacity,
  formatHours,
  masteryView,
  totalsSentence,
  UNIT_PCT_NOTE,
  type MapOutcome,
  type MapUnit,
  type PlanEntry,
  type MapUnitInput,
  type MasteryView,
} from "@/lib/mastery-map/plan";
import "@/styles/level-check.css";

const LEVEL_TEXT = { zayif: "Zayıf", orta: "Orta", iyi: "Biliyorum" } as const;

/** Pekiştirme önerisinde ilk bakışta görünen satır sayısı; kalanı "Tüm önerileri gör" ile açılır. */
export const REINFORCE_VISIBLE = 5;
/** Satırdaki küçük ikincil düğme (sayfanın tek baskın düğmesi yolun "Devam et"i kalır). */
export const STUDY_LABEL = "Çalış";
export const MEASURE_LABEL = "Seviyeyi ölç";
export const ANALYSIS_EMPTY_TITLE = "Net getirecek konuların burada sıralanacak";
export const ANALYSIS_EMPTY_TEXT =
  "İlk 3 soruluk seviye kontrolünü veya bir konu testini tamamla; net getirecek konuların burada otomatik sıralansın.";

export function allSuggestionsLabel(count: number): string {
  return `Tüm önerileri gör (${count})`;
}

function tone(view: MasteryView): "none" | "low" | "mid" | "high" {
  if (view.pct == null) return "none";
  if (view.pct < 40) return "low";
  if (view.pct < 75) return "mid";
  return "high";
}

export function masteryText(view: MasteryView): string {
  if (view.pct == null) return view.label;
  return `Bu konuya %${view.pct} hakimsin · ${view.label}`;
}

export function shortText(t: string, max = 120): string {
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/** Öğrenciye giden kazanım adı: müfredat kodu asla görünmez (yalnız temiz Türkçe metin). */
export function outcomeName(outcome: Pick<MapOutcome, "text">, max = 120): string {
  return shortText(withoutOutcomeCode(outcome.text.trim()), max);
}

/** Ekranda hiç yanıt yoksa analiz yerine tek yönlendirme kartı gösterilir. */
export function hasMapData(units: readonly MapUnit[]): boolean {
  return units.some((unit) => unit.n > 0);
}

export type WeakSuggestion = { unit: MapUnit; outcome: MapOutcome; mastery: number };

/** Zayıf kazanımlar öncelik sırasıyla: en düşük ustalık önce; eşitlikte ünite ve kazanım sırası. */
export function weakSuggestions(units: readonly MapUnit[]): WeakSuggestion[] {
  const list: (WeakSuggestion & { u: number; o: number })[] = [];
  units.forEach((unit, u) => {
    unit.outcomes.forEach((outcome, o) => {
      if (!unit.weakOutcomes.includes(outcome.outcomeId)) return;
      list.push({ unit, outcome, mastery: masteryValue(outcome.state), u, o });
    });
  });
  list.sort((a, b) => a.mastery - b.mastery || a.u - b.u || a.o - b.o);
  return list.map(({ unit, outcome, mastery }) => ({ unit, outcome, mastery }));
}

function useMapUnits(inputs: MapUnitInput[]): MapUnit[] {
  return useMemo(() => inputs.map(buildMapUnit), [inputs]);
}

function UnitCell({
  unit,
  open,
  onToggle,
  onNewTest,
  boxFor,
}: {
  unit: MapUnit;
  open: boolean;
  onToggle: () => void;
  onNewTest: (code: string, text: string) => void;
  /** Bu satırdan açılmış yeni pekiştirme testi: satırın hemen altında gösterilir (hangi kazanım olduğu karışmasın). */
  boxFor?: (code: string) => ReactNode;
}) {
  return (
    <li className="mm-unit" data-tone={tone(unit.view)} data-open={open || undefined} data-testid="mm-unit">
      <button type="button" className="mm-unit-btn" aria-expanded={open} onClick={onToggle}>
        <span className="mm-title">{unit.title}</span>
        {unit.view.pct != null ? (
          <span aria-hidden className="exam-mastery-value">
            <span style={{ width: `${Math.max(0, Math.min(unit.view.pct, 100))}%` }} />
          </span>
        ) : null}
        <span className="mm-pct" data-testid="mm-unit-label">{masteryText(unit.view)}</span>
        {unit.selfRating && unit.levelSource !== "self" ? <span className="mm-self">Kendi işaretin: {LEVEL_TEXT[unit.selfRating]} · plan hakimiyetine göre sıralandı</span> : null}
        {unit.levelSource === "self" && unit.level ? <span className="mm-self">Kendi işaretin: {LEVEL_TEXT[unit.level]}</span> : null}
      </button>
      {open ? (
        <ul className="mm-outcomes" data-testid="mm-outcomes">
          {unit.outcomes.map((o) => {
            const v = masteryView(o.state);
            const name = outcomeName(o);
            return (
              <li key={o.outcomeId} data-tone={tone(v)} data-code={o.code}>
                <span className="mm-outcome-text">{name}</span>
                <span className="mm-pct">{masteryText(v)}</span>
                <button
                  type="button"
                  className="mm-go"
                  data-testid="mm-new-test"
                  data-code={o.code}
                  aria-label={`${NEW_TEST_LABEL}: ${outcomeName(o, 80)}`}
                  onClick={() => onNewTest(o.code, o.text)}
                >
                  {STUDY_LABEL}
                  <ChevronRight className="mm-go-icon" aria-hidden />
                </button>
                {boxFor?.(o.code)}
              </li>
            );
          })}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * Analiz & Pekiştirme sekmesi (29 Kasım 2026; önce hazırlık sayfasının tepesinde "Hakimiyet Haritası" olarak birkaç
 * ekran yer kaplıyordu). Veri yokken tek yönlendirme kartı; veri varsa tahmini net, ünite ızgarası ve öncelikli
 * pekiştirme önerileri (ilk 5 satır, kalanı açılır). Kazanım kodu öğrenciye gösterilmez.
 */
export function MasteryAnalysis({
  prepId,
  units: inputs,
  api = httpLevelApi,
  net = null,
  unitCheck = null,
}: {
  prepId: string;
  units: MapUnitInput[];
  api?: LevelApi;
  net?: NetEstimate | null;
  /** Ünite Seviye Kontrolü önerisi (sunucu ünitede en az 3 doğrulanmış soru gördüyse). */
  unitCheck?: { unitId: string; unitTitle: string } | null;
}) {
  const router = useRouter();
  const units = useMapUnits(inputs);
  const [open, setOpen] = useState<string | null>(null);
  const [reinforce, setReinforce] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  /** Kazanım satırından açılan yeni pekiştirme testi: havuzda görülmemiş doğrulanmış soru varsa anında o, yoksa üretim. */
  const [newTest, setNewTest] = useState<{ unitId: string; code: string; text: string; from: "row" | "weak" } | null>(null);
  const suggestions = useMemo(() => weakSuggestions(units), [units]);
  // Öneri yalnız şu an gerçekten sunulabilecek ek sorusu olan ünitelerde (söz = teslim).
  const offerUnits = units.filter((u) => u.weakOutcomes.length > 0 && u.extraTotal > 0);
  const reinforceUnit = units.find((u) => u.unitId === reinforce) ?? null;
  const newTestUnit = newTest ? (units.find((u) => u.unitId === newTest.unitId) ?? null) : null;
  const openNewTest = (unitId: string, code: string, text: string, from: "row" | "weak") => {
    setReinforce(null);
    setNewTest({ unitId, code, text, from });
  };
  const newTestBox =
    newTest && newTestUnit ? (
      <ReinforceBox
        key={`${newTest.unitId}:${newTest.code}`}
        prepId={prepId}
        unitId={newTestUnit.unitId}
        unitTitle={newTestUnit.title}
        initialCode={newTest.code}
        outcomeText={newTest.text}
        api={api}
        onDone={() => {
          setNewTest(null);
          router.refresh();
        }}
      />
    ) : null;

  if (!hasMapData(units)) {
    return (
      <section {...studioScreen(43)} className="mm-panel" aria-label="Analiz ve pekiştirme" data-testid="mastery-map">
        {measuring && unitCheck ? (
          <UnitLevelCheck
            prepId={prepId}
            unitId={unitCheck.unitId}
            unitTitle={unitCheck.unitTitle}
            api={api}
            autoStart
            onClose={() => setMeasuring(false)}
          />
        ) : (
          <div className="mm-empty" data-testid="analysis-empty">
            <span className="mm-empty-icon" aria-hidden>
              <Gauge />
            </span>
            <h2 className="mm-empty-title">{ANALYSIS_EMPTY_TITLE}</h2>
            <p className="mm-empty-text">{ANALYSIS_EMPTY_TEXT}</p>
            <button
              type="button"
              className="mm-empty-go"
              data-testid="analysis-measure"
              onClick={() => (unitCheck ? setMeasuring(true) : requestPrepView("yol"))}
            >
              {MEASURE_LABEL}
            </button>
          </div>
        )}
      </section>
    );
  }

  const visible = showAll ? suggestions : suggestions.slice(0, REINFORCE_VISIBLE);
  const hidden = suggestions.length - REINFORCE_VISIBLE;

  return (
    <section {...studioScreen(43)} className="mm-panel" aria-label="Analiz ve pekiştirme" data-testid="mastery-map">
      {unitCheck ? <UnitLevelCheck prepId={prepId} unitId={unitCheck.unitId} unitTitle={unitCheck.unitTitle} api={api} /> : null}
      <div className="mm-cards">
        <div className="mm-card">
          <NetCard net={net ?? { status: "no_data", responses: 0 }} />
        </div>
        <div className="mm-card mm-weak" data-testid="mm-weak">
          <h2 className="mm-h">Pekiştirme önerisi</h2>
          {suggestions.length ? (
            <>
              <p className="mm-note">En çok zorlandığın kazanımlar önce. Her biri için kısa, yeni bir test açılır.</p>
              <ul className="mm-rows" data-testid="mm-weak-new">
                {visible.map(({ unit, outcome }) => (
                  <li key={`${unit.unitId}:${outcome.outcomeId}`} className="mm-row" data-code={outcome.code}>
                    <span className="mm-row-text">
                      <span className="mm-row-title" data-testid="mm-weak-outcome-text">
                        {outcomeName(outcome, 100)}
                      </span>
                      <span className="mm-row-meta">{unit.title}</span>
                    </span>
                    <button
                      type="button"
                      className="mm-go"
                      data-testid="mm-weak-new-test"
                      data-code={outcome.code}
                      aria-label={`${NEW_TEST_LABEL}: ${outcomeName(outcome, 80)}`}
                      onClick={() => openNewTest(unit.unitId, outcome.code, outcome.text, "weak")}
                    >
                      {STUDY_LABEL}
                      <ChevronRight className="mm-go-icon" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              {hidden > 0 ? (
                <button
                  type="button"
                  className="mm-more"
                  aria-expanded={showAll}
                  data-testid="mm-weak-more"
                  onClick={() => setShowAll((value) => !value)}
                >
                  {showAll ? "Daha az göster" : allSuggestionsLabel(suggestions.length)}
                </button>
              ) : null}
              {newTest?.from === "weak" ? newTestBox : null}
            </>
          ) : (
            <p className="mm-note" data-testid="mm-no-weak">
              {NET_NO_DATA}: zayıf kazanım görünmüyor. Deneme ve ünite kontrolü yanıtların geldikçe pekiştirme burada belirir.
            </p>
          )}
          {suggestions.length ? (
            offerUnits.length ? (
              <div className="mm-extra">
                <p className="mm-note">Hazır ek sorular</p>
                <ul className="mm-chips">
                  {offerUnits.map((u) => (
                    <li key={u.unitId}>
                      <button type="button" className="mm-chip" onClick={() => setReinforce(u.unitId)}>
                        {u.title}: {u.extraOutcomes.length} kazanım · {u.extraTotal} ek soru
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mm-note" data-testid="mm-no-extra">{NO_EXTRA_LEFT_TEXT}</p>
            )
          ) : null}
          {reinforceUnit ? (
            <ReinforceBox
              key={reinforceUnit.unitId}
              prepId={prepId}
              unitId={reinforceUnit.unitId}
              unitTitle={reinforceUnit.title}
              api={api}
              onDone={() => {
                setReinforce(null);
                router.refresh();
              }}
            />
          ) : null}
        </div>
      </div>

      <div className="mm-map">
        <h2 className="mm-h">Hakimiyet Haritası</h2>
        <p className="mm-note">Üniteye dokun, kazanımlarını gör. Renkler seviye kontrolü, konu testi ve pekiştirme yanıtlarından gelir.</p>
        <p className="mm-note" data-testid="mm-note">{UNIT_PCT_NOTE}</p>
        <ul className="mm-grid">
          {units.map((u) => (
            <UnitCell
              key={u.unitId}
              unit={u}
              open={open === u.unitId}
              onToggle={() => setOpen(open === u.unitId ? null : u.unitId)}
              onNewTest={(code, text) => openNewTest(u.unitId, code, text, "row")}
              boxFor={(code) => (newTest?.from === "row" && newTest.unitId === u.unitId && newTest.code === code ? newTestBox : null)}
            />
          ))}
        </ul>
        {newTest?.from === "row" && open !== newTest.unitId ? newTestBox : null}
      </div>
    </section>
  );
}

function levelOf(e: PlanEntry): string | null {
  if (e.unit.level === "zayif") return "Zayıf";
  if (e.unit.level === "iyi") return "Biliyorum";
  if (e.unit.level === "orta") return "Orta";
  return null;
}

function EntryRow({ e, index, later = false }: { e: PlanEntry; index: number; later?: boolean }) {
  const part = e.partial
    ? later
      ? `Kalan ${e.outcomes.length} kazanım`
      : `${e.unit.outcomes.length} kazanımdan en zayıf ${e.outcomes.length} kazanım`
    : `${e.outcomes.length} kazanım`;
  const level = levelOf(e);
  return (
    <li className="pp-row" data-level={e.unit.level ?? "unknown"}>
      <span className="pp-index" aria-hidden>
        {index + 1}
      </span>
      <span className="pp-row-text">
        <span className="pp-row-title">{e.unit.title}</span>
        <span className="pp-row-meta">{part}</span>
      </span>
      {level ? <span className="pp-level">{level}</span> : <span className="pp-level pp-level--none">Ölçülmedi</span>}
      <span className="pp-hours">{formatHours(e.minutes)}</span>
    </li>
  );
}

/**
 * Kişisel Program sekmesi: kalan gün × günlük dakika kapasitesine göre deterministik plan (Plan PR 4). Özet şeridi
 * (toplam, senin zamanın, sığmayan, ünite) ve hizalı satırlar; süre tablosunun açıklaması katlanır.
 */
export function PersonalPlanPanel({
  units: inputs,
  daysLeft,
  dailyMinutes,
}: {
  units: MapUnitInput[];
  daysLeft: number | null;
  dailyMinutes: number | null;
}) {
  const units = useMapUnits(inputs);
  const plan = useMemo(() => buildPlan(units, capacity(daysLeft, dailyMinutes)), [units, daysLeft, dailyMinutes]);
  const overflow = Math.max(0, plan.totalMinutes - plan.plannedMinutes);
  return (
    <section className="pp" aria-label="Kişisel program" data-testid="personal-plan">
      <dl className="pp-strip" data-testid="plan-strip">
        <div>
          <dt>Toplam plan</dt>
          <dd>{formatHours(plan.totalMinutes)}</dd>
        </div>
        <div>
          <dt>Senin zamanın</dt>
          <dd>{plan.capacity ? formatHours(plan.capacity.minutes) : "—"}</dd>
          {plan.capacity ? (
            <span className="pp-strip-sub">
              {plan.capacity.days} gün × {plan.capacity.dailyMinutes} dk
            </span>
          ) : (
            <span className="pp-strip-sub">Tarih ya da süre yok</span>
          )}
        </div>
        <div>
          <dt>Kalan hedef</dt>
          <dd>{plan.capacity ? (overflow ? formatHours(overflow) : "Yok") : "—"}</dd>
          <span className="pp-strip-sub">{overflow ? "zaman kalırsa" : "hepsi sığıyor"}</span>
        </div>
        <div>
          <dt>Ünite</dt>
          <dd>{units.length}</dd>
        </div>
      </dl>
      <p className="pp-sentence" data-testid="plan-totals">
        {totalsSentence(plan)}
      </p>
      <h2 className="mm-h">Sırayla çalış</h2>
      <ol className="pp-rows" data-testid="plan-list">
        {plan.planned.map((e, index) => (
          <EntryRow key={e.unit.unitId} e={e} index={index} />
        ))}
      </ol>
      {plan.ifTime.length ? (
        <>
          <h2 className="mm-h">Zaman kalırsa</h2>
          <ul className="pp-rows pp-rows--later" data-testid="plan-if-time">
            {plan.ifTime.map((e, index) => (
              <EntryRow key={e.unit.unitId} e={e} index={plan.planned.length + index} later />
            ))}
          </ul>
        </>
      ) : null}
      {plan.capacity ? (
        <details className="pp-how">
          <summary>Süreler nasıl hesaplanıyor?</summary>
          <p>
            Süreler tahminidir: kazanım başına Zayıf 40, Orta 30, Biliyorum 20 dk (5–8 soru × 3–5 dk + kısa tekrar). Sıra: önce
            zayıf, sonra kazanım sayısı çok olan; Biliyorum en sonda.
          </p>
        </details>
      ) : null}
    </section>
  );
}

/**
 * İkisi bir arada (yalnız fikstür ve eski kullanım): analiz + kişisel program. Hazırlık sayfası ikisini ayrı
 * sekmelerde gösterir (`MasteryAnalysis`, `PersonalPlanPanel`).
 */
export function MasteryMap({
  prepId,
  units,
  daysLeft,
  dailyMinutes,
  api = httpLevelApi,
  net = null,
  unitCheck = null,
}: {
  prepId: string;
  units: MapUnitInput[];
  daysLeft: number | null;
  dailyMinutes: number | null;
  api?: LevelApi;
  net?: NetEstimate | null;
  unitCheck?: { unitId: string; unitTitle: string } | null;
}) {
  return (
    <div className="mm-both">
      <MasteryAnalysis prepId={prepId} units={units} api={api} net={net} unitCheck={unitCheck} />
      <PersonalPlanPanel units={units} daysLeft={daysLeft} dailyMinutes={dailyMinutes} />
    </div>
  );
}

/** 📊 Tahmini sınav neti + en hızlı +net getirecek 3 konu (resmî yanlış kuralıyla; az veride sakin not). */
export const NET_CARD_TITLE = "📊 Tahmini Sınav Netin";
export const NET_TOP_TITLE = "+Net Getirecek Konular";

export function NetCard({ net }: { net: NetEstimate }) {
  return (
    <div className="mm-net" data-testid="net-card">
      {net.status === "ok" ? null : <h2 className="mm-h">{NET_CARD_TITLE}</h2>}
      {net.status === "no_data" ? (
        <>
          <p className="mm-note" data-testid="net-no-data">{NET_NO_DATA}. En az {NET_MIN_RESPONSES} soru yanıtlayınca tahmin burada belirir.</p>
          {net.carried ? (
            <p className="mm-note" data-testid="net-carried">
              Diğer hazırlıklarından {net.carried} yanıtın var; bu hazırlığın netine sayılmaz. Haritadaki renkler tüm hazırlıklarından gelir.
            </p>
          ) : null}
          <h3 className="mm-h3">{NET_TOP_TITLE}</h3>
          <p className="mm-note" data-testid="net-top-no-data">{NET_NO_DATA}.</p>
        </>
      ) : net.status === "no_count" ? (
        <>
          <p className="mm-note" data-testid="net-no-count">
            Bu sınav için resmî ders soru sayısı yayımlanmadığından net sayısı hesaplanmıyor. Aşağıdaki 3 konu, bu hazırlıktaki {net.responses} yanıtına göre en çok gelişme payın olan konular: şu anki hakimiyetin ve %85 hedefe çıkınca tahmini doğru oranı artışı.{net.carried ? ` Haritadaki yanıt sayıları diğer hazırlıklarındaki ${net.carried} yanıtı da içerir; bu tahmin yalnız bu hazırlıktaki ${net.responses} yanıta dayanır.` : ""}
          </p>
          <h3 className="mm-h3">{NET_TOP_TITLE}</h3>
          {net.top.length ? (
            <ol className="mm-list" data-testid="net-top">
              {net.top.map((t) => (
                <li key={t.unitId}>{t.title}: şu an %{t.currentPct} hakimsin · doğru oranında +%{t.gainPct} gelişme payı</li>
              ))}
            </ol>
          ) : (
            <p className="mm-note" data-testid="net-top-none">Tüm ünitelerin hedef ustalıkta.</p>
          )}
        </>
      ) : (
        <>
          <p className="mm-net-value" data-testid="net-value">
            {NET_CARD_TITLE}: {fmt1(net.net)} / {net.maxNet}{" "}
            <span className="mm-note">(≈ {fmt(net.net)} net; {fmt(net.low)}–{fmt(net.high)} aralığı, {net.maxNet} soru üzerinden)</span>
          </p>
          <p className="mm-note">
            Bu tahmin bu hazırlıktaki {net.responses} yanıta dayanır.
            {net.wrongRule === 0 ? " Yanlış yanıtlar doğru sayısını azaltmaz." : null}
            {net.wrongRule === 3 || net.wrongRule === 4 ? ` Her ${net.wrongRule} yanlış 1 doğruyu götürür.` : null}
            {net.carried ? ` Haritadaki yanıt sayıları diğer hazırlıklarındaki ${net.carried} yanıtı da içerir; bu tahmin yalnız bu hazırlıktaki ${net.responses} yanıta dayanır.` : ""}
            {net.estimated ? " Ders soru sayıları tahminidir: ÖSYM yalnız Genel Yetenek 60 + Genel Kültür 60 yayımlar." : ""}
          </p>
          <h3 className="mm-h3">{NET_TOP_TITLE}</h3>
          {net.top.length ? (
            <ol className="mm-list" data-testid="net-top">
              {net.top.map((t) => (
                <li key={t.unitId}>{t.title}: +{fmt(t.gain)} net</li>
              ))}
            </ol>
          ) : (
            <p className="mm-note" data-testid="net-top-none">Tüm ünitelerin hedef ustalıkta.</p>
          )}
        </>
      )}
    </div>
  );
}

function fmt1(x: number): string {
  return x.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function fmt(x: number): string {
  return x.toLocaleString("tr-TR", { maximumFractionDigits: 1 });
}
