import { appUrlPath } from "@/lib/platform/native-links";

/** Soğuk açılışta yalnız widget'ın iki okuma ekranı. Adres yenilemede tekrar uygulanmaz. */
export function consumeWidgetLaunch(url: string | null | undefined, delivered: boolean): string | null {
  const path = appUrlPath(url);
  if (!path || (path !== "/tekrar" && !/^\/deneme-sinavlari\/[0-9a-f-]{8,64}$/i.test(path))) return null;
  try {
    const key = "cp.native.widget-opened";
    if (window.sessionStorage.getItem(key) === "1") return null;
    window.sessionStorage.setItem(key, "1");
  } catch {
    // Yazılamazsa o anki açılış yine kullanılabilir.
  }
  return delivered ? null : path;
}
