"use client";

import { useEffect, useRef, useState } from "react";
import { isNativeApp } from "@/lib/platform/native";
import { storedPushToken } from "@/lib/platform/native-push";
import { clearLocalReminders } from "@/lib/platform/native-reminders";
import { clearCustomReminders } from "@/lib/platform/native-custom-reminders";
import { logOutStorePurchases } from "@/lib/platform/native-purchases";
import { clearOfflineStudy } from "../../../mobile/www/offline-study.js";
import { clearWidget } from "@/lib/platform/native-widget";

/**
 * Çıkış formunun gizli alanı (26 Kasım 2026): mobil uygulamada bu cihazın bildirim anahtarı, sunucu çıkışta onu siler
 * (`/api/auth/signout`). Form gönderilirken telefondaki yerel çalışma hatırlatmaları ve özel hatırlatıcılar da silinir (aynı telefonda başka
 * bir öğrenci eski hesabın hazırlık adını görmesin). Web'de hiçbir şey çizmez.
 */
export function NativePushTokenField() {
  const [token, setToken] = useState<string | null>(null);
  const [native, setNative] = useState(false);
  const markerRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    let active = true;
    setNative(isNativeApp());
    void storedPushToken().then((value) => {
      if (active) setToken(value);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!native) return;
    const form = markerRef.current?.closest("form");
    if (!form) return;
    // Mağaza satın alması da hesaptan ayrılır (4 Aralık 2026): sonraki satın alma başka bir hesaba yazılmasın.
    const clear = () => {
      void clearLocalReminders();
      // Öğrencinin kendi hatırlatıcıları da (L-5, 62000–62099) ve cihazdaki listesi.
      void clearCustomReminders();
      // Ana ekran widget'ının verisi de (L-6): çıkıştan sonra widget "Cortex Plus'ı aç" der.
      void clearWidget();
      void clearOfflineStudy();
      void logOutStorePurchases();
    };
    form.addEventListener("submit", clear);
    return () => form.removeEventListener("submit", clear);
  }, [native]);

  if (!native) return null;
  return (
    <>
      <span ref={markerRef} hidden />
      {token ? <input type="hidden" name="push_token" value={token} /> : null}
    </>
  );
}
