import "server-only";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

export function practiceRoot(env: Record<string, string | undefined> = process.env) {
  const run = env.CORTEX_LOCAL_PRACTICE;
  if ((env.CORTEX_LOCAL_PRACTICE_DB !== undefined && env.CORTEX_LOCAL_PRACTICE_DB !== "postgres") ||
    env.VERCEL || env.VERCEL_ENV || env.E2E_FIXTURE || !run || !z.string().uuid().safeParse(run).success ||
    env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:3177" ||
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY !== "local-test-only" ||
    env.SUPABASE_SECRET_KEY !== "local-test-only") return null;
  return join(tmpdir(), "cp-practice-" + run);
}

// Local manifest and ephemeral key must both come from the isolated runner.
export function localDatabase() {
  return process.env.CORTEX_LOCAL_PRACTICE_DB === "postgres" && practiceRoot()
    ? process.env.CORTEX_LOCAL_PRACTICE : undefined;
}
