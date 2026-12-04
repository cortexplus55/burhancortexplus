import { createBrowserClient } from "@supabase/ssr";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder.supabase.co";
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "placeholder-key";
  const secure = typeof window !== "undefined" && window.location.protocol === "https:";
  return createBrowserClient(url, key, { cookieOptions: supabaseCookieOptions(secure) });
}
