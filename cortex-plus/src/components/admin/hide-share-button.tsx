"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { hideReportedShare } from "@/app/admin/support-actions";

/** Telif bildirimindeki paylaşımı kapatır (G7). */
export function HideShareButton({ requestId }: { requestId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      className="adm-btn"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await hideReportedShare(requestId);
          if (result.ok) toast.success("Paylaşım kapatıldı.");
          else toast.error(result.error ?? "Kaydedilemedi.");
        })
      }
    >
      {pending ? "Kapatılıyor…" : "Paylaşımı kapat"}
    </button>
  );
}
