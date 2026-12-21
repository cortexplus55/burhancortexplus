import { EXPECTED_SUPABASE_PROJECT_REF } from "@/lib/supabase/config-check";

/** Mağaza testleri yalnız ayrı test sunucusunda, bilinçli olarak açıkken çalışır. */
export function acceptsStoreEnvironment(environment: unknown): boolean {
  const production = process.env.VERCEL_ENV === "production"
    || (!process.env.VERCEL_ENV && process.env.NODE_ENV === "production");
  if (production) return environment === "PRODUCTION";
  // Ayrı bir test projesi olmadan önizleme de canlı cüzdana hak yazabilir.
  const ref = process.env.REVENUECAT_SANDBOX_PROJECT_REF?.trim();
  if (!ref || !/^[a-z0-9]{20}$/.test(ref) || ref === EXPECTED_SUPABASE_PROJECT_REF ||
      process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") !== "https://" + ref + ".supabase.co") return false;
  return (process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "development"
      || (!process.env.VERCEL_ENV && (process.env.NODE_ENV === "test" || process.env.NODE_ENV === "development")))
    && environment === "SANDBOX" && process.env.REVENUECAT_ALLOW_SANDBOX?.trim() === "1";
}
