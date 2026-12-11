"use client";

import Link from "next/link";
import { useState } from "react";
import { UNDO_PAGE_COPY } from "@/lib/auth/account-security-copy";

type State = "idle" | "busy" | "done" | "failed" | "invalid";

/** "Bu ben değilim" düğmesi ve sonucu. Bağlantı yalnız sayfayı açar; işlem düğmeyle olur. */
export function UndoButton({
  token,
  kind,
  alreadyDone,
}: {
  token: string;
  kind: "identity_linked" | "identity_unlinked";
  alreadyDone: boolean;
}) {
  const [state, setState] = useState<State>(alreadyDone ? "done" : "idle");
  const [already, setAlready] = useState(alreadyDone);
  const linked = kind === "identity_linked";

  async function submit() {
    if (state === "busy") return;
    setState("busy");
    try {
      const response = await fetch("/api/auth/hesap-guvenligi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ t: token }),
      });
      const body = (await response.json().catch(() => null)) as { already?: boolean } | null;
      if (response.ok) {
        setAlready(Boolean(body?.already));
        setState("done");
        return;
      }
      setState(response.status === 404 ? "invalid" : "failed");
    } catch {
      setState("failed");
    }
  }

  if (state === "done") {
    return (
      <div role="status" className="space-y-4" data-account-undo-result="done">
        <p className="text-base font-semibold text-[var(--mk-text)]">{UNDO_PAGE_COPY.doneHeading}</p>
        <p className="text-sm leading-relaxed text-[var(--mk-muted)]">
          {already ? UNDO_PAGE_COPY.alreadyDone : linked ? UNDO_PAGE_COPY.doneLinked : UNDO_PAGE_COPY.doneUnlinked}
        </p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-[var(--mk-text)]">
          {UNDO_PAGE_COPY.nextSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-3">
          <Link href="/sifremi-unuttum" className="mk-btn-primary inline-flex min-h-11 items-center justify-center px-6 text-sm font-semibold">
            {UNDO_PAGE_COPY.resetPassword}
          </Link>
          <Link href="/giris" className="inline-flex min-h-11 items-center justify-center px-4 text-sm font-semibold underline underline-offset-4">
            {UNDO_PAGE_COPY.signIn}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed text-[var(--mk-muted)]">
        {linked ? UNDO_PAGE_COPY.linkedAction : UNDO_PAGE_COPY.unlinkedAction}
      </p>
      <button
        type="button"
        onClick={() => void submit()}
        aria-busy={state === "busy" || undefined}
        className="mk-btn-primary inline-flex min-h-11 items-center justify-center px-6 py-3 text-sm font-semibold"
      >
        {state === "busy" ? UNDO_PAGE_COPY.pending : linked ? UNDO_PAGE_COPY.linkedButton : UNDO_PAGE_COPY.unlinkedButton}
      </button>
      {state === "failed" ? (
        <p role="alert" className="text-sm text-[#f87171]">
          {UNDO_PAGE_COPY.failed}
        </p>
      ) : null}
      {state === "invalid" ? (
        <p role="alert" className="text-sm text-[#f87171]">
          {UNDO_PAGE_COPY.invalidBody}
        </p>
      ) : null}
    </div>
  );
}
