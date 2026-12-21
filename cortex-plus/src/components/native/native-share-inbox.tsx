"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { FileText, ImageIcon, X } from "lucide-react";
import { askBarOnPath } from "@/lib/mobile/ask-bar-routes";
import { formatFileSize } from "@/lib/documents/guest-handoff";
import { isNativeApp } from "@/lib/platform/native";
import {
  offerSharedDraft, shareBridge, sharedDraft, sharedItem, type ShareItem,
} from "@/lib/platform/native-share-inbox";
import "@/styles/native-share-inbox.css";

/** Sadece öğrenci sekmelerinde. İlk açılış, kilit, ders ve sınav sırasında dosya gösterme. */
export function NativeShareInbox() {
  const path = usePathname();
  const teacher = path === "/ogretmen";
  const eligible = teacher || askBarOnPath(path);
  const router = useRouter();
  const [item, setItem] = useState<ShareItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const reading = useRef<AbortController | null>(null);
  const selected = useRef<string | null>(null);
  const refresh = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    if (!isNativeApp()) return;
    let active = true;
    let version = 0;
    let expiry: number | undefined;
    const stop: Array<() => void> = [];
    const change = (next: ShareItem | null) => {
      if (!active) return;
      if (selected.current !== next?.id) {
        reading.current?.abort();
        reading.current = null;
        selected.current = next?.id ?? null;
        setNotice("");
        setBusy(false);
      }
      setItem(next);
    };
    void shareBridge().then(async (bridge) => {
      if (!bridge || !active) return;
      const check = async () => {
        const request = ++version;
        const raw = await bridge.peek().catch(() => null);
        if (!active || request !== version) return;
        const next = sharedItem(raw);
        window.clearTimeout(expiry);
        if (next) {
          // Süre ilk görüntülemede başlamaz. Kalan süreyi vermeyen eski sürümlerde
          // yalnızca bekleyen bir dosya varken geçerliliğini yeniden sor.
          expiry = window.setTimeout(() => {
            if (!active || selected.current !== next.id) return;
            if (next.remainingMs !== undefined) change(null);
            void check();
          }, next.remainingMs ?? 30_000);
        }
        change(next);
      };
      refresh.current = check;
      const logout = (event: Event) => {
        if (!(event.target instanceof HTMLFormElement) || new URL(event.target.action).pathname !== "/api/auth/signout") return;
        ++version;
        const id = selected.current;
        change(null);
        if (id) void bridge.discard({ id }).catch(() => undefined);
      };
      document.addEventListener("submit", logout, true);
      stop.push(() => document.removeEventListener("submit", logout, true));
      const visibility = () => {
        if (document.hidden) reading.current?.abort();
        else void check();
      };
      document.addEventListener("visibilitychange", visibility);
      stop.push(() => document.removeEventListener("visibilitychange", visibility));
      void check();
      const handle = await bridge.addListener("received", check).catch(() => null);
      if (handle) {
        if (!active) return void handle.remove();
        stop.push(() => void handle.remove());
        void check();
      }
      // iOS paylaşım uzantısı ana uygulamayı başlatmaz. Dönüşte App Group'a bak.
      const { App } = await import("@capacitor/app");
      if (!active) return;
      const state = await App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) void check();
        else reading.current?.abort();
      });
      if (!active) return void state.remove();
      stop.push(() => void state.remove());
    }).catch(() => undefined);
    return () => {
      active = false;
      refresh.current = null;
      window.clearTimeout(expiry);
      reading.current?.abort();
      stop.forEach((off) => off());
    };
  }, []);

  useEffect(() => () => { reading.current?.abort(); }, [path]);

  if (!eligible || !item || typeof document === "undefined") return null;

  const dismiss = () => {
    reading.current?.abort();
    selected.current = null;
    setItem(null);
    void shareBridge().then((bridge) => bridge?.discard({ id: item.id })).catch(() => undefined);
  };
  const preview = async () => {
    if (!teacher) {
      router.push("/ogretmen");
      return;
    }
    if (reading.current || selected.current !== item.id || document.hidden || document.documentElement.classList.contains("cx-locked")) return;
    const controller = new AbortController();
    reading.current = controller;
    setBusy(true);
    setNotice("");
    try {
      const bridge = await shareBridge();
      if (!bridge) throw new Error("bridge_missing");
      const file = await sharedDraft(bridge, item, controller.signal);
      if (controller.signal.aborted || document.hidden || document.documentElement.classList.contains("cx-locked")) return;
      if (!offerSharedDraft(file)) {
        setNotice("Önce açık eki veya konuşmayı tamamla, ardından tekrar dene.");
        return;
      }
      dismiss();
    } catch {
      if (!controller.signal.aborted) {
        setNotice("Dosya açılamadı. Kaynak uygulamadan yeniden paylaşabilirsin.");
        await refresh.current?.();
      }
    } finally {
      if (reading.current === controller) {
        reading.current = null;
        setBusy(false);
      }
    }
  };
  const pdf = item.mime === "application/pdf";
  const Icon = pdf ? FileText : ImageIcon;
  return createPortal(
    <aside className="cx-share-inbox" aria-label="Telefondan paylaştığın dosya">
      <Icon aria-hidden size={22} />
      <div aria-live="polite">
        <strong>{pdf ? "Paylaşılan PDF" : "Paylaşılan fotoğraf"} · {formatFileSize(item.size)}</strong>
        <p>{notice || "Gönderene kadar yalnızca telefonunda kalır."}</p>
      </div>
      <button type="button" className="cx-share-dismiss" onClick={dismiss} aria-label="Paylaşımı sil"><X aria-hidden /></button>
      <button type="button" className="cx-share-open" disabled={busy} onClick={() => void preview()}>
        {busy ? "Dosya açılıyor…" : teacher ? "Taslakta önizle" : "Öğretmen ekranını aç"}
      </button>
    </aside>,
    document.body,
  );
}
