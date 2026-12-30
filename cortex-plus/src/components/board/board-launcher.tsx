"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Send, X } from "lucide-react";
import { BoardPlayer } from "@/components/board/board-player";
import { BoardNotebook } from "@/components/board/board-notebook";
import { primeBoardAudio } from "@/lib/board/audio-loader";
import { takeQuestion } from "@/lib/solve/solve-handoff";
import { BOARD_COPY, BOARD_SOLUTION_KEY, boardCredits } from "@/lib/board/copy";
import { exportBoardImage } from "@/lib/board/export";
import type { BoardModel } from "@/lib/board/model";
import "@/styles/board.css";
import { useEntitlementUi } from "@/components/entitlements/entitlement-ui";
import { creditCostsFor, creditLabel } from "@/lib/credits/config";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { notebookKey, readNotebook, type NotebookDraft } from "@/lib/board/notebook-draft";
import {
  boardIntentKey, boardRequestTag, boardRetryPending, clearBoardIntent, previousBoardAfterRefusal, readBoardIntent, writeBoardIntent, type BoardIntent,
} from "@/lib/board/pending-board";
import { positionFailure, studyPosition } from "@/lib/learning/study-position";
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

function walletLine(balance: unknown) {
  if (balance === null) return "Bakiye şu an doğrulanamıyor.";
  return typeof balance === "number" && Number.isSafeInteger(balance) && balance >= 0
    ? `Bakiyen ${creditLabel(balance)}.` : "";
}

type Proof = Pick<BoardIntent,"requestId"|"tag">;
type SavedBoard = {
  revision:string; snapshot:Proof & {step:number;notebook:NotebookDraft}; model:BoardModel;teacherName:string;
};
type ViewState =
  | { kind: "compose"; shortfall: boolean; message?: string; missing?: { checkedAt: number; solution?: string | null } }
  | { kind: "waiting"; question: string; checking?: boolean }
  | { kind: "error"; question: string; refunded: boolean; requestId: string; wallet?: string; incompatible?: boolean }
  | { kind: "ready"; data: BoardResponse; question: string; receipt?: string; resumeAtEnd?: boolean; proof?:Proof; savedBoard?:SavedBoard };

export type BoardLauncherProps = {
  initialQuestion: string;
  teacherV2?: boolean;
  prepId: string | null;
  /** Çözüm kartından açıldı: çözücünün çözümü sekme belleğinden okunur. */
  fromSolution: boolean;
  fromPdfStudy?: boolean;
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

export function BoardPrepUnavailable() {
  return (
    <div className={`cx-board ${BOARD_FONT_CLASS}`} data-status="error">
      <header className="cx-board-top">
        <Link href="/ogretmen" className="cx-board-icon" aria-label={BOARD_COPY.close}><X aria-hidden /></Link>
        <div className="cx-board-heading"><p className="cx-board-title">{BOARD_COPY.title}</p></div>
        <span className="cx-board-spacer" aria-hidden />
      </header>
      <div className="cx-board-wait" role="status">
        <p className="cx-board-wait-question">Hazırlığını doğrulayamadık.</p>
        <p className="cx-board-wait-line">Yeni bir tahta başlatılmadı.</p>
        <button type="button" className="cx-board-primary" onClick={() => window.location.reload()}>{BOARD_COPY.retry}</button>
      </div>
    </div>
  );
}

export function BoardLauncher(props: BoardLauncherProps) {
  const account = useStudentShellAccount()?.draftScope;
  const scope = notebookKey(account, props.prepId);
  return <BoardSession key={scope} {...props} storageKey={props.teacherV2 ? scope : ""} account={props.endpoint ? undefined : account} />;
}

function BoardSession({
  storageKey,
  account,
  initialQuestion,
  teacherV2 = false,
  prepId,
  fromSolution,
  fromPdfStudy = false,
  teacherName,
  closeHref,
  endpoint = "/api/learning/board",
  demoHref = "/tahta/ornek",
}: BoardLauncherProps & { storageKey: string; account?: string }) {
  const intentKey = boardIntentKey(account, prepId);
  const [last, setLast] = useState<BoardIntent | null>(null);
  const [resume, setResume] = useState<NotebookDraft | null>(null);
  const step = useRef(0);
  const revision = useRef<string|null>(null);
  const [bookmarks,setBookmarks] = useState<{items:{id:string;title:string}[];page:number;more:boolean}|null>(null);
  const [opening,setOpening] = useState(false);
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (storageKey && !resume) setAvailable(Boolean(readNotebook(storageKey)));
  }, [storageKey, resume]);
  const [notebook, setNotebook] = useState<"unused" | "open" | "closed">("unused");
  const [view, setView] = useState<ViewState>({ kind: "compose", shortfall: false });
  const usage = useEntitlementUi()?.usage ?? null;
  const price = usage ? creditCostsFor(usage.tariff).board_lesson : boardCredits();
  useEffect(() => {
    if (view.kind !== "ready" || !view.receipt) return;
    const id = toast(view.receipt);
    return () => { toast.dismiss(id); };
  }, [view]);
  const [draft, setDraft] = useState(initialQuestion);
  const confirmPrice = fromSolution || fromPdfStudy;
  const approvedPrice = useRef<number | undefined>(undefined);
  const startedRef = useRef(false);
  const solutionRef = useRef<string | null | undefined>(undefined);
  const busyRef = useRef(false);
  const [original, setOriginal] = useState(initialQuestion);
  useEffect(() => {
    if (!fromSolution || !account || initialQuestion) return;
    const entry = takeQuestion("board", account, prepId);
    if (!entry) return;
    setOriginal(entry.text.slice(0,400));
    solutionRef.current = entry.solution?.slice(0,4000) ?? null;
    setDraft(entry.text.slice(0,400));
  }, [fromSolution, account, prepId, initialQuestion]);

  const start = useCallback(
    async (question: string, previousId?: string, recover?: BoardIntent) => {
      const text = question.trim();
      if (opening) return;
      if ((!recover && text.length < 2) || busyRef.current) return;
      // The solve card opens a draft. A changed question must not inherit the old answer.
      if (!recover && fromSolution) {
        if (solutionRef.current === undefined) solutionRef.current = initialQuestion ? readSolution() : null;
        if (text !== original.trim()) solutionRef.current = null;
      }
      if (!recover && !previousId && confirmPrice) approvedPrice.current = price;
      const known = readBoardIntent(intentKey);
      // Başka sekmede başlayıp henüz gösterilmemiş bir isteği ezme.
      if (known && !recover && (known.requestId !== last?.requestId || known.startedAt !== last?.startedAt)) {
        setLast(known);
        setDraft(text);
        setView({ kind: "compose", shortfall: false });
        return;
      }
      const same = known && known.tag === boardRequestTag(known.requestId, text, solutionRef.current);
      const requestId = recover?.requestId ?? previousId ?? (same ? known.requestId : crypto.randomUUID());
      if (!recover && intentKey) {
        const intent = { requestId, tag: boardRequestTag(requestId, text, solutionRef.current),
          questionTag: boardRequestTag(requestId, text), startedAt: Date.now() };
        if (!writeBoardIntent(intentKey, intent)) {
          setDraft(text);
          setView({ kind: "compose", shortfall: false, message: BOARD_COPY.storageError });
          return;
        }
        setLast(intent);
      }
      busyRef.current = true;
      primeBoardAudio();
      dropQuestionFromUrl();
      setView({ kind: "waiting", question: recover ? BOARD_COPY.checking : text, checking: !!recover });
      try {
        const checkedAt = Date.now();
        const response = await fetch(endpoint, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(recover ? { recoverOnly: true, tag: recover.tag } : {
              boardQuestion: text,
              ...(confirmPrice ? { approvedCredits: approvedPrice.current } : {}),
              ...(solutionRef.current ? { solution: solutionRef.current } : {}),
            }),
            ...(prepId ? { prepId } : {}),
            account,
            requestId,
          }),
        });
        if (recover && !response.ok) {
          const payload = await response.json().catch(() => null);
          if (response.status === 409 && payload?.code === "board_refunded" && payload.refunded === true) {
            clearBoardIntent(intentKey, requestId);
            setLast(null);
            setView({ kind: "compose", shortfall: false, message: [BOARD_COPY.refunded, walletLine(payload.balance)].filter(Boolean).join(" ") });
            return;
          }
          const notFound = response.status === 404 && payload?.code === "board_not_found";
          // Çözüm sekme kapandığında kaybolabilir. Varsa yalnız bellekte tut,
          // böylece ücret onayında kontrol edilen içerik değişmez.
          if (notFound && fromSolution && solutionRef.current === undefined) solutionRef.current = initialQuestion ? readSolution() : null;
          const missing = notFound ? { checkedAt, solution: solutionRef.current } : undefined;
          setView({ kind: "compose", shortfall: false, missing, message: [missing ? BOARD_COPY.missing : BOARD_COPY.pending, walletLine(payload?.balance)].filter(Boolean).join(" ") });
          return;
        }
        if (response.status === 402) {
          const prior = previousBoardAfterRefusal(intentKey, requestId, known);
          setLast(prior);
          // Genel "Yetersiz Kredi" penceresi istek gözlemcisiyle açılır; burada demo öne çıkar.
          setDraft(text);
          setView({ kind: "compose", shortfall: true });
          return;
        }
        if (!response.ok) {
          const payload = await response.json().catch(() => null);
          if (payload?.refunded === true || payload?.code === "price_changed") {
            clearBoardIntent(intentKey, requestId);
            setLast(null);
          }
          if (payload?.code === "price_changed") {
            setDraft(text);
            setView({ kind: "compose", shortfall: false, message:
              "Tahta ücreti değişti. Kredi düşmedi. Sayfayı yenileyip yeni tutarı kontrol et." });
            return;
          }
          setView({ kind: "error", question: text, requestId, refunded: payload?.refunded === true,
            wallet: walletLine(payload?.balance),
            incompatible: response.status === 400 || payload?.code === "board_update_required",
          });
          return;
        }
        const data = (await response.json()) as BoardResponse & { question?: string; balance?: number | null; restored?: boolean };
        if (!data?.boardId || (data.mode === "board" ? !data.model : data.mode !== "notebook" || !data.text)) {
          throw new Error("incomplete_board");
        }
        if (recover && (data.saved !== true || !data.question?.trim())) throw new Error("incomplete_recovery");
        const current = readBoardIntent(intentKey);
        if (current?.requestId === requestId) {
          const delivered = { ...current, delivered: true };
          writeBoardIntent(intentKey, delivered);
          setLast(delivered);
        }
        solutionRef.current = null;
        const wallet = walletLine(data.balance);
        const message = data.restored ? "Kayıtlı tahta açıldı. Tekrar kredi düşmedi." : "Tahtan kaydedildi.";
        revision.current = null;
        setView({ kind: "ready", data, question: data.question ?? text,
          proof:current?.requestId===requestId ? {requestId,tag:current.tag} : recover,
          resumeAtEnd: recover?.delivered === true && recover.completed === true,
          receipt: data.saved && wallet ? message + " " + wallet : undefined,
        });
      } catch {
        setView(recover ? { kind: "compose", shortfall: false, message: BOARD_COPY.pending }
          : { kind: "error", question: text, requestId, refunded: false });
      } finally {
        busyRef.current = false;
      }
    },
    [account, opening, confirmPrice, endpoint, fromSolution, initialQuestion, original, intentKey, last, prepId, price],
  );

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const prior = readBoardIntent(intentKey);
    if (prior) {
      // Kapanıştan sonra adres eski soruyu taşısa bile ödeme otomatik başlamaz.
      dropQuestionFromUrl();
      setLast(prior);
    } else if (!confirmPrice && initialQuestion.trim()) void start(initialQuestion);
  }, [confirmPrice, initialQuestion, intentKey, start]);

  const followUp = useCallback((question: string) => void start(question), [start]);

  async function openSaved(id?:string, page=0) {
    if (!account || busyRef.current || opening) return;
    setOpening(true);
    try {
      if (!id) {
        const result = await studyPosition<NonNullable<typeof bookmarks>>(account,{action:"boards",prepId,page});
        setBookmarks(result);
        return;
      }
      const savedBoard = await studyPosition<SavedBoard>(account,{action:"openBoard",id,prepId});
      const {snapshot,model,teacherName:name} = savedBoard;
      revision.current = savedBoard.revision;
      step.current = snapshot.step;
      setView({kind:"ready",question:snapshot.notebook.question, savedBoard,
        resumeAtEnd:snapshot.step===model.beats.length,
        proof:{requestId:snapshot.requestId,tag:snapshot.tag},
        data:{mode:"board",boardId:id,saved:true,model,teacherName:name,token:null}});
      setNotebook("open");
    } catch (error) { setView({kind:"compose",shortfall:false,message:positionFailure(error)}); }
    finally { setOpening(false); }
  }

  if (resume && storageKey) return (
    <Suspense fallback={<p role="status">Defter açılıyor…</p>}>
      <MathNotebook question={resume.question} teacherName={teacherName} storageKey={storageKey}
        initial={resume} open onClose={() => setResume(null)} />
    </Suspense>
  );

  if (view.kind === "ready") {
    const { data } = view;
    const open = notebook === "open";
    const onOpenNotebook = teacherV2 ? (beat=0) => { step.current=beat; setNotebook("open"); } : undefined;
    const proof = view.proof;
    const saveAccount = data.mode==="board" && data.saved && account && proof ? async (draft:NotebookDraft|null) => {
      const input = draft ? {action:"saveBoard",id:data.boardId,prepId,revision:revision.current,
        snapshot:{requestId:proof.requestId,tag:proof.tag,step:step.current,notebook:draft}} :
        {action:"remove",kind:"board",id:data.boardId,revision:revision.current};
      const result = await studyPosition<{revision:string}>(account,input);
      if (!result.revision) throw new Error("unconfirmed");
      revision.current=result.revision;
    } : undefined;
    const player = data.mode === "board" ? (
        <BoardPlayer
          key={data.boardId}
          savedStep={view.savedBoard?.snapshot.step}
          model={data.model}
          onOpenNotebook={onOpenNotebook}
          suspended={open}
          resumeAtEnd={view.resumeAtEnd}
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
              saveAccount={saveAccount}
              hasSavedWork={!!view.savedBoard}
              initial={view.savedBoard?.snapshot.notebook}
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

  const missing = view.kind === "compose" ? view.missing : undefined;
  const retryBlocked = !!last && !!missing && boardRetryPending(last, missing.checkedAt, draft,
    draft.trim() === original.trim() ? missing.solution : null);
  const pending = !!last && !last.delivered && view.kind === "compose" && (!missing || retryBlocked);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!pending) void start(draft);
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
      <div className="cx-board-wait" aria-live="polite"
        style={view.kind==="compose" && storageKey ? { overflowY:"auto", justifyContent:"safe center" } : undefined}>
        {view.kind === "waiting" ? (
          <>
            <p className="cx-board-wait-question">{view.question}</p>
            <div className="cx-board-wait-ring" role="progressbar" aria-label={view.checking ? BOARD_COPY.checking : BOARD_COPY.preparing} />
            <p className="cx-board-wait-line">{view.checking ? null : BOARD_COPY.preparing}</p>
          </>
        ) : view.kind === "error" ? (
          <>
            <p className="cx-board-wait-question">{BOARD_COPY.failed}</p>
            <p className="cx-board-wait-line">{view.incompatible
              ? "Bu sürümle işleme devam edilemiyor. Uygulamayı güncelle ve önceki işlemini kontrol et."
              : view.refunded ? BOARD_COPY.refunded : BOARD_COPY.unconfirmed}</p>
            {view.wallet && <p className="cx-board-wait-line">{view.wallet}</p>}
            <button type="button" className="cx-board-primary" onClick={() => {
              if (view.incompatible) window.location.reload();
              else void start(view.question, view.refunded ? undefined : view.requestId);
            }} data-board-retry>
              {view.incompatible ? "Sayfayı yenile" : view.refunded ? `Yeni tahta · ${creditLabel(price)}` : BOARD_COPY.retry}
            </button>
            <Link href={demoHref} className="cx-board-link">
              {BOARD_COPY.demoLink}
            </Link>
          </>
        ) : (
          <form className="cx-board-compose" onSubmit={submit}>
            {view.message && <p className="cx-board-wait-line">{retryBlocked
              ? "İlk isteğin hâlâ işleniyor olabilir. Aynı soru için tekrar kredi harcamadan önce işlemi kontrol et."
              : view.message}</p>}
            {last && <button type="button" className={pending ? "cx-board-primary" : "cx-board-link"}
              onClick={() => void start("", undefined, last)} data-board-recover>
              {last.delivered ? BOARD_COPY.openPrevious : BOARD_COPY.checkPrevious}
            </button>}
            {storageKey && available && <button type="button" className="cx-board-link min-h-11" onClick={() => {
              const saved = readNotebook(storageKey);
              if (saved) setResume(saved);
              else setAvailable(false);
            }}>Kayıtlı matematik defterini aç · Ücretsiz</button>}
            {account && storageKey && !pending && !fromSolution && !fromPdfStudy && <>
              <button type="button" className="cx-board-link min-h-11" disabled={opening}
                onClick={()=>bookmarks ? setBookmarks(null) : void openSaved()}>
                {bookmarks ? "Hesap kayıtlarını kapat" : "Hesabımdaki tahta ve defterler"}</button>
              {bookmarks?.items.length===0 && <p role="status">Bu derste hesabına kaydettiğin tahta yok.</p>}
              {bookmarks?.items.map(item=><button type="button" key={item.id} className="cx-board-link min-h-11"
                disabled={opening} onClick={()=>void openSaved(item.id)}>{item.title} · Ücretsiz aç</button>)}
              {bookmarks && bookmarks.page>0 && <button type="button" className="cx-board-link min-h-11" disabled={opening}
                onClick={()=>void openSaved(undefined,bookmarks.page-1)}>Daha yeni kayıtlar</button>}
              {bookmarks?.more && <button type="button" className="cx-board-link min-h-11" disabled={opening}
                onClick={()=>void openSaved(undefined,bookmarks.page+1)}>Daha eski kayıtlar</button>}
            </>}
            <label className="cx-board-wait-question" htmlFor="cx-board-question">
              {BOARD_COPY.composeTitle}
            </label>
            {fromPdfStudy && <p className="cx-board-wait-line">Tahtaya yalnızca yazdığın soru aktarılır. PDF’den gereken bilgileri soruya ekleyebilirsin.</p>}
            <textarea
              id="cx-board-question"
              className="cx-board-textarea"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={BOARD_COPY.composerPlaceholder}
              maxLength={400}
              rows={3}
            />
            <button type="submit" className="cx-board-primary" disabled={pending || draft.trim().length < 2} data-board-start>
              {/* K2 (bayrak ui.v2.kullanim): bedel öğrencinin tarifesinden (K1'de tahta 25). */}
              {BOARD_COPY.title} · {creditLabel(price)}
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
