/*
  Örnek ekranların üst bileşen olayları (11 Aralık 2026, L-9A): ürün bileşeni bir işi çağırana bildirir (`onFinish`,
  `onClose`, `onLibrary` …); üründe bunu sayfa karşılar, örnek ekranda karşılayan yoktur. Boş işlev yerine bu
  yardımcı olayı `cp:e2e-callback` ile yayınlar: görünüm değişmez, "her tuş" taraması düğmenin gerçekten bir şey
  yaptığını buradan bilir. Yalnız `src/app/e2e` içinde kullanılır.
*/
export const FIXTURE_CALLBACK_EVENT = "cp:e2e-callback";

export function fixtureCallback(name: string): (...args: unknown[]) => void {
  return () => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent(FIXTURE_CALLBACK_EVENT, { detail: name }));
  };
}

export function fixtureAsyncCallback(name: string): (...args: unknown[]) => Promise<void> {
  const call = fixtureCallback(name);
  return async (...args) => call(...args);
}
