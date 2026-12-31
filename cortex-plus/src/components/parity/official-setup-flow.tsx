"use client";

import { LessonDictation } from "./lesson-dictation";
import { studioScreen } from "@/lib/studio-screen";
import { OWN_DOCUMENT_NOTE } from "@/lib/billing/own-document-copy";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { StudyAvailabilityFields } from "./study-availability-fields";
import { studyAvailabilitySchema, type StudyAvailability } from "@/lib/learning/study-availability";
import { examGoalValue, EXAM_GOALS, YKS_PROGRAMS } from "@/lib/learning/target-plan";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ChevronLeft, Landmark } from "lucide-react";
import { upcomingOfficialExams } from "@/lib/curriculum/calendar";
import {
  outcomeKey,
  plannedTopics,
  selectionCounts,
  selectionForTopic,
  subjectTotals,
  toggleOutcome,
  toggleUnit,
  type SetupSelection,
  type SetupTree,
  type UnitRating,
} from "@/lib/curriculum/official-setup-select";
import {
  OSYM_YKS_GUIDE_URL,
  SETUP_EXAMS,
  subjectKeysForAlan,
  YKS_ALANLAR,
  type SetupExam,
  type YksAlan,
} from "@/lib/curriculum/yks-alan";
import { setFocusPrepCookieClient } from "@/lib/learning/focus-prep";
import { OfficialLinks } from "@/components/curriculum/official-links";
import { isTreeExam, TREE_EXAMS, type TreeExam, type TreeGroup } from "@/lib/curriculum/exam-trees";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import "@/styles/official-setup.css";

export type OfficialSetupBody = {
  title: string;
  examType: string;
  topics: string[];
  examDate: string;
  dailyMinutes: number;
  studyDays?: number[];
  availability?: StudyAvailability;
  hardTopics: string[];
  topicOrderManual: boolean;
  learningPreferences: Record<string, unknown>;
};

/** Ağaç biçimi değişince artar; tarayıcıdaki eski (numaralı başlıklı) yanıt kullanılmaz. */
const SETUP_TREE_VERSION = 2;

type Step = "exam" | "subjects" | "topics" | "date";
const STEPS: Step[] = ["exam", "subjects", "topics", "date"];

const MINUTES = [30, 45, 60, 90, 120];
const RATING_LABEL: Record<UnitRating, string> = { iyi: "Biliyorum", orta: "Orta", zayif: "Zayıf" };
const EXAM_LABEL: Record<SetupExam, string> = {
  yks: "YKS",
  lgs: "LGS",
  kpss: "KPSS",
  ales: "ALES",
  dgs: "DGS",
  yds: "YDS",
  tus: "TUS",
  dus: "DUS",
};
const EXAM_CARD: Record<SetupExam, [string, string]> = {
  yks: ["YKS (TYT · AYT)", "ÖSYM Yükseköğretim Kurumları Sınavı"],
  lgs: ["LGS", "Liselere Geçiş Sistemi merkezî sınavı"],
  kpss: ["KPSS", TREE_EXAMS.kpss.card],
  ales: ["ALES", TREE_EXAMS.ales.card],
  dgs: ["DGS", TREE_EXAMS.dgs.card],
  yds: ["YDS", TREE_EXAMS.yds.card],
  tus: ["TUS", TREE_EXAMS.tus.card],
  dus: ["DUS", TREE_EXAMS.dus.card],
};
const EXAM_TRACK: Record<TreeExam, TreeExam> = {
  kpss: "kpss", ales: "ales", dgs: "dgs", yds: "yds", tus: "tus", dus: "dus",
};
const ALAN_TITLE: Record<YksAlan, string> = { tyt: "TYT", say: "Sayısal", ea: "Eşit Ağırlık", soz: "Sözel", dil: "Dil" };

// Klavye ve cihazdaki dikte aynı yerel dizini kullanır. Harf harf söylenen
// "L G S" ile "LGS" aynı kayda gider. Resmî listeyi hiçbir zaman değiştirme.
function searchKey(value: string) {
  return value.toLocaleLowerCase("tr").normalize("NFD").replace(/ı/g, "i").replace(/[^a-z0-9]/g, "");
}

function matchingExams(query: string, gradeLevel?: string | null) {
  const grade = Number.parseInt(gradeLevel ?? "", 10);
  const middle = (grade >= 5 && grade <= 8) || searchKey(gradeLevel ?? "") === "ortaokul";
  const needle = searchKey(query);
  const matches = SETUP_EXAMS.filter(id => !query.trim() || Boolean(needle && EXAM_CARD[id].some(text => searchKey(text).includes(needle))));
  // Mevcut dizinin ilk sırası YKS. Ortaokulda LGS önde, diğer sınavlara erişim aynı.
  return middle ? matches.sort((a, b) => Number(b === "lgs") - Number(a === "lgs")) : matches;
}

function istanbulToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
}

function trDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", weekday: "long" });
}

async function defaultSubmit(body: OfficialSetupBody): Promise<{ prepId?: string; error?: string }> {
  const res = await fetch("/api/learning/exam-prep/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await res.json().catch(() => ({}))) as { prepId?: string; error?: string };
  if (!res.ok) return { error: payload.error ?? "Plan kurulamadı." };
  return payload;
}

/**
 * Resmî sınav kurulumu (1 Kasım 2026): sınav → ders (alan çipleri) → ünite / kazanım ağacı → tarih ve süre → hazırlık.
 * Kurulumda model çağrısı ve belge sorusu yok; ağaç `/api/curriculum/setup` (kayıt defteri) ile gelir.
 */
export function OfficialSetupFlow({
  initialExam,
  initialAlan,
  initialTopic = null,
  gradeLevel,
  submit = defaultSubmit,
  onCreated,
}: {
  initialExam: SetupExam | null;
  initialAlan?: YksAlan | null;
  /**
   * Kurulumu bir konu seçili açar (C3, 13 Kasım 2026: turdan kayda süreklilik, `?konu=`). Ağaç gelince yalnız eşleşen
   * üniteler seçili, adım "Konular"; eşleşme yoksa yok sayılır ve kurulum bugünkü hâliyle sürer.
   */
  initialTopic?: string | null;
  gradeLevel?: string | null;
  submit?: (body: OfficialSetupBody) => Promise<{ prepId?: string; error?: string }>;
  onCreated?: (prepId: string) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const matching = matchingExams(query, gradeLevel);
  const [exam, setExam] = useState<SetupExam | null>(initialExam);
  const [step, setStep] = useState<Step>(initialExam ? "subjects" : "exam");
  const [tree, setTree] = useState<SetupTree | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [alan, setAlan] = useState<YksAlan | null>(initialAlan ?? null);
  const [group, setGroup] = useState<string | null>(null);
  const [single, setSingle] = useState(false);
  const [programGoal, setProgramGoal] = useState<{ id: string; rank: string } | null>(null);
  const [programSearch, setProgramSearch] = useState("");
  const [programLimit, setProgramLimit] = useState(5);
  const [examTarget, setExamTarget] = useState("");
  const showGoal = process.env.NEXT_PUBLIC_YKS_PROGRAM_GOAL === "1" && !single;
  const showProgramGoal = showGoal && exam === "yks";
  const examSpec = showGoal && exam && exam !== "yks" ? EXAM_GOALS[exam] : null;
  const target = examSpec ? examGoalValue(examSpec, examTarget) : null;
  const invalidTarget = Boolean(examSpec && examTarget && target === null);
  const programs = showProgramGoal && alan ? YKS_PROGRAMS.filter((program) => program.area === alan) : [];
  const selectedProgram = programs.find((program) => program.id === programGoal?.id);
  const terms = programSearch.trim().split(/\s+/u).map(searchKey);
  const matches = programs.filter(program => terms.every(term => searchKey(program.label).includes(term)));
  const visiblePrograms = matches.slice(0, programLimit);
  if (selectedProgram && !visiblePrograms.includes(selectedProgram)) visiblePrograms.unshift(selectedProgram);
  const rank = programGoal?.rank ?? "";
  const invalidRank = Boolean(selectedProgram && !/^[1-9]\d{0,6}$/u.test(rank));
  const [selection, setSelection] = useState<SetupSelection>({ subjectKeys: [], removedOutcomes: [], removedUnits: [] });
  const [ratings, setRatings] = useState<Record<string, UnitRating>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [examDate, setExamDate] = useState("");
  const [datePick, setDatePick] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(60);
  const [availability, setAvailability] = useState<StudyAvailability | null>(null);
  const [studyDays, setStudyDays] = useState([1, 2, 3, 4, 5, 6, 7]);
  const invalidHours = availability && !studyAvailabilitySchema.safeParse(availability).success;
  const [busy, setBusy] = useState(false);
  const [withDocument, setWithDocument] = useState(false);
  const today = useMemo(istanbulToday, []);
  /** `initialTopic` yalnız ilk ağaçta uygulanır; öğrenci sınavı değiştirirse bugünkü akış. */
  const topicPending = useRef(Boolean(initialTopic && initialExam));
  /** Konu seçili açıldıysa seçili dersin grubu da açık gelir (öğrenci seçili üniteyi hemen görsün). */
  const [topicFocus, setTopicFocus] = useState(false);

  useEffect(() => {
    if (!exam) return;
    let live = true;
    setTree(null);
    setLoadError(false);
    fetch(`/api/curriculum/setup?sinav=${exam}&v=${SETUP_TREE_VERSION}`)
      .then((r) => (r.ok ? (r.json() as Promise<SetupTree>) : Promise.reject(new Error(String(r.status)))))
      .then((t) => {
        if (!live) return;
        setTree(t);
        const focus = topicPending.current && initialTopic && exam === initialExam ? selectionForTopic(t, initialTopic) : null;
        topicPending.current = false;
        if (focus) {
          // Elle daraltmayla aynı sonuç: alan ve test grubu çipleri bırakılır, tek ders ise tek ders modu.
          setAlan(null);
          setGroup(null);
          setSingle(focus.selection.subjectKeys.length === 1);
          setSelection(focus.selection);
          setOpen(Object.fromEntries(focus.unitIds.map((id) => [id, true])));
          setTopicFocus(true);
          setStep("topics");
          return;
        }
        const keys = exam !== "yks" ? t.subjects.map((s) => s.key) : alan ? subjectKeysForAlan(alan) : [];
        setGroup(null);
        setSelection({ subjectKeys: keys, removedOutcomes: [], removedUnits: [] });
      })
      .catch(() => live && setLoadError(true));
    return () => {
      live = false;
    };
    // Alan değişimi ağacı yeniden yüklemez; yalnız sınav değişimi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam]);

  const topics = useMemo(() => (tree ? plannedTopics(tree, selection) : []), [tree, selection]);
  const counts = selectionCounts(topics);
  const weakCount = topics.filter((t) => ratings[t.unitId] === "zayif").length;
  const knownCount = topics.filter((t) => ratings[t.unitId] === "iyi").length;
  const treeDef = isTreeExam(exam) ? TREE_EXAMS[exam] : null;

  const examDates = useMemo(() => {
    const wanted = exam === "lgs" ? ["LGS"] : isTreeExam(exam) ? [TREE_EXAMS[exam].structureExam] : ["TYT", "AYT"];
    return upcomingOfficialExams(today, 40).filter((e) => wanted.includes(e.exam));
  }, [exam, today]);

  function resetGoals() {
    setProgramGoal(null);
    setProgramSearch("");
    setProgramLimit(5);
    setExamTarget("");
  }

  function pickAlan(next: YksAlan) {
    if (next !== alan) resetGoals();
    setAlan(next);
    setSingle(false);
    setSelection({ subjectKeys: subjectKeysForAlan(next), removedOutcomes: [], removedUnits: [] });
  }

  function pickGroup(next: TreeGroup) {
    if (next.id !== group) resetGoals();
    setGroup(next.id);
    setSingle(false);
    setSelection({ subjectKeys: [...next.keys], removedOutcomes: [], removedUnits: [] });
  }

  function toggleSubject(key: string) {
    resetGoals();
    setAlan(null);
    setGroup(null);
    setSelection((s) =>
      single
        ? { ...s, subjectKeys: [key] }
        : { ...s, subjectKeys: s.subjectKeys.includes(key) ? s.subjectKeys.filter((k) => k !== key) : [...s.subjectKeys, key] },
    );
  }

  function goDate() {
    if (!examDate) {
      const usesAyt = topics.some((t) => t.part === "AYT");
      const want = exam === "lgs" ? "LGS" : treeDef ? treeDef.structureExam : usesAyt ? "AYT" : "TYT";
      const hit = examDates.find((e) => e.exam === want) ?? examDates[0];
      if (hit) {
        setExamDate(hit.date);
        setDatePick(hit.id);
      }
    }
    setStep("date");
  }

  async function create() {
    if (!exam || !topics.length || !examDate || examDate <= today || invalidRank || invalidTarget) return;
    setBusy(true);
    const onlySubject = counts.subjects === 1 ? tree?.subjects.find((s) => s.key === topics[0]!.subjectKey)?.label : null;
    const title = treeDef
      ? onlySubject && single
        ? `${treeDef.name} ${onlySubject} Hazırlığı`
        : `${treeDef.name} Hazırlığı`
      : exam === "lgs"
        ? onlySubject && single
          ? `LGS ${onlySubject} Hazırlığı`
          : "LGS Hazırlığı"
        : alan
          ? `YKS ${ALAN_TITLE[alan]} Hazırlığı`
          : onlySubject
            ? `${onlySubject} Hazırlığı`
            : "YKS Hazırlığı";
    const body: OfficialSetupBody = {
      title,
      examType: EXAM_LABEL[exam],
      topics: topics.map((t) => t.topic),
      examDate,
      dailyMinutes: minutes,
      ...(availability ? { availability, studyDays } : {}),
      hardTopics: topics.filter((t) => ratings[t.unitId] === "zayif").map((t) => t.topic),
      // Bu ekranda ünite seçilir, sırası elle değiştirilmez.
      topicOrderManual: false,
      learningPreferences: {
        ...(target !== null ? { examGoal: { exam, value: target } } : {}),
        ...(selectedProgram ? { programGoal: { programId: selectedProgram.id, targetRank: Number(rank) } } : {}),
        examTrack: treeDef ? EXAM_TRACK[treeDef.id] : exam === "lgs" ? "lgs" : alan === "tyt" ? "tyt" : "yks",
        studyBand: exam === "lgs" ? "ortaokul" : exam === "tus" || exam === "dus" || exam === "ales" ? "universite" : "sinav",
        officialPlan: {
          exam,
          alan: exam === "yks" ? alan : null,
          singleSubject: single,
          units: topics.map((t) => ({
            topic: t.topic,
            programId: t.programId,
            part: t.part,
            unitId: t.unitId,
            codes: t.codes,
            rating: ratings[t.unitId] ?? null,
            ratingSource: ratings[t.unitId] ? "self" : null,
          })),
        },
      },
    };
    try {
      const result = await submit(body);
      if (!result.prepId) {
        toast.error(result.error ?? "Plan kurulamadı.");
        return;
      }
      if (onCreated) {
        onCreated(result.prepId);
        return;
      }
      setFocusPrepCookieClient(result.prepId);
      router.push(`/deneme-sinavlari/${result.prepId}${withDocument ? "?kaynak=ekle" : ""}`);
      router.refresh();
    } catch {
      toast.error("Bağlantı hatası.");
    } finally {
      setBusy(false);
    }
  }

  const stepIndex = STEPS.indexOf(step);
  const summary = (
    <p className="osf-summary" data-testid="setup-summary">
      {counts.subjects} ders · {counts.units} ünite · {counts.outcomes} kazanım
    </p>
  );

  return (
    <section {...studioScreen(step === "exam" ? 26 : 27)} className="osf" aria-label="Resmî sınav kurulumu">
      <div className="osf-progress" aria-hidden>
        <div className="osf-progress-fill" style={{ width: `${((stepIndex + 1) / STEPS.length) * 100}%` }} />
      </div>
      {stepIndex > 0 && !(step === "subjects" && initialExam) ? (
        <button type="button" className="osf-back" onClick={() => setStep(STEPS[stepIndex - 1]!)}>
          <ChevronLeft className="h-4 w-4" aria-hidden /> Geri
        </button>
      ) : null}

      {step === "exam" ? (
        <div className="osf-step">
          <p className="osf-kicker">1 / 4 · Sınav</p>
          <h1 className="osf-title">Hangi sınava hazırlanıyorsun?</h1>
          <span aria-hidden="true" className="v2-gem v2-gem-2 exam-orbit" />
          <div className="osf-field osf-search">
            <input type="search" aria-label="Sınav ara" placeholder="Sınav adı veya kısaltması" value={query}
              maxLength={80} onChange={event => setQuery(event.target.value)} />
            <LessonDictation draft={query} edit={value => setQuery(value.slice(0, 80))} search />
          </div>
          {!matching.length && (
            <div className="osf-note">
              <p role="status">Bu sınavı listede bulamadım.</p>
              <Link href="/deneme-sinavlari/olustur?mod=sinav" className="inline-flex min-h-11 items-center underline">
                Kendi dersimle başla
              </Link>
            </div>
          )}
          <div className="osf-cards">
            {matching.map((id) => (
              <button
                key={id}
                type="button"
                className="osf-card"
                onClick={() => {
                  if (id !== exam) {
                    resetGoals();
                    setSingle(false);
                    setAlan(null);
                    setExamDate("");
                    setDatePick(null);
                  }
                  setExam(id);
                  setStep("subjects");
                }}
              >
                <Landmark className="h-5 w-5" aria-hidden />
                <strong>{EXAM_CARD[id][0]}</strong>
                <span>{EXAM_CARD[id][1]}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {exam && step !== "exam" && !tree ? (
        <p className="osf-lead" role="status">
          {loadError ? "Resmî konu listesi yüklenemedi. Sayfayı yenile." : "Resmî konu listesi hazırlanıyor…"}
        </p>
      ) : null}

      {tree && step === "subjects" ? (
        <div className="osf-step">
          <p className="osf-kicker">2 / 4 · Dersler</p>
          <h1 className="osf-title">
            {exam === "lgs" ? "LGS dersleri hazır" : treeDef ? `${treeDef.name} dersleri hazır` : "Alanını seç, derslerin gelsin"}
          </h1>
          {treeDef ? (
            <p className="osf-note" data-testid="tree-label">
              {treeDef.label}
            </p>
          ) : null}
          <p className="osf-lead">
            {treeDef
              ? single
                ? "Tek ders modu açık: çalışacağın dersi seç, yolun yalnız o dersle kurulur."
                : `${treeDef.name}'nin ${tree.subjects.length} dersi seçili geldi. Test çipleriyle daraltabilir, istediğin dersi kapatabilirsin.`
              : exam === "lgs"
              ? single
                ? "Tek ders modu açık: çalışacağın dersi seç, yolun yalnız o dersle kurulur."
                : `LGS'nin ${tree.subjects.length} dersi seçili geldi. Çalışmayacağın dersi kapatabilirsin.`
              : single
                ? "Tek ders modu açık: çalışacağın dersi seç, yolun yalnız o dersle kurulur."
                : "Alan çipleri dersleri ÖSYM'nin puan türü tablosuna göre seçer; istediğin dersi ekleyip çıkarabilirsin."}
          </p>
          {exam === "yks" ? (
            <div className="osf-chips" role="radiogroup" aria-label="Alan">
              {YKS_ALANLAR.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={alan === a.id}
                  className="osf-chip"
                  data-on={alan === a.id || undefined}
                  onClick={() => pickAlan(a.id)}
                >
                  {a.chip}
                </button>
              ))}
            </div>
          ) : null}
          {showProgramGoal ? (
            <details className="osf-group">
              <summary>
                <strong>Bölüm ve sıralama hedefi</strong>
                <span>{invalidRank ? "Sıralamanı kontrol et" : selectedProgram?.label ?? "İsteğe bağlı"}</span>
                <ChevronDown className="h-4 w-4 osf-caret" aria-hidden />
              </summary>
              <div className="osf-units">
                {!alan ? (
                  <p className="osf-lead">Örnek programları görmek için yukarıdan alanını seç.</p>
                ) : !programs.length ? (
                  <p className="osf-lead">Bu alan için örnek program yok. Hedef seçmeden devam edebilirsin.</p>
                ) : (
                  <>
                    <p className="osf-group-label">{ALAN_TITLE[alan]} alanından örnek programlar</p>
                    <label className="osf-field">
                      <span>Üniversite veya bölüm ara</span>
                      <input type="search" value={programSearch} maxLength={100}
                        onChange={(event) => {
                          setProgramSearch(event.target.value);
                          setProgramLimit(5);
                        }} />
                    </label>
                    {!matches.length && <p className="osf-lead" role="status">Bu seçkide eşleşme yok. Başka bir ad deneyebilirsin.</p>}
                    <div className="osf-chips osf-source" role="radiogroup" aria-label="Örnek programlar">
                      <button type="button" role="radio" className="osf-chip" aria-checked={!selectedProgram}
                        data-on={!selectedProgram || undefined} onClick={() => setProgramGoal(null)}>
                        Kararsızım
                      </button>
                      {visiblePrograms.map((program) => (
                        <button key={program.id} type="button" role="radio" className="osf-chip"
                          aria-checked={program === selectedProgram} data-on={program === selectedProgram || undefined}
                          onClick={() => {
                            if (program !== selectedProgram) setProgramGoal({ id: program.id, rank: String(program.rank) });
                          }}>
                          {program.label}
                        </button>
                      ))}
                    </div>
                    {matches.length > programLimit && (
                      <button type="button" className="osf-chip" onClick={() => setProgramLimit(limit => limit + 5)}>
                        Daha fazla bölüm göster ({matches.length - programLimit})
                      </button>
                    )}
                    {selectedProgram ? (
                      <>
                        <p className="osf-source">
                          {selectedProgram.year} taban sıralaması {selectedProgram.rank.toLocaleString("tr-TR")}.
                          {" "}Geçmiş sıralama yerleşme garantisi vermez.{" "}
                          <ExternalAnchor href={selectedProgram.url}>Resmî kaynağı aç</ExternalAnchor>
                        </p>
                        <label className="osf-field">
                          <span>Hedef sıralaman</span>
                          <input inputMode="numeric" value={rank} aria-invalid={invalidRank}
                            aria-describedby={invalidRank ? "osf-rank-error" : undefined}
                            onChange={(event) => setProgramGoal({ id: selectedProgram.id, rank: event.target.value })} />
                        </label>
                        {invalidRank ? (
                          <p className="osf-note" id="osf-rank-error" role="alert">
                            1 ile 9.999.999 arasında bir tam sayı yaz veya “Kararsızım”ı seç.
                          </p>
                        ) : null}
                        <p className="osf-lead">Alanı veya ders seçimini değiştirirsen bölüm hedefin kaldırılır.</p>
                      </>
                    ) : null}
                  </>
                )}
              </div>
            </details>
          ) : null}
          {exam && examSpec ? (
            <details className="osf-group">
              <summary>
                <strong>{EXAM_LABEL[exam]} {examSpec.kind} hedefi</strong>
                <span>{invalidTarget ? "Hedefini kontrol et" : target?.toLocaleString("tr-TR") ?? "İsteğe bağlı"}</span>
                <ChevronDown className="h-4 w-4 osf-caret" aria-hidden />
              </summary>
              <div className="osf-units">
                <label className="osf-field">
                  <span>{examSpec.kind === "puan" ? "Hedef puanın" : "Hedef sıralaman"}</span>
                  <input inputMode={examSpec.kind === "puan" ? "decimal" : "numeric"} value={examTarget}
                    aria-invalid={invalidTarget} aria-describedby={invalidTarget ? "osf-goal-error" : "osf-goal-note"}
                    onChange={(event) => setExamTarget(event.target.value)} />
                </label>
                {invalidTarget && (
                  <p className="osf-note" id="osf-goal-error" role="alert">
                    {examSpec.min} ile {examSpec.max.toLocaleString("tr-TR")} arasında{" "}
                    {examSpec.kind === "puan" ? "en fazla iki ondalık basamakla puan" : "bir tam sayı"} yaz veya boş bırak.
                  </p>
                )}
                <p className="osf-lead" id="osf-goal-note">
                  Kararsızsan boş bırakabilirsin. Bu hedefi planında görürsün. Ders seçimini değiştirirsen hedef kaldırılır.
                </p>
              </div>
            </details>
          ) : null}
          {treeDef && treeDef.groups.length ? (
            <div className="osf-chips" role="radiogroup" aria-label="Test">
              {treeDef.groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  role="radio"
                  aria-checked={group === g.id}
                  className="osf-chip"
                  data-on={group === g.id || undefined}
                  onClick={() => pickGroup(g)}
                >
                  {g.chip}
                </button>
              ))}
            </div>
          ) : null}
          <label className="osf-switch">
            <input
              type="checkbox"
              role="switch"
              checked={single}
              onChange={(e) => {
                resetGoals();
                setSingle(e.target.checked);
                setAlan(null);
                setGroup(null);
                setSelection((s) => ({ ...s, subjectKeys: e.target.checked ? s.subjectKeys.slice(0, 1) : s.subjectKeys }));
              }}
            />
            <span>Yalnızca Tek Ders Seç</span>
          </label>
          <ul className="osf-subjects">
            {tree.subjects.map((s) => {
              const on = selection.subjectKeys.includes(s.key);
              const totals = subjectTotals(s);
              return (
                <li key={s.key}>
                  <button
                    type="button"
                    role={single ? "radio" : "checkbox"}
                    aria-checked={on}
                    className="osf-subject"
                    data-on={on || undefined}
                    onClick={() => toggleSubject(s.key)}
                  >
                    <strong>{s.label}</strong>
                    <span>
                      {totals.units} ünite · {totals.outcomes} kazanım
                      {treeDef ? ` · ${s.test}` : ""}
                      {s.questionCount ? ` · sınavda ${s.questionCount} soru` : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {exam === "yks" ? (
            <p className="osf-source">
              Alan eşlemesi:{" "}
              <ExternalAnchor href={OSYM_YKS_GUIDE_URL}>
                ÖSYM 2026-YKS Kılavuzu, Tablo 1B ve 1E
              </ExternalAnchor>
              . Konular: MEB 2026 YKS&apos;ye esas kazanımlar.
            </p>
          ) : treeDef ? (
            <p className="osf-source">{treeDef.sourceNote}</p>
          ) : (
            <p className="osf-source">Konular: MEB LGS 2027 kapsamındaki 8. sınıf kazanımları.</p>
          )}
          {exam ? <OfficialLinks exam={exam} /> : null}
          <div className="osf-bar">
            {summary}
            <button type="button" className="osf-cta" disabled={!counts.units || invalidRank || invalidTarget} onClick={() => setStep("topics")}>
              Konuları gör
            </button>
          </div>
        </div>
      ) : null}

      {tree && step === "topics" ? (
        <div className="osf-step">
          <p className="osf-kicker">3 / 4 · Konular</p>
          <h1 className="osf-title">Ünite ünite resmî konuların</h1>
          <p className="osf-lead">
            Her ünite yolunda bir konu olur. Çalışmayacağın üniteyi ya da kazanımı kaldır; her ünite için kendini bir dokunuşla değerlendir.
          </p>
          {tree.subjects
            .filter((s) => selection.subjectKeys.includes(s.key))
            .map((s) => {
              const subjectTopics = topics.filter((t) => t.subjectKey === s.key);
              return (
                <details key={s.key} className="osf-group" open={tree.subjects.length <= 1 || topicFocus || undefined}>
                  <summary>
                    <strong>{s.label}</strong>
                    <span>
                      {subjectTopics.length} ünite · {subjectTopics.reduce((n, t) => n + t.codes.length, 0)} kazanım
                    </span>
                    <ChevronDown className="h-4 w-4 osf-caret" aria-hidden />
                  </summary>
                  {(() => {
                    const liveIds = s.units
                      .filter(
                        (u) =>
                          !selection.removedUnits.includes(u.id) &&
                          u.outcomes.some((o) => !selection.removedOutcomes.includes(outcomeKey(u.id, o.code))),
                      )
                      .map((u) => u.id);
                    if (liveIds.length < 2) return null;
                    const rated = liveIds.filter((id) => ratings[id]).length;
                    return (
                      <div className="osf-bulk" data-testid="setup-bulk">
                        <span className="osf-bulk-label">
                          Tüm dersi işaretle <small>({rated}/{liveIds.length} ünite işaretli)</small>
                        </span>
                        <div className="osf-rate" role="group" aria-label={`${s.label} tüm üniteler`}>
                          {(Object.keys(RATING_LABEL) as UnitRating[]).map((r) => (
                            <button
                              key={r}
                              type="button"
                              data-tone={r}
                              data-on={liveIds.every((id) => ratings[id] === r) || undefined}
                              onClick={() =>
                                setRatings((x) => {
                                  const next = { ...x };
                                  for (const id of liveIds) next[id] = r;
                                  return next;
                                })
                              }
                            >
                              {RATING_LABEL[r]}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                  <ul className="osf-units">
                    {s.units.map((u) => {
                      const unitOn = !selection.removedUnits.includes(u.id);
                      const kept = u.outcomes.filter((o) => !selection.removedOutcomes.includes(outcomeKey(u.id, o.code))).length;
                      const live = unitOn && kept > 0;
                      return (
                        <li key={u.id} className="osf-unit" data-off={!live || undefined} data-testid="setup-unit">
                          <div className="osf-unit-row">
                            <label className="osf-check">
                              <input type="checkbox" checked={live} onChange={() => setSelection((sel) => toggleUnit(sel, u.id))} />
                              <span className="osf-unit-title">{u.title}</span>
                            </label>
                            <button
                              type="button"
                              className="osf-expand"
                              aria-expanded={Boolean(open[u.id])}
                              onClick={() => setOpen((o) => ({ ...o, [u.id]: !o[u.id] }))}
                            >
                              {kept}/{u.outcomes.length} kazanım
                            </button>
                          </div>
                          {live ? (
                            <div className="osf-rate" role="radiogroup" aria-label={`${u.title} öz değerlendirme`}>
                              {(Object.keys(RATING_LABEL) as UnitRating[]).map((r) => (
                                <button
                                  key={r}
                                  type="button"
                                  role="radio"
                                  aria-checked={ratings[u.id] === r}
                                  data-on={ratings[u.id] === r || undefined}
                                  data-tone={r}
                                  onClick={() => setRatings((x) => ({ ...x, [u.id]: r }))}
                                >
                                  {RATING_LABEL[r]}
                                </button>
                              ))}
                            </div>
                          ) : null}
                          {open[u.id] ? (
                            <ul className="osf-outcomes">
                              {u.outcomes.map((o) => (
                                <li key={o.code}>
                                  <label className="osf-check">
                                    <input
                                      type="checkbox"
                                      checked={unitOn && !selection.removedOutcomes.includes(outcomeKey(u.id, o.code))}
                                      onChange={() => setSelection((sel) => toggleOutcome(sel, u.id, o.code))}
                                    />
                                    <span>
                                      <b>{o.code}</b> {o.text}
                                    </span>
                                  </label>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </details>
              );
            })}
          <div className="osf-bar">
            {summary}
            <button
              type="button"
              className="osf-cta"
              disabled={!counts.units}
              onClick={goDate}
            >
              Bu konularla devam et
            </button>
          </div>
        </div>
      ) : null}

      {tree && step === "date" ? (
        <div className="osf-step">
          <p className="osf-kicker">4 / 4 · Tarih ve süre</p>
          <h1 className="osf-title">Sınav günün ve günlük süren</h1>
          <div className="osf-chips" role="radiogroup" aria-label="Resmî sınav tarihi">
            {examDates.map((e) => (
              <button
                key={e.id}
                type="button"
                role="radio"
                aria-checked={datePick === e.id}
                className="osf-chip"
                data-on={datePick === e.id || undefined}
                onClick={() => {
                  setExamDate(e.date);
                  setDatePick(e.id);
                }}
              >
                {e.label} · {trDate(e.date)}
              </button>
            ))}
          </div>
          <label className="osf-field">
            <span>Başka bir tarih</span>
            <input type="date" min={today} value={examDate} onChange={(e) => {
                setExamDate(e.target.value);
                setDatePick(null);
              }} />
          </label>
          <p className="osf-group-label">Günde ne kadar çalışabilirsin?</p>
          <div className="osf-chips" role="radiogroup" aria-label="Günlük süre">
            {MINUTES.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={minutes === m}
                className="osf-chip"
                data-on={minutes === m || undefined}
                onClick={() => setMinutes(m)}
              >
                {m < 60 ? `${m} dk` : m % 60 ? `${Math.floor(m / 60)} sa ${m % 60} dk` : `${m / 60} saat`}
              </button>
            ))}
          </div>
          <StudyAvailabilityFields dailyMinutes={minutes} value={availability}
            onChange={setAvailability} studyDays={studyDays} onStudyDays={setStudyDays} />
          <p className="osf-group-label">Nasıl çalışmak istersin?</p>
          <div className="osf-chips osf-source" role="radiogroup" aria-label="İçerik kaynağı" data-testid="setup-source">
            <button type="button" role="radio" aria-checked={!withDocument} className="osf-chip" data-on={!withDocument || undefined} onClick={() => setWithDocument(false)}>
              <strong>Hazır içerikle çalış — ücretsiz</strong>
              <small>Hazır içerik hakkından düşmez. Ücretsiz hesapta ilk konu açık, tüm konular Plus ile.</small>
            </button>
            <button type="button" role="radio" aria-checked={withDocument} className="osf-chip" data-on={withDocument || undefined} onClick={() => setWithDocument(true)}>
              <strong>Kendi belgeni de ekle</strong>
              {/* Öğrenci kredi sayısı görmez (6 Kasım 2026, Paket 4): hak somut sayfa sayısıyla anlatılır. */}
              <small>{OWN_DOCUMENT_NOTE}</small>
            </button>
          </div>
          <p className="osf-promise" data-testid="setup-promise">
            Yolun {counts.units} üniteyle kurulacak ({counts.outcomes} resmî kazanım).
            {weakCount
              ? ` “Zayıf” dediğin ${weakCount} ünite, aynı dersteki önceki ünitelerle birlikte yolun başına alınır.`
              : " Ünite sırası resmî programdaki gibidir."}
            {knownCount ? ` “Biliyorum” dediğin ${knownCount} ünite yolun sonuna alınır ve daha kısa sürer.` : ""}
          </p>
          <div className="osf-bar">
            {summary}
            <button type="button" className="osf-cta" disabled={busy || !examDate || examDate <= today || Boolean(invalidHours)} onClick={create}>
              {busy ? "Yolun kuruluyor…" : "Planımı Oluştur"}
            </button>
          </div>
        </div>
      ) : null}

      <p className="osf-alt">
        Kendi notun ya da kitabınla kurmak istersen <Link href="/deneme-sinavlari/olustur">belge yükleyerek başla</Link>.
      </p>
    </section>
  );
}
