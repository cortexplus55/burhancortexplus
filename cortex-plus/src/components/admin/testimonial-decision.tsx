"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { decideTestimonial } from "@/app/admin/testimonial-actions";

/** Öğrenci yorumu: "Onayla" ya da "Gizle" (metin düzenlenmez). */
export function TestimonialDecision({ id, status }: { id: string; status: string }) {
  const [pending, startTransition] = useTransition();
  const decide = (decision: "approved" | "hidden") =>
    startTransition(async () => {
      const result = await decideTestimonial(id, decision);
      if (result.ok) toast.success(decision === "approved" ? "Yorum onaylandı." : "Yorum gizlendi.");
      else toast.error(result.error ?? "Kaydedilemedi.");
    });
  return (
    <div className="flex flex-wrap gap-2">
      {status !== "approved" ? (
        <button type="button" className="adm-btn" disabled={pending} onClick={() => decide("approved")}>
          {pending ? "Kaydediliyor…" : "Onayla"}
        </button>
      ) : null}
      {status !== "hidden" ? (
        <button type="button" className="adm-btn" disabled={pending} onClick={() => decide("hidden")}>
          Gizle
        </button>
      ) : null}
    </div>
  );
}
