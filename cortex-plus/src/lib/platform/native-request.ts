import "server-only";
import { headers } from "next/headers";
import { isNativeUserAgent } from "@/lib/platform/native-ua";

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
