# Mobil uygulama — mağaza teslimat kontrol listesi (4 Aralık 2026)

Kurucunun Google Play (önce) ve App Store (hemen ardından) için yapacağı işler. Kod tarafı hazır; aşağıdaki
adımlar hesap ve panel işleridir. Hiçbir anahtar, şifre ya da sertifika depoya yazılmaz: hepsi Vercel ortam
değişkenidir ya da yerel imzalama anahtarıdır.

## 1. Mimari özeti

| | Değer |
|---|---|
| Çatı | **Capacitor 8** (tek kod tabanı): uygulama `https://cortexplus.app`'i kendi web görünümünde açar; kamera, bildirim, titreşim, kilit, arka plan sesi, giriş penceresi ve satın alma telefonun yeteneklerinden |
| Paket / Bundle ID | **`app.cortexplus.mobile`** (Android `applicationId` ve iOS `PRODUCT_BUNDLE_IDENTIFIER` aynı) |
| Uygulamanın adı | Cortex Plus |
| Yerel projeler | `cortex-plus/android` (Gradle, SDK 36) ve `cortex-plus/ios` (Swift Package Manager, iOS 15+) |
| Satın alma | RevenueCat (`@revenuecat/purchases-capacitor` 15.1.0) → mağaza bildirimi `/api/webhooks/revenuecat` → PayTR ile **aynı** SQL yolu (`finalize_paytr_payment`, iade `apply_payment_refund`): web ve mobil aynı cüzdana yazar. **Yeni göç yok** |
| Reklam / takip | Yok (AdMob, ATT, Meta SDK yok). Mağaza derecelendirmesi: Apple **4+**, Google **Herkes / PEGI 3** (içerik derecelendirme anketi: kullanıcı etkileşimi "sohbet: yapay içerik", reklam yok) |

## 2. Ortam değişkenleri (Vercel → Production)

| Ad | Ne | Ne zaman |
|---|---|---|
| `REVENUECAT_WEBHOOK_SECRET` | RevenueCat → Integrations → Webhooks → "Authorization header" alanına yazılan rastgele uzun değer (ikisi birebir aynı) | RevenueCat projesi açılınca |
| `REVENUECAT_IOS_API_KEY` | RevenueCat → Project → API keys → App Store uygulamasının **genel** anahtarı (`appl_…`) | App Store bağlanınca |
| `REVENUECAT_ANDROID_API_KEY` | Aynı yerden Google Play uygulamasının **genel** anahtarı (`goog_…`) | Google Play bağlanınca |
| `MOBILE_STORE_BILLING` | `on` → uygulamada satın alma düğmeleri açılır. **Sandbox'ta bir satın alma ve bir iade denenmeden açmayın** | En son |
| `MOBILE_NATIVE_OAUTH` | `on` → uygulamada "Apple ile devam et" ve "Google ile devam et" görünür | Supabase ayarları (§5) bitince |
| `MOBILE_APPLE_NATIVE` | `on` → iPhone'da "Apple ile devam et" sistemin kendi Apple sayfasını açar (Face ID); kapalıyken güvenli pencere | §5'in 5. adımı bitince |
| `APPLE_TEAM_ID` | Apple Developer → Membership → Team ID (10 karakter). `/.well-known/apple-app-site-association` bunu yazar | Apple hesabı açılınca |
| `ANDROID_CERT_FINGERPRINTS` | `/.well-known/assetlinks.json` için SHA-256 parmak izleri, virgülle: **yükleme anahtarı** + **Play uygulama imzalama anahtarı** | Play Console'da uygulama oluşturulunca |
| `APPLE_APP_STORE_ID` | App Store Connect → App Information → Apple ID (rakam). Güncelleme ekranının "Güncelle" bağlantısı | App Store kaydı açılınca |
| `MOBILE_MIN_VERSION_IOS` / `_ANDROID`, `MOBILE_LATEST_VERSION_IOS` / `_ANDROID` | Zorunlu güncelleme ve "yeni sürüm" şeridi | Yayın kararıyla |
| `MOBILE_MAINTENANCE_MODE` (`on`), `MOBILE_MAINTENANCE_MESSAGE` | Uygulamada kapatılamayan "Kısa bir bakım" ekranı (web etkilenmez) | Gerektiğinde |
| `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY`, `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` | Anlık bildirim (Aşama 1'den, `MOBIL-UYGULAMA.md`) | Bildirim için |

`/api/mobile/config` bu değerleri tek cevapta uygulamaya verir: `minSupportedVersion`, `latestVersion`,
`storeBillingLive`, `revenueCatApiKey` (yalnız satın alma açıkken), `maintenanceMode`, `nativeOAuth`.

## 3. Mağaza ürünleri (Play Console ve App Store Connect'te aynı kimlikler)

| Ürün kimliği | Tür | Fiyat | Ne verir |
|---|---|---|---|
| `sinav_haftasi` | **Go**, tek seferlik, otomatik yenilenmez | ₺349 | 350 Paket Kredisi / 7 gün |
| `plus_monthly` | Otomatik yenilenen abonelik, **aylık** | ₺599 | 600 Paket Kredisi / ay |
| `sigma_monthly` | Otomatik yenilenen abonelik, **aylık** | ₺1.999 | 2.200 Paket Kredisi / ay |
| `ek_kredi_200` | Tüketilebilir (Consumable / uygulama içi ürün) | ₺199 | 200 Ek Kredi (süresiz) |
| `ek_kredi_600` | Tüketilebilir | ₺599 | 600 Ek Kredi (süresiz) |

- **Google Play** tarafında Go için tek seferlik, yeniden satın alınabilen ürün kullanılır. İki aylık aboneliğin her biri için aylık bir temel plan tanımlanır. Kimlik örneği `plus_monthly:aylik`.
- **App Store** tarafında Go yedi günlük, yenilenmeyen bir üründür. Aylık abonelikler aynı grupta, Ek Kredi ise tüketilebilir ürün olarak tanımlanır.
- **Go ürün türü** her iki mağazada da doğrulanmalıdır. Uygulama yalnızca `NON_SUBSCRIPTION` kategorisindeki `CONSUMABLE` veya `NON_RENEWABLE_SUBSCRIPTION` türünü kabul eder. Eski kimlik yalnızca yenilenen bir aboneliğe bağlıysa bu ürünle ödeme başlatılmaz. Mevcut satın alma geçmişini veya eski hakları değiştirmeden eşlemeyi doğrulayın.
- **RevenueCat:** iki mağazayı bağla; ürünleri içe aktar; entitlement gerekmez (plan ve kredi sunucuda yazılıyor).
  Webhook adresi: `https://cortexplus.app/api/webhooks/revenuecat`, Authorization header = `REVENUECAT_WEBHOOK_SECRET`.
- Mağazalardaki fiyat ve açıklama web planlarıyla aynı tutulur (`plans` tablosu). Mağaza payı (%15–30) mağazadan
  kesilir; kokpitin gelir satırları bunu ayrıca göstermez (sipariş numarası `RC…` ile başlar).
- **Ücretsiz deneme (11 Aralık 2026, L-2):** yalnız `plus_monthly`, **3 gün**. App Store Connect'te abonelik →
  "Introductory Offer" → Free Trial, 3 gün, yeni aboneler; Google Play'de `plus_monthly` temel planına teklif →
  ücretsiz deneme evresi 3 gün (P3D), uygunluk "Yeni müşteri". Süre koddaki `STORE_TRIAL_DAYS` ile aynı olmalı: farklıysa
  uygulama "ücretsiz" sözünü hiç yazmaz. Deneme bildirimi (`INITIAL_PURCHASE`, `period_type = TRIAL`) ödeme satırı açmaz,
  hesaba bir kez 60 Paket Kredisi yazar (göç `20261211140000_store_trial.sql` önce uygulanmış olmalı).

## 4. Derin bağlantılar

- **Android App Links:** `AndroidManifest.xml` → `autoVerify` (davet `/?ref=`, `/davet/`, `/hazirlik-davet/`,
  `/kayit`, `/giris`, `/duello/`, `/deneme-sinavlari`, `/ogretmen`, `/soru-coz`, `/araclar`, `/dokumanlar`,
  `/ilerleme`, `/ornek`, `/auth/confirm`, `/sifre-yenile`). Doğrulama `https://cortexplus.app/.well-known/assetlinks.json`
  → `ANDROID_CERT_FINGERPRINTS`.
  Parmak izi: Play Console → Kurulum → **Uygulama imzalama** → "Uygulama imzalama anahtarı sertifikası" SHA-256 ve
  "Yükleme anahtarı sertifikası" SHA-256. İkisini de virgülle yazın.
- **iOS Universal Links:** `App.entitlements` → `applinks:cortexplus.app`, `webcredentials:cortexplus.app`. Apple
  Developer'da App ID `app.cortexplus.mobile` için **Associated Domains** yeteneğini açın (yoksa imzalama düşer).
  Dosya: `https://cortexplus.app/.well-known/apple-app-site-association` → `APPLE_TEAM_ID`. Ödeme, veli ödeme,
  tanıtım sayfaları, yönetim ve `/auth/callback` web'de kalır.
- Uygulama yüklüyse `cortexplus.app/?ref=KOD` uygulamada açılır; kod kayda taşınır (`/kayit?ref=KOD`).

## 5. Apple ve Google ile giriş (uygulama içi)

Google web görünümünde girişi reddeder; giriş sistemin güvenli penceresinde açılır (iOS ASWebAuthenticationSession,
Android telefonun tarayıcısı) ve `app.cortexplus.mobile://auth/callback` ile döner. App Store 4.8: Google varsa Apple
da sunulur; ikisi aynı anahtarla açılır (`MOBILE_NATIVE_OAUTH=on`). Önce:

1. **Supabase → Authentication → URL Configuration → Redirect URLs:** `app.cortexplus.mobile://auth/callback**` ekle.
2. **Supabase → Authentication → Providers → Apple:** etkinleştir. Apple Developer'da bir **Services ID**
   (ör. `app.cortexplus.web`), "Sign in with Apple" anahtarı (.p8) ve dönüş adresi
   `https://dgjfyewgrukglsehyntc.supabase.co/auth/v1/callback`. Supabase panelinde Services ID, Team ID, Key ID ve
   anahtar girilir (Supabase bunu gizli istemci olarak saklar).
3. Google sağlayıcısı zaten açık (web girişi).
4. Vercel'de `MOBILE_NATIVE_OAUTH=on`.
5. **iPhone'da yerel Apple sayfası (G-2, 10 Aralık 2026):** Supabase → Authentication → Providers → Apple →
   **Client IDs** listesine uygulamanın paket kimliğini (`app.cortexplus.mobile`) ekle (Services ID de listede kalır);
   Apple Developer'da App ID `app.cortexplus.mobile` için **Sign in with Apple** açık olmalı; yeni iOS derlemesi
   TestFlight'tan yüklendikten sonra Vercel'de `MOBILE_APPLE_NATIVE=on`. Paket kimliği listede yoksa Supabase yerel
   girişi reddeder; anahtar kapalıyken ve eski sürümde güvenli pencere akışı çalışır.

Anahtar kapalıyken uygulamada e-posta ve şifre ile giriş (bugünkü davranış); Apple incelemesi bu durumda Apple ile
giriş istemez çünkü üçüncü taraf girişi yoktur.

Kayıt da aynı pencereden (10 Aralık 2026): ilk açılışın "Planını kaydet" sayfasında yaş ve iki okumalı onaydan sonra
Apple / Google kayıt yükünü bırakır ve `/kayit/tamamla` dönüşüyle açılır; ek bir ayar gerekmez.

## 6. Google Play'e ilk AAB

1. **Play Console** (25 $ bir kez): Uygulama oluştur → ad "Cortex Plus", dil Türkçe, uygulama, ücretsiz.
2. **Yükleme anahtarı** (yerelde bir kez; şifreyi kasada tutun, depoya koymayın):
   `keytool -genkeypair -v -keystore cortexplus-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
3. **İmzalı AAB:** proje yolunda "Masaüstü" (ASCII dışı) olduğu için Windows'ta geçici sürücü:
   `subst Q: "C:\Users\burha\OneDrive\Masaüstü\Cortex-Plus-Dev"` → `Q:\cortex-plus` içinde `npx cap sync android` →
   `Q:\cortex-plus\android` içinde `.\gradlew.bat bundleRelease` (imza bilgisi `android/keystore.properties` ya da
   Android Studio → Build → Generate Signed Bundle). Çıktı `android/app/build/outputs/bundle/release/app-release.aab`.
   CI (`.github/workflows/mobile-build.yml`) imzasız AAB ve APK üretir; imzalı derleme yerelde ya da imza sırlarıyla.
4. **Dahili test** kanalı → AAB yükle → test kullanıcıları (cortexplus@cortexplus.app) → yayınla.
5. **Uygulama içeriği:** Gizlilik politikası `https://cortexplus.app/gizlilik`; hesap silme
   `https://cortexplus.app/hesap-silme`; Veri güvenliği formu `docs/delivery/MAGAZA-UYUMLULUK-KONTROL.md` §3; reklam
   yok; hedef kitle ve içerik derecelendirmesi `MAGAZA-UYUMLULUK-KONTROL.md` #yas-derecesi (tek kaynak).
6. **İnceleme girişi:** test hesabı (e-posta + şifre) "Uygulama erişimi" bölümüne; mağaza ürünleri lisans test
   hesabıyla sandbox'ta denenir.
7. Parmak izlerini `ANDROID_CERT_FINGERPRINTS`'e yaz → `adb shell pm verify-app-links --re-verify app.cortexplus.mobile`
   ile doğrula.

## 7. App Store (hemen ardından)

1. Apple Developer (99 $/yıl) → App ID `app.cortexplus.mobile`: **Push Notifications**, **Associated Domains**,
   **Sign in with Apple** (App ID'nin kendisinde de: yerel Apple sayfası, G-2; ve web girişi için Services ID'de).
2. **Mac gerekmez (5 Aralık 2026 kararı: kurucunun Mac'i eski, yeni Xcode çalışmıyor).** İmzalı arşiv GitHub'ın macOS
   sunucusunda üretilir: `.github/workflows/ios-testflight.yml` ("iOS TestFlight", yalnız elle başlatılır). Sertifika
   ve profil Apple'ın API anahtarıyla bulutta oluşur (otomatik imza); `aps-environment` dağıtımda `production` olur.
   Kurulum (Apple üyeliği açılınca, bir kez):
   1. Developer portalında App ID `app.cortexplus.mobile` (Push, Associated Domains) ve App Store Connect'te uygulama
      kaydı.
   2. App Store Connect → Users and Access → Integrations → **App Store Connect API** → anahtar oluştur (rol **App
      Manager** ya da Admin) → `.p8` dosyasını indir (bir kez indirilir).
   3. GitHub → repo → Settings → Secrets and variables → Actions → şu dört sır: `ASC_KEY_ID`, `ASC_ISSUER_ID`,
      `ASC_KEY_P8` (dosyanın tüm metni), `APPLE_TEAM_ID`.
   4. Actions → **iOS TestFlight** → Run workflow (sürüm "1.0", yükle açık). Derleme ~15 dk; bitince build App Store
      Connect → TestFlight'ta görünür. Build numarası her koşuda `github.run_number`.
   Simülatör derlemesi (`mobile-build.yml`) imzasız kalır.
3. App Store Connect: App Privacy (uyumluluk belgesi §2), yaş 4+, abonelik grubu ve 5 ürün, inceleme notu
   (`MAGAZA-UYUMLULUK-KONTROL.md` §4) + test hesabı.

## 7a. Sandbox doğrulama listesi (satın alma açılmadan önce, cihazda)

Deneme bildirimlerini üretimden ayrı bir Supabase projesine yönlendirin. Test ortamında `REVENUECAT_ALLOW_SANDBOX=1`, `REVENUECAT_SANDBOX_PROJECT_REF` ve bu kimliğe ait `NEXT_PUBLIC_SUPABASE_URL` birlikte doğrulanır. Üretim sunucusu `SANDBOX` işlemlerini kabul etmez.

Her satır App Store Sandbox ve Google Play lisans test hesabıyla, **cihazda** yeşil olmadan `MOBILE_STORE_BILLING`
açılmaz. Kanıt: `/admin` kokpit (Mağaza denemesi kartı, ödemeler), `/admin/kullanicilar/<hesap>` (abonelik, cüzdan,
işlem geçmişinde `subscription.store_*` / `payment.store_*`), RevenueCat panelindeki olay geçmişi.

| # | Adım | Beklenen |
|---|---|---|
| 1 | Plus'ta "3 gün ücretsiz dene" | Abonelik deneme olarak açık (bitiş = mağazanın deneme bitişi), **60 Paket Kredisi**, `payments`'ta yeni satır **yok**, bildirim "Plus denemen başladı", kokpitte "Deneme başlatan" +1 |
| 2 | Aynı bildirimin RevenueCat panelinden yeniden gönderilmesi | Hiçbir şey değişmez (kredi, abonelik, bildirim) |
| 3 | Denemede mağazadan iptal | `cancel_at_period_end`, kokpitte "Denemede iptal eden" +1; bitişte "Plus denemen bitti · ücret alınmadı", hesap krediyle sürer |
| 4 | Denemeden ücretliye geçiş (Sandbox'ta hızlı yenileme) | `payments`'ta `RC…` satırı, **600 Paket Kredisi** (60'ın üstüne değil, yenilenir), kokpitte "Ücretliye geçen" +1; "ücretsize dönersin" bildirimi **gitmez** |
| 5 | Bitişten ~24 saat önce | Uygulama içi + telefon bildirimi ve e-posta "Plus denemen yarın bitiyor" (gece 22:00–08:00 değil), bir kez |
| 6 | İkinci bir deneme (aynı hesap, mağaza yeniden sunarsa) | Abonelik açılır, deneme kredisi **yazılmaz** (hesap başına bir kez) |
| 7 | Go satın alma | `NON_RENEWING_PURCHASE` bildirimiyle tek `RC…` işlemi ve 350 Paket Kredisi. Yedi gün sonunda otomatik ücret alınmaz. |
| 7a | Go için yanlış ürün türü veya eksik mağaza fiyatı | İşlem düğmesi kapalı kalır. Satın alma penceresi açılmaz. |
| 7b | Etkin Go satın alımını geri yükleme | Yalnız aynı hesabın eşleşen işlem, fiş, dönem ve kredi kaydı onaylanır. Yeni kredi yazılmaz. |
| 7c | Go iadesi ve aynı bildirimin tekrarı | Aynı işlem için yalnız bir iade uygulanır. Yeni dönemin hakları korunur. |
| 8 | Sigma satın alma | 2.200 Paket Kredisi |
| 9 | Ek Kredi 200 ve 600 | Ek Kredi'ye 200 / 600 (süresiz), Paket Kredisi değişmez |
| 10 | "Satın Alımları Geri Yükle" (yeni kurulum / başka cihaz) | Planı olan hesapta "geri yüklendi", olmayanda "bulunamadı" |
| 11 | İade (Sandbox iade / Play test iadesi) | `apply_payment_refund`: ödemenin yazdığı kredi kendi havuzundan geri alınır, `payment.store_refunded` |
| 12 | Uygulamada deneme sunulmayan hesap (deneme almış Apple ID) | Plus kartında ve teklif ekranında "ücretsiz" kelimesi yok, düğme fiyatla |

## 7b. Mağaza paketi ayarları (G4, 17 Aralık 2026)

**Kodda yapıldı:** Android release derlemesi küçültülür (`minifyEnabled`, `shrinkResources`; korunacaklar `android/app/proguard-rules.pro`: Capacitor köprüsü ve eklentileri, uygulamanın kendi kodu, RevenueCat, Firebase Messaging, Play değerlendirme ve faturalama). Sentry yalnız web görünümünde (JavaScript) çalışıyor; yerel Sentry SDK'sı yok, kural gerekmedi. Uygulama verisi yedeğe ve cihaz aktarımına girmez (`allowBackup=false`, `data_extraction_rules.xml`, `backup_rules.xml`). iOS Release derlemesi `App.Release.entitlements` ile (`aps-environment = production`; Debug `development` kalır). Mağaza abonelik ekranı, satın alma açıkken fiyatı mağazanın kendi metninden gösterir (RevenueCat `priceString`, App Store 3.1.2); mağazaya ulaşılamazsa veritabanındaki fiyat.

**Burhan'ın cihaz testini bekliyor:** küçültülmüş release derlemesinde (Play'in iç test kanalı ya da imzalı AAB) giriş, ders, tahta, sesli öğretmen, bildirim ve ödeme ekranları açılıyor mu. Küçültme bir sınıfı silerse belirti: bir eklenti çağrısı "not implemented" ya da uygulama açılışta kapanır; o zaman ilgili paket `proguard-rules.pro`'ya `-keep` ile eklenir.

**Firebase anahtar kısıtlaması (konsolda Burhan):** `android/app/google-services.json` içindeki API anahtarı (proje `cortex-plus-64830`) uygulama paketine gömülüdür, gizli değildir; kötüye kullanımı kısıtlamayla önlenir.

1. Google Cloud Console → proje `cortex-plus-64830` → APIs & Services → Credentials → anahtarın adı `Android key (auto created by Firebase)`.
2. Application restrictions: **Android apps** → paket adı `app.cortexplus.mobile` + SHA-1 parmak izleri: Play Console → Setup → App integrity → "App signing key certificate" ve "Upload key certificate" (ikisi de).
3. API restrictions: **Restrict key** → yalnız Firebase Installations API, FCM Registration API, Firebase Cloud Messaging API.
4. Kaydet; birkaç dakika sonra uygulamada bildirim izni ve kayıt çalışıyor mu bak (`/admin/kokpit` → deneme bildirimi).

## 8. Açılış sırası (önerilen)

1. Play dahili test: satın alma kapalı (`MOBILE_STORE_BILLING` yok) — uygulama ve bağlantılar denenir.
2. Göç `20261211140000_store_trial.sql` → RevenueCat + ürünler (deneme teklifiyle) + webhook sırrı → §7a'daki
   12 satır cihazda yeşil → `MOBILE_STORE_BILLING=on`.
3. Supabase Apple sağlayıcısı + yönlendirme → `MOBILE_NATIVE_OAUTH=on`.
4. Kapalı/açık test → üretim.
