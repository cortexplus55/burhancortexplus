"use client";

import { useState } from "react";
import { COPYRIGHT_COPY, copyrightReportProblem, type CopyrightReportInput } from "@/lib/legal/copyright-report";
import "@/styles/account-deletion.css";

/** Telif bildirimi formu (G7, 17 Aralık 2026). Hesap silme formunun görünümüyle. */
export function CopyrightReportForm() {
  const [form, setForm] = useState<CopyrightReportInput>({ name: "", email: "", contentUrl: "", work: "", details: "", statement: false });
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<CopyrightReportInput>) => setForm((current) => ({ ...current, ...patch }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (state === "sending") return;
    const problem = copyrightReportProblem(form);
    if (problem) {
      setState("error");
      setError(problem);
      return;
    }
    setState("sending");
    setError(null);
    try {
      const response = await fetch("/api/telif-bildirimi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (response.status === 429) throw new Error("Çok sık denediniz. Bir saat sonra yeniden deneyin.");
      if (!response.ok || !body?.ok) throw new Error(body?.error ?? "Bildirim gönderilemedi. Yeniden deneyin.");
      setState("sent");
    } catch (caught) {
      setState("error");
      setError(caught instanceof Error ? caught.message : "Bildirim gönderilemedi. Yeniden deneyin.");
    }
  }

  if (state === "sent") {
    return (
      <p className="cx-del-status" role="status" data-testid="copyright-report-sent">
        {COPYRIGHT_COPY.sent}
      </p>
    );
  }

  const field = (id: keyof CopyrightReportInput, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <>
      <label className="cx-del-label" htmlFor={`copyright-${id}`}>
        {label}
      </label>
      <input
        id={`copyright-${id}`}
        className="cx-del-input"
        value={String(form[id])}
        onChange={(event) => set({ [id]: event.target.value } as Partial<CopyrightReportInput>)}
        {...props}
      />
    </>
  );

  return (
    <form className="cx-del-form" onSubmit={submit} noValidate data-testid="copyright-report-form">
      {field("name", "Adınız ve soyadınız", { autoComplete: "name", required: true })}
      {field("email", "E-posta adresiniz", { type: "email", inputMode: "email", autoComplete: "email", required: true })}
      {field("contentUrl", "Bildirdiğiniz içeriğin bağlantısı", { type: "url", inputMode: "url", placeholder: "https://cortexplus.app/davet/…", required: true })}
      {field("work", "Size ait eserin adı", { required: true })}
      <label className="cx-del-label" htmlFor="copyright-details">
        Açıklama (isteğe bağlı)
      </label>
      <textarea
        id="copyright-details"
        className="cx-del-input"
        rows={4}
        value={form.details}
        onChange={(event) => set({ details: event.target.value })}
      />
      <label className="cx-del-check">
        <input type="checkbox" checked={form.statement} onChange={(event) => set({ statement: event.target.checked })} />
        <span>{COPYRIGHT_COPY.statement}</span>
      </label>
      <p className="cx-del-hint">{COPYRIGHT_COPY.privacy}</p>
      {error ? (
        <p className="cx-del-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="cx-del-submit" disabled={state === "sending"}>
        {state === "sending" ? "Gönderiliyor…" : "Bildirimi gönder"}
      </button>
    </form>
  );
}
