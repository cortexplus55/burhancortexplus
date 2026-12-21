import { safeNextPath } from "@/lib/auth/safe-next-path";

/** Yalnız hazırlık davetinin kendi yoluna dönülür. İmza ve süreyi davet sayfası yeniden doğrular. */
export function prepInviteReturnPath(value: unknown): string | undefined {
  const path = safeNextPath(typeof value === "string" ? value : null, "");
  return /^\/hazirlik-davet\/sinif\.[0-9a-f-]{36}\.\d{10,16}\.[A-Za-z0-9_-]{43}$/.test(path) ? path : undefined;
}
