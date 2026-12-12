import "server-only";
import { headers } from "next/headers";
import { isNativeUserAgent } from "@/lib/platform/native-ua";
import { isPhoneUserAgent } from "@/lib/platform/phone-ua";

/**
 * Bu istek mobil uygulamadan mı (tarayıcı kimliğindeki `CortexPlusApp`)? Uygulamaya özel sunucu çizimi
 * (ana ekran, Sınavlar listesi, profil) buna bakar; başlık okunamazsa web sayılır.
 */
export async function readNativeRequest(): Promise<boolean> {
  try {
    return isNativeUserAgent((await headers()).get("user-agent"));
  } catch {
    return false;
  }
}

/** Bu istek telefon tarayıcısından mı (uygulama değil)? P4 (12 Aralık 2026): `ui.v2.mobilWeb` açıkken ana ekran. */
export async function readPhoneWebRequest(): Promise<boolean> {
  try {
    const ua = (await headers()).get("user-agent");
    return !isNativeUserAgent(ua) && isPhoneUserAgent(ua);
  } catch {
    return false;
  }
}
