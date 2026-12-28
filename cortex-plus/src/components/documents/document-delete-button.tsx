"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type Plan = { id: string; title: string; selectable: boolean };

export function DocumentDeleteButton({ documentId }: { documentId: string }) {
  const router = useRouter();
  const path = usePathname();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [confirming, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  function setConfirming(open: boolean) {
    if (open) {
      setPlans(null);
      setSelected([]);
      setUnavailable(false);
    }
    setOpen(open);
  }

  useEffect(() => {
    if (!confirming) return;
    const controller = new AbortController();
    async function preview() {
      try {
        const res = await fetch(`/api/documents/${documentId}`, { cache: "no-store", signal: controller.signal });
        const body = await res.json();
        if (!res.ok || !Array.isArray(body.plans)) throw new Error();
        if (!controller.signal.aborted) setPlans(body.plans);
      } catch {
        if (!controller.signal.aborted) setUnavailable(true);
      }
    }
    void preview();
    return () => controller.abort();
  }, [confirming, documentId]);

  function remove() {
    if (!plans || pending) return;
    startTransition(async () => {
      try {
        const res = await fetch(`/api/documents/${documentId}`, {
          method: "DELETE",
          ...(selected.length ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prepIds: selected }),
          } : {}),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || body.status !== "trashed") {
          toast.error(body.error ?? "Belge taşınamadı. Listeyi yenile.");
          setConfirming(false);
          return;
        }
        toast.success("Çöp kutusuna taşındı. 30 gün içinde geri alabilirsin.");
        setConfirming(false);
        if (path === `/dokumanlar/${documentId}`) router.replace("/dokumanlar");
        router.refresh();
      } catch {
        toast.error("İşlem doğrulanamadı. Listeyi yenile.");
      }
    });
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="cp-docs-delete cp-tap"
        onClick={() => setConfirming(true)}
        aria-haspopup="dialog"
      >
        <Trash2 className="h-4 w-4" aria-hidden />
        Sil
      </button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Belge silinsin mi?"
        description={
          <>
            <span className="cx-confirm-line">Belge 30 gün çöp kutusunda kalır. Çalışmaların varsayılan olarak korunur.</span>
            {!plans ? (
              <span className="cx-confirm-line" role="status">
                {unavailable ? "Bağlı çalışmalar okunamadı. Lütfen tekrar dene." : "Bağlı çalışmalar kontrol ediliyor…"}
              </span>
            ) : plans.length ? (
              <span className="cx-confirm-line">
                <strong>Bağlı hazırlıklar ({plans.length})</strong>
                <span className="block">Belge kalıcı olarak silindiğinde işaretlediğin hazırlıklar da silinir. Çalışmaya devam ettiğin hazırlıklar korunur.</span>
                <span className="mt-1 block max-h-[32dvh] overflow-y-auto overscroll-contain">
                  {plans.map((plan) => (
                    <label key={plan.id} className="flex min-h-11 items-center gap-2 py-1">
                      <input
                        type="checkbox"
                        disabled={!plan.selectable || pending}
                        className="size-5 shrink-0"
                        checked={selected.includes(plan.id)}
                        onChange={(event) => setSelected(event.target.checked
                          ? [...selected, plan.id]
                          : selected.filter((id) => id !== plan.id))}
                      />
                      <span className="min-w-0 wrap-anywhere">
                        {plan.title}{!plan.selectable && " · Korunuyor"}
                      </span>
                    </label>
                  ))}
                </span>
              </span>
            ) : null}
          </>
        }
        confirmLabel={selected.length ? `Belge ve ${selected.length} hazırlığı sil` : "Yalnız belgeyi sil"}
        confirmDisabled={!plans}
        pendingLabel="Taşınıyor…"
        pending={pending}
        onConfirm={remove}
        returnFocusRef={triggerRef}
      />
    </>
  );
}
