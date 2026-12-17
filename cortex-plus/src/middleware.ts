import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { isE2eFixturePath } from "@/lib/e2e-fixture";

export async function middleware(request: NextRequest) {
  // G9 (17 Aralık 2026): örnek ekranlar ve örnek uçlar canlı yayında hiç açılmaz (sayfa koşulunun yedeği).
  if (process.env.VERCEL_ENV === "production" && isE2eFixturePath(request.nextUrl.pathname)) {
    return new NextResponse(null, { status: 404 });
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$|api/payments/paytr/callback).*)",
  ],
};
