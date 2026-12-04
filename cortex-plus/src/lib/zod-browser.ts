/**
 * Tarayıcıda zod'un "kod üretimi" (JIT) kapalı (28 Kasım 2026).
 *
 * Zod v4 nesne şeması kurulurken tarayıcının kod üretmeye izin verip vermediğini `Function("")` ile yokluyor.
 * Üretimde CSP `unsafe-eval` içermediği için bu yoklama her sayfa açılışında bir ihlal raporu (`/api/csp-report`,
 * bir sunucu çağrısı) üretiyordu; hata yakalanıp yutulsa da tarayıcı raporu gönderiyor. `jitless` açıkken zod
 * yoklamayı hiç yapmaz ve doğrulamayı yorumlayarak sürdürür (sonuç aynı). Şemalar kurulmadan önce, istemcinin ilk
 * dosyasında (`instrumentation-client.ts`) verilir. Sunucu etkilenmez.
 *
 * 4 Aralık 2026 (ilk açılış ağırlığı): ayar zod içe aktarılmadan yazılır. Zod ayarını `globalThis.__zod_globalConfig`
 * nesnesinde tutar ve yüklenirken var olan nesneyi kullanır (`zod/v4/core/core.js`); `config()` aynı nesneye yazar.
 * `import { config } from "zod"` zod'un tamamını (~90 KB) her sayfanın kök paketine sokuyordu; artık zod yalnız onu
 * kullanan sayfanın paketinde.
 */
type ZodGlobalConfig = { jitless?: boolean };

export function applyZodBrowserConfig(): void {
  const holder = globalThis as typeof globalThis & { __zod_globalConfig?: ZodGlobalConfig };
  holder.__zod_globalConfig ??= {};
  holder.__zod_globalConfig.jitless = true;
}
