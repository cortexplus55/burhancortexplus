"use client";

import { plusContext } from "@/lib/mobile/plus-context";
import { ContextHelp } from "@/components/support/context-help";

import { studioScreen } from "@/lib/studio-screen";
import { syncLearningPrefsOnce } from "@/lib/client/learning-prefs-store";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, FileText, Flame, History, Library, NotebookPen, Radio, ShieldCheck, Sparkles, Users, X } from "lucide-react";
import { HOME_SEND_EVENT, HOME_START_EVENT, HOME_VOICE_EVENT, HOME_VOICE_PARAM, isHomeSendKind, openTeacherInput, type HomeSendKind } from "@/lib/ui/home-events";
import { useDismiss } from "@/lib/ui/use-dismiss";
import { PlusSheet } from "@/components/mobile/plus-sheet";
import { AskBar } from "@/components/mobile/ask-bar";
import { askBarOnPath } from "@/lib/mobile/ask-bar-routes";
import { teacherCharacter } from "@/lib/teacher/characters";
import { SectionLinks } from "@/components/parity/section-links";
import { LibrarySearch } from "@/components/parity/library-search";
import { PodcastMini } from "@/components/parity/podcast-continuity";
import { StudentBottomNav } from "@/components/parity/student-bottom-nav";
import { cn } from "@/lib/utils";
import { readStreakFromStorage } from "@/components/parity/gamification";
import { StreakFreezeBadge, type StreakFreezeBadgeState } from "@/components/parity/streak-freeze-badge";
import { GamificationGate } from "@/components/parity/gamification";
import { JourneyDialog, type JourneyTab } from "@/components/parity/journey-dialog";
import { BadgeUnlockNotice } from "@/components/parity/badge-unlock-notice";
import type { BadgeJourney } from "@/lib/gamification/badges";
import { ParityDialogHost, MenuDialogUrlSync } from "@/components/parity/parity-dialog-host";
import { GamificationHost } from "@/components/parity/gamification-host";
import { STARS_CHANGED_EVENT } from "@/lib/stars/events";
import "@/styles/daily-quest.css";
import { PlusLimitBanner } from "@/components/paywall/plus-limit-banner";
import { PromoBanner, type PromoCampaign } from "@/components/paywall/promo-banner";
import type { StudentAccountContext } from "@/lib/student/account-context";
import { StudentShellProvider } from "@/lib/student/student-shell-context";
import { EntitlementUiProvider, type UsageUi } from "@/components/entitlements/entitlement-ui";
import type { EntitlementSnapshot } from "@/lib/entitlements/types";
import { isLibraryPath, isPlusPath, studentTopTabs } from "@/components/parity/student-shell-nav";
import { useRefreshCachedRender } from "@/lib/ui/route-freshness";
import { navigateWithTransition, tabDirection, usePathCommitted } from "@/lib/ui/view-transition-nav";
import "@/styles/view-transitions.css";
import { rememberShell } from "@/lib/ui/shell-snapshot";
import { OPEN_STREAK_EVENT, AccountCapsule, ProfileSidePanel } from "@/components/parity/profile-identity";
import { PLAN_UPGRADE_LABEL, planIdentity } from "@/lib/student/plan-identity";
import { formatDate } from "@/lib/format";
import { ACCOUNT_REFRESH_EVENT } from "@/lib/credits/spendable";
import { FreePreviewToggle } from "@/components/admin/free-preview-toggle";
import { EmailVerifyBanner } from "@/components/auth/email-verify-banner";
import { NativeOnboardingGate } from "@/components/native/native-onboarding";
import { InstallPromptCapture } from "@/components/pwa/install-prompt-capture";
import { profilePlanView } from "@/lib/billing/tier-presentation";
import { ExamChatMenu } from "@/components/parity/exam-chat-menu";
import { ExamCountdownBadge } from "@/components/parity/exam-countdown-badge";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { CreditMeter } from "@/components/credits/credit-meter";
import { InsufficientCreditsHost } from "@/components/credits/insufficient-credits-dialog";
import { TrialOfferHost } from "@/components/billing/trial-offer-host";
import { RunningJobsIndicator } from "@/components/learning/running-jobs-indicator";
import type { ExamCountdown } from "@/lib/learning/exam-countdown";
import type { RecentConversation } from "@/lib/student/conversation-time";
import "@/styles/parity-shell.css";
import "@/styles/ui-v2-sakin.css";
import { useReducedEffects } from "@/components/settings/motion-preference";
import { MAIN_CONTENT_ID } from "@/lib/ui/main-content";
import { triggerHaptic } from "@/lib/platform/native";
import "@/styles/cx-shell.css";
import "@/styles/cx-pages.css";
import "@/styles/home-cockpit.css";

export type { RecentConversation };

/** Fiyatın "Kapat"ı için: oturumun ilk adresi ve uygulama içinde başka sayfaya geçilip geçilmediği. */
let firstPathname: string | null = null;
let movedInApp = false;

function relativeTr(iso: string) {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "az önce";
  if (mins < 60) return `${mins} dakika önce`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} saat önce`;
  const days = Math.floor(hours / 24);
  return `${days} gün önce`;
}

/**
 * Kütüphane (13 Kasım 2026, Faz 2; eski adı "Daha fazla"): öğrencinin kendi biriktirdikleri. İlerleme, Takvimim,
 * Kullanım limitleri, Davet ve Yıldızlar profil paneline; Çıkış yap yalnız profilde.
 */
const LIBRARY_LINKS = [
  { href: "/dokumanlar", label: "Belgelerim", icon: FileText },
  // 19 Ekim 2026: testlerdeki yanlışlar ve günlük 10 soruluk tur; önceden yalnız Araçlar'dan ulaşılıyordu.
  { href: "/yanlislarim", label: "Yanlışlarım", icon: NotebookPen },
  // 30 Kasım 2026: hazırlıklarının sesi hazır podcast'leri sırayla, 0 kredi (önce yalnız hazırlığın "Araçlar"ındaydı).
  { href: "/sinav-radyosu", label: "Sınav Radyosu", icon: Radio },
  { href: "/siniflar", label: "Çalışma grupları", icon: Users },
  { href: "/sohbetler", label: "Geçmiş konuşmalar", icon: History },
] as const;

/** Yalnız yönetici ve kurucuya (karar sunucuda: account.adminPanel); öğrenci asla görmez. 6 Kasım 2026. Simge satırda (13 Kasım 2026). */
export const ADMIN_PANEL_LINK = { href: "/admin", label: "Yönetim Paneli" } as const;

export function ParitySorShell({
  children,
  userInitial,
  userName,
  streak = 0,
  streakFreeze,
  account,
  emailUnverified = false,
  promo = null,
  recentConversations = [],
  chrome = "app",
  conversationBaseHref,
  minimalTop = false,
  backHref,
  countdown = null,
  home = false,
  homePreps = [],
  offerGeneralStudy = false,
  generalUpload = false,
  homeGreeting,
  closeHref,
  entitlements,
  renderId,
  teacherCharacterName,
  askBar,
  planV2 = false,
  usage = null,
  calm: forceCalm = false,
  titanyum = false,
}: {
  /** P12 (17 Aralık 2026, bayrak `ui.v2.sakin`): sonsuz süs animasyonu ve bulanıklık yok; logo bir kez akar. */
  calm?: boolean;
  /** Titanyum ana düğme (18 Aralık 2026, bayrak `ui.v2.titanyum`): web'de ana düğme fırçalanmış titanyum. */
  titanyum?: boolean;
  /** K2 (17 Aralık 2026, bayrak `ui.v2.kullanim`): tarife ve kilit bilgisi; yoksa bugünkü davranış. */
  usage?: UsageUi | null;
  /**
   * Soru çubuğunun öğretmen adı (11 Aralık 2026): yükleyici oturumdaki seçimden verir; yoksa varsayılan karakter.
   */
  teacherCharacterName?: string;
  /** P8 (17 Aralık 2026, bayrak `ui.v2.plan`): paket adları Go, Pro, Elite; ücretsizde zayıf "Pro'ya geç"; Pro parıltısı yok. */
  planV2?: boolean;
  /**
   * Soru çubuğu bu sayfada çizilsin mi (11 Aralık 2026, "Sor çubuğu tüm sekmelerde"). Verilmezse adres karar verir
   * (`askBarOnPath`); örnek ekranlar açıkça ister.
   */
  askBar?: boolean;
  /**
   * Uygulamanın mobil ana ekranında (10 Aralık 2026, PR-4B) üst çubukta logonun yerinde selam ("Merhaba Deniz"). Yalnız
   * mobil ana ekran görünürken ve uygulamada çizilir (CSS); web'de logo kalır.
   */
  homeGreeting?: string;
  /**
   * Sunucu çiziminin kimliği (4 Aralık 2026): istemci önbelleğinden yeniden gösterilen çizim arkada tazelenir
   * ("anında eskisi, arkada tazele", `route-freshness.ts`). Yükleyici (`loadParityShellProps`) verir.
   */
  renderId?: string;
  /**
   * Hak sistemi (Faz 3B): sayfanın bildiği ücretsiz ilk ders durumu ve sınava kalan gün. Kapı ve yükseltme
   * penceresi kabuğun her sayfasında aynı sağlayıcıdan; verilmezse kapı ilk ders için açık der (OTONOM §9 karar 3).
   */
  entitlements?: { firstLesson?: EntitlementSnapshot["firstLesson"]; examDaysLeft?: number | null };
  /** Tam ekran odak görünümü (fiyat): çubuk ve logo yok, sağ üstte bu adrese giden cam kapat. */
  closeHref?: string;
  /**
   * Ana ekran göstergesi (13 Kasım 2026): kök `cp-sor-root--home` (kaydırmasız masaüstü). Üst çubuk ve logo
   * bütün öğrenci sayfalarında aynı (kabuk fazı, 13 Kasım 2026, ürün sahibinin kararı).
   */
  home?: boolean;
  homePreps?: string[];
  offerGeneralStudy?: boolean;
  generalUpload?: boolean;
  children: React.ReactNode;
  userInitial?: string;
  /** Profil kapsülündeki ad (13 Kasım 2026, Faz 2). */
  userName?: string;
  /** Eski emoji avatarı: kabuk artık çizmiyor (Faz 2, halkalı baş harf); çağıranlar bozulmasın diye tip duruyor. */
  avatarEmoji?: string | null;
  streak?: number;
  streakFreeze?: StreakFreezeBadgeState | null;
  account?: StudentAccountContext;
  /** Doğrulanmamış e-posta (sunucunun oturum okuması): şerit ilk çizimde görünür. */
  emailUnverified?: boolean;
  promo?: PromoCampaign | null;
  recentConversations?: RecentConversation[];
  /** Ana ekran ve sınav listesi üst barı: yaklaşan sınav geri sayımı. */
  countdown?: ExamCountdown | null;
  /**
   * Sınav sohbeti: logo ve sekme çubuğu yerine geri, seri, menü ve avatar.
   * Diğer sayfalar `app` kabuğunda kalır.
   */
  chrome?: "app" | "exam" | "focus" | "session";
  /**
   * Alt sayfanın "Geri" adresi (hazırlığın podcast kurulumu, düello, müfredat …). Üst çubukta değil, içeriğin sol
   * üstünde 40 px cam düğme: ana ekrana eklenmiş uygulamada tarayıcının geri tuşu yok (13 Kasım 2026).
   */
  backHref?: string;
  /**
   * Geçmiş satırı bu adresin `?sohbet=` parametresiyle açılır.
   * Verilmezse genel öğretmen sohbetine gider.
   */
  conversationBaseHref?: string;
  /**
   * Hazırlık sayfası (17 Ekim 2026, kıyas ürünüyle yan yana): üst çubukta yalnız Geri ve
   * sayfanın kendi simgeleri; seri, menü, avatar ve kurucu rozeti yok.
   */
  minimalTop?: boolean;
}) {
  const calm = useReducedEffects() || forceCalm;
  const pathname = usePathname();
  // Kütüphane'nin sayfaları: üst çubukta ve telefonun alt çubuğunda Kütüphane etkin, sekmelerden hiçbiri değil.
  const libraryActive = isLibraryPath(pathname ?? "");
  const router = useRouter();
  useRefreshCachedRender(renderId, router);
  // Sinematik geçiş (5 Aralık 2026): sekmelerin ve "Geri"nin geçişi yeni ekran çizilince sürer.
  usePathCommitted(pathname);
  const pushPath = useCallback((href: string) => router.push(href), [router]);
  useEffect(() => {
    const refresh = () => router.refresh();
    window.addEventListener(ACCOUNT_REFRESH_EVENT, refresh);
    return () => window.removeEventListener(ACCOUNT_REFRESH_EVENT, refresh);
  }, [router]);
  // Disleksi dostu okuma, ses ve öneri tercihi: oturumda bir kez profilden.
  useEffect(() => {
    syncLearningPrefsOnce();
  }, []);
  // P12 (ui.v2.sakin): kabuğun dışına çizilen katmanlar (tam ekran görüşme, pencereler) da sakin olsun.
  useEffect(() => {
    if (!calm) return;
    const root = document.documentElement;
    root.setAttribute("data-calm", "");
    return () => root.removeAttribute("data-calm");
  }, [calm]);
  // Titanyum ana düğme (ui.v2.titanyum): kabuğun dışına çizilen pencerelerin ana düğmesi de titanyum olsun.
  useEffect(() => {
    if (!titanyum) return;
    const root = document.documentElement;
    root.setAttribute("data-titanyum", "");
    return () => root.removeAttribute("data-titanyum");
  }, [titanyum]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  // "+" eylem sayfası (10 Aralık 2026, PR-4B): telefonda "+", masaüstünde "Başla" açar; odak açan düğmeye döner.
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusPrep, setPlusPrep] = useState<string | null>(null);
  const context = plusContext(pathname ?? "", homePreps.includes(plusPrep ?? "") ? plusPrep : null);
  const [plusOpener, setPlusOpener] = useState<"plus" | "start">("plus");
  const plusButtonRef = useRef<HTMLButtonElement | null>(null);
  const startButtonRef = useRef<HTMLButtonElement | null>(null);
  const openPlus = (opener: "plus" | "start") => {
    if (plusOpen && plusOpener === opener) {
      setPlusOpen(false);
      return;
    }
    // The active card is the current selection, even if a stale focus cookie points elsewhere.
    const active = home ? document.querySelector<HTMLElement>("[data-cp-active-prep]")?.dataset.cpActivePrep : null;
    setPlusPrep(active && homePreps.includes(active) ? active : null);
    setPlusOpener(opener);
    setPlusOpen(true);
    void triggerHaptic("light");
  };
  /**
   * "Öğretmenine gönder": öğretmen sohbeti bu sayfadaysa kamera, galeri, dosya penceresi ya da yazma alanı aynı
   * dokunuşta açılır (dosya seçici dokunuş ister); değilse bağlantı `/ogretmen?gonder=` adresine gider.
   */
  const sendToTeacher = (kind: HomeSendKind, event: React.MouseEvent<HTMLAnchorElement>) => {
    if (openTeacherInput(kind)) event.preventDefault();
  };
  const [streakCount, setStreakCount] = useState(streak);
  const [freezeState, setFreezeState] = useState<StreakFreezeBadgeState | null>(streakFreeze ?? null);
  const [journeyOpen, setJourneyOpen] = useState(false);
  const [journeyTab, setJourneyTab] = useState<JourneyTab>("streak");
  // Pencere seriyi günlük kayıttan yeniden hesaplıyor; düğmedeki sayı da ona uysun.
  const syncStreak = useCallback((journey: BadgeJourney) => {
    setStreakCount(journey.streak.current);
  }, []);
  const [limitDismissed, setLimitDismissed] = useState(false);
  const isAdmin = Boolean(account?.isAdmin);
  const isPremium = Boolean(account?.isPremium);
  const showBuy = !isAdmin && account?.showsUpgradeChrome === true;
  const showPlusLimit =
    !isAdmin && isPremium && Boolean(account) && !account?.canSpend && !limitDismissed;
  /**
   * Profil plan satırı kitleye göre: ücretsiz Temel + yükseltme, Plus/Sigma
   * rozet + dönem + ek paket. Metin `profilePlanView` tek kaynağından gelir.
   */
  const planView = account && !isAdmin ? profilePlanView(account) : null;
  /** Profil kimliği (13 Kasım 2026, Faz 2): halka, köşe işareti ve plan etiketi; kapsül, panel ve alt çubuk aynı. */
  const identity = planIdentity(account, undefined, { v2: planV2 });
  const initial = (userInitial?.slice(0, 1) || "?").toLocaleUpperCase("tr-TR");
  const displayName = userName?.trim() || "Öğrenci";
  // Anında iskelet bir sonraki geçişte çubuğu aynı bilgiyle çizsin (`shell-snapshot.ts`).
  useEffect(() => {
    rememberShell({ name: displayName, initial, identity, streak: streakCount, calm, titanyum });
  }, [displayName, initial, identity, streakCount, calm, titanyum]);
  const periodEndLabel = account?.subscriptionPeriodEnd ? formatDate(account.subscriptionPeriodEnd) : null;
  const isStudio = pathname.startsWith("/studio");
  // "focus": sınav kabuğunun başlığı (Geri, seri, menü, avatar) ama temaya
  // uyan renk ve normal sayfa kaydırması. Hazırlık sayfası bunu kullanıyor —
  // kıyas ürününde hazırlığın içinde üst sekme çubuğu yok.
  // "session": ders, test, podcast oturumu. kıyas ürününde üst çubuk yok; yalnız
  // ilerleme ve × (oturumun kendi çubuğu). 3 Ekim 2026.
  const examChrome = chrome === "exam" || chrome === "focus" || chrome === "session";
  /**
   * Kabuk (13 Kasım 2026, ürün sahibinin kararı): ana ekrandaki üst çubuk ve telefonun alt çubuğu giriş yapılmış
   * bütün öğrenci sayfalarında aynı (uygulama, hazırlık, sınav sohbeti). Tam ekran odak görünümlerinde (ders, test,
   * oturum, fiyat: `session`) çubuk ve logo yok. Eski "Geri"li odak çubuğu, yıldız düğmesi ve kurucu çipi kalktı:
   * gezinme sekmelerden, yıldızlar "Daha fazla"dan.
   */
  const showTopBar = chrome !== "session";
  const mainRef = useRef<HTMLElement>(null);
  const showAskBar = showTopBar && !closeHref && (askBar ?? askBarOnPath(pathname));
  /** Hazırlık sayfasının kendisinde (sade üst) Geri yok; gezinme sekmelerden. */
  const showBack = showTopBar && Boolean(backHref) && !minimalTop;
  // Fiyatın "Kapat"ı geldiği sayfaya döner: uygulama içinde gezinildiyse ya da aynı siteden gelindiyse bir geri,
  // yoksa (dışarıdan bağlantı, yeni sekme) ana ekran.
  useEffect(() => {
    if (firstPathname === null) firstPathname = pathname;
    else if (pathname !== firstPathname) movedInApp = true;
  }, [pathname]);
  const closeFocus = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    let sameSite = false;
    try {
      sameSite = Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin;
    } catch {
      sameSite = false;
    }
    if ((movedInApp || sameSite) && window.history.length > 1) router.back();
    else router.push(closeHref ?? "/ogretmen");
  };
  // Başka sayfadaki "Başla" ana ekrana `?basla=1` ile gelir: öğretmenin ilk sözü açılır, adres temizlenir.
  // (Çocukların etkileri önce çalışır; sohbetin dinleyicisi bu anda hazır.)
  useEffect(() => {
    if (pathname !== "/ogretmen") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("basla") !== "1") return;
    params.delete("basla");
    const query = params.toString();
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
    window.dispatchEvent(new Event(HOME_START_EVENT));
  }, [pathname]);
  // Başka sekmedeki soru çubuğunun mikrofonu ana ekrana `?konus=1` ile gelir: sesli görüşme başlar, adres temizlenir.
  // Sesli görüşmeyi dinleyen yoksa (öğretmen v3 kapalı) yazılı sohbet açılır.
  useEffect(() => {
    if (pathname !== "/ogretmen") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get(HOME_VOICE_PARAM) !== "1") return;
    params.delete(HOME_VOICE_PARAM);
    const query = params.toString();
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
    const voice = new Event(HOME_VOICE_EVENT, { cancelable: true });
    window.dispatchEvent(voice);
    if (!voice.defaultPrevented) window.dispatchEvent(new Event(HOME_START_EVENT));
  }, [pathname]);
  // "+" sayfasından başka bir sayfada seçilen "Öğretmenine gönder" satırı ana ekrana `?gonder=` ile gelir: sohbet
  // dosya penceresini açar (dokunuş olmadan seçici açılamaz) ya da yazma alanını açar; adres temizlenir.
  useEffect(() => {
    if (pathname !== "/ogretmen") return;
    const params = new URLSearchParams(window.location.search);
    const kind = params.get("gonder");
    if (!kind) return;
    params.delete("gonder");
    const query = params.toString();
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
    if (isHomeSendKind(kind)) window.dispatchEvent(new CustomEvent(HOME_SEND_EVENT, { detail: { kind, arrived: true } }));
  }, [pathname]);
  const openConversation = (id: string) =>
    conversationBaseHref
      ? `${conversationBaseHref}?sohbet=${encodeURIComponent(id)}`
      : `/ogretmen?sohbet=${encodeURIComponent(id)}`;

  const openMenuFromUrl = useCallback(() => setMenuOpen(true), []);

  useEffect(() => {
    if (account?.canSpend) setLimitDismissed(false);
  }, [account?.canSpend]);

  /*
    Seri ateşi (5 Aralık 2026): bugün çalışılmadıysa alev sönük; günün ilk etkinliği bitince (yıldız kazanıldı olayı)
    seri yeniden okunur ve alev bir kez yanar. Hareket azaltmada yanma hareketsiz.
  */
  const [activeToday, setActiveToday] = useState<boolean | null>(null);
  const [ignite, setIgnite] = useState(false);
  const activeTodayRef = useRef<boolean | null>(null);
  const [streakTick, setStreakTick] = useState(0);
  useEffect(() => {
    const onEarn = () => setStreakTick((value) => value + 1);
    window.addEventListener(STARS_CHANGED_EVENT, onEarn);
    return () => window.removeEventListener(STARS_CHANGED_EVENT, onEarn);
  }, []);
  useEffect(() => {
    if (!ignite) return;
    const timer = window.setTimeout(() => setIgnite(false), 800);
    return () => window.clearTimeout(timer);
  }, [ignite]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/streak", { cache: "no-store" })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (typeof data?.activeToday === "boolean") {
          if (activeTodayRef.current === false && data.activeToday) setIgnite(true);
          activeTodayRef.current = data.activeToday;
          setActiveToday(data.activeToday);
        }
        const days = Number(data?.streak ?? 0);
        setFreezeState({
          remaining: Number(data?.freezeRemaining ?? 0),
          protected: Boolean(data?.freezeProtected),
          used: Boolean(data?.freezeUsed),
        });
        if (days > 0) {
          setStreakCount(days);
          try {
            localStorage.setItem("cortex-streak-days", String(days));
          } catch {
            /* ignore */
          }
        } else {
          setStreakCount(readStreakFromStorage() || streak);
        }
      })
      .catch(() => {
        setStreakCount(readStreakFromStorage() || streak);
      });
    return () => {
      cancelled = true;
    };
  }, [streak, streakTick]);

  useEffect(() => {
    setMenuOpen(false);
    setProfileOpen(false);
  }, [pathname]);

  // Profil panelindeki "Mevcut seri" seri penceresini açar (pencerenin durumu kabukta).
  useEffect(() => {
    const open = () => {
      setJourneyTab("streak");
      setJourneyOpen(true);
    };
    window.addEventListener(OPEN_STREAK_EVENT, open);
    return () => window.removeEventListener(OPEN_STREAK_EVENT, open);
  }, []);

  // Sınav menüsü kendi useDismiss katmanına sahip.
  const libraryClose = useRef<HTMLButtonElement>(null);
  useDismiss(menuOpen && chrome !== "exam", closeMenu, { initialFocus: libraryClose });

  function cycleLibraryFocus(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab" || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, summary, [tabindex]',
    )].filter(item => item.tabIndex >= 0 && !item.matches(":disabled") && item.getClientRects().length);
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) return;
    if (event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  function closeMenu() {
    setMenuOpen(false);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("dialog") === "menu") {
        params.delete("dialog");
        const q = params.toString();
        router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
      }
    }
  }

  return (
    <StudentShellProvider account={account}>
      <EntitlementUiProvider firstLesson={entitlements?.firstLesson ?? null} examDaysLeft={entitlements?.examDaysLeft ?? null} usage={usage}>
      <div data-plan-v2={planV2 || undefined} data-calm={calm || undefined} data-ui={titanyum ? "titanyum" : undefined} className={cn("cp-sor-root", home && chrome === "app" && "cp-sor-root--home", isPremium && "cp-sor-root--plus", isStudio && "cp-sor-root--studio", chrome === "exam" && "cp-sor-root--exam", chrome === "focus" && "cp-sor-root--focus", chrome === "session" && "cp-sor-root--session", minimalTop && "cp-sor-root--minimal-top")}>
      {account?.freePreview && chrome !== "session" ? (
        <div className="cp-free-preview-bar" role="status">
          <span>Ücretsiz önizleme açık: ücretsiz bir öğrencinin gördüğünü görüyorsun.</span>
          <FreePreviewToggle on className="cp-free-preview-off" label="Kapat" />
        </div>
      ) : null}
      {/* Tek şerit, her öğrenci kabuğunda (Paket J takip #3): oturum ekranları dahil; kurucuda hiç. */}
      {account?.isAdmin ? null : <EmailVerifyBanner initialUnverified={emailUnverified} />}
      {/* Mobil uygulamanın ilk açılışı (26 Kasım 2026): yalnız uygulamada, cihaz başına bir kez; ders ve test ekranında açılmaz. */}
      <NativeOnboardingGate suppressed={chrome === "session"} offerGeneralStudy={offerGeneralStudy} />
      {/* Telefona kurulum olayı (20 Kasım 2026, Faz 8): sayfa geçişlerinde de saklanır; "Ana Ekrana Ekle" kartı okur. */}
      <InstallPromptCapture />
      {/* Devam eden uzun işler (3 Aralık 2026): podcast, video, yazılı deneme sunucuda sürerken köşede küçük gösterge. */}
      {showTopBar ? (
        <header className="cx-home-top">
          {/* Logo (13 Kasım 2026, tasarım tahtası): depodaki dosya düz <img>; üstünde iki maskeli katman (parıltı, renk
              akışı) ve arkasında yumuşak ışık. Logonun kendisi değişmez. */}
          <Link href="/ogretmen" className="cx-home-logo" aria-label="Cortex Plus Ana Sayfa">
            <span className="lg" aria-hidden="true">
              <i className="gl" />
              {/* eslint-disable-next-line @next/next/no-img-element -- maskeli katmanlar aynı dosyayı kullanıyor; boyut CSS'te */}
              <img src="/logo-mark-trim.png" alt="" width={432} height={280} draggable={false} />
              <i className="sh" />
              <i className="fl" />
            </span>
            <span className="cx-home-logo-word">
              Cortex <span className="gp">Plus</span>
            </span>
          </Link>
          {homeGreeting ? <h1 className="cx-home-greeting">{homeGreeting}</h1> : null}
          <div className="cx-home-nav">
            <nav className="cx-home-tray" aria-label="Ana bölümler">
              {studentTopTabs
                .filter((tab) => tab.id !== "profile")
                .map((tab) => {
                  const active = tab.match(pathname) && !libraryActive;
                  const Icon = tab.icon;
                  return (
                    <Link
                      key={tab.id}
                      href={tab.href}
                      className={cn("cx-home-tab", active && "is-active cx-glass")}
                      aria-current={active ? "page" : undefined}
                      onClick={(event) =>
                        navigateWithTransition(event, { href: tab.href, push: pushPath, direction: tabDirection(pathname ?? "", tab.href) })
                      }
                    >
                      <Icon className="cx-home-tab-icon" aria-hidden />
                      <span>{tab.label}</span>
                    </Link>
                  );
                })}
            </nav>
            <button
              type="button"
              className={cn("cx-home-more", libraryActive && "is-active cx-glass")}
              aria-label="Kütüphane"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Library aria-hidden />
              <span className="cx-home-more-label">Kütüphane</span>
            </button>
          </div>
          <div className="cx-home-actions">
            <RunningJobsIndicator />
            {/* Masaüstü "Başla" (10 Aralık 2026, PR-4B): telefonun "+"sıyla aynı eylem listesini açar; öğretmenle konuşma
                listenin "Soru yaz" satırında. "+" bölgesinde (Çalışma Stüdyosu ve araçlar) etkin görünür. */}
            <button
              ref={startButtonRef}
              type="button"
              className={cn("cx-home-start cx-glass", isPlusPath(pathname ?? "") && "is-active")}
              aria-haspopup="dialog"
              aria-expanded={plusOpen && plusOpener === "start"}
              onClick={() => openPlus("start")}
            >
              <Sparkles aria-hidden />
              <span className="cx-home-start-label">Başla</span>
            </button>
            <button
              type="button"
              className="cx-home-streak cx-glass"
              data-lit={activeToday == null ? undefined : activeToday}
              data-ignite={ignite || undefined}
              aria-label={`Seri: ${streakCount} gün${activeToday === false ? ", bugün henüz çalışmadın" : ""}. Seri, rozetler ve günlük görevler`}
              aria-haspopup="dialog"
              onClick={() => {
                setJourneyTab("streak");
                setJourneyOpen(true);
              }}
            >
              <Flame aria-hidden />
              <span>{streakCount}</span>
              {freezeState ? <StreakFreezeBadge state={freezeState} compact /> : null}
            </button>
            {/* Kredi göstergesi (3 Aralık 2026, Merkezi Kredi): giriş yapmış her kullanıcıda, eski "Plus'a geç" hapının
                yerinde. Satın alma ("Ek Kredi Al", "Paketleri İncele") açtığı "Kredi & Kullanım" penceresinde. */}
            <CreditMeter initial={account?.credits ?? null} />
            {/* P8 (bayrak ui.v2.plan): ücretsizde göstergenin yanında zayıf "Pro'ya geç" hapı (satış göstergenin
                penceresinde de duruyor). Kurucu ve ücretli paket görmez. */}
            {planV2 && !isAdmin && !isPremium ? (
              <Link href="/pay" className="cx-plan-upgrade">
                {PLAN_UPGRADE_LABEL}
              </Link>
            ) : null}
            {/* Ücretsiz katmanın Plus hapı kalktı (paket kilidi yok); satış göstergenin penceresinden. showBuy yalnız
                kampanya bandını açar. */}
            {/* Bildirim çanı (Faz 6, 20 Kasım 2026): kapsülün solunda; telefonda kapsül yokken de görünür. */}
            <NotificationBell />
            <AccountCapsule
              name={displayName}
              initial={initial}
              identity={identity}
              open={profileOpen}
              onOpen={() => setProfileOpen(true)}
            />
          </div>
        </header>
      ) : closeHref ? (
        /* Tam ekran odak görünümü (fiyat): çubuk ve logo yok; sağ üstte cam kapat. */
        <Link href={closeHref} className="cx-shell-close cx-glass" aria-label="Kapat" onClick={closeFocus}>
          <X aria-hidden />
        </Link>
      ) : null}

      {showBack && backHref ? (
        <div className="cx-shell-back">
          <Link
            href={backHref}
            className="cx-shell-back-link cx-glass"
            onClick={(event) => navigateWithTransition(event, { href: backHref, push: pushPath, direction: "back" })}
          >
            <ArrowLeft aria-hidden />
            Geri
          </Link>
        </div>
      ) : null}

      {/* Yaklaşan sınav şeridi yalnız sınav listesinde; üst çubuğun parçası değil, altında durur. */}
      {chrome === "app" && countdown ? (
        <div className="cx-shell-countdown">
          <ExamCountdownBadge countdown={countdown} />
        </div>
      ) : null}

      {showPlusLimit ? (
        <PlusLimitBanner onDismiss={() => setLimitDismissed(true)} />
      ) : null}

      {/* Kampanya bandı yalnızca ücretsiz katmanda: abone olana indirim
          duyurusu göstermek anlamsız. */}
      {promo && showBuy && !examChrome ? <PromoBanner campaign={promo} /> : null}

      {/* cx-app-main: girişli sayfa kuralları (cx-pages.css, 13 Kasım 2026); odak görünümleri (ders, test, fiyat) almaz. */}
      <main id={MAIN_CONTENT_ID} className={cn("cp-sor-main", chrome === "app" && !closeHref && "cx-app-main")} ref={mainRef}>{children}</main>

      {/* Soru çubuğu sekmelerde (11 Aralık 2026): alt çubuğun üstünde; boşluk sayfanın sonunu çubuğun üstünde bitirir.
          Yalnız uygulamada ve telefon genişliğinde görünür (CSS); ana ekranda ana ekranın kendisi çizer. */}
      {showTopBar && libraryActive ? <PodcastMini /> : null}
      {showAskBar ? (
        <>
          <div className="cxm-askbar-spacer" aria-hidden="true" />
          <AskBar characterName={teacherCharacterName ?? teacherCharacter(undefined).name} placement="shell" scrollTarget={mainRef} />
        </>
      ) : null}

      {/* Telefon alt çubuğu (10 Aralık 2026, T-1): cam tepside dört sekme, yalnız simge (Ana Sayfa, Sınavlar, Kütüphane,
          Profil) ve kurdele halkalı "+". "+" eylem sayfasını açar; Kütüphane paneli açar. */}
      {/* Uygulamada sekme geçişinde hafif titreşim (4 Aralık 2026); web'de hiçbir şey yapmaz. */}
      {showTopBar ? (
        <StudentBottomNav
          pathname={pathname ?? ""}
          profileLabel={identity.aria}
          libraryOpen={menuOpen}
          onLibrary={() => setMenuOpen(true)}
          plusOpen={plusOpen && plusOpener === "plus"}
          onPlus={() => openPlus("plus")}
          plusRef={plusButtonRef}
          onTab={(event, href) => navigateWithTransition(event, { href, push: pushPath, direction: tabDirection(pathname ?? "", href) })}
          onClickCapture={() => void triggerHaptic("selection")}
        />
      ) : null}

      <PlusSheet
        general={generalUpload}
        open={plusOpen}
        onOpenChange={setPlusOpen}
        lastPrepId={context.prepId}
        context={context}
        returnFocusRef={plusOpener === "start" ? startButtonRef : plusButtonRef}
        onSend={sendToTeacher}
      />

      {menuOpen && chrome === "exam" ? (
        <ExamChatMenu
          conversations={recentConversations}
          conversationHref={openConversation}
          onClose={closeMenu}
        />
      ) : null}

      {menuOpen && chrome !== "exam" ? (
        <div
          className="cp-sor-menu-backdrop cx-lib-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cx-lib-title"
          onKeyDown={cycleLibraryFocus}
          onClick={closeMenu}
        >
          {/* Kütüphane (13 Kasım 2026, Faz 2): ortalanmış 480 px diyalog, satırlar 60 px (skill §6 liste satırı). */}
          <div {...studioScreen(144)} className="cx-lib-panel cx-surface-1" onClick={(e) => e.stopPropagation()}>
            <div className="cx-lib-head">
              <h2 id="cx-lib-title" className="cx-lib-title">Kütüphane</h2>
              <button ref={libraryClose} type="button" className="cx-lib-close cx-glass" aria-label="Kapat" onClick={closeMenu}>
                <X aria-hidden />
              </button>
            </div>
            <LibrarySearch />
            <SectionLinks pathname={pathname ?? ""} onNavigate={closeMenu} />
            <ContextHelp path={pathname ?? ""} key={pathname} />
            <nav className="cx-lib-list" aria-label="Kütüphane">
              {LIBRARY_LINKS.map((item) => {
                const Icon = item.icon;
                const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn("cx-lib-row", current && "is-current")}
                    aria-current={current ? "page" : undefined}
                  >
                    <Icon className="cx-lib-row-icon" aria-hidden />
                    <span className="cx-lib-row-label">{item.label}</span>
                    <ChevronRight className="cx-lib-row-go" aria-hidden />
                  </Link>
                );
              })}
            </nav>
            <div className="cx-lib-recent">
              {recentConversations.length ? (
                recentConversations.map((item) => (
                  <Link key={item.id} href={`/ogretmen?sohbet=${item.id}`} className="cx-lib-recent-item">
                    <span>{item.title || "Yeni sohbet"}</span>
                    <em>{relativeTr(item.updatedAt)}</em>
                  </Link>
                ))
              ) : (
                <p className="cx-lib-empty">Henüz sohbet yok</p>
              )}
            </div>
            {account?.adminPanel ? (
              <div className="cx-lib-list">
                <Link href={ADMIN_PANEL_LINK.href} className="cx-lib-row" data-testid="admin-panel-link">
                  <ShieldCheck className="cx-lib-row-icon" aria-hidden />
                  <span className="cx-lib-row-label">{ADMIN_PANEL_LINK.label}</span>
                  <ChevronRight className="cx-lib-row-go" aria-hidden />
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {showTopBar ? (
        <ProfileSidePanel
          open={profileOpen}
          onClose={() => setProfileOpen(false)}
          name={displayName}
          initial={initial}
          identity={identity}
          periodEndLabel={periodEndLabel}
          streak={streakCount}
        />
      ) : null}

      {/* Yetersiz Kredi (3 Aralık 2026): tek pencere, her öğrenci kabuğunda (ders ve test oturumları dahil). Sunucu
          402 INSUFFICIENT_CREDITS dönünce ya da bir bileşen kapısı açınca gelir; çalışma altında yerinde kalır. */}
      {account?.isAdmin ? null : <InsufficientCreditsHost />}
      {/* Mağazanın ücretsiz denemesi (L-2): yalnız uygulamada, kurucuda yok; sunucu ve mağaza ayrıca karar verir. */}
      {account?.isAdmin ? null : <TrialOfferHost />}
      <ParityDialogHost onOpenMenu={openMenuFromUrl} plan={planView} />
      <GamificationHost />
      <Suspense fallback={null}>
        <MenuDialogUrlSync onOpen={openMenuFromUrl} />
      </Suspense>
      {isPremium ? <GamificationGate /> : null}
      <JourneyDialog
        open={journeyOpen}
        tab={journeyTab}
        onClose={() => setJourneyOpen(false)}
        onLoaded={syncStreak}
      />
      <BadgeUnlockNotice
        onJourney={syncStreak}
        onOpenBadges={() => {
          setJourneyTab("badges");
          setJourneyOpen(true);
        }}
      />
    </div>
      </EntitlementUiProvider>
    </StudentShellProvider>
  );
}
