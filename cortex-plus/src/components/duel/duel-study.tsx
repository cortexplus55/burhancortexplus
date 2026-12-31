"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DuelBoardRow } from "@/lib/learning/duel-board";
import type { StudyCommand } from "@/lib/learning/duel-group";
import { clockText, studyTimes, type StudySnapshot } from "@/lib/learning/duel-study";

import { PrivateStudy } from "./private-study";

export function DuelStudy({ viewerId, code, shareUrl, owner, active, onBoard, onActive }: {
  viewerId?: string | null; code: string; shareUrl: string; owner: boolean; active: boolean;
  onBoard?: (board: DuelBoardRow[]) => void;
  onActive?: () => void;
}) {
  const [invite, setInvite] = useState("");
  const [sample, setSample] = useState<{ clock: StudySnapshot; at: number } | null>(null);
  const [now, setNow] = useState(0);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [denied, setDenied] = useState(false);
  const inFlight = useRef<AbortController | null>(null);
  const changing = useRef(false);
  const bothFinished = useRef(false);

  useEffect(() => {
    if (!owner && !active) setInvite(/^#ortak=([\da-f-]{36})$/.exec(location.hash)?.[1] ?? "");
  }, [owner, active]);

  const sync = useCallback(async (cmd?: StudyCommand) => {
    if (changing.current || (!cmd && (inFlight.current || document.hidden))) return;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    if (cmd) {
      changing.current = true;
      setPending(true);
      setNotice("");
    }
    try {
      const query = !cmd && onBoard && !bothFinished.current ? "?board=1" : "";
      const response = await fetch(`/api/duels/${code}/study${query}`, {
        method: cmd ? "POST" : "GET", cache: "no-store", signal: controller.signal,
        ...(cmd ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(cmd) } : {}),
      });
      if ([401, 403, 404].includes(response.status)) {
        if (controller === inFlight.current) {
          setDenied(true);
          setSample(null);
          setInvite("");
        }
        return;
      }
      if (!response.ok) throw new Error();
      const { invite: key, board, ...clock } = await response.json() as StudySnapshot & {
        invite?: string; board?: DuelBoardRow[];
      };
      if (controller !== inFlight.current) return;
      if (cmd?.action === "join") {
        history.replaceState(history.state, "", location.pathname + location.search);
        location.reload();
        return;
      }
      if (board && onBoard && board.some(row => row.own)) {
        bothFinished.current = board.some(row => !row.own);
        onBoard(board);
      }
      if (key) setInvite(key);
      onActive?.();
      if (clock.paired) {
        setInvite("");
        setNotice("");
      }
      const at = performance.now();
      setSample(previous => previous && previous.clock.revision > clock.revision ? previous : { clock, at });
      setNow(at);
      setOffline(!navigator.onLine);
    } catch {
      if (controller === inFlight.current) setOffline(true);
    } finally {
      window.clearTimeout(timeout);
      if (controller === inFlight.current) {
        inFlight.current = null;
        changing.current = false;
        setPending(false);
      }
    }
  }, [code, onBoard, onActive]);

  const watching = !denied && (active || !!sample);
  useEffect(() => {
    if (!watching) return;
    const refresh = () => { if (!document.hidden && navigator.onLine) void sync(); };
    const disconnect = () => setOffline(true);
    refresh();
    const poll = window.setInterval(refresh, 3000);
    const tick = window.setInterval(() => { if (!document.hidden) setNow(performance.now()); }, 500);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", disconnect);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", disconnect);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [watching, sync]);

  useEffect(() => () => {
    inFlight.current?.abort();
    inFlight.current = null;
    changing.current = false;
  }, [code]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl + "#ortak=" + invite);
      setNotice("Tek kişilik davet kopyalandı.");
    } catch {
      setNotice("Kopyalanamadı. Pano iznini kontrol et.");
    }
  }

  if (denied) return <p className="cp-duel-muted" role="status">Ortak çalışmaya erişilemiyor. Davetini ve hesabını kontrol et.</p>;
  if (!owner && !active && !invite) return null;
  const clock = sample?.clock;
  const times = sample && studyTimes(sample.clock, sample.clock.serverNow + Math.max(0, now - sample.at));
  return (
    <div className="cp-duel-bot-pick" role="group" aria-label="Ortak çalışma">
      {offline ? <p role="status">Bağlantı kesildi. Ortak süreler doğrulanıyor.</p> : null}
      {active && !clock && !offline ? <p role="status">Ortak süreler alınıyor…</p> : clock?.paired && times ? (
        <>
          <p className="cp-duel-kicker" role="status">{clock.mode === "study" ? "Birlikte çalışıyorsunuz" : clock.mode === "break" ? "Mola" : "Sayaç durdu"}</p>
          <p role="timer">Çalışma {clockText(times.studyMs)} · Mola {clockText(times.breakMs)}</p>
          <div className="cp-duel-actions">
            {(["study", "break", "stopped"] as const).filter(mode => mode !== clock.mode).map(mode => (
              <button key={mode} type="button" className="cp-duel-secondary" disabled={offline || pending}
                onClick={() => void sync({ action: mode, revision: clock.revision })}>
                {mode === "study" ? "Çalış" : mode === "break" ? "Mola ver" : "Durdur"}
              </button>
            ))}
          </div>
          {viewerId && !offline && <PrivateStudy key={viewerId} code={code} viewerId={viewerId} owner={owner} studyMs={times.studyMs} />}
        </>
      ) : owner ? (
        <>
          <p className="cp-duel-muted">Çalışma ve mola sürelerini bir arkadaşınla paylaş. Özel sıralamayı yalnız ikiniz görürsünüz.</p>
          <button type="button" className="cp-duel-secondary" disabled={pending}
            onClick={() => invite ? void copy() : void sync({ action: "invite" })}>
            {invite ? "Ortak daveti kopyala" : "Ortak çalışma daveti hazırla"}
          </button>
          {notice ? <p role="status">{notice}</p> : null}
        </>
      ) : invite ? (
        <button type="button" className="cp-duel-secondary" disabled={pending}
          onClick={() => void sync({ action: "join", invite })}>Ortak çalışmaya katıl</button>
      ) : null}
    </div>
  );
}
