# Lansman günü (L-8, 11 Aralık 2026)

Lansmanın sırası, her adımın kimin elinde olduğu ve geri dönüş yolu. Panel ayarları, planlar, sırlar ve canlı SQL
**ürün sahibinde**; kod tarafı yalnız ölçer ve hazırlar. Satır işaretlenmeden bir sonrakine geçilmez.

İlgili belgeler: kapalı test `cortex-plus/docs/delivery/KAPALI-TEST-12-KISI.md`, satın alma
`cortex-plus/docs/delivery/MOBIL-MAGAZA-TESLIMAT.md`, cihaz listesi `cortex-plus/docs/delivery/CIHAZ-KONTROL-LISTESI.md`,
açılış kapısı `docs/delivery/ACILIS-KAPISI.md`, geri alma `docs/ops/yayin-geri-alma.md`, yedek
`docs/ops/veritabani-yedek.md`.

## T-14: kapalı test başlar
- [ ] Play kapalı testi açık, en az 15 kişi davetli (`KAPALI-TEST-12-KISI.md`). iPhone için TestFlight dış test
      aynı görev listesiyle (isteğe bağlı; Apple'da 12 kişi şartı yok).

## T-3: altyapı ve yük provası

### 1. Supabase Pro ve hesaplama gücü (ürün sahibi)
- [ ] Supabase → proje `dgjfyewgrukglsehyntc` → Billing: **Pro**. Pro'da günlük yedek (7 gün) açılır.
- [ ] Compute add-on: ücretsiz planın küçük makinesi 4 Aralık yük testinde 50 öğrencide düştü (bağlantı havuzu,
      sorgu zaman aşımı). Bir üst boy seçilir; boy yük provasının sonucuna göre bir kez daha yükseltilebilir.
- [ ] Auth → **Leaked password protection** (sızdırılmış şifre koruması) açık. Pro özelliği; güvenlik ayarı olduğu
      için kod dokunmaz.
- [ ] Database → Backups: ilk günlük yedek göründü.
- [ ] GitHub gece yedeği (ikinci kopya): `SUPABASE_DB_URL` ve `BACKUP_PASSPHRASE` sırları ekli, "Veritabanı yedeği" işi
      bir kez elle çalıştı ve sayfanın altında yedek dosyası var (`docs/ops/veritabani-yedek.md`). **11 Aralık 2026'da bu
      iş hiç çalışmamıştı**; açılış kapısı bu satırda kırmızıdır.
- [ ] Açılış kapısı yedeği iki kaynaktan da okuyabilsin: kendi bilgisayarında `gh auth login` (GitHub) ve isteğe bağlı
      `SUPABASE_ACCESS_TOKEN` (Supabase → Account → Access Tokens; betik yalnız yedek listesini okur, dosyaya yazılmaz).

### 2. Yük provası: önce 50, sonra 100 öğrenci
Canlı siteye, gerçek model çağrısıyla. Bütçe tavanı betikte; hesaplar `.test` adresli ve koşu sonunda silinir.

```
cd cortex-plus
YUK_TESTI_ONAY=evet node scripts/yuk-testi.mjs --users=2                       # ön deneme
YUK_TESTI_ONAY=evet node scripts/yuk-testi.mjs --users=50 --ramp=30 --budget=4
node scripts/yuk-testi.mjs --remove=<koşu>
YUK_TESTI_ONAY=evet node scripts/yuk-testi.mjs --users=100 --ramp=60 --budget=8
node scripts/yuk-testi.mjs --remove=<koşu>
```

Geçme ölçütü (her iki koşuda; tablo betiğin çıktısından okunur, öneri eşikleridir, ürün sahibi değiştirebilir):

| Ölçü | Eşik |
|---|---|
| Sayfa açılışları (`/ogretmen`, hazırlık sayfası) | Başarısız 0; durum kodlarında 504 ve 5xx yok |
| Hazırlık kurma | Başarısız oranı %2'nin altında |
| Ders ilk ekran | p50 20 sn'nin altında |
| Konu testi, kartlar, sohbet | Başarısız oranı %5'in altında; `generation_busy` (503) dışında hata kodu yok |
| Vercel çalışma zamanı günlüğü | Koşu saatinde `MIDDLEWARE_INVOCATION_TIMEOUT`, `statement timeout`, `Timed out acquiring connection` yok |
| Maliyet | Bütçe tavanında durmadı |

- [ ] 50 öğrenci geçti.  - [ ] 100 öğrenci geçti.
- **Biri geçmezse lansman ertelenir.** Kök neden (veritabanı mı, işlev süresi mi, model mi) Vercel günlüğünden ve
  Supabase → Reports'tan (CPU, bağlantı sayısı) koşu saatine bakılarak bulunur, düzeltilir, prova tekrarlanır.

### 3. E-posta (ürün sahibi)
- [ ] Resend ücretli plan (ücretsiz planda günde 100, ayda 3.000 e-posta; kayıt doğrulaması, şifre sıfırlama ve
      ödeme e-postaları bu sınırı ilk gün aşabilir).
- [ ] `/admin/eposta` → Gönderim yolu kartı: alan adı "hazır"; "Resend ile kendime deneme gönder" ve "Yedek SMTP
      ile kendime deneme gönder" ikisi de geldi.

### 4. Model sağlayıcısı (ürün sahibi)
- [ ] OpenAI → Billing: **otomatik yükleme** açık, aylık bütçe tanımlı; kullanım katmanı (usage tier) 100 öğrenci
      eşzamanlılığını taşıyor (hız sınırı sayfasından).
- [ ] `/admin/sistem` → **Ses modeli** satırı yeşil (ortamda emekli model ayarı yok; son başarılı seslendirme yakın).
- [ ] Kurucu Kokpiti → günlük OpenAI bütçesi ve koruma modu kararı (bugün kapalı; açılırsa bütçe aşılınca canlı ses
      ve video durur).
- [ ] Ücretsiz hesapların günlük harcama tavanı (`/admin` → Birim ekonomisi, varsayılan 25 $) lansman trafiğine göre.

### 5. Test hesaplarının temizliği (ürün sahibi, SQL ekranında)
- [ ] Yük testi hesapları: `--remove` her koşudan sonra çalıştı; `@yuktesti.cortexplus.test` adresli hesap kalmadı.
- [ ] E2E ve sonda hesapları, kurucu test hesabının deneme hazırlıkları: liste ve SQL ürün sahibine ayrı dosyayla
      verilir (e-posta adresi taşıdığı için depoya girmez). Mağaza inceleme hesabı (`app_metadata.review`)
      **silinmez**.

## T-1: kapı
- [ ] `node cortex-plus/scripts/acilis-kapisi.mjs --db` yeşil (yedek son 24 saatte, mobil ayar tutarlı, hukuki
      sürümler, ses modeli, sistem satırları).
- [ ] Bekleyen göç dosyalarının hepsi canlıda ve `schema_migrations` satırlarıyla
      (`cortex-plus/docs/operasyon/goc-kayitlari.md`). **11 Aralık 2026'da canlıda uygulanmamış olanlar** (salt okuma
      sorgusuyla bakıldı): `20261210130000_guvenlik_search_path`, `20261210140000_first_run_metric`,
      `20261211130000_voice_gift`, `20261211140000_store_trial`, `20261211150000_ogrenci_yorumlari`,
      `20261211160000_ders_programi_kredi`. Nesneleri canlıda olup kayıt satırı eksik olanlar:
      `20261203120000`, `20261203121000`, `20261203130000`, `20261210125000` (kayıt satırı `on conflict do nothing` ile
      yazılır). Açılış kapısı `--db` dördünün tablosunu ve ders programı kuralını sorar.
- [ ] Cihaz kontrol listesi iki sütunda işaretli; açık satır yok ya da ertelenmesi yazılı.
- [ ] Geri alma provası: Vercel'de bir önceki "Ready" sürüm belli (Instant Rollback hedefi).

## Satın almayı açma sırası (mağaza)
Bu sıra bozulursa öğrenci ücret öder ama planı açılmaz.
1. [ ] App Store Connect ve Play Console'da ürünler (`sinav_haftasi`, `plus_monthly` 3 günlük denemeli,
       `sigma_monthly`, Ek Kredi) onaylı.
2. [ ] RevenueCat projesi, iki uygulama, ürünler, webhook adresi ve `REVENUECAT_WEBHOOK_SECRET` (Vercel ile birebir).
3. [ ] Vercel: `REVENUECAT_IOS_API_KEY`, `REVENUECAT_ANDROID_API_KEY`.
4. [ ] Sandbox satırları cihazda yeşil (`MOBIL-MAGAZA-TESLIMAT.md`; satın alma, iade, yenilemeyi kapatma, geri yükleme).
5. [ ] **En son** Vercel: `MOBILE_STORE_BILLING=on` → yeniden yayın → `acilis-kapisi.mjs` "mağaza satın alması
       açık ve anahtarlar tutarlı" der.

## Lansman günü
1. Play üretim sürümü kademeli (ilk gün %20, sorun yoksa ertesi gün %100); App Store "Manually release".
2. İzlenen dört ekran (lansman günü saatte bir, ilk hafta günde iki kez):

| Ekran | Ne aranır |
|---|---|
| Kurucu Kokpiti (`/admin/kokpit`) | Sağlık kartları yeşil; OpenAI bütçesi %80'in altında; ödeme ve e-posta uyarısı yok |
| `/admin/sistem` | Kritik satır yok (kredi kuralları, göçler, ses modeli, Apple ile giriş) |
| Sentry (ya da Vercel → Runtime errors) | Yeni hata dalgası, aynı hatanın saatte 50'den fazla tekrarı |
| Play Console → Android vitals ve App Store Connect → çökme raporları; `/admin/destek` | Çökme, ANR; öğrencinin yazdığı sorun |

## Geri dönüş
| Durum | Yapılacak |
|---|---|
| Web'de yeni sürüm bozuk | Vercel → Instant Rollback (`docs/ops/yayin-geri-alma.md` A). Göçler geri alınmaz |
| Mağaza satın alması hatalı (ücret alındı, plan açılmadı) | Vercel'de `MOBILE_STORE_BILLING` kaldırılır (düğmeler kapanır), ödenenler RevenueCat olayından elle tamamlanır |
| Uygulama genelinde ciddi sorun | `MOBILE_MAINTENANCE_MODE=on` (uygulamada kapatılamayan "kısa bir bakım" ekranı), Vercel yeniden yayın |
| Model gideri kontrolden çıktı | Kokpitte koruma modu (canlı ses ve video durur), ücretsiz hesap tavanı düşürülür |
| Mobil sürüm bozuk | Play'de kademeli yayın durdurulur; App Store'da önceki sürüm kalır; gerekirse `MOBILE_MIN_VERSION_*` ile zorunlu güncelleme |
