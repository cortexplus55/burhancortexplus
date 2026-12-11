# Google ve Apple ile giriş — ürün sahibinin elle yapacakları

10 Aralık 2026 (G-1, G-2, G-3). Kod hazır; aşağıdakiler panel işidir ve **güvenlik ayarıdır**: kodu yazan yapmaz, ürün
sahibi kendi hesabıyla yapar. Değerler uydurulmadı: `<…>` ile yazılan yerler panelden kopyalanır. Sır (özel anahtar,
gizli anahtar) bu belgeye, depoya, PR'a ya da sohbete yazılmaz; yalnız panellere ve Vercel'e girilir.

Bugünkü durum (10 Aralık 2026, Supabase'in herkese açık ayar ucundan okundu): Google **açık**, Apple **kapalı**. Apple
açılmadan önce bütün adımlar bitmeli; App Store'a göndermeden önce özellikle "Apple iptali" (§1–§4) zorunlu
(App Store 5.1.1(v)).

### Panel durumu (10–11 Aralık 2026, Burhan'ın isteğiyle Claude yaptı; sırları Burhan girdi)

Kimlikler gizli değildir (Team ID evrensel bağlantı dosyasında, Services ID giriş adresinde herkese görünür).

| Adım | Durum |
|---|---|
| Göç `20261210120000_apple_sign_in_tokens.sql` (§6.1) | **Canlıda**, kayıt satırıyla (`docs/operasyon/goc-kayitlari.md`) |
| §1.1 App ID `app.cortexplus.mobile` (Sign in with Apple birincil, Push Notifications, Associated Domains) | **Yapıldı** (hesapta App ID hiç yoktu, yeni kaydedildi) |
| §1.2 Services ID | **`app.cortexplus.web`**, birincil App ID `app.cortexplus.mobile`, alan adı ve dönüş adresi §1.2'deki gibi |
| §1.4 E-posta kaynakları | **`cortexplus.app`** ve **`cortexplus@cortexplus.app`**, ikisi de SPF yeşil |
| §1.5 Sunucudan sunucuya bildirim adresi | **App ID'de** `https://cortexplus.app/api/webhooks/apple-signin` |
| §1.6 Team ID | **`TH446ZNT48`** |
| §2.3 Redirect URL `app.cortexplus.mobile://auth/callback**` | **Eklendi** (`https://cortexplus.app/**` zaten vardı) |
| §4 Vercel (Production) | **Beşi tamam**: `APPLE_TEAM_ID`, `APPLE_SERVICES_ID`, `APPLE_KEY_ID` (`C9H9273Z6J`), `APPLE_OAUTH_SECRET_EXPIRES_AT` (`2027-06-08`) Claude; `APPLE_PRIVATE_KEY` (Secret) Burhan |
| §1.3 Anahtar | **"Cortex Plus Sign in with Apple"**, Key ID `C9H9273Z6J`, birincil App ID `app.cortexplus.mobile`. `.p8` dosyası Burhan'da (Apple bir kez verir); depoya girmez |
| §5 Gizli anahtar, §2.1 Supabase Apple | **Açık**. Client IDs `app.cortexplus.web,app.cortexplus.mobile`; gizli anahtar 11 Aralık 2026'da üretildi, bitiş **8 Haziran 2027** (betik çıktısı panoya yazıldı, Burhan yapıştırdı). Yenileme §5 |
| §3 Google izin ekranı | **Tamam** (proje `cortexplus-auth`, `cortexplus@cortexplus.app` hesabında): yayında, ad/destek e-postası/bağlantılar doğru; logo (`public/icon-maskable-512.png`) yüklendi, marka doğrulandı ve yayımlandı (Burhan'ın onayıyla). Hesap seçim ekranı artık Supabase adresi yerine "Cortex Plus uygulamasına devam edin" ve logoyu gösteriyor |
| §6.4 `MOBILE_NATIVE_OAUTH` | **Açık** (`/api/mobile/config` iPhone ve Android'de `nativeOAuth: true`) |
| `/admin/sistem` "Apple ile giriş" | **Çalışıyor** (11 Aralık 2026): belirteç saklama ve iptal hazır, gizli anahtara 179 gün |
| Web'de Apple | Supabase isteği Apple'ın giriş sayfasını `app.cortexplus.web` ile açıyor ("Cortex Plus uygulamasına giriş yapmak için…"); uçtan uca giriş cihaz listesinde (§7) |
| `MOBILE_APPLE_NATIVE` | Kapalı: yeni iOS derlemesi bekliyor |
| §2.4 manual linking, `AUTH_MANUAL_LINKING` | **Açık** (11 Aralık 2026, G-4 güvenlik kontrolleriyle; göç `20261211120000` canlıda) |

## 1. Apple Developer (developer.apple.com → Certificates, Identifiers & Profiles)

1. **App ID** `app.cortexplus.mobile` → Capabilities → **Sign in with Apple** işaretli (iPhone'daki yerel Apple sayfası
   bunu ister). Push Notifications ve Associated Domains zaten açık olmalı.
2. **Services ID** (web ve Android girişi için), ör. `<SERVICES_ID>`:
   - "Sign in with Apple" işaretli, birincil App ID olarak `app.cortexplus.mobile`.
   - Domains: `dgjfyewgrukglsehyntc.supabase.co`
   - Return URL: `https://dgjfyewgrukglsehyntc.supabase.co/auth/v1/callback`
3. **Keys** → yeni anahtar, "Sign in with Apple" işaretli, birincil App ID `app.cortexplus.mobile` → `.p8` dosyasını
   indir (bir kez indirilir; güvenli yerde sakla, depoya koyma). Key ID'yi not al: `<KEY_ID>`.
4. **Sign in with Apple → E-posta iletişimi** (Configure → Email Sources): gönderen alan adı `cortexplus.app` ve adres
   `cortexplus@cortexplus.app` kaydedilir. E-postasını gizleyen öğrenciye (`…@privaterelay.appleid.com`) hoş geldin,
   hatırlatma ve ödeme e-postası **ancak böyle** ulaşır; Apple alan adını SPF/DKIM ile doğrular (Resend'in DNS
   kayıtları zaten yayında).
5. **Sunucudan sunucuya bildirim adresi** (Services ID ya da App ID ayarlarında, "Server-to-Server Notification
   Endpoint"): `https://cortexplus.app/api/webhooks/apple-signin`. Apple bu adrese "uygulamanın erişimi kaldırıldı",
   "Apple hesabı silindi" ve "e-posta yönlendirmesi açıldı/kapandı" bildirimlerini imzalı gönderir.
6. Team ID: Membership sayfasında, `<TEAM_ID>` (Vercel'de `APPLE_TEAM_ID` zaten tanımlıysa aynı değer).

## 2. Supabase (Authentication)

1. **Providers → Apple**: Enable.
   - **Client IDs**: `<SERVICES_ID>` ve `app.cortexplus.mobile` (virgülle). Paket kimliği listede olmazsa iPhone'daki
     yerel Apple girişi reddedilir.
   - **Secret Key**: kendi bilgisayarında üret (§5) ve yapıştır.
2. **Providers → Google**: açık olduğunu doğrula (web girişi bugün çalışıyor).
3. **URL Configuration → Redirect URLs**: `https://cortexplus.app/**` ve `app.cortexplus.mobile://auth/callback**`.
4. **Kimlik bağlama** (Ayarlar → "Giriş yöntemleri"nde "Bağla" ve "Kaldır"): Authentication → Providers sayfasındaki
   yapılandırma seçeneklerinde **manual linking** açık (Supabase belgesi, "Identity Linking"). Açtıktan sonra Vercel'de `AUTH_MANUAL_LINKING=on`. Supabase bu ayarı herkese açık
   ayar ucunda göstermiyor; anahtar bu yüzden ayrı. **Sıra (G-4, 11 Aralık 2026):** önce kod yayına, sonra göç
   `20261211120000_guvenli_elle_baglama.sql` (bağlama izni olmadan farklı e-postalı kimlik eklenemez), en son bu ayar ve
   anahtar. Göç uygulanmadan "Bağla" kibarca "şu an yapılamıyor" der (izin yazılamaz); hiçbir şey yarım kalmaz.

## 3. Google Cloud (console.cloud.google.com → Google Auth Platform)

1. İzin ekranı **"Yayında"** (test kipinde yalnız test kullanıcıları girebilir).
2. Uygulama adı "Cortex Plus", logo, destek e-postası `cortexplus@cortexplus.app`, gizlilik
   (`https://cortexplus.app/gizlilik`) ve koşullar (`https://cortexplus.app/kullanim-kosullari`) bağlantıları.
3. Bilinen sınır: izin ekranında Supabase proje adresi görünür; özel alan adı Supabase'in ücretli ekidir, karar ürün
   sahibinde.

## 4. Vercel (burhancortexplus-app → Settings → Environment Variables, Production)

Yalnız adlar; değerler panellerden:

| Ad | Ne | Ne zaman |
|---|---|---|
| `APPLE_TEAM_ID` | Apple Team ID | §1.6 |
| `APPLE_KEY_ID` | Sign in with Apple anahtarının Key ID'si | §1.3 |
| `APPLE_PRIVATE_KEY` | `.p8` dosyasının içeriği (satır sonları `\n` olarak tek satıra yazılabilir) | §1.3 |
| `APPLE_SERVICES_ID` | Services ID | §1.2 |
| `APPLE_OAUTH_SECRET_EXPIRES_AT` | §5'teki betiğin yazdığı bitiş tarihi (`YYYY-MM-DD`) | §5 |
| `MOBILE_NATIVE_OAUTH` | `on` → uygulamada "Apple ile devam et" ve "Google ile devam et" | §2 bitince |
| `MOBILE_APPLE_NATIVE` | `on` → iPhone'da sistemin kendi Apple sayfası | §1.1 + §2.1 + yeni iOS derlemesi |
| `AUTH_MANUAL_LINKING` | `on` → Ayarlar'da "Bağla" ve "Kaldır" | §2.4 |

İlk dört ad eksikse `/admin/sistem`'deki **"Apple ile giriş"** satırı kırmızıdır ("Apple iptali kurulmadı; mağazaya
gönderme"): hesap silinirken Apple'daki yetkilendirme iptal edilemez.

## 5. Web ve Android gizli anahtarı (6 ayda bir)

Apple bu anahtarı en çok 6 ay geçerli sayar. Kendi bilgisayarında, depo klasöründe:

```
node scripts/apple-client-secret.mjs --p8 <.p8 dosyasının yolu> --team <TEAM_ID> --key <KEY_ID> --client <SERVICES_ID>
```

Betik ağa bağlanmaz, dosya yazmaz; ekrana gizli anahtarı ve bitiş tarihini basar. Anahtarı Supabase → Apple → Secret
Key'e yapıştır, Vercel'de `APPLE_OAUTH_SECRET_EXPIRES_AT`'ı bitiş tarihiyle güncelle. Günlük tur bitişe 30 ve 7 gün
kala (süresi geçince bir kez daha) `cortexplus@cortexplus.app`'e e-posta gönderir; `/admin/sistem` kalan günü gösterir.
iPhone'daki yerel Apple girişi bu anahtara bağlı değildir (her istekte kısa ömürlü anahtar üretilir).

## 6. Açma sırası

1. Göç `20261210120000_apple_sign_in_tokens.sql` SQL ekranında (yalnız ekler; kayıt satırıyla).
2. §1 → §2.1–2.3 → §4'ün ilk beş adı → `/admin/sistem` "Apple ile giriş" yeşil ya da sarı.
3. Supabase'de Apple **Enable** → web'de ve Android'de düğmeler kendiliğinden görünür.
4. `MOBILE_NATIVE_OAUTH=on`; yeni iOS derlemesi TestFlight'ta → `MOBILE_APPLE_NATIVE=on`.
5. İstenirse §2.4 ve `AUTH_MANUAL_LINKING=on`.
6. Aşağıdaki cihaz listesi.

## 7. Cihaz doğrulama listesi (ürün sahibi işaretler)

**iPhone**
- [ ] Apple ile yeni kayıt (Face ID sayfası açılır, ad ilk girişte gelir)
- [ ] Apple ile yeniden giriş
- [ ] Apple "E-postamı Gizle" ile kayıt; Ayarlar'da "Apple ile gizlenen e-posta" yazar; hoş geldin e-postası gelir
- [ ] Google ile kayıt
- [ ] Google ile giriş
- [ ] Apple sayfasında İptal (hata yazmaz, düğmeler açılır)
- [ ] Google penceresinde İptal

**Android**
- [ ] Google ile kayıt
- [ ] Google ile giriş
- [ ] Apple ile kayıt
- [ ] Tarayıcıdan vazgeçip uygulamaya dönme (düğmeler açılır)
- [ ] Uygulama kapatılmışken dönüş (giriş tamamlanır)

**Web** (Chrome ve Safari)
- [ ] Google ile kayıt ve giriş
- [ ] Apple ile kayıt ve giriş

**Ortak**
- [ ] E-postayla açılmış hesaba aynı adresli Google ile giriş → tek hesap
- [ ] Girişte yeni hesap bildirimi ve "Daha önce başka yöntemle kayıt oldum"
- [ ] 25 Kredi Hediye bir kez
- [ ] Ayarlar → Giriş yöntemleri: Apple'ı bağla, sonra kaldır; son yöntem kaldırılamaz
- [ ] Hesabı sil → iPhone Ayarlar → Apple Kimliği → "Apple ile giriş" listesinden Cortex Plus düştü mü
- [ ] iPhone Ayarlar'dan Cortex Plus'ın Apple erişimini kaldır → uygulamada oturum kapanır; Yönetim Paneli'nde denetim kaydı
