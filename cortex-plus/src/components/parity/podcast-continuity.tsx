"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Pause, Play } from "lucide-react";
import { StudentShellProvider, useStudentShellAccount } from "@/lib/student/student-shell-context";
import { LIBRARY_PATHS } from "@/components/parity/student-shell-nav";
import "@/styles/podcast-mini.css";

type Transport = { title: string; playing: boolean; toggle: () => void };
type Session = {
  slot: HTMLDivElement | null;
  href: string;
  key: string;
  player: ReactNode;
};
type Mount = (slot: HTMLDivElement, key: string, player: ReactNode) => () => void;
const MountContext = createContext<Mount | null>(null);
const ReportContext = createContext<((controls: Transport | null) => void) | null>(null);
const MiniContext = createContext<(Transport & { href: string }) | null>(null);
const SlotContext = createContext<HTMLDivElement | null>(null);

export function usePodcastTransport() {
  return { report: useContext(ReportContext), slot: useContext(SlotContext) };
}

/** Only library lists retain the active session. Entering the radio,
 * another exercise or an account route must release its audio immediately. */
function supportsMini(path: string) {
  return path !== "/sinav-radyosu" && LIBRARY_PATHS.some((route) => route === path);
}

/** One portal target per browser tab. Moving the target preserves the audio
 * element, partial downloads, progress and media keys across Next navigations. */
export function PodcastContinuity({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "";
  const [session, setSession] = useState<Session | null>(null);
  const [controls, report] = useState<Transport | null>(null);
  const target = useRef<HTMLDivElement | null>(null);
  const returning = useRef(false);
  const mount = useCallback<Mount>((slot, key, player) => {
    if (!target.current) {
      target.current = document.createElement("div");
      target.current.style.display = "contents";
    }
    if (target.current.parentElement !== slot) slot.appendChild(target.current);
    const href = location.pathname + location.search;
    setSession({ slot, href, key, player });
    return () => {
      setSession((current) => current?.slot === slot ? { ...current, slot: null } : current);
    };
  }, []);

  const mini = supportsMini(path);
  useEffect(() => {
    if (!session) return;
    if (mini) {
      returning.current = true;
      return;
    }
    if (session.slot) { returning.current = false; return; }
    if (!returning.current || session.href !== location.pathname + location.search) {
      setSession(null);
      return;
    }
    // A cached episode still has to be read before its screen mounts again.
    const timer = setTimeout(() => setSession(null), 20_000);
    return () => clearTimeout(timer);
  }, [path, session, mini]);

  const visible = mini && session && controls ? { ...controls, href: session.href } : null;
  return (
    <MountContext.Provider value={mount}>
      <MiniContext.Provider value={visible}>{children}</MiniContext.Provider>
      {session && target.current ? createPortal(
        <ReportContext.Provider value={report}>
          <SlotContext.Provider value={session.slot}>{session.player}</SlotContext.Provider>
        </ReportContext.Provider>,
        target.current, session.key,
      ) : null}
    </MountContext.Provider>
  );
}

export function PodcastMount({ sessionKey, children }: { sessionKey?: string; children: ReactNode }) {
  const mount = useContext(MountContext);
  const slot = useRef<HTMLDivElement>(null);
  const account = useStudentShellAccount();
  useLayoutEffect(() => {
    if (mount && sessionKey && slot.current) {
      return mount(slot.current, sessionKey, <StudentShellProvider account={account}>{children}</StudentShellProvider>);
    }
  }, [account, children, mount, sessionKey]);
  if (!mount || !sessionKey) return children;
  return <div ref={slot} style={{ display: "contents" }} />;
}

export function PodcastMini() {
  const active = useContext(MiniContext);
  if (!active) return null;
  return (
    <aside aria-label="Podcast" className="cp-pod-mini">
      <Link href={active.href} prefetch={false} aria-label={`Oynatıcıyı aç · ${active.title}`}>{active.title}</Link>
      <button type="button" onClick={active.toggle} aria-label={active.playing ? "Duraklat" : "Oynat"}>
        {active.playing ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}
      </button>
    </aside>
  );
}
