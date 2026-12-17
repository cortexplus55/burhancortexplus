import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { homePathForRole } from "@/lib/parity/signup";
import { onboardingPathForRole } from "@/lib/auth/onboarding-path";
import { accountActiveOrUnknown } from "@/lib/auth/active-account";
import {
  NATIVE_STORE_ONLY_MESSAGE,
  nativeGuestHomeRedirect,
  nativeGuestHomeSearch,
  nativePaymentDecision,
} from "@/lib/platform/native-payment-policy";
import { sharedCacheGet, sharedCacheSet } from "@/lib/cache/shared-ttl-cache";
import { csrfDecision } from "@/lib/security/csrf";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";
import { gateFromProfile, SESSION_CONTEXT_TTL_SECONDS, sessionGateKey, type SessionGate } from "@/lib/auth/session-keys";
import {
  applyDeviceCookie,
  checkSignedInDevice,
  checkSignedOutDevice,
  otherDeviceRedirect,
  DEVICE_COOKIE,
  type DeviceCookieUpdate,
} from "@/lib/auth/device-sessions";
import {
  authStorageKey,
  BUDGET_TIMED_OUT,
  isAuthTokenCookie,
  MIDDLEWARE_BUDGET_MS,
  MIDDLEWARE_REFRESH_BUDGET_MS,
  sessionCookieState,
  SIGN_OUT_FLOOR_MS,
  startBudget,
  withinBudget,
  type MiddlewareBudget,
} from "@/lib/supabase/middleware-budget";

/** Legacy veli/öğretmen URL’leri — öğrenci-only ürün. */
const RETIRED_PREFIXES = [
  "/veli",
  "/ogretmen-paneli",
  "/sinifim",
  "/odevlerim",
  "/ogretmenler-ve-profesorler-icin",
];

/**
 * Eski kısa adresler. Sayfa yok; kalıcı ürün de yok.
 * Hedef korumalıysa misafir bir sonraki istekte `/giris?next=` ile düşer.
 */
const LEGACY_ALIASES: Record<string, string> = {
  "/sor": "/soru-coz",
  "/chat": "/ogretmen",
  "/podcast": "/studio/podcast",
  // 2 Kasım 2026: "sık sorulan sorular" için tahmin edilen adres 404 veriyordu; cevaplar Yardım'da.
  "/sss": "/yardim",
};

/**
 * Yeni öğrenciyi taşıyan korumalı adresler: misafir "Tekrar hoş geldin" diyen girişe değil kayda düşer
 * (`next` korunur; kayıttaki "Giriş yap" bağlantısı onu taşır). Sınav kurulumu bağlantıları pazarlama
 * sayfalarından ve Hızlı Tarama sonucundan geliyor.
 */
export function guestEntryPath(path: string, search: URLSearchParams): "/kayit" | "/giris" {
  if (path === "/pay" && search.has("kod")) return "/kayit";
  if (path === "/deneme-sinavlari/resmi/kurulum" || path.startsWith("/deneme-sinavlari/resmi/kurulum/")) return "/kayit";
  return "/giris";
}

// 6 Kasım 2026: `/dashboard`, `/sinav-hazirligi/app`, `/calisma-plani`, `/limitler`, `/paketler` listeden çıktı:
// sayfaları yok, `next.config.ts` yönlendirmesi middleware'den önce hedefe gönderiyor (hedef korumalı).
const PROTECTED_PREFIXES = [
  "/onboarding",
  "/ogretmen",
  "/sohbetler",
  "/dokumanlar",
  "/soru-coz",
  "/quizler",
  "/flashcardlar",
  "/studio",
  "/deneme-sinavlari",
  // "/uygulamalar" bilerek yok: o rota artık yalnızca /araclar’a kalıcı
  // yönlendirme. Korumalı sayılsaydı giriş ekranına emekli adresi taşırdık;
  // böylece "next" parametresi doğrudan gerçek hedefi gösteriyor.
  "/araclar",
  // Sınav Radyosu (1 Aralık 2026): oturumsuz ziyaretçi girişe "next" ile gider, girince radyoya döner.
  "/sinav-radyosu",
  // "Ne hakkında olsun?" akışı (10 Aralık 2026, mobil PR-6): oturumsuz ziyaretçi girişe "next" ile gider.
  "/uret",
  // "Tahtada anlat" (11 Aralık 2026): oturumsuz ziyaretçi girişe "next" ile gider.
  "/tahta",
  "/ilerleme",
  "/krediler",
  "/siniflar",
  "/davet",
  "/pay",
  "/odemeler",
  "/bildirimler",
  "/profil",
  "/ayarlar",
  "/destek",
  "/admin",
  "/tasarim",
];

/**
 * Misafiri girişe göndermeyen korumalı adresler (6 Kasım 2026): yönetim paneli oturumsuz ziyaretçiye 404
 * verir (sayfa koruması `requireAdminPage`), panelin varlığı bile söylenmez. Oturumlu istekte öbür
 * korumalar (hesap durumu, cihaz sınırı) aynen çalışır.
 */
const GUEST_NOT_FOUND_PREFIXES = ["/admin"];

const ONBOARDING_SKIP = [
  "/onboarding",
  // G-4 (11 Aralık 2026): "Bu ben değilim" sayfası kurulumu bitmemiş hesapta da açılır.
  "/hesap-guvenligi",
  "/kayit",
  "/profil",
  "/ayarlar",
  "/destek",
  "/api",
  "/auth",
];

/**
 * Yönlendirme yenilenmiş oturum çerezlerini taşır (6 Kasım 2026). `getUser()` erişim belirtecini
 * yenilediyse yeni çerezler yalnız `supabaseResponse`'tadır; çerezsiz yönlendirme tarayıcıda eski yenileme
 * belirtecini bırakır, sonraki istek onu ikinci kez kullanmaya çalışıp oturumu düşürebilir.
 */
export function redirectCarryingCookies(url: URL | string, carry: NextResponse): NextResponse {
  const response = NextResponse.redirect(url);
  for (const cookie of carry.cookies.getAll()) response.cookies.set(cookie);
  return response;
}

function matches(path: string, prefixes: string[]) {
  return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * Korumalı önekin altındaki herkese açık adres (Faz 7, 20 Kasım 2026): paylaşılan çalışma yolu `/davet/<kod>`
 * misafire de açılır (önizleme + kayıt bağlantısı; sayfa oturumu kendisi okur). `/davet` (davet sayfası) korumalı kalır.
 */
export function publicUnderProtected(path: string): boolean {
  return /^\/davet\/[^/]+\/?$/.test(path);
}

/**
 * Herkese açık tanıtım ve hukuki sayfalar (V1, 17 Aralık 2026): kullanıcıya göre değişmezler, ara katman burada oturum
 * sormaz (`getUser` her ziyaretçide doğrulama sunucusuna gidiyordu). Korumalı hiçbir sayfa bu listede değil; `/`
 * ayrıca ele alınır (girişli öğrenci ana ekrana yönlenir). Mobil uygulamanın ödeme yönlendirmesi ve eski adresler bu
 * kontrolden ÖNCE çalışır.
 */
export const MARKETING_PREFIXES = [
  "/fiyatlandirma",
  "/ozellikler",
  "/ornek",
  "/blog",
  "/sinav-hazirligi",
  "/yks-hazirlik",
  "/lgs-hazirlik",
  "/kpss-hazirlik",
  "/tus-hazirlik",
  "/ders",
  "/rehber",
  "/mufredat",
  "/gizlilik",
  "/kvkk",
  "/kullanim-kosullari",
  "/cerez-politikasi",
  "/hakkimizda",
  "/iletisim",
  "/kunye",
  "/mesafeli-satis",
  "/on-bilgilendirme",
  "/iptal-iade",
  "/teslimat",
  "/llms.txt",
  "/llms-full.txt",
  "/sitemap.xml",
  "/robots.txt",
];

export function isMarketingPath(path: string): boolean {
  return matches(path, MARKETING_PREFIXES);
}

/**
 * Ana sayfada oturum sorusu gereksiz mi: oturum çerezi ve cihaz notu çerezi yoksa ziyaretçi kesin misafirdir (girişli
 * yönlendirme ve "başka cihazda açıldı" notu yalnız bu çerezlerle mümkün).
 */
export function guestHomeWithoutSession(cookieState: "none" | "valid" | "refresh", hasDeviceCookie: boolean): boolean {
  return cookieState === "none" && !hasDeviceCookie;
}

/** API uçları: ara katman oturum sormaz (bkz. `updateSession`). */
export function isApiPath(path: string): boolean {
  return path === "/api" || path.startsWith("/api/");
}

/** Süresi dolan ya da düşen oturum denetimi: istek geçirilir, iz başlıkta ve günlükte kalır. */
function sessionCheckSkipped(response: NextResponse, path: string, step: string, budget: MiddlewareBudget): NextResponse {
  console.warn("middleware_check_timeout", { path, step, ms: budget.elapsed() });
  response.headers.set("x-session-check", "skipped");
  return response;
}

/** Oturum çerezlerini yanıtta siler (çıkış isteği süre içinde bitmediyse). */
function expireAuthCookies(response: NextResponse, request: NextRequest): NextResponse {
  for (const cookie of request.cookies.getAll()) {
    if (isAuthTokenCookie(cookie.name)) response.cookies.set(cookie.name, "", { path: "/", maxAge: 0 });
  }
  return response;
}

/**
 * Askıdaki ya da silinmiş hesabın çıkışı süreyle sınırlı (bütçe bitmişse de en az `SIGN_OUT_FLOOR_MS`). Bitmezse
 * çağıran oturum çerezlerini yanıtta kendisi siler.
 */
async function signOutWithin(supabase: { auth: { signOut: (options: { scope: "local" }) => Promise<unknown> } }, budget: MiddlewareBudget): Promise<boolean> {
  const done = await withinBudget(
    () => supabase.auth.signOut({ scope: "local" }).then(() => true, () => false),
    Math.max(budget.remaining(), SIGN_OUT_FLOOR_MS),
  );
  return done === true;
}

export async function updateSession(request: NextRequest) {
  // CSRF ikinci katı (güvenlik denetimi, 4 Aralık 2026): başka siteden gelen yazma isteği çerezlere ve Supabase'e
  // hiç dokunmadan reddedilir. Muaf yollar ve kural: `lib/security/csrf.ts`.
  const csrf = csrfDecision({
    method: request.method,
    pathname: request.nextUrl.pathname,
    origin: request.headers.get("origin"),
    requestOrigin: request.nextUrl.origin,
    appUrl: process.env.NEXT_PUBLIC_APP_URL,
  });
  if (!csrf.ok) {
    // Edge'de: yalnız yol ve köken yazılır (çerez, gövde, IP yok). Kalıcı kayıt yok; Vercel günlüğünde aranır.
    console.warn("security_event", JSON.stringify({ kind: "cross_origin_blocked", path: request.nextUrl.pathname.slice(0, 120), origin: csrf.origin }));
    return NextResponse.json(
      { error: "cross_origin_blocked", message: "Bu istek başka bir siteden geldiği için reddedildi." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder.supabase.co";
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "placeholder-key";

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookieOptions: supabaseCookieOptions(request.nextUrl.protocol === "https:"),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  const path = request.nextUrl.pathname;

  // Mobil uygulamada web ödemesi yok (26 Kasım 2026, App Store 3.1.1 / Google Play): web'e özgü ödeme sayfası
  // uygulamanın mağaza abonelik ekranına yönlenir, ödeme başlatan uç reddeder. Tarayıcıda karar her zaman null.
  const nativePayment = nativePaymentDecision(path, request.headers.get("user-agent"));
  if (nativePayment?.kind === "block") {
    return NextResponse.json(
      { error: nativePayment.error, message: NATIVE_STORE_ONLY_MESSAGE },
      { status: nativePayment.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (nativePayment?.kind === "redirect") {
    const url = request.nextUrl.clone();
    url.pathname = nativePayment.to;
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (matches(path, RETIRED_PREFIXES)) {
    const url = request.nextUrl.clone();
    url.pathname = "/ogretmen";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const barePath = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  const alias = LEGACY_ALIASES[barePath];
  if (alias) {
    const url = request.nextUrl.clone();
    url.pathname = alias;
    return NextResponse.redirect(url);
  }

  if (
    path === "/onboarding/veli" ||
    path.startsWith("/onboarding/veli/") ||
    path === "/onboarding/ogretmen" ||
    path.startsWith("/onboarding/ogretmen/")
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/onboarding";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // API uçları oturumu kendisi okur ve yeniler (`withUser`, `createClient`; rota yanıtı yenilenen çerezi yazar). Ara
  // katman API'de yalnız oturum yeniliyordu ve hiçbir API isteğini engellemiyordu: her API isteği doğrulama sunucusuna
  // iki kez gidiyordu. Yük testinde (4 Aralık 2026) bu çift sorgu da bağlantı havuzunda sıra bekledi.
  if (isApiPath(path)) return supabaseResponse;

  // Tanıtım sayfaları oturum sormaz (V1). Oturum yenilemesi bir sonraki uygulama sayfasında yapılır.
  if (isMarketingPath(path)) return supabaseResponse;

  // Zaman bütçesi (4 Aralık 2026): oturum ve hesap sorguları en çok 3,5 sn (oturum yenilenirken 8 sn) beklenir; süre
  // dolarsa istek geçirilir, sayfa oturumu kendisi denetler. Ayrıntı: `middleware-budget.ts`.
  const cookieState = sessionCookieState(request.cookies.getAll(), Date.now(), authStorageKey(supabaseUrl));

  // Ana sayfaya gelen misafir (oturum ve cihaz çerezi yok): `getUser` sorulmaz. Uygulamadaki misafir yine kayda gider.
  if (path === "/" && guestHomeWithoutSession(cookieState, Boolean(request.cookies.get(DEVICE_COOKIE)?.value))) {
    const nativeGuest = nativeGuestHomeRedirect(path, request.headers.get("user-agent"), false);
    if (nativeGuest) {
      const url = request.nextUrl.clone();
      url.pathname = nativeGuest;
      url.search = nativeGuestHomeSearch(request.nextUrl.searchParams);
      return redirectCarryingCookies(url, supabaseResponse);
    }
    return supabaseResponse;
  }
  const budget = startBudget(cookieState === "refresh" ? MIDDLEWARE_REFRESH_BUDGET_MS : MIDDLEWARE_BUDGET_MS);
  const userRead = await withinBudget(
    () => supabase.auth.getUser().then((result) => result, () => null),
    budget.remaining(),
  );
  if (userRead === BUDGET_TIMED_OUT || userRead === null) {
    return sessionCheckSkipped(supabaseResponse, path, userRead === null ? "user_error" : cookieState === "refresh" ? "user_refresh" : "user", budget);
  }
  const user = userRead.data.user;

  const isProtected = matches(path, PROTECTED_PREFIXES) && !publicUnderProtected(path);

  // Hesap paylaşımı koruması (31 Ekim 2026): en çok 2 açık cihaz. Yalnız uygulama sayfaları (ve oturumsuzken ana
  // sayfa) sorulur; API, cron, auth dönüşü, pazarlama ve statik dosya sorulmaz. Ayrıntı: device-sessions.ts.
  let device: DeviceCookieUpdate = null;
  const withDevice = (response: NextResponse) => applyDeviceCookie(response, device, request);

  // Cihaz sınırıyla düşen oturumun getUser'ı "kullanıcı yok" der; çerezde o oturum varsa nedenini söyleriz.
  if (!user && (isProtected || path === "/")) {
    const gate = await withinBudget(() => checkSignedOutDevice(request), budget.remaining());
    if (gate !== BUDGET_TIMED_OUT) {
      if (gate.revoked) return otherDeviceRedirect(request, supabaseResponse, isProtected);
      device = gate.cookie;
    }
  }

  // Uygulamada oturumsuz ziyaretçi tanıtım sayfası (web fiyatı, PayTR) yerine kayda gider.
  const nativeGuestHome = nativeGuestHomeRedirect(path, request.headers.get("user-agent"), Boolean(user));
  if (nativeGuestHome) {
    const url = request.nextUrl.clone();
    url.pathname = nativeGuestHome;
    // Davet kodu ve hedef kayda taşınır (4 Aralık 2026): `cortexplus.app/?ref=…` uygulamada açılınca kod kaybolmasın.
    url.search = nativeGuestHomeSearch(request.nextUrl.searchParams);
    return withDevice(redirectCarryingCookies(url, supabaseResponse));
  }

  if (isProtected && !user && !matches(path, GUEST_NOT_FOUND_PREFIXES)) {
    const url = request.nextUrl.clone();
    // Kodlu bağlantı (/pay?kod=…) sosyal medyadan yeni öğrenciye gidiyor (20 Ekim 2026): "Tekrar hoş
    // geldin" diyen giriş yerine kayıt açılır; kayıttaki "Giriş yap" bağlantısı `next`i taşır.
    url.pathname = guestEntryPath(path, request.nextUrl.searchParams);
    // Sorgu `next`in içinde kalır: beta kodu bağlantısı (/pay?kod=…) girişten ve kayıttan
    // sonra kutusu dolu açılır (19 Ekim 2026). Sorgusuz yolda adres eskisi gibi.
    url.search = "";
    url.searchParams.set("next", `${path}${request.nextUrl.search}`);
    return withDevice(redirectCarryingCookies(url, supabaseResponse));
  }

  if (!user) return withDevice(supabaseResponse);

  const needsRole =
    isProtected || path === "/" || path === "/giris" || path === "/kayit";
  if (!needsRole) return supabaseResponse;

  // Durum iki okumada da gelmezse 503 yerine geçir (29 Ekim 2026): canlıda tek RPC hatası `_rsc`
  // isteğini düşürüp sayfayı boş bırakıyordu. Askı ve silinme `false` ile kesindir, aynen engellenir;
  // okunamayan durum sayfa kapısında (`requireUser`) ve RLS'te bir kez daha denetlenir.
  // Faz 2 (madde 2.2): hesap durumu + profil 45 sn paylaşımlı önbellekten (yalnız etkin ve kurulumu bitmiş hesap
  // yazılır; askı, silinme ve profil güncellemesi kaydı siler). Önbellek boşsa iki okuma tek turda (eskiden sıralıydı:
  // durum → cihaz → profil).
  const cachedGate = await sharedCacheGet<SessionGate>(sessionGateKey(user.id));
  const gateHit = cachedGate?.active === true && typeof cachedGate.onboarding_completed_at === "string" ? cachedGate : null;
  type ProfileGateRow = { primary_role?: string | null; onboarding_completed_at?: string | null; deleted_at?: string | null };
  type ProfileGateRead = { data: ProfileGateRow | null; error: unknown };
  const gateRead: [boolean | null, ProfileGateRead] | typeof BUDGET_TIMED_OUT = gateHit
    ? [true, { data: gateHit, error: null }]
    : await withinBudget(
        () =>
          Promise.all([
            accountActiveOrUnknown(supabase),
            supabase
              .from("profiles")
              .select("primary_role, onboarding_completed_at, deleted_at")
              .eq("id", user.id)
              .maybeSingle()
              .then((read): ProfileGateRead => ({ data: read.data as ProfileGateRow | null, error: read.error })),
          ]),
        budget.remaining(),
      );
  // Süre doldu: hesap durumu bilinmiyor (geçirilir, aşağıdaki "okunamadı" yolu); profil okunamadı sayılır.
  const gateTimedOut = gateRead === BUDGET_TIMED_OUT;
  if (gateTimedOut) console.warn("middleware_check_timeout", { path, step: "gate", ms: budget.elapsed() });
  const [active, profileRead]: [boolean | null, ProfileGateRead] = gateTimedOut
    ? [null, { data: null, error: { code: "middleware_budget" } }]
    : gateRead;
  const accountCheckSkipped = active === null;
  if (accountCheckSkipped) {
    console.warn("account_status_unavailable", { path, rsc: request.nextUrl.searchParams.has("_rsc") });
  }
  const finish = (response: NextResponse) => {
    if (accountCheckSkipped) response.headers.set("x-account-check", "skipped");
    return withDevice(response);
  };
  if (active === false) {
    // Askıdaki hesap nedenini görsün (plan 4.1); silinmiş hesap eskisi gibi sessiz çıkar.
    let status: string | null = null;
    try {
      const read = await withinBudget(async () => (await supabase.rpc("current_account_status")).data, budget.remaining());
      status = typeof read === "string" ? read : null;
    } catch {
      status = null;
    }
    const signedOut = await signOutWithin(supabase, budget);
    const url = request.nextUrl.clone();
    url.pathname = "/giris";
    url.search = status === "suspended" ? "?durum=askida" : "";
    const response = redirectCarryingCookies(url, supabaseResponse);
    return signedOut ? response : expireAuthCookies(response, request);
  }

  // Askı ve silinmeden sonra: kapalı hesabın cihazı sayılmaz. Sınırı aşan bir cihaz SQL'de düşer; bu tarayıcının
  // oturumu daha önce düşürüldüyse (auth.sessions silinemediyse) burada çıkış yapılır.
  if (isProtected) {
    const gate = await withinBudget(() => checkSignedInDevice({ request, auth: supabase.auth, userId: user.id }), budget.remaining());
    if (gate === BUDGET_TIMED_OUT) {
      console.warn("middleware_check_timeout", { path, step: "device", ms: budget.elapsed() });
    } else if (gate.revoked) {
      const signedOut = await signOutWithin(supabase, budget);
      const response = otherDeviceRedirect(request, supabaseResponse, true);
      return signedOut ? response : expireAuthCookies(response, request);
    } else {
      device = gate.cookie;
    }
  }

  const { data: profile, error: profileError } = profileRead;
  if (!gateHit && !profileError) {
    const gate = gateFromProfile(active, profile);
    if (gate) await sharedCacheSet(sessionGateKey(user.id), gate, SESSION_CONTEXT_TTL_SECONDS);
  }

  // Profil okunamadıysa "profil yok" değildir: kuruluma göndermek yerine geçirilir (aynı gerekçe).
  if (profileError) {
    console.warn("profile_unavailable", { path });
    return finish(supabaseResponse);
  }

  if (profile?.deleted_at) {
    const signedOut = await signOutWithin(supabase, budget);
    const url = request.nextUrl.clone();
    url.pathname = "/giris";
    url.search = "";
    const response = redirectCarryingCookies(url, supabaseResponse);
    return signedOut ? response : expireAuthCookies(response, request);
  }

  const role = (profile?.primary_role as string | undefined) ?? "student";
  const home = homePathForRole(role);

  if (path === "/" || path === "/giris" || path === "/kayit") {
    const url = request.nextUrl.clone();
    url.pathname = home;
    url.search = "";
    return finish(redirectCarryingCookies(url, supabaseResponse));
  }

  if (!profile?.onboarding_completed_at && !matches(path, ONBOARDING_SKIP)) {
    const url = request.nextUrl.clone();
    url.pathname = onboardingPathForRole(role);
    return finish(redirectCarryingCookies(url, supabaseResponse));
  }

  return finish(supabaseResponse);
}
