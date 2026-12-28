"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Send, X } from "lucide-react";
import { BoardPlayer } from "@/components/board/board-player";
import { BoardNotebook } from "@/components/board/board-notebook";
import { primeBoardAudio } from "@/lib/board/audio-loader";
import { BOARD_COPY, BOARD_SOLUTION_KEY } from "@/lib/board/copy";
import { exportBoardImage } from "@/lib/board/export";
import type { BoardModel } from "@/lib/board/model";
import "@/styles/board.css";
import { useEntitlementUi } from "@/components/entitlements/entitlement-ui";
import { creditCostsFor, creditLabel } from "@/lib/credits/config";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { notebookKey, readNotebook, type NotebookDraft } from "@/lib/board/notebook-draft";
import { BOARD_FONT_CLASS } from "@/components/board/board-fonts";

/**
 * "Tahtada anlat" sayfasının istemcisi (11 Aralık 2026): soru yazılır (ya da adresten gelir), tahta sunucuda yazılır,
 * gelince oynatıcı açılır. Bekleme, hata ve iade dürüstçe söylenir; kredi yetmezse genel "Yetersiz Kredi" penceresi
 * açılır (istek gözlemcisi) ve "Tahta demosunu izle · 0 Kredi" bağlantısı öne çıkar. Bitişte takip sorusu yeni tahta.
 */

const MathNotebook = lazy(() => import("./math-notebook"));

type BoardResponse =
  | { boardId: string; mode: "board"; model: BoardModel; token: string | null; teacherName: string; saved: boolean }
  | { boardId: string; mode: "notebook"; title: string; text: string; teacherName: string; saved: boolean };

type ViewState =
  | { kind: "compose"; shortfall: boolean }
  | { kind: "waiting"; question: string }
  | { kind: "error"; question: string; refunded: boolean; requestId: string }
  | { kind: "ready"; data: BoardResponse; question: string };

export type BoardLauncherProps = {
  initialQuestion: string;
  teacherV2?: boolean;
  prepId: string | null;
  /** Çözüm kartından açıldı: çözücünün çözümü sekme belleğinden okunur. */
  fromSolution: boolean;
  teacherName: string;
  closeHref: string;
  /** Uç adresi (örnek ekranda sahte uç). */
  endpoint?: string;
  demoHref?: string;
};

function readSolution(): string | null {
  try {
    const raw = window.sessionStorage.getItem(BOARD_SOLUTION_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(BOARD_SOLUTION_KEY);
    return raw.slice(0, 4000);
  } catch {
    return null;
  }
}

/** Yenilemede ikinci ücret alınmasın: tahta başlayınca soru adresten silinir. */
function dropQuestionFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("soru") && !url.searchParams.has("kaynak")) return;
    url.searchParams.delete("soru");
    url.searchParams.delete("kaynak");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
  } catch {
    // adres değişmezse tahta yine açılır
  }
}

export function BoardLauncher(props: BoardLauncherProps) {
  const scope = notebookKey(useStudentShellAccount()?.draftScope, props.prepId);
  return <BoardSession key={scope} {...props} storageKey={props.teacherV2 ? scope : ""} />;
}

function BoardSession({
  storageKey,
  initialQuestion,
  teacherV2 = false,
  prepId,
  fromSolution,
  teacherName,
  closeHref,
  endpoint = "/api/learning/board",
  demoHref = "/tahta/ornek",
}: BoardLauncherProps & { storageKey: string }) {
  const [resume, setResume] = useState<NotebookDraft | null>(null);
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (storageKey && !resume) setAvailable(Boolean(readNotebook(storageKey)));
  }, [storageKey, resume]);
  const [notebook, setNotebook] = useState<"unused" | "open" | "closed">("unused");
  const [view, setView] = useState<ViewState>({ kind: "compose", shortfall: false });
  const usage = useEntitlementUi()?.usage ?? null;
  const [draft, setDraft] = useState(initialQuestion);
  const startedRef = useRef(false);
  const solutionRef = useRef<string | null | undefined>(undefined);
  const busyRef = useRef(false);

  const start = useCallback(
    async (question: string, previousId?: string) => {
      const text = question.trim();
      if (text.length < 2 || busyRef.current) return;
      const requestId = previousId ?? crypto.randomUUID();
      busyRef.current = true;
      primeBoardAudio();
      dropQuestionFromUrl();
      if (fromSolution && solutionRef.current === undefined) solutionRef.current = readSolution();
      setView({ kind: "waiting", question: text });
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: text,
            ...(prepId ? { prepId } : {}),
            ...(solutionRef.current ? { solution: solutionRef.current } : {}),
            requestId,
          }),
        });
        if (response.status === 402) {
          // Genel "Yetersiz Kredi" penceresi istek gözlemcisiyle açılır; burada demo öne çıkar.
          setDraft(text);
          setView({ kind: "compose", shortfall: true });
          return;
        }
        if (!response.ok) {
          const payload = await response.json().catch(() => null);
          setView({ kind: "error", question: text, requestId, refunded: payload?.refunded === true });
          return;
        }
        const data = (await response.json()) as BoardResponse;
        if (!data?.boardId || (data.mode === "board" ? !data.model : data.mode !== "notebook" || !data.text)) {
          throw new Error("incomplete_board");
        }
        setView({ kind: "ready", data, question: text });
      } catch {
        setView({ kind: "error", question: text, requestId, refunded: false });
      } finally {
        busyRef.current = false;
      }
    },
    [endpoint, fromSolution, prepId],
  );

  useEffect(() => {
    if (startedRef.current || !initialQuestion.trim()) return;
    startedRef.current = true;
    void start(initialQuestion);
  }, [initialQuestion, start]);

  const followUp = useCallback((question: string) => void start(question), [start]);

  if (resume && storageKey) return (
    <Suspense fallback={<p role="status">Defter açılıyor…</p>}>
      <MathNotebook question={resume.question} teacherName={teacherName} storageKey={storageKey}
        initial={resume} open onClose={() => setResume(null)} />
    </Suspense>
  );

  if (view.kind === "ready") {
    const { data } = view;
    const open = notebook === "open";
    const onOpenNotebook = teacherV2 ? () => setNotebook("open") : undefined;
    const player = data.mode === "board" ? (
        <BoardPlayer
          key={data.boardId}
          model={data.model}
          onOpenNotebook={onOpenNotebook}
          suspended={open}
          teacherName={data.teacherName || teacherName}
          audio={data.token ? { boardId: data.boardId, token: data.token } : null}
          closeHref={closeHref}
          note={data.saved && prepId ? { boardId: data.boardId, prepId } : null}
          onFollowUp={followUp}
          onExport={(kind, board, extras) => void exportBoardImage(kind, board, extras)}
        />
    ) : (
      <BoardNotebook onOpenNotebook={onOpenNotebook} key={data.boardId} title={data.title} text={data.text} teacherName={data.teacherName || teacherName} closeHref={closeHref}>
        <FollowForm onSubmit={followUp} />
      </BoardNotebook>
    );
    if (!teacherV2) return player;
    return (
      <>
        <div inert={open}>{player}</div>
        {notebook !== "unused" && (
          <Suspense fallback={<button type="button" className="cx-board-icon fixed inset-0 z-[61] m-auto" onClick={() => setNotebook("closed")}>Tahtaya dön</button>}>
            <MathNotebook
              key={data.boardId}
              storageKey={storageKey}
              open={open}
              onClose={() => setNotebook("closed")}
              question={view.question}
              teacherName={data.teacherName || teacherName}
            />
          </Suspense>
        )}
      </>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void start(draft);
  };

  return (
    <div className={`cx-board ${BOARD_FONT_CLASS}`} data-status={view.kind}>
      <header className="cx-board-top">
        <Link href={closeHref} className="cx-board-icon" aria-label={BOARD_COPY.close}>
          <X aria-hidden />
        </Link>
        <div className="cx-board-heading">
          <p className="cx-board-title">{BOARD_COPY.title}</p>
        </div>
        <span className="cx-board-spacer" aria-hidden />
      </header>
      <div className="cx-board-wait" aria-live="polite">
        {view.kind === "waiting" ? (
          <>
            <p className="cx-board-wait-question">{view.question}</p>
            <div className="cx-board-wait-ring" role="progressbar" aria-label={BOARD_COPY.preparing} />
            <p className="cx-board-wait-line">{BOARD_COPY.preparing}</p>
          </>
        ) : view.kind === "error" ? (
          <>
            <p className="cx-board-wait-question">{BOARD_COPY.failed}</p>
            <p className="cx-board-wait-line">{view.refunded ? BOARD_COPY.refunded : BOARD_COPY.unconfirmed}</p>
            <button type="button" className="cx-board-primary" onClick={() => void start(view.question, view.requestId)} data-board-retry>
              {BOARD_COPY.retry}
            </button>
            <Link href={demoHref} className="cx-board-link">
              {BOARD_COPY.demoLink}
            </Link>
          </>
        ) : (
          <form className="cx-board-compose" onSubmit={submit}>
            {storageKey && available && <button type="button" className="cx-board-link min-h-11" onClick={() => {
              const saved = readNotebook(storageKey);
              if (saved) setResume(saved);
              else setAvailable(false);
            }}>Kayıtlı matematik defterini aç · Ücretsiz</button>}
            <label className="cx-board-wait-question" htmlFor="cx-board-question">
              {BOARD_COPY.composeTitle}
            </label>
            <textarea
              id="cx-board-question"
              className="cx-board-textarea"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={BOARD_COPY.composerPlaceholder}
              maxLength={400}
              rows={3}
            />
            <button type="submit" className="cx-board-primary" disabled={draft.trim().length < 2} data-board-start>
              {/* K2 (bayrak ui.v2.kullanim): bedel öğrencinin tarifesinden (K1'de tahta 25). */}
              {usage ? `${BOARD_COPY.title} · ${creditLabel(creditCostsFor(usage.tariff).board_lesson)}` : BOARD_COPY.start()}
            </button>
            {view.shortfall ? <p className="cx-board-wait-line">{BOARD_COPY.shortfall}</p> : null}
            <Link href={demoHref} className="cx-board-link" data-board-demo>
              {BOARD_COPY.demoLink}
            </Link>
          </form>
        )}
      </div>
    </div>
  );
}

function FollowForm({ onSubmit }: { onSubmit: (question: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      className="cx-board-follow"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim()) onSubmit(text.trim());
      }}
    >
      <input
        className="cx-board-follow-input"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={BOARD_COPY.followPlaceholder}
        aria-label={BOARD_COPY.endLine}
        maxLength={400}
      />
      <button type="submit" className="cx-board-follow-send" aria-label={BOARD_COPY.followSend()} disabled={!text.trim()}>
        <Send aria-hidden />
      </button>
    </form>
  );
}
