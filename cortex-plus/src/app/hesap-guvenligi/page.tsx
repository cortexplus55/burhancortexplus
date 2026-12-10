import type { Metadata } from "next";
import Link from "next/link";
import { MarketingPage } from "@/components/layout/marketing-page";
import { istanbulDateTime, UNDO_PAGE_COPY } from "@/lib/auth/account-security-copy";
import { loadUndoView } from "@/lib/auth/account-security-undo";
import { createServiceClient } from "@/lib/supabase/server";
import { UndoButton } from "./undo-button";

export const metadata: Metadata = {
  title: UNDO_PAGE_COPY.title,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Hesap güvenliği bildiriminin "Bu ben değilim" sayfası (11 Aralık 2026, G-4). Oturum gerekmez (öğrenci başka
 * cihazdan, çıkış yapmışken açabilir); bağlantı imzalı, 7 gün. GET hiçbir şeyi değiştirmez: işlem düğmeyle olur.
 */
export default async function HesapGuvenligiPage({ searchParams }: { searchParams: Promise<{ t?: string | string[] }> }) {
  const raw = (await searchParams).t;
  const token = Array.isArray(raw) ? raw[0] : raw;
  let view = null;
  try {
    view = token ? await loadUndoView(createServiceClient(), token) : null;
  } catch {
    view = null;
  }

  if (!view || !token) {
    return (
      <MarketingPage title={UNDO_PAGE_COPY.invalidHeading} variant="legal">
        <div className="mk-card max-w-xl space-y-4 p-6" data-account-undo="invalid">
          <p className="text-sm leading-relaxed text-[var(--mk-muted)]">{UNDO_PAGE_COPY.invalidBody}</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/sifremi-unuttum" className="mk-btn-primary inline-flex min-h-11 items-center justify-center px-6 text-sm font-semibold">
              {UNDO_PAGE_COPY.resetPassword}
            </Link>
            <Link href="/iletisim" className="inline-flex min-h-11 items-center justify-center px-4 text-sm font-semibold underline underline-offset-4">
              {UNDO_PAGE_COPY.contact}
            </Link>
          </div>
        </div>
      </MarketingPage>
    );
  }

  const linked = view.kind === "identity_linked";
  return (
    <MarketingPage
      title={linked ? UNDO_PAGE_COPY.linkedHeading(view.provider) : UNDO_PAGE_COPY.unlinkedHeading(view.provider)}
      variant="legal"
    >
      <div className="mk-card max-w-xl space-y-5 p-6" data-account-undo={view.undone ? "already" : "ready"}>
        <p className="text-sm text-[var(--mk-muted)]">{UNDO_PAGE_COPY.when(istanbulDateTime(view.createdAt))}</p>
        <p className="text-sm leading-relaxed text-[var(--mk-text)]">{UNDO_PAGE_COPY.youDidIt}</p>
        <UndoButton token={token} kind={view.kind} alreadyDone={view.undone} />
      </div>
    </MarketingPage>
  );
}
