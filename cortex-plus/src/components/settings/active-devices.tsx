"use client";

import { useRef, useState, useTransition } from "react";
import { AccountSecurityDialog, ReauthPanel } from "./account-security-dialog";
import type { ReauthMethods } from "@/lib/auth/account-security-copy";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type Device = { handle:string; current_device:boolean; platform:string; seen_at:string; expires_at:string | null };
const endpoint = "/api/auth/devices";
const time = (stamp:string) => new Date(stamp).toLocaleString("tr-TR",{dateStyle:"short",timeStyle:"short"});

export function ActiveDevices() {
  const [devices,setDevices] = useState<Device[]>([]);
  const [selected,setSelected] = useState<Device | null>(null);
  const [pending,start] = useTransition();
  const [methods,setMethods] = useState<ReauthMethods | null>(null);
  function close() {
    setSelected(null);
    setMethods(null);
  }
  const [note,setNote] = useState("");
  const trigger = useRef<HTMLButtonElement | null>(null);
  async function load() {
    try {
      const response = await fetch(endpoint,{cache:"no-store"});
      const result = await response.json();
      if (!response.ok || !Array.isArray(result.devices)) throw Error();
      setDevices(result.devices);
    } catch {
      setDevices([]);
      setNote("Oturumlar doğrulanamadı. Biraz sonra tekrar dene.");
    }
  }
  function refresh() {
    setNote("");
    start(load);
  }
  function confirm() {
    if (!selected || pending) return;
    const session = selected;
    start(async () => {
      setNote("");
      try {
        const response = await fetch(endpoint,{method:"PATCH",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({ handle:session.handle, action:session.current_device ? "temporary" : "revoke" })});
        const result = await response.json();
        if (response.status === 403 && result.error === "reauth_required" && result.methods) {
          setMethods(result.methods);
          return;
        }
        if (!response.ok || !result.ok) throw Error();
        setNote(session.current_device ? "Bu oturumun süresi sınırlandı." : "Seçtiğin oturum kapatıldı.");
      } catch {
        setNote("İşlem doğrulanamadı. Listeyi kontrol et.");
      }
      close();
      await load();
    });
  }
  return (
    <details className="text-sm" onToggle={event => { if (event.currentTarget.open) refresh(); }}>
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">Açık cihazlarım</summary>
      <div className="space-y-2">
        {devices.map(device => <div key={device.handle} className="flex flex-wrap items-center justify-between gap-3 border-t py-3">
          <div className="min-w-0">
            <strong>{device.platform}{device.current_device ? " · Bu cihaz" : ""}</strong>
            <p>Son etkinlik {time(device.seen_at)}</p>
            {device.expires_at && <p>Oturum sınırı {time(device.expires_at)}</p>}
          </div>
          <button type="button" disabled={pending} className="cp-set-inline-btn min-h-11"
            onClick={e => { trigger.current = e.currentTarget; setSelected(device); }}>
            {device.current_device ? "Ortak cihaz" : "Çıkış yaptır"}
          </button>
        </div>)}
        <p role="status">{pending ? "Kontrol ediliyor…" : note}</p>
        <button type="button" disabled={pending} className="cp-set-inline-btn min-h-11" onClick={refresh}>Listeyi yenile</button>
      </div>
      {methods ? (
        <AccountSecurityDialog open onClose={close} pending={pending} title="Kimliğini doğrula" returnFocusRef={trigger}>
          <ReauthPanel methods={methods} onVerified={confirm} onCancel={close} busy={pending}
            reason="Diğer cihazın oturumunu kapatmadan önce bu işlemi senin yaptığını doğrulayalım." />
        </AccountSecurityDialog>
      ) : <ConfirmDialog open={!!selected} onOpenChange={open => { if (!open) close(); }}
        title={selected?.current_device ? "Geçici oturum açılsın mı?" : "Diğer cihazdan çıkış yapılsın mı?"}
        description={selected?.current_device ?
          "Bu oturum en fazla bir saat daha açık kalır. Süre uzatılamaz. İşin bitince yine çıkış yap." :
          selected?.platform + " cihazındaki oturum kapatılır. Kaydedilmemiş çalışmalar kaybolabilir."}
        confirmLabel={selected?.current_device ? "Süreyi sınırla" : "Çıkış yaptır"}
        pending={pending} onConfirm={confirm} returnFocusRef={trigger} />}
    </details>
  );
}
