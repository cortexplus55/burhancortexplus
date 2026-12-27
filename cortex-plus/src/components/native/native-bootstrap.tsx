"use client";

import { DECK_CHANGED } from "@/lib/mobile/review-changed";
import { consumeWidgetLaunch } from "@/lib/platform/widget-launch";
import { NativeShareInbox } from "@/components/native/native-share-inbox";
import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { bindOfflineOwner, syncOfflineProgress } from "../../../mobile/www/offline-study.js";
import { toast } from "sonner";
import { isNativeApp, useNetworkStatus } from "@/lib/platform/native";
import { appUrlPath } from "@/lib/platform/native-links";
import { consumeAuthReturn, consumeLaunchInvite } from "@/lib/platform/native-auth";
import { BACK_EXIT_HINT, decideBack } from "@/lib/platform/native-back";
import { runNativeBackHandler } from "@/lib/platform/native-back-intercept";
import { NativePullRefresh } from "@/components/native/native-pull-refresh";
import { NativeFirstRunGate } from "@/components/native/native-first-run-gate";
import { initNativePush } from "@/lib/platform/native-push";
import { initLocalReminderTaps, REMINDERS_CHANGED_EVENT, syncLocalReminders } from "@/lib/platform/native-reminders";
import { markReviewInstall } from "@/lib/platform/native-review";
import { syncWidget } from "@/lib/platform/native-widget";
import { STARS_CHANGED_EVENT } from "@/lib/stars/events";
import { OfflineBar } from "@/components/native/offline-bar";
import { NativeLockGate } from "@/components/native/native-lock-gate";
import { NativeUpdateGate } from "@/components/native/native-update-gate";
import { afterPaint, splashBootReady } from "@/lib/platform/native-splash";
import { syncNativeDeviceId } from "@/lib/platform/native-device-id";
import "@/styles/native-app.css";

/**
 * Mobil uygulamanın açılışı (26 Kasım 2026, Aşama 1). Kök düzende bir kez; web'de hiçbir şey yapmaz ve çizmez.
 *
 * - Açılış ekranı ilk anlamlı boyamada kapanır (10 Aralık 2026, `native-splash.ts`): kabuk iki kare boyanınca hazır der;
 *   ilk açılış akışı ve giriş sonrası karşılama kendi ilk kareleri boyanana kadar ekranı tutar. Üst sınır 4 sn.
 * - Durum çubuğu koyu zeminde açık yazı.
 * - Android geri tuşu: geçmiş varsa bir sayfa geri; ana sekmenin kökündeyken ilk basış "Çıkmak için tekrar bas",
 *   2 sn içindeki ikinci basış uygulamayı kapatır (4 Aralık 2026, `native-back.ts`). İlk açılış akışı açıkken tuş
 *   önce ona gider (6 Aralık 2026, `native-back-intercept.ts`).
 * - Uygulamayı açan bağlantı (bildirim, evrensel bağlantı) kendi alan adımızsa o sayfa açılır. Google ve Apple ile
 *   girişin dönüşü (`/auth/callback`) tam sayfa geçişiyle açılır: oturumu sunucu ucu kurar. Uygulama arka planda
 *   kapatılmışken gelen dönüş soğuk açılışta da işlenir (açılış adresi, 10 Aralık 2026); aynı dönüş iki kez işlenmez.
 * - Klavye açıkken alt sekme çubuğu gizlenir (`cx-keyboard-open`): yazı alanının üstüne binmez.
 * - Anlık bildirim dinleyicileri; izin daha önce verilmişse cihaz kaydı yenilenir.
 * - Bağlantı kopunca üstte "Bağlantı koptu — tekrar dene" çubuğu.
 * - Ana ekran widget'ı (L-6, 11 Aralık 2026): verisi açılışta, öne gelişte ve etkinlik bitince tazelenir
 *   (`native-widget.ts`); widget ağa çıkmaz.
 * - Mobil 1. adım (26 Kasım 2026): yerel çalışma hatırlatması açılışta ve öne gelişte yeniden kurulur, hatırlatmaya
 *   dokununca yolu açılır; uygulama kilidi (`NativeLockGate`), zorunlu güncelleme (`NativeUpdateGate`), mağaza
 *   değerlendirmesi için ilk açılış zamanı.
 */
export function NativeBootstrap() {
  const router = useRouter();
  const path = usePathname();
  const authScreen = path === "/giris" || path === "/kayit" || path?.startsWith("/auth/");

  // Kök düzen oturum geçişlerinde de kalır. Giriş ekranında eski hesabı
  // ayır, kopyayı koru. Yeni hesabı yalnız doğrulanmış Auth yanıtıyla bağla.
  useEffect(() => {
    if (!isNativeApp()) return;
    if (authScreen) {
      void bindOfflineOwner(null);
      return;
    }
    let active = true;
    let release: (() => void) | undefined;
    void import("@/lib/supabase/client").then(({ createClient }) => {
      if (!active) return;
      const { auth } = createClient();
      let version = 0;
      let knownId: string | null = null;
      let retry = false;
      const verify = () => {
        const request = ++version;
        retry = false;
        // Supabase’in oturum dinleyicisi kendi kilidini bıraktıktan sonra doğrula.
        window.setTimeout(() => {
          if (!active || request !== version) return;
          void auth.getUser().then(async ({ data: result, error }) => {
            if (!active || request !== version) return;
            knownId = result.user?.id ?? null;
            if (!knownId && error?.status !== 401 && error?.status !== 403) {
              // Geçici ağ hatası çıkış değildir. Paketli okuyucunun son onaylı
              // hesaba salt okunur erişimini koru, bağlantı gelince yeniden dene.
              retry = true;
              return;
            }
            await bindOfflineOwner(knownId);
            if (knownId) void syncOfflineProgress();
          }).catch(() => {
            if (request === version) { knownId = null; retry = true; }
          });
        }, 0);
      };
      const online = () => { if (retry) verify(); else if (knownId) void syncOfflineProgress(); };
      const { data } = auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (!session) {
          ++version;
          knownId = null;
          retry = event === "INITIAL_SESSION" && !navigator.onLine;
          if (!retry) void bindOfflineOwner(null);
          return;
        }
        if (event !== "INITIAL_SESSION" && session.user.id === knownId) return;
        if (knownId) void bindOfflineOwner(null);
        knownId = session.user.id;
        verify();
      });
      window.addEventListener("online", online);
      release = () => {
        window.removeEventListener("online", online);
        data.subscription.unsubscribe();
      };
    }).catch(() => undefined);
    return () => { active = false; release?.(); };
  }, [authScreen]);

  useEffect(() => {
    if (!isNativeApp()) return;
    const cleanups: (() => void)[] = [];
    let active = true;
    const navigate = (path: string) => router.push(path);

    afterPaint(splashBootReady);
    // K0: cihaz kuralı için kimlik (bir kez, arkada).
    void syncNativeDeviceId();

    void (async () => {
      try {
        const { StatusBar, Style } = await import("@capacitor/status-bar");
        await StatusBar.setStyle({ style: Style.Dark });
      } catch {
        /* durum çubuğu süs */
      }
      try {
        const { App } = await import("@capacitor/app");
        let lastHintAt: number | null = null;
        const back = await App.addListener("backButton", ({ canGoBack }) => {
          // Açık ilk açılış akışı geri tuşunu önce görür (önceki adım, sayfa kapatma).
          if (runNativeBackHandler()) return;
          const action = decideBack(canGoBack, lastHintAt, Date.now());
          if (action.kind === "back") window.history.back();
          else if (action.kind === "exit") void App.exitApp();
          else {
            lastHintAt = Date.now();
            toast(BACK_EXIT_HINT, { duration: 2000 });
          }
        });
        let openedByEvent = false;
        const open = await App.addListener("appUrlOpen", ({ url }) => {
          if (!active) return;
          const path = appUrlPath(url);
          if (!path) return;
          openedByEvent = true;
          if (path.startsWith("/auth/")) {
            const auth = consumeAuthReturn(url);
            if (auth) window.location.assign(auth);
          } else navigate(path);
        });
        // Soğuk açılışta sağlayıcı dönüşü veya hazırlık daveti dinleyiciden önce gelmiş olabilir.
        try {
          const launch = await App.getLaunchUrl();
          if (active) {
            const auth = consumeAuthReturn(launch?.url);
            const invite = consumeLaunchInvite(launch?.url, openedByEvent);
            const widget = consumeWidgetLaunch(launch?.url, openedByEvent);
            if (auth) window.location.assign(auth);
            else if (invite) navigate(invite);
            else if (widget) navigate(widget);
          }
        } catch {
          /* açılış adresi okunamazsa olay dinleyicisi yeter */
        }
        const resume = await App.addListener("appStateChange", ({ isActive }) => {
          if (isActive) void syncLocalReminders();
          // Widget (L-6): öne gelişte ve arka plana geçerken tazelenir (dakikada bir; etkinlik sonu ayrıca zorlar).
          void syncWidget();
        });
        if (active) cleanups.push(() => void back.remove(), () => void open.remove(), () => void resume.remove());
        else {
          void back.remove();
          void open.remove();
          void resume.remove();
        }
      } catch {
        /* uygulama eklentisi yoksa varsayılan davranış */
      }
      try {
        const { Keyboard } = await import("@capacitor/keyboard");
        const root = document.documentElement;
        const shown = await Keyboard.addListener("keyboardWillShow", () => root.classList.add("cx-keyboard-open"));
        const hidden = await Keyboard.addListener("keyboardWillHide", () => root.classList.remove("cx-keyboard-open"));
        if (active) cleanups.push(() => void shown.remove(), () => void hidden.remove());
        else {
          void shown.remove();
          void hidden.remove();
        }
      } catch {
        /* klavye eklentisi yoksa çubuk yerinde kalır */
      }
      await initNativePush(navigate);
      await initLocalReminderTaps(navigate);
      await syncLocalReminders(true);
      await syncWidget({ force: true });
      await markReviewInstall();
    })();

    // Bildirim tercihi ya da çalışma saati değişince hatırlatmalar hemen yeniden kurulur.
    const onRemindersChanged = () => void syncLocalReminders(true);
    window.addEventListener(REMINDERS_CHANGED_EVENT, onRemindersChanged);
    cleanups.push(() => window.removeEventListener(REMINDERS_CHANGED_EVENT, onRemindersChanged));

    // Bir etkinlik bitince (yıldız kazanıldı) widget'ın serisi, noktası ve sıradaki adımı hemen tazelenir.
    let reviewTimer: number | undefined;
    const refreshReview = () => {
      window.clearTimeout(reviewTimer);
      reviewTimer = window.setTimeout(() => {
        void syncLocalReminders(true);
        void syncWidget({ force: true });
      }, 800);
    };
    window.addEventListener(DECK_CHANGED, refreshReview);
    cleanups.push(() => {
      window.clearTimeout(reviewTimer);
      window.removeEventListener(DECK_CHANGED, refreshReview);
    });
    const onActivity = () => void syncWidget({ force: true });
    window.addEventListener(STARS_CHANGED_EVENT, onActivity);
    cleanups.push(() => window.removeEventListener(STARS_CHANGED_EVENT, onActivity));

    return () => {
      active = false;
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [router]);

  return (
    <>
      <NativeOfflineLayer />
      <NativePullRefresh />
      <NativeFirstRunGate />
      <NativeShareInbox />
      <NativeUpdateGate />
      <NativeLockGate />
    </>
  );
}

function NativeOfflineLayer() {
  const status = useNetworkStatus();
  if (!status.checked || status.online || !isNativeApp()) return null;
  return <OfflineBar />;
}
