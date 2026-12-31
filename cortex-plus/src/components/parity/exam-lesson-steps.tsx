"use client";

import { forgetInterruptedLesson, interruptedLesson, watchLessonCredits } from "@/lib/learning/interrupted-lesson";
import { studioScreen } from "@/lib/studio-screen";
import { splitTargetTime, stripOptionLetters } from "@/lib/learning/option-text";
import { feedback } from "@/lib/feedback/feedback";
import { dedupePathLabels } from "@/lib/learning/path-labels";
import { Listen } from "./lesson-listen";
import { LessonRevisit } from "./lesson-revisit";
import { OfflineSave } from "@/components/native/offline-study";
import { lessonRevisit, markRevisit, type RevisitItem, type RevisitMarks } from "@/lib/learning/lesson-revisit";
import { useLocalNotebookVoice, useNotebookVoice } from "./live-notebook/notebook-voice";
import { LESSON_WAIT_LIMIT_MS, showsWaitStep } from "./lesson-wait";
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { nearDuplicateSentence, sentenceCoveredBy } from "@/lib/text/turkish";
import { Check, ChevronLeft, CircleCheck, Clock, FileText, Gauge, Info, KeyRound, ListChecks, Star, Target, TriangleAlert, X } from "lucide-react";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { BRIEF_COPY, briefHasClosing, briefHasPreface, lessonBrief, type LessonBrief } from "@/lib/learning/lesson-brief";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { honestReadingMinutes } from "@/lib/learning/lesson-coherence";
import { activityDurationMinutes, lessonStepCounter, type LessonStepCounter } from "@/lib/learning/activity-duration";
import { LessonSpark } from "@/components/learning/coach-chrome";
import { TrueFalseTruthLine } from "@/components/learning/true-false-truth-line";
import { lessonSpark } from "@/lib/learning/coach-reactions";
import { prepStars } from "@/lib/stars/rules";
import { ComparisonCarousel, ExamTrapCard, FormulaCard, MemoryHookCard } from "@/components/parity/lesson-visual-cards";
import type { LessonV2, SectionCheck } from "@/lib/learning/teaching-standards";
import { displaySolution, isPromptEcho } from "@/lib/learning/oral-review";
import { exampleStepRows } from "@/lib/learning/tutor-rhythm";
import { cleanFeedbackText, feedbackKicker } from "@/lib/learning/feedback-copy";
import { LessonDiagramView } from "@/components/parity/lesson-diagram";
import { DiagramCard } from "@/components/parity/diagram-card";
import { LessonVisualScene } from "@/components/learning/visual-scenes/LessonVisualScene";
import { SourceFigureCard, SourceNotesButton } from "@/components/parity/source-page-drawer";
import {
  defaultSourceNoteIndex,
  figureHintsFor,
  matchLessonSource,
  planFigureSources,
  sourceNoteTargets,
  type SourceDocRef,
} from "@/lib/learning/source-preview";
import {
  calloutTone,
  checkPresentation,
  isDistinctRetryVariant,
  reviewGateLead,
  reviewGateQuestion,
  trueFalseIndexes,
} from "@/lib/learning/lesson-chrome";
import type { MaterialLanguage } from "@/lib/learning/teacher-brain";
import {
  layoutBoard,
  overviewDuplicatesSection,
  studentTextParts,
  type BoardLine,
} from "@/lib/learning/lesson-board";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { academicPlainText } from "@/lib/learning/academic-text";
import { warmMathFonts } from "@/lib/learning/math-fonts";
import { rejoinIntervalCells } from "@/lib/learning/interval-text";
import { sanitizeStudentContent } from "@/lib/learning/student-safe-text";
import { NOTE_WARNING_TITLE, formulaTypoBody, type FormulaTypo } from "@/lib/learning/formula-typos";
import { SOURCE_CORRECTION_TITLE, allCorrections, correctionKey, type SourceCorrectionWarning } from "@/lib/learning/source-correction";
import type {
  CheckGradeVariant,
  GradeCheckResult,
  LessonCheckAnswer,
  PublicSectionCheck,
} from "@/lib/learning/lesson-play";
import { lessonRequest } from "@/lib/learning/turn-intent";
import { gradeSectionCheck, planLine, publicLessonV2Schema } from "@/lib/learning/lesson-play";
import type { PublicLessonBlock, PublicLessonV3 } from "@/lib/learning/lesson-play-v3";
import {
  conceptGroups,
  isLessonV3,
  screenText,
  v2ToV3,
  v3ToV2,
  type LessonBlock,
  type LessonV3,
} from "@/lib/learning/lesson-v3";
import { noteRepeatsText, stripInlineSourceLine } from "@/lib/learning/lesson-source";
import type { z } from "zod";
import { AiNotice } from "@/components/legal/ai-notice";
import { LiveWords } from "@/components/parity/live-notebook/live-words";
import { useLivePrefs } from "@/components/parity/live-notebook/live-prefs";
import { useLiveWriting } from "@/components/parity/live-notebook/use-live-writing";
import { LiveControls, LivePen } from "@/components/parity/live-notebook/live-controls";
import { useStepEnter } from "@/lib/ui/use-step-enter";
import "@/styles/live-notebook.css";
import "@/styles/exam-lesson-steps.css";
import { EmojiIcon, EmojiLabel } from "@/components/ui/emoji-label";
import { answerOptionState } from "@/lib/learning/answer-option";
import { AnswerOptionStatus } from "@/components/learning/answer-option-status";
import { useUiScopeOnPage } from "@/lib/ui-v2/use-in-scope";

/**
 * Dersi adım adım göster.
 *
 * Her adım kendi slaytı: anlatım, gömülü doğru/yanlış ya da hızlı sınav,
 * ardından açıklama. Yanlışlar dersin sonunda bir kez daha sorulur.
 */

/** Adım satırı mı? */

function stepLine(text: string): boolean {
  return /^(?:Veri|Adım\s*\d+)\s*:/i.test(text.trim());
}

function BoardBody({
  text,
  className,
  topicHint = "",
}: {
  text: string;
  className?: string;
  topicHint?: string;
}) {
  const lines = layoutBoard(text);
  const rendered: BoardLine[] = lines.length ? lines : [{ kind: "prose", text }];
  const blocks: Array<{ kind: "line"; line: BoardLine; index: number } | { kind: "steps"; lines: BoardLine[]; index: number }> = [];
  for (let index = 0; index < rendered.length; index += 1) {
    const line = rendered[index];
    const previous = blocks[blocks.length - 1];
    if (stepLine(line.text) && previous?.kind === "steps") {
      previous.lines.push(line);
      continue;
    }
    if (stepLine(line.text)) {
      blocks.push({ kind: "steps", lines: [line], index });
      continue;
    }
    blocks.push({ kind: "line", line, index });
  }
  return (
    <div className={className ?? "als-body"}>
      {blocks.map((block) =>
        block.kind === "steps" ? (
          <ol key={block.index} className="als-steps">
            {block.lines.map((line, index) => (
              <li key={index}>
                <RichBody text={line.text} topicHint={topicHint} />
              </li>
            ))}
          </ol>
        ) : block.line.kind === "formula" ? (
          <p key={block.index} className="als-formula">
            <RichBody text={block.line.text} topicHint={topicHint} />
          </p>
        ) : (
          <p key={block.index}>
            <RichBody text={block.line.text} topicHint={topicHint} />
          </p>
        ),
      )}
    </div>
  );
}

/**
 * Kaynak künyesi (dosya + sayfa) artık gövde metninin bir parçası değil —
 * öğrencinin ana okuma akışında yer kaplamayan küçük, tıklanabilir bir
 * rozet. Floating popover yerine satır içi aç/kapa: bir dış katman/portal
 * olmadığı için mobilde ekran dışına taşma riski yok.
 */
function SourceBadge({ source }: { source: { file: string; page?: number } }) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const label = source.page ? `${source.file}, s.${source.page}` : source.file;
  return (
    <div className="als-source">
      <button
        type="button"
        className="als-source-trigger"
        aria-expanded={open}
        aria-controls={detailId}
        aria-label={open ? `Kaynağı gizle: ${label}` : `Kaynağı göster: ${label}`}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      >
        <Info className="h-3 w-3" aria-hidden />
        Kaynak
      </button>
      {open ? (
        <span id={detailId} role="note" className="als-source-detail">
          {label}
        </span>
      ) : null}
    </div>
  );
}

/** Mekanizma düz paragraf değil, numaralı ve uygulanabilir adım listesi. */
function ProcedureList({ procedure }: { procedure: NonNullable<LessonV2["sections"][number]["procedure"]> }) {
  return (
    <div className="als-procedure">
      {procedure.title ? (
        <p className="als-procedure-title">
          <RichBody text={procedure.title} inline />
        </p>
      ) : null}
      <ol>
        {procedure.steps.map((step, index) => (
          <li key={index}>
            <span className="als-procedure-label">
              <RichBody text={step.label} inline />
            </span>
            <span className="als-procedure-detail">
              <RichBody text={step.detail} inline />
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Küçük referans tablosu (persentil↔SD gibi karşılıklar). */
function ReferenceTable({ table }: { table: NonNullable<LessonV2["sections"][number]["table"]> }) {
  const columns = rejoinIntervalCells(table.columns);
  const rows = table.rows.map((row) => rejoinIntervalCells(row));
  // Dar ekranda tablo kendi kutusunda kayar; taşıyorsa öğrenciye görünür ipucu (1 Kasım 2026, mobil tur).
  const scrollRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const check = () => setOverflows(box.scrollWidth > box.clientWidth + 1);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(check);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="als-reference-table">
      {table.caption ? (
        <p className="als-reference-table-caption">
          <RichBody text={table.caption} inline />
        </p>
      ) : null}
      {overflows ? (
        <p className="als-reference-table-hint als-reference-table-hint--wide" aria-hidden>
          Tablonun devamı için yana kaydır <CtaArrow direction="forward" />
        </p>
      ) : null}
      <div className="als-reference-table-scroll" ref={scrollRef} tabIndex={overflows ? 0 : undefined}>
        <table>
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th key={index}>
                  <RichBody text={column} inline />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {columns.map((_column, colIndex) => (
                  // Telefonda hücre başlığı CSS ile `attr(data-label)` olarak basılır: düz metin hâli (`F₁`, ham `_` yok).
                  <td key={colIndex} data-label={academicPlainText(columns[colIndex] ?? "")}>
                    <RichBody text={row[colIndex] ?? ""} inline />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Ekran içindeki çözümlü örnek: önce kendin dene, sonra çözüm. */
function ExampleBlock({
  example,
  topicHint,
  expand,
}: {
  expand?: boolean;
  example: Extract<LessonBlock, { type: "example" }>["example"];
  topicHint: string;
}) {
  const [shown, setShown] = useState(false);
  // Gerekçe adımın kendi sırasındaki satırdır (29 Kasım 2026, tahtada çözümlü örnek): süzmeden önce eşlenir.
  const stepRows = exampleStepRows(example);
  const stepTexts = stepRows.map((row) => row.text);
  const solution = displaySolution(example.solution, example.prompt);
  return (
    <section className="als-example" aria-label="Çözümlü örnek">
      <p className="als-kicker">ÇÖZÜMLÜ ÖRNEK</p>
      {example.givens?.length ? (
        <>
          <h2 className="als-subhead">Verilenler</h2>
          <ul className="als-list">
            {example.givens.map((given) => (
              <li key={given}>
                <RichBody text={given} topicHint={topicHint} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="als-body">
          <RichBody text={example.prompt} topicHint={topicHint} />
        </p>
      )}
      {example.unknown ? (
        <>
          <h2 className="als-subhead">İstenen</h2>
          <p className="als-body">
            <RichBody text={example.unknown} topicHint={topicHint} />
          </p>
        </>
      ) : null}
      {shown || expand ? (
        <div className="als-solution">
          <span className="als-tag">Çözüm</span>
          {stepTexts.length ? (
            <ol className="als-list als-board-steps">
              {stepRows.map((row, stepIndex) => (
                <li key={row.text}>
                  {stepIndex + 1}. <RichBody text={row.text} topicHint={topicHint} />
                  {row.reason ? (
                    <span className="als-board-why">
                      <span className="als-board-why-tag">Neden?</span> <RichBody text={row.reason} topicHint={topicHint} />
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : solution ? (
            <BoardBody text={solution} className="als-solution-body" topicHint={topicHint} />
          ) : null}
          {example.result ? (
            <p data-lw-narrate>
              <strong>Sonuç: </strong>
              <RichBody text={example.result} topicHint={topicHint} />
            </p>
          ) : null}
        </div>
      ) : (
        <button type="button" className="als-secondary" onClick={() => setShown(true)}>
          Önce kendin dene, sonra sonucu göster
        </button>
      )}
    </section>
  );
}

/**
 * Görsel kart blokları: formül, sınav tuzağı, hafıza çivisi, çözümlü örnek. Art arda iki ya da daha fazlası
 * `.als-cardrow` ile sarılır (13 Kasım 2026). Üründe sarmalayıcı görünmez (`display: contents`, görünüm aynı);
 * tanıtım turunun tam ekran stüdyosunda geniş ekranda kartlar yan yana, telefonda yana kaydırılan şerit olur.
 */
const CARD_BLOCKS: ReadonlySet<string> = new Set(["formula", "exam_trap_card", "memory_hook_card", "example"]);

/**
 * LessonV3 ekranının blokları, dizideki sırayla (16 Ekim 2026). Soru blokları
 * burada çizilmez; soru bölgesi ayrı (kontrol, açıklama, "Doğrusu").
 */
function LessonBlocks({
  blocks,
  source,
  topicHint,
  idBase,
  expandExample,
  narrating = false,
  live = false,
}: {
  blocks: PlayBlock[];
  source?: { file: string; page?: number };
  topicHint: string;
  idBase: string;
  /** Örneği yalnız ses açıkken sözcüklere böl. Sessiz yazımda kart tek parça kalır. */
  narrating?: boolean;
  expandExample?: boolean;
  /** Canlı Defter: anlatım metni kelime kelime yazılır (kutular tek parça açılır). */
  live?: boolean;
}) {
  let sourceShown = !source;
  const rendered = blocks.map((block, blockIndex) => {
        const key = `${idBase}-${blockIndex}`;
        switch (block.type) {
          case "text": {
            const badge = sourceShown ? null : <SourceBadge source={source!} />;
            sourceShown = true;
            return (
              <Fragment key={key}>
                <LiveWords on={live}>
                  <BoardBody text={block.text} topicHint={topicHint} />
                </LiveWords>
                {bodyHasRemovalNote(block.text) ? (
                  <p className="als-removed" role="status" title="Materyalinle doğrulanamayan kısımları göstermedik.">
                    <Info className="h-3.5 w-3.5" aria-hidden />
                    Doğrulanamayan cümleler çıkarıldı.
                  </p>
                ) : null}
                {badge}
              </Fragment>
            );
          }
          case "cards":
            return block.cards.length >= 2 ? (
              <div key={key} className="als-card-grid">
                {block.cards.map((card) => (
                  <article key={card.title} className="als-card">
                    <h2>
                      <RichBody text={card.title} topicHint={topicHint} inline />
                    </h2>
                    <p>
                      <RichBody text={card.body} topicHint={topicHint} />
                    </p>
                  </article>
                ))}
              </div>
            ) : null;
          case "formula":
            return <FormulaCard key={key} formula={block.formula} />;
          case "procedure":
            return <ProcedureList key={key} procedure={block.procedure} />;
          case "table":
            return <ReferenceTable key={key} table={block.table} />;
          case "diagram":
            return <LessonDiagramView key={key} diagram={block.diagram} id={key} />;
          case "diagram_card":
            return <DiagramCard key={key} card={block} id={key} />;
          case "visual_scene":
            return <LessonVisualScene key={key} block={block} id={key} />;
          case "note":
            // Genel bilgi kutusu kapalı başlar (8 Kasım 2026): belgede olmayan destek bilgisi; telefonda tek ekranda
            // metin + iki genel bilgi + sınav tuzağı üst üste geliyordu. Başlık görünür, dokununca açılır.
            if (calloutTone(block.note) === "general") {
              return (
                <details key={key} className="als-note als-note--general als-note--fold">
                  <summary>
                    <span className="als-kicker als-kicker--general">Genel bilgi</span>
                    <span className="als-note-title">
                      <RichBody text={sanitizeStudentContent(block.note.title)} topicHint={topicHint} inline />
                    </span>
                  </summary>
                  <p className="als-note-body">
                    <RichBody text={block.note.body} topicHint={topicHint} />
                  </p>
                </details>
              );
            }
            return (
              <aside key={key} className={`als-note als-note--${calloutTone(block.note)}`}>
                <p className="als-note-title">
                  <RichBody text={sanitizeStudentContent(block.note.title)} topicHint={topicHint} inline />
                </p>
                <p className="als-note-body">
                  <RichBody text={block.note.body} topicHint={topicHint} />
                </p>
              </aside>
            );
          case "example":
            return <LiveWords key={key} on={narrating}><ExampleBlock example={block.example} topicHint={topicHint} expand={expandExample} /></LiveWords>;
          case "exam_trap_card":
            return <ExamTrapCard key={key} trap={block.trap} topicHint={topicHint} />;
          case "memory_hook_card":
            return <MemoryHookCard key={key} hook={block.hook} topicHint={topicHint} />;
          case "comparison_carousel":
            return <ComparisonCarousel key={key} carousel={block.carousel} topicHint={topicHint} />;
          default:
            return null;
        }
      });
  // Art arda gelen görsel kartlar bir satırda toplanır (soru blokları çizilmez, araya girmez).
  const nodes: ReactNode[] = [];
  for (let at = 0; at < blocks.length; ) {
    if (CARD_BLOCKS.has(blocks[at]!.type)) {
      let end = at;
      while (end < blocks.length && (CARD_BLOCKS.has(blocks[end]!.type) || blocks[end]!.type === "check")) end += 1;
      const cards = rendered.slice(at, end).filter(Boolean);
      if (cards.length >= 2) {
        nodes.push(
          <div key={`${idBase}-row-${at}`} className="als-cardrow">
            {cards}
          </div>,
        );
        at = end;
        continue;
      }
    }
    nodes.push(rendered[at]);
    at += 1;
  }
  return <>{nodes}</>;
}

/** Ekran her iki biçimi de alır; içeride V3'e çevrilir (16 Ekim 2026, LessonV3). */
type PlayLesson = LessonV2 | z.infer<typeof publicLessonV2Schema> | LessonV3 | PublicLessonV3;
type PlayLessonV3 = LessonV3 | PublicLessonV3;
type PlayBlock = LessonBlock | PublicLessonBlock;
type PlayCheck = NonNullable<LessonV2["sections"][number]["check"]> | PublicSectionCheck;

function toPlayV3(lesson: PlayLesson): PlayLessonV3 {
  return isLessonV3(lesson) ? (lesson as PlayLessonV3) : v2ToV3(lesson as LessonV2);
}

/** Bloklar ilk sorudan bölünür: öncekiler sorudan önce, sonrakiler cevaptan sonra görünür. */
function splitAtCheck(blocks: PlayBlock[]): { before: PlayBlock[]; after: PlayBlock[] } {
  const at = blocks.findIndex((block) => block.type === "check");
  if (at < 0) return { before: blocks, after: [] };
  return {
    before: blocks.slice(0, at),
    after: blocks.slice(at + 1).filter((block) => block.type !== "check"),
  };
}

type Step =
  | { kind: "overview"; heading: string; body: string }
  | {
      kind: "section";
      heading: string;
      /** Metin bloklarının birleşimi (yardımcılar için); ekran blokları çizer. */
      body: string;
      /** Sıralı bloklar (soru dahil); ekranda bu sırayla görünür. */
      blocks: PlayBlock[];
      check?: PlayCheck;
      /** true: soru ekranın ilk bloğu — anlatım cevaptan sonra açılır ("önce dene"). */
      checkFirst?: boolean;
      source?: { file: string; page?: number };
      /** Kavram birden çok ekrana yayılıyorsa: "Z-skoru · 1/2". */
      part?: { concept: string; index: number; total: number };
      sectionIndex: number;
    }
  | {
      kind: "example";
      heading: string;
      prompt: string;
      solution: string;
      givens?: string[];
      unknown?: string;
      steps?: string[];
      result?: string;
    }
  | { kind: "recall"; heading: string; prompt: string; solution: string }
  | { kind: "mistake"; heading: string; claim: string; correction: string }
  | { kind: "summary"; heading: string; points: string[]; next: string[]; /** "Bu Konudan Aklında Kalsın" kartı. */ closing?: boolean }
  | { kind: "review-gate"; count: number; distinct: boolean }
  /** Parça parça açılan derste sıradaki kavram henüz denetimden çıkmadı. */
  | { kind: "building"; heading: string }
  | {
      kind: "retry";
      heading: string;
      check: PlayCheck;
      sectionIndex: number;
      variant: CheckGradeVariant;
    };

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"] as const;
/** "Dersi bitir" kaydı en çok bu kadar kilitli tutar; sonra öğrenci yeniden basabilir. */
export const ADVANCE_UNLOCK_MS = 3000;

/** İlk ekranın sorusu yazılırken (5 Aralık 2026): öğrenci anlatımı okur, soru ekranın sonunda açılır. */
export const QUESTION_PENDING_LINE = "Kontrol sorusu hazırlanıyor.";

function checkKicker(type: string | undefined): string {
  if (type === "trueFalse") return "DOĞRU MU YANLIŞ MI?";
  if (type === "numerical") return "HESAP";
  if (type === "explain") return "KENDİ CÜMLELERİNLE";
  if (type === "findError") return "HATAYI BUL";
  return "HIZLI SINAV";
}

function bodyHasRemovalNote(text: string): boolean {
  return /Doğrulanamayan cümleler çıkarıldı/i.test(text);
}

/** Konu başı ve sonu (28 Kasım 2026): yalnız yol dersinde açık; öbür kullanımlar eski giriş kartı ve özetle kalır. */
type BriefStepOptions = {
  /** Önsöz var. `auto`: ilk adım; değilse ders doğrudan başlar, önsöz "Ders özeti" ile açılır. */
  preface?: { auto: boolean } | null;
  /** "Bu Konudan Aklında Kalsın" maddeleri (yoksa eski özet). */
  closing?: string[] | null;
};

function buildSteps(lesson: PlayLessonV3, view: LessonV2, building = false, brief: BriefStepOptions = {}): Step[] {
  const steps: Step[] = [];
  const overview = (lesson.overview ?? "").trim();
  const firstBody = lesson.screens[0] ? screenText(lesson.screens[0]) : "";
  const groups = conceptGroups(lesson.screens);
  // kıyas ürünü gibi giriş kartı (1 Ekim 2026): ders her zaman bir planla açılır —
  // okuma süresi, adım sayısı, kavramlar. Özet ilk ekranı tekrar ediyorsa
  // kanca cümlesi boş kalır, kart yine gösterilir.
  const hook = overview && !overviewDuplicatesSection(overview, firstBody) ? overview : "";
  // Ders yazılırken giriş kartı hep var: sonradan eklenip adımları kaydırmasın.
  if (brief.preface) {
    // Önsöz kendi verisiyle çizilir; başlanmış derste adım listesinde yer almaz ("Ders özeti" penceresi).
    if (brief.preface.auto) steps.push({ kind: "overview", heading: lesson.title, body: hook });
  } else if (hook || groups.length >= 2 || building) {
    steps.push({ kind: "overview", heading: lesson.title, body: hook });
  }
  steps.push(
    ...lesson.screens.map((screen, sectionIndex): Step => {
      const blocks = screen.blocks as PlayBlock[];
      const text = screenText(screen);
      // `source` alanı doldurulmuş üretimlerde zaten ayrı gelir; bundan önce
      // kaydedilmiş derslerde künye hâlâ ilk metnin sonunda gömülü olabilir —
      // ekranda göstermeden önce ayıklanır.
      let source = screen.source;
      let strippedFirst = false;
      const cleaned = blocks.flatMap((block): PlayBlock[] => {
        if (block.type === "text" && !strippedFirst && !source) {
          strippedFirst = true;
          const stripped = stripInlineSourceLine(block.text);
          if (stripped) {
            source = stripped.source ?? undefined;
            return stripped.body.trim() ? [{ ...block, text: stripped.body }] : [];
          }
          return [block];
        }
        // dropDuplicateNotes yalnızca eski üretimde çalışıyordu; o derslerde
        // metni tekrarlayan not hâlâ kayıtta durabilir — burada da ayıklanır.
        // Yalnız gövdesi büyük ölçüde tekrar eden not düşer; tek ortak ifade
        // (ör. şık eleme tekniğinde geçen terim) iskelet kartını silmez.
        if (block.type === "note" && noteRepeatsText(block.note.body, text)) return [];
        return [block];
      });
      const group = groups.find((item) => item.screens.includes(sectionIndex));
      const check = cleaned.find((block) => block.type === "check");
      return {
        kind: "section",
        heading: screen.heading,
        body: text,
        blocks: cleaned,
        check: check?.type === "check" ? (check.check as PlayCheck) : undefined,
        checkFirst: cleaned[0]?.type === "check",
        source,
        ...(group && group.screens.length > 1
          ? { part: { concept: group.concept, index: group.screens.indexOf(sectionIndex) + 1, total: group.screens.length } }
          : {}),
        sectionIndex,
      };
    }),
  );
  if (lesson.example?.prompt.trim()) {
    steps.push({
      kind: "example",
      heading: "Örnek",
      prompt: lesson.example.prompt,
      solution: lesson.example.solution,
      givens: lesson.example.givens,
      unknown: lesson.example.unknown,
      steps: lesson.example.steps,
      result: lesson.example.result,
    });
  }
  if (lesson.numericalCheck?.prompt.trim()) {
    const num = lesson.numericalCheck as {
      prompt: string;
      answer?: string;
      explanation?: string;
    };
    steps.push({
      kind: "section",
      heading: "Hesap",
      body: "Formülü ve verilenleri kullanarak hesapla.",
      blocks: [{ type: "text", text: "Formülü ve verilenleri kullanarak hesapla." }],
      check: {
        type: "numerical",
        prompt: num.prompt,
        answer: num.answer,
        explanation: num.explanation ?? "Hesabı verilenlerle kur.",
      },
      sectionIndex: -1,
    });
  }
  if (lesson.findError?.prompt.trim()) {
    const find = lesson.findError as {
      prompt: string;
      faultyText?: string;
      options: string[];
      answerIndex?: number;
      explanation?: string;
    };
    steps.push({
      kind: "section",
      heading: "Hatayı bul",
      body: find.faultyText ?? "",
      blocks: find.faultyText ? [{ type: "text", text: find.faultyText }] : [],
      check: {
        type: "findError",
        prompt: find.prompt,
        faultyText: find.faultyText,
        options: find.options,
        answerIndex: find.answerIndex,
        explanation: find.explanation ?? "Hatalı satırı seç.",
        lines: find.faultyText
          ?.split(/\n+/)
          .map((line) => line.trim())
          .filter(Boolean),
      },
      sectionIndex: -1,
    });
  }
  if (lesson.commonMistake?.claim.trim()) {
    steps.push({
      kind: "mistake",
      heading: "Sık yapılan hata",
      claim: lesson.commonMistake.claim,
      correction: lesson.commonMistake.correction,
    });
  }
  if (lesson.infoCheck?.prompt.trim()) {
    const answer =
      "answer" in lesson.infoCheck && typeof lesson.infoCheck.answer === "string"
        ? lesson.infoCheck.answer.trim()
        : "";
    if (answer) {
      const duplicated = view.sections.some(
        (section) => section.check?.prompt.trim() === lesson.infoCheck?.prompt.trim(),
      );
      if (!duplicated) {
        steps.push({
          kind: "recall",
          heading: "Bilgi kontrolü",
          prompt: lesson.infoCheck.prompt,
          solution: answer,
        });
      }
    }
  }
  if (brief.closing?.length) {
    steps.push({ kind: "summary", heading: BRIEF_COPY.closingTitle, points: brief.closing, next: lesson.nextFocus ?? [], closing: true });
  } else if ((lesson.summary?.length ?? 0) > 0 || (lesson.nextFocus?.length ?? 0) > 0) {
    steps.push({
      kind: "summary",
      heading: lesson.summary?.length ? "Özet" : "Sırada ne var",
      points: lesson.summary ?? [],
      next: lesson.nextFocus ?? [],
    });
  }
  if (!steps.length) {
    steps.push({ kind: "overview", heading: lesson.title, body: view.sections[0]?.body ?? "" });
  }
  return steps;
}

/**
 * Giriş kartındaki "Bu derste neler var" listesi: kavramlar, tekrar etmeden.
 * İki-üç ekrana yayılan kavram bir kez yazılır; altındaki satır ilk ekranının.
 */
/**
 * Renk anahtarı (18 Ekim 2026; 30 Ekim: yalnız işaretin ne olduğunu söyler). Canlı Defter'de (28 Kasım 2026) kilit bilgi
 * fosforlu kalemle çizildiği için anahtar da öyle: "Turuncu" yazıp sarı fosfor göstermesin.
 */
function KeyLegend({ live = false }: { live?: boolean }) {
  return (
    <p className="als-intro-legend">
      {live ? <mark className="als-exam lw-hl--key">Fosforlu</mark> : <mark className="als-exam">Turuncu</mark>}
      {": konunun kilit bilgisi."}
    </p>
  );
}

function LessonPlan({
  lesson,
  upcoming = [],
  building = false,
  live = false,
}: {
  lesson: PlayLessonV3;
  upcoming?: string[];
  building?: boolean;
  live?: boolean;
}) {
  const groups = conceptGroups(lesson.screens).filter(
    (group, index, all) => all.findIndex((other) => other.concept === group.concept) === index,
  );
  // Yazımı süren kavramlar yalnız adlarıyla: denetlenmemiş satır gösterilmez.
  const pending = upcoming.filter((name) => !groups.some((group) => group.concept === name));
  if (groups.length + pending.length < 2) return null;
  const checks = lesson.screens.filter((screen) => screen.blocks.some((block) => block.type === "check")).length;
  return (
    <section className="als-intro-plan" aria-label="Bu derste neler var">
      <h2>Bu derste neler var</h2>
      <ol>
        {groups.map((group, index) => {
          const first = lesson.screens[group.screens[0]!];
          const line = first ? planLine({ lead: first.lead, body: screenText(first) }) : "";
          return (
            <li key={group.concept}>
              <span aria-hidden>{index + 1}</span>
              <div>
                <RichBody text={group.concept} inline />
                {line ? (
                  <small>
                    <RichBody text={line} inline />
                  </small>
                ) : null}
              </div>
            </li>
          );
        })}
        {pending.map((name, index) => (
          <li key={`pending-${name}`} className="als-intro-pending">
            <span aria-hidden>{groups.length + index + 1}</span>
            <div>
              <RichBody text={name} inline />
            </div>
          </li>
        ))}
      </ol>
      {checks && !building ? (
        <p className="als-intro-end">
          {checks === 1 ? "Arada 1 kısa soru" : `Arada ${checks} kısa soru`}
          {lesson.summary?.length ? ", sonunda özet" : ""}
        </p>
      ) : null}
      {/* Renk anahtarı (18 Ekim 2026). 30 Ekim 2026: "sınavda çıkar" kesin bir vaatti ve stres testinde iç not gibi
          okundu; anahtar yalnız işaretin ne olduğunu söyler. */}
      {lessonHasExamMarks(lesson) ? (
        <KeyLegend live={live} />
      ) : null}
      {/* Yapay zekâ şeffaflık notu (26 Kasım 2026, mağaza uyumluluğu). */}
      <AiNotice kind="lesson" className="als-ai-notice" />
    </section>
  );
}

/**
 * Akıllı hoca uyarısı: notta yanlış yazılmış evrensel formül başına bir sarı kutu. Metin `formula-typos.ts`'ten;
 * kutunun tamamı `formulaTypoWarning` cümlesini okur ("⚠️ Notunda Dikkat Çeken Nokta: Notunda «X» geçiyor …").
 */
function NoteWarnings({ warnings }: { warnings: readonly FormulaTypo[] }) {
  return (
    <div className="als-note-typos">
      {warnings.map((warning) => (
        <aside key={`${warning.id}:${warning.found}`} className="als-note als-note--typo" role="note">
          <p className="als-note-body">
            <strong className="als-note-typo-title"><EmojiLabel text={`${NOTE_WARNING_TITLE}:`} /></strong>{" "}
            <RichBody text={formulaTypoBody(warning)} inline />
          </p>
        </aside>
      ))}
    </div>
  );
}

/**
 * Kaynak Düzeltme Uyarısı kartı (19 Kasım 2026, Faz 1-A §2.1): kaynakta açık bir bilimsel hata varsa dersin ilk
 * adımında kaynağın yazdığı, doğrusu ve kısa açıklama. Ders metni değil; ekranın parçası.
 */
function SourceCorrectionCard({ warning }: { warning: SourceCorrectionWarning }) {
  const titleId = useId();
  // Aynı belgedeki bütün bariz hatalar tek kartta, sırayla (Faz 1-A §2.1 ek düzeltmesi).
  const items = allCorrections(warning);
  return (
    <aside className="als-note als-note--correction" role="note" aria-labelledby={titleId}>
      <p id={titleId} className="als-note-correction-title">
        {SOURCE_CORRECTION_TITLE}
      </p>
      {items.map((item, index) => (
        <div key={`${index}:${item.documentClaim}`} className="als-note-correction-item" data-correction-index={index}>
          <p className="als-note-body">
            <span className="als-note-correction-label">{items.length > 1 ? `${index + 1}. Kaynağında yazan: ` : "Kaynağında yazan: "}</span>
            <span className="als-note-correction-claim">
              <RichBody text={item.documentClaim} inline />
            </span>
          </p>
          <p className="als-note-body">
            <span className="als-note-correction-label">Doğrusu: </span>
            <strong>
              <RichBody text={item.verifiedTruth} inline />
            </strong>
          </p>
          {item.explanation ? (
            <p className="als-note-body">
              <RichBody text={item.explanation} inline />
            </p>
          ) : null}
        </div>
      ))}
    </aside>
  );
}

function lessonHasExamMarks(lesson: PlayLessonV3): boolean {
  return studentTextParts(JSON.stringify(lesson.screens)).some((part) => part.exam);
}

function progressLabel(
  counter: LessonStepCounter,
  step: Step,
  retryOrdinal = 0,
  retryTotal = 0,
): string {
  if (step.kind === "review-gate") return "Tekrar";
  if (step.kind === "retry") return `Tekrar ${retryOrdinal} / ${Math.max(1, retryTotal)}`;
  return counter.label;
}

/** Yol dersinin önsöz ve kapanış ayarı (`lesson.tsx` verir). */
export type LessonBriefOptions = {
  opener?: ReactNode;
  /** true: önsöz ilk ekran. false: ders daha önce başlanmış; önsöz yalnız "Ders özeti" ile açılır. */
  autoOpen: boolean;
  /** Etkin anlatım düzeyi ("Temel"); yoksa rozet çizilmez. */
  levelLabel?: string | null;
  /** Sınav Sabahı Kağıdı adresi (bütün hazırlığın tekrarı); yoksa kapanışta bağlantı yok. */
  cramHref?: string | null;
  /** Kâğıdın ilk açılış bedeli (Kredi; sonraki açılışlar 0). Yoksa bağlantıda rozet yok (kurucu sınırsız). */
  cramCost?: number | null;
};

/** Canlı Defter Modu ayarı (`lesson.tsx` verir). */
export type LiveNotebookOptions = {
  /** true: adım bu oturumda ilk girişte kendiliğinden yazılır. false: ders başlanmış; metin tam açık gelir. */
  autoplay: boolean;
  /** Sınavsız PDF, yazımı oynatmadan da yeni mobil dersin kâğıdını kullanır. */
  preferPaper?: boolean;
};

/**
 * "Bu Derste Ne Öğreneceğiz?" (28 Kasım 2026): üst şerit (konu, süre, anlatım düzeyi), numaralı hedefler, kilit
 * kavramlar, varsa tek "Sınavda dikkat" kutusu. Veri dersin kendisinden (`lessonBrief`), model çağrısı yok.
 */
function LessonPreface({
  title,
  brief,
  minutes,
  levelLabel,
  examMarks,
  live = false,
  night,
  headingId,
  headingLevel = 1,
}: {
  title: string;
  brief: LessonBrief;
  minutes: number | null;
  levelLabel?: string | null;
  examMarks: boolean;
  night: boolean;
  /** Canlı Defter: renk anahtarı fosforlu kalemle (vurgunun gerçek görünümü). */
  live?: boolean;
  headingId: string;
  headingLevel?: 1 | 2;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <section {...(night ? {} : studioScreen(14))} className="als-preface" aria-labelledby={headingId}>
      <header className="als-preface-strip">
        <p className="als-preface-kicker">
          <ListChecks className="h-4 w-4" aria-hidden />
          {BRIEF_COPY.prefaceTitle}
        </p>
        <Heading id={headingId} className="als-heading als-preface-title">
          <RichBody text={title} inline />
        </Heading>
        <ul className="als-preface-badges" aria-label="Ders bilgisi">
          {/* Süre bilinmiyorsa rozet çizilmez: takılı "Hazırlanıyor" yok (29 Kasım 2026). */}
          {minutes != null ? (
            <li>
              <Clock className="h-3.5 w-3.5" aria-hidden />
              ~{minutes} dk
            </li>
          ) : null}
          {levelLabel ? (
            <li>
              <Gauge className="h-3.5 w-3.5" aria-hidden />
              Anlatım: {levelLabel}
            </li>
          ) : null}
        </ul>
      </header>
      {brief.goals.length >= 2 ? (
        <section className="als-preface-goals" aria-label={BRIEF_COPY.goalsTitle}>
          <h2 className="als-preface-sub">
            <Target className="h-4 w-4" aria-hidden />
            {BRIEF_COPY.goalsTitle}
          </h2>
          <ol>
            {brief.goals.map((goal, index) => (
              <li key={goal.title}>
                <span className="als-goal-num" aria-hidden>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <strong>
                    <RichBody text={goal.title} inline />
                  </strong>
                  {goal.detail ? (
                    <small>
                      <RichBody text={goal.detail} />
                    </small>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          {brief.moreGoals ? <p className="als-preface-more">ve {brief.moreGoals} bölüm daha</p> : null}
        </section>
      ) : null}
      {brief.concepts.length >= 2 ? (
        <section className="als-preface-concepts" aria-label={BRIEF_COPY.conceptsTitle}>
          <h2 className="als-preface-sub">
            <KeyRound className="h-4 w-4" aria-hidden />
            {BRIEF_COPY.conceptsTitle}
          </h2>
          <ul>
            {brief.concepts.map((term) => (
              <li key={term}>
                <RichBody text={term} inline />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {brief.caution ? (
        <aside className="als-preface-caution" aria-label={BRIEF_COPY.cautionTitle}>
          <p className="als-preface-caution-label">
            <TriangleAlert className="h-4 w-4" aria-hidden />
            {BRIEF_COPY.cautionTitle}
          </p>
          {brief.caution.title ? (
            <strong>
              <RichBody text={brief.caution.title} inline />
            </strong>
          ) : null}
          <RichBody text={brief.caution.text} />
        </aside>
      ) : null}
      {examMarks ? (
        <KeyLegend live={live} />
      ) : null}
      <AiNotice kind="lesson" className="als-ai-notice" />
    </section>
  );
}

/** "Bu Konudan Aklında Kalsın": 3-5 madde, zümrüt onaylı; bütün hazırlığın tekrarı için Sınav Sabahı Kağıdı bağlantısı. */
function LessonClosing({
  points,
  cramHref,
  cramCost,
  topicHint,
  live = false,
}: {
  points: string[];
  cramHref?: string | null;
  cramCost?: number | null;
  topicHint: string;
  live?: boolean;
}) {
  return (
    <LiveWords on={live}>
      <ul className="als-closing" aria-label={BRIEF_COPY.closingTitle}>
        {points.map((point) => (
          <li key={point}>
            <CircleCheck className="als-closing-icon" aria-hidden />
            {/* Metin tek hücrede: satır iki sütunlu ızgara (simge + metin); kalın ya da kelime kelime parçalar dağılmaz. */}
            <span className="als-closing-text">
              <RichBody text={point} topicHint={topicHint} />
            </span>
          </li>
        ))}
      </ul>
      {cramHref ? (
        <ExternalAnchor href={cramHref} className="als-closing-cram">
          <FileText className="h-4 w-4" aria-hidden />
          <span>
            {BRIEF_COPY.cramLead}: <strong>{CRAM_SHEET_NAME_TITLE}</strong>
          </span>
          {cramCost ? <span className="als-closing-cost">İlk açılış {cramCost} Kredi</span> : null}
        </ExternalAnchor>
      ) : null}
    </LiveWords>
  );
}

/** Bağlantıdaki ad: kâğıdın kendi adı (sayfa başlığıyla aynı aile; "Sınav Sabahı Kağıdı"). */
const CRAM_SHEET_NAME_TITLE = "Sınav Sabahı Kağıdı";

// Yalnız bu sekmede, etkin denemenin aynı üretimine dönülür. Sunucu bitişte yeniden notlar.
type LessonPosition = {
  revisit?: RevisitMarks;
  readingOpener?: boolean;
  index: number;
  preface: boolean;
  missed: number[];
  lessonAnswers: Record<string, LessonCheckAnswer>;
  retryAnswers: Record<string, LessonCheckAnswer>;
  serverRetries: Record<string, PublicSectionCheck>;
  picked: number | null;
  written: string;
  solutionShown: boolean;
  gradeResult: GradeCheckResult | null;
};

function readPosition(key?: string): LessonPosition | null {
  if (!key) return null;
  try {
    const row = JSON.parse(sessionStorage.getItem(key) ?? "null") as LessonPosition | null;
    if (!row || !Number.isSafeInteger(row.index) || row.index < 0 || typeof row.preface !== "boolean" ||
        typeof row.written !== "string" || typeof row.solutionShown !== "boolean" ||
        (row.picked !== null && !Number.isSafeInteger(row.picked)) ||
        !Array.isArray(row.missed) || !row.missed.every(i => Number.isSafeInteger(i) && i >= 0) ||
        ![row.lessonAnswers, row.retryAnswers, row.serverRetries].every(map => map && typeof map === "object" &&
          !Array.isArray(map) && Object.entries(map).every(([k,v]) => /^\d+$/.test(k) && v && typeof v === "object")) ||
        (row.gradeResult !== null && (typeof row.gradeResult?.correct !== "boolean" || row.gradeResult.unmeasured))) return null;
    return row;
  } catch { return null; }
}

export function ExamLessonSteps({
  positionKey,
  onRevisit,
  finishLabel,
  guided,
  lesson,
  building = false,
  upcoming = [],
  language = "tr",
  onFinish,
  onClose,
  closeHref,
  gradeCheck,
  onReexplain,
  reexplainBadge,
  toolbar,
  plannedMinutes = null,
  writingDone = false,
  previewPending = false,
  listenFirst = false,
  sourceDocs = [],
  noteWarnings = [],
  sourceCorrection = null,
  brief = null,
  live = null,
  stepMotion = false,
}: {
  positionKey?: string;
  /** Yalnız ders yolunda. Kapanış önerisi aynı oturumda kalır, puanlamaya eklenmez. */
  onRevisit?: (items: RevisitItem[]) => void;
  finishLabel?: string;
  /** One authorized screen at a time. The existing practice checkpoint owns the
   * answer, progression and return address. It has no exam reward or estimate. */
  guided?: {
    current: number; total: number; lead: ReactNode; tools: ReactNode; action: ReactNode;
  };
  lesson: PlayLesson;
  /**
   * Sinematik adım geçişi (5 Aralık 2026): yeni adım ilerleme yönünden kayarak gelir (`useStepEnter`). Yalnız yol
   * dersinde verilir; tur, ders sayfası ve fikstürler bugünkü gibi.
   */
  stepMotion?: boolean;
  /**
   * Canlı Defter Modu (28 Kasım 2026): anlatım ve kapanış adımları kelime kelime yazılır, vurgular fosforlu kalemle
   * çizilir; Gece / Defter görünümü ve hız bu cihazda saklanır. Yalnız yol dersinde verilir; verilmezse ders bugünkü
   * gibi (tur, ders sayfası, fikstürler). `autoplay: false` başlanmış derste (kaldığı yer, Tekrar incele, Dersi
   * tekrarla): metin tam açık gelir, isteyen "Tekrar oynat"a basar.
   */
  live?: LiveNotebookOptions | null;
  /**
   * Konu başı "Bu Derste Ne Öğreneceğiz?" ve konu sonu "Bu Konudan Aklında Kalsın" (28 Kasım 2026). Verilmezse
   * eski giriş kartı ve özet çizilir (tur, ders sayfası, fikstürler).
   */
  brief?: LessonBriefOptions | null;
  /** Kaynak düzeltme uyarısı (Faz 1-A §2.1): ilk adımda kart. Yoksa çizilmez. */
  sourceCorrection?: SourceCorrectionWarning | null;
  /**
   * Akıllı hoca uyarısı (31 Ekim 2026, Paket J3 #13): notta yanlış yazılmış evrensel formüller. Ders metni değil;
   * dersin ilk ekranında sarı kutu olarak çizilir.
   */
  noteWarnings?: readonly FormulaTypo[];
  /** Parça parça açılan ders: sonraki kavramlar hâlâ yazılıyor (18 Ekim 2026). */
  building?: boolean;
  /** Yazımı süren kavramların adları. */
  upcoming?: string[];
  /** İlerleme çubuğunun altında duran küçük denetimler ("N kaynak"). */
  toolbar?: ReactNode;
  /** Oturumun kaynak belgeleri. Sayfa ön izlemesi bunlardan açılır. */
  sourceDocs?: SourceDocRef[];
  /** Hazırlığın dili. Tekrar sorusu bu dilde yeniden kurulur. */
  language?: MaterialLanguage;
  /** Kaçırılan bölüm indeksleri. Metin sunucuda dersin kendisinden kurulur. */
  onFinish?: (
    missedSectionIndexes?: number[],
    lessonAnswers?: Record<string, LessonCheckAnswer>,
    retryAnswers?: Record<string, LessonCheckAnswer>,
  ) => void | Promise<unknown>;
  onClose?: () => void;
  closeHref?: string;
  /** Yol ve kapıyla aynı süre (`activityMinutes`). Varsa okuma süresi yeniden hesaplanmaz. */
  plannedMinutes?: number | null;
  /**
   * Yazarın ekran planı. 29 Ekim 2026'dan beri sayaç bunu OKUMAZ (plan ekran sayar, adım listesi
   * değil; "2/7" sonra "3/9" oluyordu); akış kayıt amaçlı duruyor, eski sekme etkilenmesin. 3 Kasım'da tahmini
   * payda ("1 / ~8") için yeniden okundu, 6 Kasım 2026'da (Paket 4) yine bırakıldı: bileşen bu prop'u okumaz.
   */
  plannedScreens?: number | null;
  /** Ana yazım bitti (3 Kasım 2026): sona bekleme kartı konmaz; ekler gelirse sona eklenir. */
  writingDone?: boolean;
  /**
   * İlk ekranın anlatımı gösteriliyor, sorusu yazılıyor ya da denetleniyor (5 Aralık 2026, "önce dene" kalktı):
   * beklerken çözüm incelenebilir. Notlandırma özgün ekran kimliğinde kalır.
   */
  previewPending?: boolean;
  listenFirst?: boolean;
  /** Sunucu notlandırması. Yoksa (eski paket) istemci notlar. */
  gradeCheck?: (
    sectionIndex: number,
    answer: LessonCheckAnswer,
    variant?: CheckGradeVariant,
  ) => Promise<GradeCheckResult>;
  /**
   * Adımı farklı anlat (10 Kasım 2026): verilirse her anlatım adımının altında "🔄 Farklı anlat" düğmesi çıkar.
   * İstek çağıran yerde (yaşam döngüsü kancası) atılır; bileşen yalnız sonucu çizer.
   */
  onReexplain?: ReexplainHandler;
  /** Faz 4: ücretsiz hesapta "Ücretsiz deneme: X/10" rozeti (abonede null). */
  reexplainBadge?: string | null;
}) {
  // P10 (ui.v2.sik): ekran okuyucu durumu yalnız bayrak açıkken (kapalıyken DOM aynı).
  const sik = useUiScopeOnPage("sik");
  // Kaynak düzeltme kartı formül kutusundaki aynı satırı ikinci kez göstermesin.
  const shownNoteWarnings = sourceCorrection
    ? noteWarnings.filter((warning) => !allCorrections(sourceCorrection).some((item) => correctionKey(warning.found) === correctionKey(item.documentClaim)))
    : noteWarnings;
  const play = useMemo(() => toPlayV3(lesson), [lesson]);
  /** V2 görünümü: tekrar soruları, okuma süresi ve eski yardımcılar bunu okur (ekran i = bölüm i). */
  const view = useMemo(() => v3ToV2(play as LessonV3), [play]);
  // Konu başı ve sonu (28 Kasım 2026): dersin kendi verisinden; yazım sürerken gelecek kavramların adı hedef olur.
  const briefOn = Boolean(brief);
  const [position] = useState<LessonPosition | null>(() => building || !positionKey ? null : readPosition(positionKey) ?? interruptedLesson(positionKey));
  const briefAuto = position?.preface ?? brief?.autoOpen ?? false;
  const briefData = useMemo((): LessonBrief | null => {
    if (!briefOn) return null;
    const data = lessonBrief(play as Parameters<typeof lessonBrief>[0]);
    if (!building || data.goals.length >= 4) return data;
    const known = new Set(data.goals.map((goal) => goal.title.toLocaleLowerCase("tr")));
    const extra = upcoming
      .filter((name) => name.trim() && !known.has(name.trim().toLocaleLowerCase("tr")))
      .map((name) => ({ title: name.trim(), detail: null }));
    return { ...data, goals: [...data.goals, ...extra].slice(0, 4) };
  }, [briefOn, play, building, upcoming]);
  const prefaceOn = Boolean(briefData && briefHasPreface(briefData));
  // Kapanış kartı yalnız ders yazılınca (özet sonda gelir): yazım sürerken kart bekleme kartının önüne düşmesin.
  const closingPoints =
    briefData && briefHasClosing(briefData) && (!building || (play.summary?.length ?? 0) > 0) ? briefData.remember : null;
  const base = useMemo(
    () =>
      buildSteps(play, view, building, {
        preface: prefaceOn ? { auto: briefAuto } : null,
        closing: closingPoints,
      }),
    [play, view, building, prefaceOn, briefAuto, closingPoints],
  );
  // Şekil kartının yeri (29 Ekim 2026, Paket H): adımın sayfası değil konunun şekil sayfaları.
  // Kart, şekil ekindeki değeri ya da etiketi anan ekranda ve ders başına sayfa başına bir kez.
  const figurePlan = useMemo(
    () =>
      planFigureSources(
        base.flatMap((step) =>
          step.kind === "section" ? [{ source: step.source, blocks: step.blocks, sectionIndex: step.sectionIndex }] : [],
        ),
        sourceDocs,
      ),
    [base, sourceDocs],
  );
  // "Kaynak notu gör" (29 Kasım 2026): konunun kaynak sayfaları; belgesiz ve hazır müfredat dersinde boş, düğme yok.
  const noteTargets = useMemo(() => sourceNoteTargets(sourceDocs), [sourceDocs]
  );
  // Ön yayımın giriş kartı son pakette kalkabilir. Öğrencinin okuma
  // tercihini ekrana bağla, soru konumunu ya da yanıt dizisini değiştirme.
  const [readingOpener, setReadingOpener] = useState(() => {
    if (position || !positionKey) return position?.readingOpener === true;
    try { return sessionStorage.getItem(positionKey + ":opener") === "1"; }
    catch { return false; }
  });
  const [cursor, setIndex] = useState(position?.index ?? 0);
  const index = readingOpener ? Math.max(0, base.findIndex(s => s.kind === "section" && s.sectionIndex === 0)) : cursor;
  // Sabit üst çubuk içeriği örtmesin: yüksekliği (mobilde iki satır) --als-top-h olarak yayınlanır,
  // adım değişince ders, yeni adımın başı çubuğun hemen altında olacak şekilde yukarı kaydırılır.
  const rootRef = useRef<HTMLElement>(null);
  const topRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    const top = topRef.current;
    if (!root || !top) return;
    const publish = () => root.style.setProperty("--als-top-h", `${Math.ceil(top.getBoundingClientRect().height)}px`);
    publish();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(publish);
    observer.observe(top);
    return () => observer.disconnect();
  }, []);
  // Formül yazı tipleri ders açılır açılmaz istenir: ilk formül kartı geldiğinde harfler görünmez kalıp yalnız √ çizilmesin
  // (KaTeX `font-display: block`; Faz 9, 20 Kasım 2026, `math-fonts.ts`).
  useEffect(() => {
    warmMathFonts();
  }, []);
  const [picked, setPicked] = useState<number | null>(position?.picked ?? null);
  const [revealed, setRevealed] = useState(Boolean(position?.gradeResult));
  const [gradeResult, setGradeResult] = useState<GradeCheckResult | null>(position?.gradeResult ?? null);
  // Alt geri bildirim paneli ("Harika! / Devam et") açıklamanın altını örtmesin: yüksekliği --als-fb-h olarak yayınlanır
  // (CSS bu kadar alt boşluk ve kaydırma payı bırakır); cevap açılınca açıklama panelin üstünde kalacak kadar kaydırılır.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || (!revealed && !gradeResult?.unmeasured)) return;
    const bar = root.querySelector<HTMLElement>(".als-feedback");
    if (!bar) return;
    const publish = () => root.style.setProperty("--als-fb-h", `${Math.ceil(bar.getBoundingClientRect().height)}px`);
    publish();
    // "Farklı anlat" satırı açıklamanın altında ve çubuğun hemen üstünde (29 Kasım 2026): çubuk onu örtüyordu; varsa
    // kaydırma hedefi o satır, yoksa son açıklama.
    const explain = root.querySelectorAll<HTMLElement>(".als-explain");
    const target = root.querySelector<HTMLElement>(".als-reexplain") ?? explain[explain.length - 1];
    if (target && typeof target.scrollIntoView === "function") {
      const r = target.getBoundingClientRect();
      if (r.bottom > window.innerHeight - bar.getBoundingClientRect().height) target.scrollIntoView({ block: "nearest" });
    }
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
    observer?.observe(bar);
    return () => {
      observer?.disconnect();
      root.style.removeProperty("--als-fb-h");
    };
  }, [revealed, gradeResult, index]);
  const [solutionShown, setSolutionShown] = useState(position?.solutionShown ?? false);
  const [written, setWritten] = useState(position?.written ?? "");
  const [recallDraft, setRecallDraft] = useState("");
  const [grading, setGrading] = useState(false);
  // Aynı soruya geri dönülse bile eski isteğin sonucu yeni denemeye ait değildir.
  const pendingGrade = useRef<symbol | null>(null);
  useLayoutEffect(() => () => { pendingGrade.current = null; }, []);
  const [advancing, setAdvancing] = useState(false);
  // Kıvılcım girilen adıma bağlı: o adımın başında durur, geri dönülünce görünmez.
  const [spark, setSpark] = useState<{ text: string | null; token: number; forIndex: number }>({ text: null, token: 0, forIndex: -1 });
  const [revisit, setRevisit] = useState<RevisitMarks>(position?.revisit ?? {});
  /** Yanlış cevaplanan bölümlerin sırası — tekrar kuyruğunu bunlar doğurur. */
  const [missed, setMissed] = useState<number[]>(position?.missed ?? []);
  const [lessonAnswers, setLessonAnswers] = useState<Record<string, LessonCheckAnswer>>(position?.lessonAnswers ?? {});
  const [retryAnswers, setRetryAnswers] = useState<Record<string, LessonCheckAnswer>>(position?.retryAnswers ?? {});
  /** grade-check primary yanıtındaki sealed retry — paket önceden taşımaz. */
  const [serverRetries, setServerRetries] = useState<Record<string, PublicSectionCheck>>(position?.serverRetries ?? {});
  const [ungradable, setUngradable] = useState(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  // "Ders özeti" penceresi: önsöz derste her an yeniden açılır (28 Kasım 2026).
  const [briefOpen, setBriefOpen] = useState(false);
  const briefDialogRef = useRef<HTMLDivElement | null>(null);
  const briefHeadingId = useId();
  const briefDialogHeadingId = useId();
  const closeDialogRef = useRef<HTMLDivElement | null>(null);
  const mathTopicHint = play.title ?? "";
  const reduceMotion = useReducedMotion();
  // Canlı Defter (28 Kasım 2026): tercihler hep okunur (kanca sırası sabit), yalnız canlı modda kullanılır.
  const liveOn = Boolean(live);
  const livePrefs = useLivePrefs(live?.preferPaper ?? live?.autoplay);
  const night = liveOn && livePrefs.look === "gece";
  const liveScopeRef = useRef<HTMLDivElement | null>(null);
  useStepEnter(() => [liveScopeRef.current], index, stepMotion);
  const livePenRef = useRef<HTMLSpanElement | null>(null);
  const lessonStars = prepStars("lesson", null, null);
  const knownMinutes = typeof plannedMinutes === "number" && plannedMinutes > 0 ? plannedMinutes : null;
  const computedMinutes = activityDurationMinutes("lesson", {
    known: knownMinutes,
    readingMinutes: knownMinutes ? null : honestReadingMinutes(view),
  });
  // Oturum boyunca sabit payda ve süre (29 Ekim 2026, Paket H): ilk mühürlü değer kilitlenir;
  // sonradan payload büyüse (onarım, tazeleme, grade-check) "/ N" ve "~N dk" değişmez. Yazım
  // sürerken ikisi de gösterilmez — toplam gerçekten bilinmiyor. Tekrar oturumu yeniden hesaplar.
  const lockedTotalRef = useRef<number | null>(null);
  const lockedMinutesRef = useRef<number | null>(null);
  useEffect(() => {
    if (building) return;
    if (lockedTotalRef.current == null) lockedTotalRef.current = base.length;
    if (lockedMinutesRef.current == null) lockedMinutesRef.current = computedMinutes;
  }, [building, base.length, computedMinutes]);
  // Ana yazım bittiyse (writingDone, 4 Kasım 2026 canlı: rozet ekler sürerken 49+ sn "hazırlanıyor" kaldı) süre ve
  // toplam bilinir: yazılan ekranlar gösterilir; kilit yine ders mühürlenince konur (ekler ekran ekleyebilir).
  const writing = building && !writingDone;
  // Planlanan süre (yol dersinin oturum süresi) baştan bilinir: yazım sürerken de gösterilir (29 Kasım 2026, canlı test:
  // ders açıldıktan sonra üstteki rozet uzun süre "Hazırlanıyor" kalıyordu).
  const readingMinutes: number | null = writing ? knownMinutes : building ? computedMinutes : (lockedMinutesRef.current ?? computedMinutes);
  // Payda yalnız mühürlü derste (6 Kasım 2026, Paket 4): ders `building` iken — ana yazım bitmiş olsa bile, ekler
  // ekran ekleyebilir — sayaç çıplak "Adım N", çubuk belirsiz. Ders mühürlenince ilk gerçek toplam kilitlenir.
  // Bekleme kartı (3 Kasım 2026): ana yazım bittiyse ya da öğrenci uzayan beklemede "okuduklarımla bitir" dediyse yok.
  const [gaveUpWaiting, setGaveUpWaiting] = useState(false);
  const waitingStep = showsWaitStep(building, writingDone, gaveUpWaiting);
  // 8 sn bekçisi: bekleme kartı bundan uzun açık kalmaz; öğrenciye çıkış sunulur.
  const [waitLate, setWaitLate] = useState(false);
  const steps = useMemo(() => {
    // Yazım sürerken son adım bekleme kartı; tekrar kuyruğu ders bitince gelir.
    if (waitingStep) return [...base, { kind: "building", heading: upcoming[0] ?? "Sıradaki bölüm" } as Step];
    const retries = missed
      .map((sectionIndex) => {
        const section = view.sections[sectionIndex] as
          | (LessonV2["sections"][number] & { retryCheck?: PublicSectionCheck })
          | undefined;
        if (!section?.check) return null;
        // Sunucunun primary notlandırmada verdiği sealed retry.
        // Eski paket: lesson.retryCheck veya istemcide answerIndex ile legacy.
        const fromServer = serverRetries[String(sectionIndex)];
        const fromLegacyPayload = section.retryCheck;
        const legacyClient =
          !fromServer &&
          !fromLegacyPayload &&
          typeof (section.check as { answerIndex?: number }).answerIndex === "number"
            ? reviewGateQuestion(
                section.check as NonNullable<LessonV2["sections"][number]["check"]>,
                language,
                section.body,
              )
            : null;
        const retryCheck = fromServer ?? fromLegacyPayload ?? legacyClient ?? section.check;
        // Sunucu varyantı yoksa (eski istemci yolu) primary ile notlanır.
        const variant: CheckGradeVariant =
          fromServer || fromLegacyPayload || legacyClient ? "retry" : "primary";
        return {
          kind: "retry" as const,
          heading: section.heading,
          check: retryCheck,
          sectionIndex,
          variant,
        } satisfies Step;
      })
      .filter((s): s is Extract<Step, { kind: "retry" }> => s !== null);
    if (!retries.length) return base;
    const distinct = retries.some((retry) => {
      const primary = view.sections[retry.sectionIndex]?.check;
      if (!primary) return false;
      return isDistinctRetryVariant(primary, retry.check);
    });
    return [
      ...base,
      { kind: "review-gate", count: retries.length, distinct } as Step,
      ...retries,
    ];
  }, [base, missed, view, language, serverRetries, waitingStep, upcoming]);

  useEffect(() => {
    if (!positionKey || !steps.length) return;
    if (building) {
      // Önizlemenin sıra numarası son sürümde değişebilir. Yanıt veya not taşıma.
      try {
        if (readingOpener) sessionStorage.setItem(positionKey + ":opener", "1");
        else sessionStorage.removeItem(positionKey + ":opener");
      } catch { /* Depolama isteğe bağlı. */ }
      return;
    }
    if (index >= steps.length) {
      setIndex(steps.length - 1);
      return;
    }
    const snapshot: LessonPosition = {
      index, readingOpener, preface: briefAuto, revisit, missed, lessonAnswers, retryAnswers, serverRetries, picked, written, solutionShown,
      gradeResult: revealed && !grading && !ungradable ? gradeResult : null,
    };
    try {
      sessionStorage.setItem(positionKey, JSON.stringify(snapshot));
      sessionStorage.removeItem(positionKey + ":opener");
    } catch { /* Gizli sekmede depolama kapalı olabilir. */ }
    // Üretilen tekrar sorusunun şıkları ana sorunun şıklarıyla aynı sırada olmayabilir.
    if (index >= base.length) return forgetInterruptedLesson(positionKey);
    return watchLessonCredits(positionKey, snapshot);
  }, [positionKey, building, grading, steps.length, base.length, index, readingOpener, briefAuto, revisit, missed, lessonAnswers, retryAnswers,
      serverRetries, picked, written, solutionShown, revealed, ungradable, gradeResult]);

  const counter = lessonStepCounter({ index, writtenSteps: base.length, building, lockedTotal: lockedTotalRef.current });
  const progressMax = guided?.total ?? counter.max;
  const progressNow = guided?.current ?? counter.now;
  const progressRatio = progressNow / progressMax;

  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;
  // Aynı kavramın yalnızca açılmış anlatımını ve örneğini kullan. Yarım kalan
  // adımın kontrolü, notu ve sırası bu kısa okuma sırasında değişmez.
  const recap = useMemo(
    () => onRevisit && !guided && !building ? lessonRevisit(play, revisit) : [],
    [onRevisit, guided, building, play, revisit],
  );
  function markUncertain(sectionIndex: number) {
    setRevisit(previous => {
      const mark = previous[sectionIndex];
      return mark?.status === "correct" ? { ...previous, [sectionIndex]: { ...mark, uncertain: true } } : previous;
    });
  }
  // Canlı Defter: anlatım ve kapanış adımları yazılır; önsöz, tekrar kapısı ve bekleme kartı yazılmaz.
  const liveTypeable = liveOn && (step.kind === "section" || step.kind === "summary");
  // Yeni sayfayı yazım kancasından önce hizala. Bekleme kartı aynı sıra numarasında
  // anlatıma dönüşebilir. Öğrencinin aynı sayfadaki kaydırmasına dokunma.
  const stepKey = `${index}:${step.kind}`;
  const shownStep = useRef(stepKey);
  useLayoutEffect(() => {
    if (shownStep.current === stepKey) return;
    shownStep.current = stepKey;
    const root = rootRef.current;
    if (!root) return;
    if (liveOn && livePrefs.look === "defter" && liveScopeRef.current && index > 1 && step.kind !== "summary") {
      // Önsözden sonraki ilk sayfada araçları koru. Sonraki sayfayı sabit çubuğun altından başlat.
      const height = Math.ceil(topRef.current?.getBoundingClientRect().height ?? 0);
      root.style.setProperty("--als-top-h", height + "px");
      liveScopeRef.current.scrollIntoView?.({ block: "start", inline: "nearest", behavior: "instant" });
    } else if (root.getBoundingClientRect().top < 0) {
      if (liveOn) root.scrollIntoView?.({ block: "start", behavior: "instant" });
      else root.scrollIntoView?.({ block: "start" });
    }
  }, [stepKey, liveOn, livePrefs.look, index, step.kind]);
  const liveWriting = useLiveWriting(liveScopeRef, livePenRef, {
    enabled: liveOn,
    stepKey,
    typeable: liveTypeable,
    autoplay: live?.autoplay ?? false,
    speed: livePrefs.speed,
    reducedMotion: Boolean(reduceMotion),
  });
  const onWaitStep = step.kind === "building";
  useEffect(() => {
    if (!onWaitStep) {
      setWaitLate(false);
      return;
    }
    const timer = setTimeout(() => setWaitLate(true), LESSON_WAIT_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [onWaitStep]);
  const rawCheck =
    step.kind === "section" ? step.check : step.kind === "retry" ? step.check : undefined;
  // Kayıtlı derslerde şık harfi ("A) …") ve kökün başındaki hedef süre satırı ekranda ayrılır (eski kayıtlar dahil).
  const timed = rawCheck?.prompt ? splitTargetTime(rawCheck.prompt) : { seconds: null, prompt: "" };
  const check = rawCheck
    ? ({
        ...rawCheck,
        prompt: rawCheck.prompt ? timed.prompt : rawCheck.prompt,
        ...(Array.isArray(rawCheck.options) ? { options: stripOptionLetters(rawCheck.options) } : {}),
      } as typeof rawCheck)
    : undefined;
  const targetChip = timed.seconds ? (
    <p className="als-time-chip">
      <EmojiIcon emoji="⏱" /> Hedef süre: {timed.seconds} sn
    </p>
  ) : null;
  const mustAnswer = Boolean(check) && !revealed;
  // İlk ekranın sorusu hazırlanıyor (5 Aralık 2026): anlatım okunur, soru gelince ekranın sonunda açılır; ilerlenmez.
  const questionPending = building && previewPending && step.kind === "section" && step.sectionIndex === 0 && !check;
  const beforeCheck = step.kind === "section" ? splitAtCheck(step.blocks).before : [];
  const inlineExample = beforeCheck.find(b => b.type === "example");
  // Yalnız yayımlanmış öğretim. "Önce dene" sorusunun arkasını,
  // bir sonraki kavramı veya bir kontrolün yanıtını öne çekme.
  const [first, adjacent] = play.screens;
  const upcomingExample = readingOpener && !inlineExample && !check && adjacent &&
    adjacent.concept && adjacent.concept === first?.concept &&
    adjacent.source?.file === first.source?.file && adjacent.source?.page === first.source?.page
    ? splitAtCheck(adjacent.blocks).before.find(b => b.type === "example") : undefined;
  const spoken = listenFirst && step.kind === "section" && !step.checkFirst
    ? (upcomingExample ? [...beforeCheck, upcomingExample] : beforeCheck).flatMap(b => {
        if (b.type === "text") return [b.text];
        if (b.type !== "example") return [];
        return readingOpener ? [b.example.prompt, b.example.solution] : [b.example.prompt];
      }).join(" ").trim()
    : "";
  // Yalnız açılmış öğretim. Önce dene sorusunu ve yanıtını asla plana sokma.
  const hasVoiceText = step.kind === "summary" ? !!step.points.length :
    step.kind === "section" && (revealed ? step.blocks : beforeCheck).some(block =>
      block.type === "text" || block.type === "example" ||
      (block.type === "diagram_card" && (block.diagramKind === "timeline" || block.diagramKind === "process_network")));
  const localVoice = useLocalNotebookVoice(!guided && !(building && spoken) && liveTypeable && language === "tr" && hasVoiceText);
  const voice = useNotebookVoice(
    localVoice && !briefOpen && !closeConfirmOpen && !grading &&
      !(step.kind === "section" && step.checkFirst && !revealed),
    [stepKey, live?.autoplay, revealed, readingOpener, "heading" in step ? step.heading : "", step.kind === "section" ? step.body : ""].join(":"),
    liveWriting.beginNarration,
    positionKey && !building ? positionKey + ":voice:" + stepKey + (revealed ? ":after" : ":before") : undefined,
  );
  const presentation = check ? checkPresentation(check) : null;
  const tf = check && presentation === "trueFalse" ? trueFalseIndexes(check.options ?? []) : null;
  const answerIndex =
    gradeResult?.answerIndex ??
    ("answerIndex" in (check ?? {}) ? (check as { answerIndex?: number }).answerIndex : undefined);
  const correct = Boolean(
    check &&
      revealed &&
      !ungradable &&
      (gradeResult
        ? gradeResult.correct || gradeResult.half
        : picked != null && answerIndex != null && picked === answerIndex),
  );
  const hasVerdict = Boolean(check && revealed && !ungradable && (gradeResult || answerIndex != null));
  const repair = step.kind === "section" && hasVerdict && !correct && !gradeResult?.unmeasured
    ? gradeResult?.repairExample : undefined;
  const canSkip = mustAnswer && !guided && !building && !!onFinish && !!onRevisit && !grading && !advancing &&
    ((step.kind === "section" && !lessonAnswers[step.sectionIndex]) ||
      (step.kind === "retry" && !retryAnswers[step.sectionIndex]));

  function resetAnswer() {
    pendingGrade.current = null;
    setPicked(null);
    setRevealed(false);
    setSolutionShown(false);
    setWritten("");
    setRecallDraft("");
    setGradeResult(null);
    setGrading(false);
    setUngradable(false);
  }

  function go(nextIndex: number) {
    if (positionKey) forgetInterruptedLesson(positionKey);
    setReadingOpener(false);
    setIndex(nextIndex);
    resetAnswer();
  }

  // Mikro-ilerleme kıvılcımı (7 Kasım 2026): tuzak ya da formül içeren adım bitince, son adıma girince kısa bir cümle.
  function sparkFor(current: Step, nextIndex: number) {
    const blocks = current.kind === "section" ? current.blocks : [];
    const text = lessonSpark({
      hadTrap: blocks.some((block) => block.type === "exam_trap_card"),
      hadFormula: blocks.some((block) => block.type === "formula"),
      enteringLast: nextIndex === steps.length - 1 && steps.length > 1,
    });
    if (text) setSpark((previous) => ({ text, token: previous.token + 1, forIndex: nextIndex }));
  }

  async function finishLesson() {
    if (advancing || grading) return;
    setAdvancing(true);
    // Kayıt düşerse ya da asılı kalırsa düğme kilitli kalmasın; çift kaydı `finish` kendisi engeller.
    const unlock = window.setTimeout(() => setAdvancing(false), ADVANCE_UNLOCK_MS);
    try {
      onRevisit?.(recap);
      await onFinish?.(missed, lessonAnswers, retryAnswers);
    } catch {
      // Hata bildirimi `onFinish`in işi; burada yalnız kilit açılır.
    } finally {
      window.clearTimeout(unlock);
      setAdvancing(false);
    }
  }

  async function next() {
    // Bekleme kartında ilerlenmez: sıradaki kavram gelince kart onun yerini alır.
    if (step.kind === "building" || advancing) return;
    if (questionPending) {
      // Bu bir okuma isteği. Bekleyen soru ne cevaplanmış ne de
      // atlanmış sayılır. Yeni blok gelince çözüm burada açılır.
      setReadingOpener(true);
      return;
    }
    if (last) return finishLesson();
    sparkFor(step, index + 1);
    go(index + 1);
  }

  function back() {
    if (index > 0) {
      go(index - 1);
      return;
    }
    setCloseConfirmOpen(true);
  }

  function requestClose() {
    setCloseConfirmOpen(true);
  }

  function confirmClose() {
    setCloseConfirmOpen(false);
    if (onClose) {
      onClose();
      return;
    }
    if (closeHref && typeof window !== "undefined") {
      window.location.assign(closeHref);
    }
  }

  useEffect(() => {
    if (!closeConfirmOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = closeDialogRef.current;
    const focusable = dialog?.querySelector<HTMLElement>("button.als-cta, button");
    focusable?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setCloseConfirmOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [closeConfirmOpen]);

  // "Ders özeti" penceresi: Esc kapatır, açılınca "Derse dön"e odaklanır, kapanınca odak düğmeye döner.
  useEffect(() => {
    if (!briefOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    // Kaydırmadan odaklan: telefonda pencere en alta kayıp başlığı gizlemesin.
    briefDialogRef.current?.querySelector<HTMLElement>("button.als-cta")?.focus({ preventScroll: true });
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setBriefOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [briefOpen]);

  function markMissed(sectionIndex: number) {
    if (sectionIndex < 0 || missed.includes(sectionIndex)) return;
    setMissed((prev) => [...prev, sectionIndex]);
  }

  function editAnswer(value: string) {
    // Öğrenci metni kendi düzenler. Önceki değerlendirmenin ipucu ve ileri
    // düğmesi, değişen yanıt henüz gönderilmeden onun sonucu gibi görünmesin.
    setWritten(value);
    if (gradeResult?.unmeasured) {
      setGradeResult(null);
      setUngradable(false);
    }
  }

  async function submitCheck(answer: LessonCheckAnswer) {
    if (!check || revealed || grading || pendingGrade.current) return;
    if (canSkip && answer.text) {
      const request = lessonRequest(answer.text);
      if (request === "skip" || request === "listen") return next();
    }
    const sectionIndex =
      step.kind === "section"
        ? step.sectionIndex
        : step.kind === "retry"
          ? step.sectionIndex
          : -1;
    const variant: CheckGradeVariant =
      step.kind === "retry" ? step.variant : "primary";
    const recordAnswer = () => {
      if (sectionIndex < 0) return;
      const save = step.kind === "retry" ? setRetryAnswers : setLessonAnswers;
      save(prev => ({ ...prev, [String(sectionIndex)]: answer }));
    };

    const hasClientAnswer =
      typeof (check as { answerIndex?: number }).answerIndex === "number" ||
      typeof (check as { answer?: string }).answer === "string" ||
      Boolean((check as { expectedPoints?: string[] }).expectedPoints?.length);

    // Sunucu yolu: hem bölüm hem tekrar. Sızdırılmış pakette answerIndex yok.
    if (gradeCheck && sectionIndex >= 0) {
      const request = Symbol();
      pendingGrade.current = request;
      // Yanıt gelmeden kredi penceresine geçilebilir. Seçim yalnız bu oturumun taslağıdır.
      // Not, yanlış ve bitirme kaydı ancak sunucu değerlendirdikten sonra yazılır.
      if (typeof answer.pick === "number") setPicked(answer.pick);
      setGrading(true);
      setUngradable(false);
      setGradeResult(null);
      try {
        const result = await gradeCheck(sectionIndex, answer, variant);
        if (pendingGrade.current !== request) return;
        if (typeof result?.correct !== "boolean") throw new Error("grade_failed");
        setGradeResult(result);
        if (result.unmeasured) return;
        recordAnswer();
        if (onRevisit && rawCheck) {
          setRevisit(prev => markRevisit(prev, sectionIndex, rawCheck.prompt, result, step.kind === "retry"));
        }
        // Oyunlaştırma (5 Aralık 2026): doğruda kısa ton, yanlışta tek alçak nota; kısmen doğruda ses yok.
        if (result.correct) feedback("correct");
        else if (!result.half) feedback("wrong");
        setRevealed(true);
        if (result.retryCheck && step.kind === "section") {
          setServerRetries((prev) => ({ ...prev, [String(sectionIndex)]: result.retryCheck! }));
        }
        // İlk deneme yanlışsa kuyruğa al; doğru tekrar yeniden kuyruğa almaz.
        if (step.kind === "section" && !result.correct && !result.half) {
          markMissed(sectionIndex);
        }
      } catch {
        if (pendingGrade.current !== request) return;
        // Bağlantı hatası yanıt sayılmaz. Taslak düzenlenebilir, çözüm kapalı kalır.
        setUngradable(true);
        setGradeResult({ correct: false, unmeasured: true, message: "Notlandırılamadı. Yeniden dene." });
      } finally {
        if (pendingGrade.current === request) {
          pendingGrade.current = null;
          setGrading(false);
        }
      }
      return;
    }

    // Sızdırılmış paket + gradeCheck yok: asla varsayılan Yanlış gösterme.
    if (!hasClientAnswer) {
      setUngradable(true);
      setGradeResult({ correct: false, message: "Notlandırılamadı. Yeniden dene." });
      setRevealed(true);
      if (typeof answer.pick === "number") setPicked(answer.pick);
      return;
    }

    // Eski paket: cevap istemcide.
    if (typeof answer.pick === "number") {
      recordAnswer();
      setPicked(answer.pick);
      setRevealed(true);
      feedback(answer.pick === (check as { answerIndex?: number }).answerIndex ? "correct" : "wrong");
      if (
        step.kind === "section" &&
        answer.pick !== (check as { answerIndex?: number }).answerIndex
      ) {
        markMissed(step.sectionIndex);
      }
      return;
    }

    const local = gradeSectionCheck({ ...check, explanation: check.explanation ?? "" } as SectionCheck, answer);
    setGradeResult(local);
    if (local.unmeasured) return;
    recordAnswer();
    setRevealed(true);
    if (!local.correct && !local.half && step.kind === "section") markMissed(step.sectionIndex);
  }

  function pick(optionIndex: number) {
    void submitCheck({ pick: optionIndex });
  }

  const closeControl = guided && closeHref ? (
    <a className="als-icon" href={closeHref} aria-label="Dersi kapat"><X className="h-4 w-4" aria-hidden /></a>
  ) :
    onClose || closeHref ? (
      <button type="button" className="als-icon" onClick={requestClose} aria-label="Dersi kapat"
        title={canSkip ? "Soruyu geç veya dersten çık" : undefined} aria-haspopup="dialog">
        <X className="h-4 w-4" aria-hidden />
      </button>
    ) : null;

  const sourcePreview = matchLessonSource(step.kind === "section" ? step.source : undefined, sourceDocs);
  const figureSource = step.kind === "section" ? (figurePlan.get(step.sectionIndex) ?? null) : null;

  const countLabel = guided ? progressNow + " / " + progressMax : progressLabel(
    counter,
    step,
    index - base.length,
    Math.max(0, steps.length - base.length - 1),
  );

  const stepSpark = spark.forIndex === index ? spark.text : null;
  const toolbarShown = Boolean(toolbar || noteTargets.length || (prefaceOn && step.kind !== "overview"));

  return (
    <article
      {...(night ? {} : studioScreen(
        step.kind === "summary" ? 22
          : step.kind === "building" ? 13
            : step.kind === "overview" && prefaceOn ? 14
              : liveOn ? 16 : 15
      ))}
      className={liveOn ? "als als-live" : "als"}
      ref={rootRef}
      onClickCapture={voice.active ? event => {
        const el = event.target;
        if (el instanceof Element && el.closest("button, a, input, textarea, summary") &&
          !el.closest(".lw-voice, .lw-look")) voice.stop();
      } : undefined}
      data-gorunum={liveOn ? livePrefs.look : undefined}
    >
      <header className="als-top" ref={topRef}>
        {index > 0 || onClose ? (
          <button type="button" className="als-icon" onClick={back} aria-label="Geri">
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
        ) : closeHref ? (
          <button type="button" className="als-icon" onClick={requestClose} aria-label="Geri">
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <span className="als-icon als-icon--ghost" aria-hidden />
        )}
        <div
          className="als-progress"
          role="progressbar"
          aria-valuenow={progressNow}
          aria-valuemin={1}
          // Yazım sürerken toplam bilinmiyor: payda yok, çubuk belirsiz.
          aria-valuemax={counter.indeterminate ? undefined : progressMax}
          aria-busy={counter.indeterminate || undefined}
          aria-label="Ders ilerlemesi"
        >
          <span className="als-progress-track">
            <motion.span
              className="als-progress-fill"
              initial={false}
              animate={{ scaleX: progressRatio }}
              transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 140, damping: 22 }}
            />
          </span>
        </div>
        <div className="als-top-meta">
          <p className="als-count" aria-live="polite">
            {/^\d+( \/ \d+)?$/.test(countLabel) ? <span className="als-count-label">Adım </span> : null}
            <span>{countLabel}</span>
            {!guided && readingMinutes != null ? <span className="als-minutes">~{readingMinutes} dk</span> : null}
          </p>
          {voice.controls}
          {!guided && <p
            className="als-stars"
            role="img"
            title={`Dersi bitirince ${lessonStars} yıldız kazanırsın`}
            aria-label={`Dersi bitirince ${lessonStars} yıldız kazanırsın`}
          >
            <Star className="h-3.5 w-3.5" aria-hidden />
            <span aria-hidden>{lessonStars}</span>
          </p>}
        </div>
        {closeControl ?? <span className="als-icon als-icon--ghost" aria-hidden />}
      </header>
      {voice.message && <p className="als-hint" role="status">{voice.message}</p>}
      {toolbarShown ? (
        <div className="als-toolbar">
          {prefaceOn && step.kind !== "overview" ? (
            <button type="button" className="als-brief-reopen" onClick={() => setBriefOpen(true)} aria-haspopup="dialog">
              <ListChecks className="h-4 w-4" aria-hidden />
              {BRIEF_COPY.reopen}
            </button>
          ) : null}
          {toolbar}
          {noteTargets.length ? (
            <SourceNotesButton targets={noteTargets} initialIndex={defaultSourceNoteIndex(noteTargets, figureSource ?? sourcePreview)} />
          ) : null}
        </div>
      ) : null}
      {/* Canlı Defter şeridi akışın içinde: düğme satırının altında, kıvılcımın üstünde; hiçbir şeyin üstüne binmez. */}
      {liveOn ? (
        <LiveControls
          phase={voice.active ? "static" : liveWriting.phase}
          speed={livePrefs.speed}
          look={livePrefs.look}
          onSpeed={livePrefs.setSpeed}
          onShowAll={liveWriting.showAll}
          onReplay={liveWriting.replay}
          onLook={livePrefs.setLook}
        />
      ) : null}
      {/* Adım kıvılcımı düğme satırıyla başlığın arasında kendi yerinde: hiçbir düğmenin ya da başlığın üstüne binmez. */}
      <LessonSpark text={stepSpark} token={spark.token} />
      {figureSource ? (
        <SourceFigureCard
          documentId={figureSource.documentId}
          page={figureSource.page}
          fileName={figureSource.fileName}
          hints={figureHintsFor(figureSource, sourceDocs)}
        />
      ) : null}

      {briefOpen && briefData ? (
        <div className="als-dialog-backdrop als-dialog-backdrop--brief" role="presentation" onClick={() => setBriefOpen(false)}>
          <div
            ref={briefDialogRef}
            className="als-dialog als-dialog--brief"
            role="dialog"
            aria-modal="true"
            aria-labelledby={briefDialogHeadingId}
            onClick={(event) => event.stopPropagation()}
          >
            {/* Kayan alan ile düğme şeridi ayrı: metin "Derse dön"ün altından ya da arkasından görünmez. */}
            <div className="als-dialog-body">
              <LessonPreface
                title={play.title}
                brief={briefData}
                minutes={readingMinutes}
                levelLabel={brief?.levelLabel}
                examMarks={lessonHasExamMarks(play)}
                night={night}
                headingId={briefDialogHeadingId}
                headingLevel={2}
                live={liveOn}
              />
              {recap.length > 0 && (!check || hasVerdict) ? <LessonRevisit items={recap} language={language} onUncertain={markUncertain} /> : null}
            </div>
            <div className="als-dialog-foot">
              <button type="button" className="als-cta" onClick={() => setBriefOpen(false)}>
                {BRIEF_COPY.backToLesson}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {closeConfirmOpen ? (
        <div
          className="als-dialog-backdrop"
          role="presentation"
          onClick={() => setCloseConfirmOpen(false)}
        >
          <div
            ref={closeDialogRef}
            className="als-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="als-close-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="als-close-title">Dersten çıkmak istiyor musun?</h2>
            <p>İlerlemen kaydedildi, kaldığın yerden devam edebilirsin.</p>
            <div className="als-dialog-actions">
              <button type="button" className="als-cta" onClick={() => setCloseConfirmOpen(false)}>
                Derse dön
              </button>
              {canSkip && (
                <button type="button" className="als-secondary" onClick={() => {
                  setCloseConfirmOpen(false);
                  void next();
                }}>
                  Soruyu geç · ölçülmez
                </button>
              )}
              <button type="button" className="als-secondary als-secondary--danger" onClick={confirmClose}>
                Çık
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {(() => {
        // checkFirst: soru gövdeden önce gösterilir (geri getirme / "önce
        // dene"). Görsel bir CSS ters çevirme (column-reverse) yerine gerçek
        // DOM sırası değişiyor — ekran okuyucu da soruyu önce duysun diye.
        const checkFirst = step.kind === "section" && Boolean(step.checkFirst);
        const slideRegion = (
          <>
      {step.kind === "review-gate" ? (
        <div className="als-slide">
          <p className="als-kicker">TEKRARLA</p>
          <h1 className="als-heading">Bitirmeden önce kısa tekrar</h1>
          <p className="als-body">{reviewGateLead(step.count, { distinct: step.distinct })}</p>
        </div>
      ) : null}

      {step.kind === "building" ? (
        <div className="als-slide als-building" role="status" aria-live="polite">
          <p className="als-kicker">HAZIRLANIYOR</p>
          <h1 className="als-heading">
            <RichBody text={step.heading} inline />
          </h1>
          <p className="als-body">
            {waitLate
              ? "Bu bölüm beklenenden uzun sürüyor; arkada yeniden deneniyor. İstersen okuduklarınla dersi bitirebilirsin."
              : "Öğretmenin bu bölümü yazıyor. Birkaç saniye içinde burada olacak."}
          </p>
          <span className="als-building-dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          {waitLate ? (
            <button
              type="button"
              className="als-primary"
              onClick={() => {
                setGaveUpWaiting(true);
                setIndex(Math.max(0, steps.length - 2));
              }}
            >
              Okuduklarımla bitir
            </button>
          ) : null}
        </div>
      ) : null}

      {step.kind === "retry" ? <p className="als-kicker">TEKRARLA</p> : null}

      {step.kind !== "review-gate" && step.kind !== "building" ? (
        <div className={step.kind === "overview" || step.kind === "section" ? "als-slide" : undefined}>
          {step.kind === "overview" && !prefaceOn ? (
            <p className="als-intro-meta">
              <span className="als-intro-tag">Ders</span>
              {/* Süre ana yazım bitince, adım sayısı yalnız mühürlü derste (ekler ekran ekleyebilir). */}
              {readingMinutes == null
                ? null
                : counter.indeterminate
                  ? `yaklaşık ${readingMinutes} dk`
                  : `yaklaşık ${readingMinutes} dk · ${progressMax} adım`}
            </p>
          ) : null}
          {step.kind === "section" && step.part ? (
            <p className="als-kicker als-part">
              <RichBody text={step.part.concept} topicHint={mathTopicHint} inline /> · {step.part.index}/{step.part.total}
            </p>
          ) : null}
          {index === 0 && brief?.autoOpen ? brief.opener : null}
          {step.kind === "overview" && prefaceOn && briefData ? (
            <LessonPreface
              title={step.heading}
              brief={briefData}
              minutes={readingMinutes}
              levelLabel={brief?.levelLabel}
              examMarks={lessonHasExamMarks(play)}
              night={night}
              headingId={briefHeadingId}
              live={liveOn}
            />
          ) : (
            <h1 className="als-heading" aria-live={guided ? "polite" : undefined}>
              <RichBody text={step.heading} topicHint={mathTopicHint} inline />
            </h1>
          )}
          {/* Başlanmış derste önsöz adım değil: yapay zekâ notu ilk adımda kalır (mağaza uyumluluğu). */}
          {index === 0 && prefaceOn && !briefAuto ? <AiNotice kind="lesson" className="als-ai-notice" /> : null}

          {index === 0 && sourceCorrection ? <SourceCorrectionCard warning={sourceCorrection} /> : null}
          {index === 0 && shownNoteWarnings.length ? <NoteWarnings warnings={shownNoteWarnings} /> : null}

          {step.kind === "overview" && !prefaceOn ? (
            <>
              {step.body ? <BoardBody text={step.body} topicHint={mathTopicHint} /> : null}
              <LessonPlan lesson={play} upcoming={upcoming} building={building} live={liveOn} />
            </>
          ) : null}

          {guided?.lead}
          {spoken && !localVoice && <Listen key={index} text={spoken} className="als-secondary als-listen" />}
          {/* LessonV3: bloklar dizideki sırayla. "Önce dene"de sorudan sonrakiler, değilse sorudan öncekiler. */}
          {step.kind === "section" ? (
            <LessonBlocks
              blocks={step.checkFirst ? splitAtCheck(step.blocks).after : beforeCheck}
              expandExample={!!guided || (readingOpener && !step.checkFirst)}
              source={step.source}
              topicHint={mathTopicHint}
              idBase={`als-d-${index}`}
              narrating={voice.active}
              live={liveOn}
            />
          ) : null}

          {upcomingExample?.type === "example" && <LiveWords on={voice.active}><ExampleBlock example={upcomingExample.example} topicHint={mathTopicHint} expand /></LiveWords>}
          {step.kind === "example" ? (
            <>
              {step.givens?.length ? (
                <>
                  <h2 className="als-subhead">Verilenler</h2>
                  <ul className="als-list">
                    {step.givens.map((given) => (
                      <li key={given}>
                        <RichBody text={given}  topicHint={mathTopicHint} />
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="als-body">
                  <RichBody text={step.prompt}  topicHint={mathTopicHint} />
                </p>
              )}
              {step.unknown ? (
                <>
                  <h2 className="als-subhead">İstenen</h2>
                  <p className="als-body">
                    <RichBody text={step.unknown}  topicHint={mathTopicHint} />
                  </p>
                </>
              ) : null}
              {solutionShown ? (
                (() => {
                  const stepTexts = (step.steps ?? []).filter(
                    (item) => !isPromptEcho(item, step.prompt),
                  );
                  const shown = displaySolution(step.solution, step.prompt);
                  if (!shown && !stepTexts.length && !step.result) {
                    return (
                      <p className="text-sm text-[var(--cp-muted)]">
                        Bu örnek için ayrı bir çözüm metni yok.
                      </p>
                    );
                  }
                  return (
                    <div className="als-solution">
                      <span className="als-tag">Çözüm</span>
                      {stepTexts.length ? (
                        <ol className="als-list">
                          {stepTexts.map((item, stepIndex) => (
                            <li key={item}>
                              {stepIndex + 1}. <RichBody text={item}  topicHint={mathTopicHint} />
                            </li>
                          ))}
                        </ol>
                      ) : shown ? (
                        <BoardBody text={shown} className="als-solution-body"  topicHint={mathTopicHint} />
                      ) : null}
                      {step.result ? (
                        <p>
                          <strong>Sonuç: </strong>
                          <RichBody text={step.result}  topicHint={mathTopicHint} />
                        </p>
                      ) : null}
                    </div>
                  );
                })()
              ) : (
                <button
                  type="button"
                  className="als-secondary"
                  onClick={() => setSolutionShown(true)}
                >
                  Önce kendin dene, sonra sonucu göster
                </button>
              )}
            </>
          ) : null}

          {step.kind === "recall" ? (
            <div className="als-recall">
              <p className="als-body">
                <RichBody text={step.prompt}  topicHint={mathTopicHint} />
              </p>
              <label className="als-recall-label" htmlFor={`als-recall-${index}`}>
                Önce kendin yaz
              </label>
              <textarea
                id={`als-recall-${index}`}
                className="als-recall-input"
                value={recallDraft}
                placeholder="Cevabını düşün, sonra çözümü aç."
                onChange={(event) => setRecallDraft(event.target.value)}
              />
              {solutionShown ? (
                <div className="als-solution">
                  <span className="als-tag">Çözüm</span>
                  <BoardBody text={step.solution} className="als-solution-body"  topicHint={mathTopicHint} />
                </div>
              ) : (
                <button
                  type="button"
                  className="als-secondary"
                  onClick={() => setSolutionShown(true)}
                >
                  Çözümü göster
                </button>
              )}
            </div>
          ) : null}

          {step.kind === "mistake" ? (
            <div className="als-mistake">
              <p className="als-mistake-claim">
                <span className="als-tag als-tag--warn">Yanlış</span>
                {" · "}
                <RichBody text={step.claim}  topicHint={mathTopicHint} />
              </p>
              <p className="als-mistake-fix">
                <span className="als-tag als-tag--ok">Doğrusu</span>
                {" · "}
                <RichBody text={step.correction}  topicHint={mathTopicHint} />
              </p>
            </div>
          ) : null}

          {step.kind === "summary" ? (
            <>
              {step.closing ? (
                <LessonClosing
                  points={step.points}
                  cramHref={brief?.cramHref}
                  cramCost={brief?.cramCost}
                  topicHint={mathTopicHint}
                  live={liveOn}
                />
              ) : step.points.length ? (
                <LiveWords on={liveOn}>
                  <ul className="als-list">
                    {step.points.map((point) => (
                      <li key={point}>
                        <RichBody text={point}  topicHint={mathTopicHint} />
                      </li>
                    ))}
                  </ul>
                </LiveWords>
              ) : null}
              {!guided && !building && step.points.length > 0 ? (
                <OfflineSave entry={{ kind: "summary", title: play.title, lines: step.points }} />
              ) : null}
              {step.next.length ? (
                <>
                  {step.points.length ? (
                    <h2 className="als-subhead">
                      Sırada ne var
                      {dedupePathLabels(step.next).prefix ? (
                        <span className="als-subhead-note"> · {dedupePathLabels(step.next).prefix}</span>
                      ) : null}
                    </h2>
                  ) : null}
                  <ul className="als-list als-list--muted">
                    {dedupePathLabels(step.next).items.map((item) => (
                      <li key={item}>
                        <RichBody text={item}  topicHint={mathTopicHint} />
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
          </>
        );
        const checkRegion = (
          <>
      {check && (check.type === "numerical" || check.type === "explain") ? (
        <section {...(night ? {} : studioScreen(39))} className="als-check" aria-label="Bölüm kontrolü">
          <p className="als-kicker">{checkKicker(check.type)}</p>
          {targetChip}
          <p className="als-check-prompt">
            <RichBody text={check.prompt} topicHint={mathTopicHint} inline />
          </p>
          <form
            className="als-options"
            onSubmit={(event) => {
              event.preventDefault();
              if (!written.trim() || grading) return;
              void submitCheck({ text: written });
            }}
          >
            {check.type === "numerical" ? (
              <>
                <input
                  className="als-write"
                  value={written}
                  onChange={(event) => editAnswer(event.target.value)}
                  disabled={revealed || grading}
                  inputMode="text"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-label="Sayısal yanıt"
                  // "ör. 13,6 g" matematik sorusunda birim istiyormuş gibi okunuyordu.
                  placeholder="Sonucu yaz (birimi varsa ekle)"
                />
                <p className="als-hint">Virgül ya da nokta kullanabilirsin.</p>
              </>
            ) : (
              <textarea
                className="als-write"
                value={written}
                onChange={(event) => editAnswer(event.target.value)}
                disabled={revealed || grading}
                rows={3}
                aria-label="Kendi cümlen"
                placeholder="Kendi cümlelerinle 2–3 cümlede açıkla…"
              />
            )}
            {!revealed ? (
              <button
                type="submit"
                className="als-cta als-cta--inline"
                disabled={!written.trim() || grading}
                aria-busy={grading}
              >
                {grading ? "Kontrol ediliyor…" : "Yanıtı kontrol et"}
              </button>
            ) : null}
          </form>
          {revealed ? (
            <div className="als-explain" role="status">
              {check.type === "numerical" ? (
                <p>
                  <strong>{gradeResult?.message ?? (gradeResult?.correct ? "Doğru." : "Doğrusu şu:")}</strong>{" "}
                  {(() => {
                    // Sunucu mesajı cevabı zaten taşıyor ("Doğru — 64"); ekran
                    // "64 64" diye ikinci kez yazıyordu.
                    const answer = gradeResult?.answer ?? (check as { answer?: string }).answer ?? "";
                    return answer && !(gradeResult?.message ?? "").includes(answer) ? (
                      <>
                        <RichBody text={answer} topicHint={mathTopicHint} inline />{" "}
                      </>
                    ) : null;
                  })()}
                  <RichBody text={gradeResult?.explanation ?? check.explanation ?? ""} topicHint={mathTopicHint} inline />
                </p>
              ) : (
                <>
                  <strong>{gradeResult?.message ?? "Beklenen noktalar"}</strong>
                  <ul className="als-list">
                    {(gradeResult?.expectedPoints ??
                      (check as { expectedPoints?: string[] }).expectedPoints ??
                      [gradeResult?.explanation ?? check.explanation ?? ""]).map((point, pointIndex) => (
                      <li key={point}>
                        {gradeResult?.pointMatches?.[pointIndex] === false ? "✗ " : "✓ "}
                        <RichBody text={point} topicHint={mathTopicHint} inline />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      {check && check.type !== "numerical" && check.type !== "explain" && presentation === "trueFalse" ? (
        <section
          className={[
            "als-check",
            revealed ? (correct ? "is-right" : "is-wrong") : "",
          ]
            .filter(Boolean)
            .join(" ")}
          aria-label="Doğru mu yanlış mı"
        >
          <p className="als-kicker">{checkKicker(check.type)}</p>
          {targetChip}
          <p className="als-check-prompt">
            <RichBody text={check.prompt}  topicHint={mathTopicHint} />
          </p>
          {!revealed ? (
            <div className="als-tf">
              {tf ? (
                <>
                  <button type="button" className="als-tf-btn aria-pressed:ring-2" aria-pressed={picked === tf.wrong}
                    onClick={() => pick(tf.wrong)} disabled={grading}>
                    👈 Yanlış
                  </button>
                  <button type="button" className="als-tf-btn aria-pressed:ring-2" aria-pressed={picked === tf.right}
                    onClick={() => pick(tf.right)} disabled={grading}>
                    Doğru 👉
                  </button>
                </>
              ) : (
                (check.options ?? []).map((option, optionIndex) => (
                  <button
                    key={option}
                    type="button"
                    className="als-tf-btn aria-pressed:ring-2"
                    aria-pressed={picked === optionIndex}
                    disabled={grading}
                    onClick={() => pick(optionIndex)}
                  >
                    <RichBody text={option} topicHint={mathTopicHint} inline />
                  </button>
                ))
              )}
            </div>
          ) : null}
          {/* Yanlış cevapta önermenin gerçek değeri açıklamanın hemen üstünde (1 Aralık 2026). */}
          {revealed && hasVerdict && !correct && tf && answerIndex != null ? (
            <TrueFalseTruthLine truth={answerIndex === tf.right} />
          ) : null}
          {revealed ? (
            <Explanation
              check={check}
              picked={picked}
              revisit={step.kind === "section"}
              gradeResult={gradeResult}
              topicHint={mathTopicHint}
            />
          ) : null}
        </section>
      ) : null}

      {check && check.type !== "numerical" && check.type !== "explain" && presentation === "quickQuiz" ? (
        <section {...(night ? {} : studioScreen(39))} className="als-check" aria-label="Hızlı sınav">
          <p className="als-kicker">{checkKicker(check.type)}</p>
          {targetChip}
          <p className="als-check-prompt">
            <RichBody text={check.prompt}  topicHint={mathTopicHint} />
          </p>
          <div className="als-options" role={check.type === "findError" ? "radiogroup" : undefined}>
            {(
              check.type === "findError" && "lines" in check && Array.isArray(check.lines) && check.lines.length
                ? check.lines
                : (check.options ?? [])
            ).map((option, optionIndex) => {
              const isAnswer = answerIndex != null && optionIndex === answerIndex;
              const isPicked = picked === optionIndex;
              const state = !revealed
                ? isPicked
                  ? "is-picked"
                  : undefined
                : isAnswer
                  ? "is-right"
                  : isPicked
                    ? "is-wrong"
                    : undefined;
              const optionState = answerOptionState({ revealed, selected: isPicked, correct: isAnswer });
              return (
                <button
                  key={`${option}-${optionIndex}`}
                  type="button"
                  className={["als-option", state].filter(Boolean).join(" ")}
                  disabled={revealed || grading}
                  aria-pressed={isPicked}
                  onClick={() => pick(optionIndex)}
                  // P10 (ui.v2.sik): ortak şık kancası; görünümü yalnız bayrak açıkken değişir.
                  data-cx-option={answerOptionState({ revealed, selected: isPicked, correct: isAnswer })}
                >
                  <span className="als-option-num" aria-hidden data-cx-letter="">
                    {/* P10 (ui.v2.sik): bayrak açıkken durum rozette (✓ ✕); kapalıyken harf, işaret satır sonunda. */}
                    {sik && optionState === "right" ? (
                      <Check className="h-4 w-4" aria-hidden />
                    ) : sik && optionState === "wrong" ? (
                      <X className="h-4 w-4" aria-hidden />
                    ) : (
                      (OPTION_LETTERS[optionIndex] ?? optionIndex + 1)
                    )}
                  </span>
                  <span>
                    <RichBody text={option}  topicHint={mathTopicHint} />
                  </span>
                  {/* Metinden sonra: `.als-option > span:nth-child(2)` esnek metin kalsın. */}
                  <AnswerOptionStatus state={optionState} on={sik} />
                  {revealed && isAnswer ? (
                    <Check className="h-4 w-4 shrink-0" aria-hidden />
                  ) : revealed && isPicked && !isAnswer ? (
                    <X className="h-4 w-4 shrink-0" aria-hidden />
                  ) : (
                    <span className="als-radio" aria-hidden />
                  )}
                </button>
              );
            })}
          </div>
          {revealed ? (
            <Explanation
              check={check}
              picked={picked}
              revisit={step.kind === "section"}
              gradeResult={gradeResult}
              topicHint={mathTopicHint}
            />
          ) : null}
        </section>
      ) : null}
          </>
        );
        // "Önce dene"de anlatım cevaptan sonra açılır. 16 Ekim 2026'ya kadar ikisi
        // birlikte görünüyordu: gövde sorunun hemen altında cevabı veriyordu.
        return (
          <div className="als-step-content" ref={liveScopeRef}>
            {checkFirst ? checkRegion : slideRegion}
            {checkFirst ? (revealed ? slideRegion : null) : checkRegion}
            {/* Sorunun ortada durduğu ekranda sonrası cevaptan sonra açılır. */}
            {!checkFirst && step.kind === "section" && revealed && splitAtCheck(step.blocks).after.length ? (
              <div className="als-slide als-slide--after">
                <LessonBlocks
                  blocks={splitAtCheck(step.blocks).after}
                  topicHint={mathTopicHint}
                  idBase={`als-d-${index}-after`}
                  narrating={voice.active}
                  live={liveOn}
                />
              </div>
            ) : null}
            {repair && (
              <section className="als-explain" aria-label="Farklı örnek">
                <p className="als-explain-kicker">{language === "en" ? "Another example" : "Farklı örnek"}</p>
                <p><RichBody text={repair.prompt} topicHint={mathTopicHint} inline /></p>
                <RichBody text={repair.solution} topicHint={mathTopicHint} />
              </section>
            )}
            {/* Kalem ucu: kapsamın son çocuğu (adımın ilk-çocuk kuralları bozulmasın); süs, birim sayılmaz. */}
            {liveOn ? <LivePen key={stepKey} ref={livePenRef} /> : null}
          </div>
        );
      })()}

      {/* Farklı anlat: anlatım görünürken (önce dene ekranında cevaptan sonra). Adım değişince durum sıfırlanır. */}
      {onReexplain && step.kind === "section" && (!step.checkFirst || revealed) && step.body.trim().length >= 20 ? (
        <StepReexplain
          key={`reexplain-${index}`}
          heading={step.heading}
          text={step.body}
          onReexplain={onReexplain}
          topicHint={mathTopicHint}
          badge={reexplainBadge ?? null}
        />
      ) : null}

      {recap.length > 0 && (step.kind === "review-gate" || (step.kind === "summary" && !missed.length)) ? (
        <LessonRevisit items={recap} language={language} onUncertain={markUncertain} />
      ) : null}
      {guided?.tools}
      {guided ? guided.action : check && (gradeResult?.unmeasured || (revealed && ungradable)) ? (
        <div className="als-feedback" role="status">
          <span>{gradeResult?.message ?? "Notlandırılamadı. Yeniden dene."}</span>
          {!ungradable || revealed ? (
            <button type="button" className="als-cta als-cta--inline" onClick={next} disabled={advancing || grading} aria-busy={advancing}>
              {advancing ? "Kaydediliyor…" : "Devam et"} {!advancing ? <CtaArrow direction="enter" /> : null}
            </button>
          ) : null}
        </div>
      ) : revealed && check && hasVerdict ? (
        <div className={correct ? "als-feedback is-right" : "als-feedback is-wrong"} role="status">
          <span><EmojiLabel text={correct ? "🎉 Harika!" : "🤔 Yanlış"} /></span>
          <button type="button" className="als-cta als-cta--inline" onClick={next} disabled={advancing} aria-busy={advancing}>
            {advancing ? "Kaydediliyor…" : "Devam et"} {!advancing ? <CtaArrow direction="enter" /> : null}
          </button>
        </div>
      ) : questionPending ? (
        <>
          <p className="als-question-pending" role="status">
            <span className="als-question-pending-dots" aria-hidden />
            {readingOpener && !inlineExample && !upcomingExample
              ? "Yeni anlatım geldiğinde burada açılacak. Soruyu henüz yanıtlamadın."
              : QUESTION_PENDING_LINE}
          </p>
          {readingOpener ? (
            <button type="button" className="als-secondary" onClick={() => go(index)}>Anlatıma dön</button>
          ) : (
            <button type="button" className="als-cta" onClick={next}>Devam et <CtaArrow direction="enter" /></button>
          )}
        </>
      ) : mustAnswer || step.kind === "building" ? null : (
        <button type="button" className="als-cta" onClick={next} disabled={advancing} aria-busy={advancing}>
          {advancing
            ? "Kaydediliyor…"
            : step.kind === "review-gate"
              ? "Başla"
              : step.kind === "overview" && prefaceOn
                ? BRIEF_COPY.start
                : last
                  ? finishLabel ?? "Dersi bitir"
                  : "Devam et"}
          {!advancing ? <CtaArrow direction="enter" /> : null}
        </button>
      )}

      {step.kind === "review-gate" && onRevisit && onFinish && !guided && !building ? (
        <button type="button" className="als-secondary !min-h-11" disabled={advancing} onClick={finishLesson}>
          Tekrar sorularını çözmeden bitir
        </button>
      ) : null}

      {last && "qualityReport" in lesson && Array.isArray(lesson.qualityReport) && lesson.qualityReport.length ? (
        <details className="als-quality">
          <summary>Kalite raporu (yalnız kurucu)</summary>
          <ul>
            {lesson.qualityReport.map((entry) => (
              <li key={`${entry.rule}-${entry.excerpt}`}>
                <strong>{entry.rule}</strong> — {entry.excerpt}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </article>
  );
}

/** "Farklı anlat" isteği: cevap ya da öğrenciye gösterilecek kısa hata. */
export type ReexplainHandler = (input: {
  heading: string;
  text: string;
  previous: string[];
}) => Promise<{ reply: string } | { error: string }>;

/**
 * Adımın altındaki "🔄 Farklı anlat" (10 Kasım 2026). Her basışta aynı adım başka bir yoldan anlatılır; önceki
 * farklı anlatımlar isteğe eklenir ki yenisi onları tekrar etmesin. Ders metni değişmez, kutu adımın altına eklenir.
 */
function StepReexplain({
  heading,
  text,
  onReexplain,
  topicHint,
  badge,
}: {
  heading: string;
  text: string;
  onReexplain: ReexplainHandler;
  topicHint?: string;
  badge?: string | null;
}) {
  const [replies, setReplies] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = replies[replies.length - 1];

  async function run() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await onReexplain({ heading, text, previous: replies });
      if ("reply" in result) setReplies((list) => [...list, result.reply]);
      else setError(result.error);
    } catch {
      setError("Bu sefer anlatılamadı. Tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="als-reexplain">
      {latest ? (
        <div className="als-reexplain-box" aria-live="polite">
          <p className="als-reexplain-kicker">Farklı bir yoldan</p>
          <BoardBody text={latest} topicHint={topicHint} />
        </div>
      ) : null}
      {error ? (
        <p className="als-reexplain-error" role="status">
          {error}
        </p>
      ) : null}
      <div className="als-reexplain-row">
        <button type="button" className="als-reexplain-btn" onClick={() => void run()} disabled={busy} aria-busy={busy}>
          <EmojiLabel text={busy ? "Farklı bir yoldan anlatılıyor…" : latest ? "🔄 Bir kez daha farklı anlat" : "🔄 Farklı anlat"} />
        </button>
        {badge ? <span className="als-reexplain-trial">{badge}</span> : null}
      </div>
    </div>
  );
}

function Explanation({
  check,
  picked,
  revisit,
  gradeResult,
  topicHint = "",
}: {
  check: PlayCheck;
  picked: number | null;
  revisit: boolean;
  gradeResult?: GradeCheckResult | null;
  topicHint?: string;
}) {
  const answerIndex =
    gradeResult?.answerIndex ??
    ("answerIndex" in check ? check.answerIndex : undefined);
  const wrong = picked != null && answerIndex != null ? picked !== answerIndex : !gradeResult?.correct;
  const whyRight = (gradeResult?.whyRight ?? ("whyRight" in check ? check.whyRight : undefined))?.trim() ?? "";
  const whyWrong = (gradeResult?.whyWrong ?? ("whyWrong" in check ? check.whyWrong : undefined))?.trim() ?? "";
  const optionWhy = gradeResult?.optionWhy ?? ("optionWhy" in check ? check.optionWhy : undefined) ?? [];
  const pickedWhy = picked != null ? optionWhy[picked]?.trim() ?? "" : "";
  const answerWhy = answerIndex != null ? optionWhy[answerIndex]?.trim() ?? "" : "";
  const explanation =
    gradeResult?.explanation ?? ("explanation" in check ? check.explanation : undefined) ?? "";
  const misconception =
    gradeResult?.misconception ?? ("misconception" in check ? check.misconception : undefined);
  const hint = gradeResult?.hint ?? ("hint" in check ? check.hint : undefined);
  const corrected =
    check.type === "trueFalse"
      ? (gradeResult?.corrected ?? ("corrected" in check ? check.corrected : undefined))?.trim() ?? ""
      : "";
  const structured = Boolean(whyRight || whyWrong || misconception || hint || optionWhy.length);
  const options = check.options ?? ("lines" in check ? check.lines : undefined) ?? [];
  const wrongBody = (pickedWhy || whyWrong || explanation).trim();
  const rightBody = (answerWhy || (structured && whyRight ? whyRight : explanation)).trim();
  const body = cleanFeedbackText(wrong ? wrongBody : rightBody);
  // "Doğrusu" açıklamanın kendisini tekrar ediyorsa gösterilmez (19 Ekim 2026, canlı ders).
  const showCorrected =
    Boolean(corrected) && !nearDuplicateSentence(corrected, body) && !sentenceCoveredBy(corrected, body);
  // Boş AÇIKLAMA kutusu gösterme (28 Eyl olayı).
  if (!body && !corrected && !misconception?.trim() && !hint?.trim() && !(wrong && optionWhy.length > 1)) {
    return wrong && revisit ? (
      <div className="als-explain" aria-live="polite">
        <p className="als-revisit">Dersin sonunda buna geri döneceğiz.</p>
      </div>
    ) : null;
  }
  return (
    <div className={wrong ? "als-explain" : "als-explain als-explain--why"} aria-live="polite">
      <p className="als-explain-kicker">{feedbackKicker(!wrong)}</p>
      {wrong && cleanFeedbackText(hint ?? "") ? (
        <p className="als-hint-first">
          <span className="als-tag">{feedbackKicker(false)}</span>
          {" · "}
          <RichBody text={cleanFeedbackText(hint ?? "")} topicHint={topicHint} inline />
        </p>
      ) : null}
      {wrong ? (
        <>
          {wrongBody ? (
            <p className={pickedWhy ? "als-coach-why" : undefined}>
              {/* Yanlış şıkta koçluk (29 Kasım 2026): seçilen şıkkın notu en başta, "Senin seçimin" diye. */}
              {pickedWhy && picked != null ? (
                <span className="als-tag">Senin seçimin · {OPTION_LETTERS[picked] ?? picked + 1}</span>
              ) : null}
              {pickedWhy && picked != null ? " " : null}
              <RichBody text={wrongBody} topicHint={topicHint} />
            </p>
          ) : null}
          {optionWhy.length > 1
            ? options.map((option, optionIndex) => {
                if (optionIndex === answerIndex || optionIndex === picked) return null;
                const reason = optionWhy[optionIndex]?.trim();
                if (!reason) return null;
                return (
                  <p key={option}>
                    <span className="als-tag">
                      {OPTION_LETTERS[optionIndex] ?? optionIndex + 1} · <RichBody text={option} topicHint={topicHint} inline />
                    </span>{" "}
                    <RichBody text={reason} topicHint={topicHint} inline />
                  </p>
                );
              })
            : null}
          {misconception?.trim() ? (
            <p>
              <span className="als-tag als-tag--warn">Yanılgı</span>
              {" · "}
              <RichBody text={misconception.trim()} topicHint={topicHint} inline />
            </p>
          ) : null}
        </>
      ) : rightBody ? (
        <p>
          <RichBody text={rightBody} topicHint={topicHint} />
        </p>
      ) : null}
      {showCorrected ? (
        <p>
          {/* Doğru/yanlışta önermenin doğru hâli: "Doğrusu: Yanlış" satırıyla karışmasın diye "Doğru ifade" (1 Aralık 2026). */}
          <span className="als-tag als-tag--ok">Doğru ifade</span>
          {" · "}
          <RichBody text={corrected} topicHint={topicHint} inline />
        </p>
      ) : null}
      {wrong && revisit ? (
        <p className="als-revisit">Dersin sonunda buna geri döneceğiz.</p>
      ) : null}
    </div>
  );
}
