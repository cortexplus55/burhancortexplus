import { notFound } from "next/navigation";
import { MarketingPage } from "@/components/layout/marketing-page";
import { CopyrightReportForm } from "@/components/legal/copyright-report-form";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { COPYRIGHT_COPY } from "@/lib/legal/copyright-report";
import { PRIVACY_V2_FLAG } from "@/lib/legal/privacy-flag";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: COPYRIGHT_COPY.title,
  description: "Cortex Plus'ta paylaşılan bir içeriğin eserinizi izinsiz kullandığını bildirin.",
  path: "/telif-bildirimi",
});

/** Telif bildirimi (G7, 17 Aralık 2026). Bayrak `privacy_v2` kapalıyken sayfa yoktur. Oturum gerekmez. */
export default async function TelifBildirimiPage() {
  if (!(await isFeatureEnabled(createServiceClient(), PRIVACY_V2_FLAG, null))) notFound();
  return (
    <MarketingPage title={COPYRIGHT_COPY.title} description={COPYRIGHT_COPY.lead} variant="legal">
      <div className="cx-del" data-testid="copyright-report">
        <CopyrightReportForm />
      </div>
    </MarketingPage>
  );
}
