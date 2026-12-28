"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export type TrashEntry = {
  ticket: string;
  document_id: string;
  file_name: string;
  expires_at: string;
  prep_ids: string[];
};

function TrashItem({ item }: { item: TrashEntry }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const resolve = (action: "restore" | "purge") => {
    if (pending) return;
    startTransition(async () => {
      try {
        const res = await fetch(`/api/documents/${item.document_id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ticket: item.ticket }),
        });
        const body = await res.json();
        if (!res.ok || body.ok !== true) {
          toast.error(body.error ?? "İşlem tamamlanamadı.");
        } else if (action === "restore" && body.status === "restored") {
          toast.success("Belge geri yüklendi.", {
            action: { label: "Belgeyi aç", onClick: () => router.push(`/dokumanlar/${item.document_id}`) },
          });
        } else if (action === "restore") {
          toast.error("Geri yükleme doğrulanamadı. Listeyi yenile.");
        } else {
          toast.success(body.status === "pending" ? "Kalıcı silme başlatıldı." : "Belge kalıcı olarak silindi.");
        }
      } catch {
        toast.error("İşlem doğrulanamadı. Listeyi yenile.");
      } finally {
        setOpen(false);
        router.refresh();
      }
    });
  };
  const linked = item.prep_ids.length;
  return (
    <li className="cp-docs-card">
      <div className="min-w-0 grow">
        <p className="cp-docs-name">{item.file_name}</p>
        <p className="cp-docs-meta">
          {new Date(item.expires_at).toLocaleString("tr-TR", {
            dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul",
          })} (TSİ) itibarıyla silinir.
          {linked > 0 && ` Seçilen hazırlık sayısı ${linked}.`}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} className="cp-docs-link cp-tap" onClick={() => resolve("restore")}>
          Geri yükle
        </button>
        <button ref={trigger} type="button" aria-haspopup="dialog" disabled={pending}
          className="cp-docs-delete cp-tap" onClick={() => setOpen(true)}>
          Kalıcı sil
        </button>
      </div>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Kalıcı olarak silinsin mi?"
        description={`“${item.file_name}” silinecek.${linked ? ` Seçtiğin ${linked} hazırlıktan yalnızca değişmeyen ve paylaşılmayanlar silinecek.` : ""} Bu işlem geri alınamaz.`}
        confirmLabel="Kalıcı olarak sil"
        pending={pending}
        pendingLabel="Siliniyor…"
        onConfirm={() => resolve("purge")}
        returnFocusRef={trigger}
      />
    </li>
  );
}

export function DocumentTrash({ entries }: { entries: TrashEntry[] }) {
  if (!entries.length) return null;
  return (
    <details className="min-w-0">
      <summary className="cp-docs-link cp-tap cursor-pointer">Çöp kutusu ({entries.length})</summary>
      <ul className="cp-docs-list">
        {entries.map((item) => <TrashItem key={item.ticket} item={item} />)}
      </ul>
    </details>
  );
}
