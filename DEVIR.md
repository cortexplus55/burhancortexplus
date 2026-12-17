# DEVİR

Oturumdan oturuma devredilen açık işler. En yeni üstte.

## V1 — Vercel derlemesi GitHub Actions'ta, ISR süreleri büyüdü (17 Aralık 2026)

**Neden:** 2–12 Aralık faturasında Vercel maliyetinin ~%67'si derleme CPU'suydu (10 Aralık 3.720, 11 Aralık 2.496 CPU
dakikası). Depo herkese açık; GitHub Actions dakikaları ücretsiz.

**Ne değişti (tek PR):**

| | |
|---|---|
| `.github/workflows/vercel-deploy.yml` | CI (`ci.yml`) main'deki push için yeşil bitince (`workflow_run`) ya da elle: `npm ci` → `vercel pull --environment=production` → `vercel build --prod` → `vercel deploy --prebuilt --prod` → canlı duman testi. CLI `vercel@69.4.0` sabit, action'lar commit SHA'sıyla, `permissions: contents: read`, `environment: production`, tek yayın (`concurrency`). Pull request'te hiç çalışmaz. CI geç biten eski commit yeni commit'in üstüne yayımlanmaz (main'in ucu değilse atlanır). Runner'daki `.vercel` klasörü her durumda silinir |
| `cortex-plus/vercel.json` | `"git": { "deploymentEnabled": false }`: Vercel kendi git derlemesini yapmaz (önizleme yayınları da kapandı). Bölge `fra1` ve dört cron aynı; `vercel build` bunları çıktıya yazar. Ignored Build Step'e dokunulmadı |
| `.github/workflows/canli-duman.yml` | `workflow_call` eklendi; yayın işinin son adımı onu çağırır (CLI yayını `deployment_status` olayı üretmeyebilir). Eski tetikler aynen |
| ISR | `/`, `/yks-hazirlik`, `/lgs-hazirlik`, `/kpss-hazirlik`, `/tus-hazirlik`, `/llms.txt`, `/llms-full.txt` 300 → 3600 sn; `/giris`, `/kayit`, `/sifremi-unuttum` 60 → 3600 sn; giriş sağlayıcı ayarı isteğinin veri önbelleği 300 → 3600 sn (yoksa `/giris` 5 dk kalıyordu). Yönetimden plan değişince fiyat sayfaları, `ui.v2.*` bayrağı değişince giriş düzenleri hemen yeniden çizilir (`src/lib/seo/static-revalidate.ts`). Bilerek dinamik kalanlar: `/ornek` (imzalı ses adresleri derlemede damgalanırsa bir saat sonra ses düşer), `/fiyatlandirma` (PayTR ayarını istek anında okur; durağan olsa derlemede gizli PayTR değişkenleri olmadığından "ödeme canlı değil" yazabilirdi) |
| Middleware | Tanıtım ve hukuki sayfalarda (`MARKETING_PREFIXES`: fiyatlandırma, özellikler, örnek, blog, sınav açılış sayfaları, ders, rehber, müfredat, hukuki metinler, llms, site haritası) oturum sorulmaz. `/` yalnız oturum çerezi ve cihaz notu çerezi yoksa sorulmaz (girişli öğrenci yine ana ekrana yönlenir, uygulamadaki misafir yine kayda gider). Mobil uygulamanın ödeme yönlendirmesi ve CSRF bu kontrolden önce çalışır; korumalı sayfaların koruması değişmedi |

**Derleme anında okunan gizli değişkenler (ölçüldü):** `VERCEL_ENV=production`, yalnız genel değişkenlerle `next build`
`/ayarlar` önceden çizilirken `supabaseKey is required` ile düştü: `ui.v2.*` bayrakları (`src/lib/ui-v2/flags.ts`) servis
anahtarıyla okunur ve `feature_flags` tablosu misafire kapalı; giriş/kayıt düzenleri bu bayrağı derlemede okur
(`ui.v2.giris` canlıda açık: anahtarsız derleme bu sayfaları eski görünümle yayımlardı). Taşınamadı (sayfa dinamiğe
dönerdi). `SUPABASE_SECRET_KEY` sahte bir değerle verilince derleme geçti: **APP_SECRET, CRON_SECRET, OPENAI_API_KEY derlemede
gerekmiyor** (yalnız çalışma anında; Vercel'de oldukları gibi kalır).

### Burhan'ın yapacakları (birleştirmeden önce)

1. Vercel → Account Settings → Tokens: token oluştur (kapsam: cortexplus55 takımı).
2. GitHub → Settings → Environments → **production** (yoksa oluştur) → Environment secrets:
   - `VERCEL_TOKEN` = 1. adımdaki token (**zorunlu**)
   - `SUPABASE_SECRET_KEY` = Vercel'deki değerin aynısı (**zorunlu**; yoksa derleme durur)
   - `SENTRY_AUTH_TOKEN` (isteğe bağlı; yoksa kaynak haritası yüklenmez, site çalışır)
   - `VERCEL_ORG_ID` = `team_7fZJmWjbQtKXSDwCZCA4s7Ym`, `VERCEL_PROJECT_ID` = `prj_fBxyWhMERs4pZUq9sJMaVa9Gt29A`
     (isteğe bağlı; gizli değil, iş akışında aynı değerler yedek olarak yazılı)
   Bu oturumun GitHub erişimi ortam ve sır yazamıyor (proxy 403), bu yüzden eklenemedi.
3. Birleştir. İlk yayın CI bitince kendiliğinden başlar; ya da Actions → "Vercel yayını" → Run workflow.

### Kabul kontrolü (birleştirmeden sonra; henüz yapılmadı)

- [ ] Actions'ta "Vercel yayını" yeşil, özetinde yayın adresi
- [ ] cortexplus.app yeni sürümü gösteriyor
- [ ] Vercel panelinde bu yayının derleme süresi ~0 (prebuilt)
- [ ] Vercel → Settings → Cron Jobs'ta dört cron yerinde
- [ ] Duman testi (yayın işinin `smoke` adımı) geçti

**Not:** Vercel'de harcama sınırı dolduğu için proje şu an durdurulmuş olabilir.
Burhan sınırı yükseltene kadar `vercel deploy` başarısız olursa bu iş akışının hatası değildir; sınır kalkınca
"Run workflow" ile yeniden çalıştırılır.

**Çakışma:** P4 (#836, `feat/p4-ana-ekran`) bu PR'ın dosyalarına dokunmuyor; çakışma yok.
