# Yüklenen dosyaların kurtarma planı

**Durum (17 Aralık 2026):** betik yazıldı ve sahte bir depo sunucusuyla sınandı. Gerçek dosyalarla **henüz
çalıştırılmadı**; ilk çalıştırma ürün sahibinin kararı.

## Bugün ne korunuyor, ne korunmuyor

Sayılar 17 Aralık 2026'da canlıdan salt okunur sayımla alındı.

| Yer | İçerik | Boyut | Veritabanı yedeğinde | Kaybolursa |
|---|---|---|---|---|
| `documents` kovası | Öğrencinin yüklediği belge asılları (PDF, fotoğraf seti, Word, sunu) | 73 dosya, 42 MB | **Yok** | Geri getirilemez. Öğrenci yeniden yüklemek zorunda kalır |
| `lesson-audio` kovası | Ses önbelleği (podcast, sesli okuma) ve video sahneleri | 2.772 dosya, 348 MB | **Yok** | Yeniden üretilir; model gideri bize. Ücreti ödenmiş sesin yeniden ücretlenip ücretlenmeyeceği **doğrulanmadı** |
| Veritabanı | Belgenin okunmuş metni, sayfaları, parçaları, vektörleri; dersler, testler, ilerleme | 116 MB | Var (gece yedeği) | Yedekten döner |

Supabase ücretsiz planda Storage için sağlayıcı yedeği yok. Dosyalar bugün **tek kopya**.

## Belge asılları kaybolursa ürün ne yapar

Çalışmaya devam edenler (okunmuş metinden beslenir): dersler, testler, kartlar, podcast, belgeyle sohbet, konu haritası.

Bozulanlar (dosyanın kendisini ister):

- "Kaynak notu gör" ve "Belgedeki Şema" önizlemesi.
- Okuması bitmemiş büyük belgenin kalan pencereleri ve sununun arkada okunan resimleri.
- Belgenin yeniden işlenmesi.

Veritabanı satırı dosyayı göstermeye devam eder; öğrenci önizlemede hata görür. Bu durum için ekranda özel bir ileti
yok (ayrı iş).

## Yedekleme: yalnız ürün sahibinin bilgisayarında

`cortex-plus/scripts/dosya-yedegi.mjs` dosyaları Supabase'den doğrudan bu bilgisayara indirir. Araya GitHub ya da başka
bir hizmet girmez.

```powershell
node scripts/dosya-yedegi.mjs yedekle --hedef D:\cortex-dosya-yedegi
```

- Anahtar: Supabase → Project Settings → API Keys → secret key. Betik sorar, ekrana yazmaz; dosyaya ve günlüğe yazmaz.
- İlk çalıştırma hepsini indirir; sonrakiler yalnız yeni ve değişen dosyayı.
- Her dosyanın boyutu ve SHA-256 özeti `documents.manifest.json` dosyasına yazılır; iş bitince yerel kopya özetle
  doğrulanır. Son satır `YEDEK TAMAM` olmalı.
- **Hedef klasör bulutla eşitlenmemeli.** Betik OneDrive, Dropbox, Google Drive ve iCloud yolunu reddeder (bu
  bilgisayarda Masaüstü OneDrive'da).
- Ses önbelleği istenirse: `--kova lesson-audio` (348 MB; yeniden üretilebildiği için zorunlu değil).

Doğrulama (yerel kopya sağlam mı, canlıdaki her dosya yedekte mi):

```powershell
node scripts/dosya-yedegi.mjs dogrula --hedef D:\cortex-dosya-yedegi --canli
```

## Geri yükleme

- **Deneme:** `geri-yukle` kipi yalnız yerel adrese (`127.0.0.1`) yükler; canlıya yazmayı reddeder. Yerel bir Supabase
  ile deneme ayrı iş: tam yerel kurulum gerekir, bu PR'da yapılmadı. Sahte sunucuyla sınandı: dosyalar birebir geri
  geliyor, var olanın üstüne yazılmıyor.
- **Gerçek kurtarma:** canlıya geri yükleme bilerek betikte yok. Gerekirse ürün sahibinin onayıyla, dosyalar aynı yollara
  yüklenir (veritabanı satırları yolu `storage_path` sütununda tutar; yol değişmezse başka düzeltme gerekmez).

## Kişisel veri

Yerel yedek öğrencilerin belgelerini **şifresiz** tutar. Bu yüzden:

- Hedef disk şifreli olmalı (BitLocker) ve bilgisayar başkasıyla paylaşılmamalı.
- Öğrencinin sildiği belge yedekte sonsuza kadar kalmaz: betik canlıda silinmiş dosyanın yerel kopyasını **30 gün**
  sonra kalıcı siler (bir sonraki `yedekle` çalıştırmasında).
- **Hukukçuya sorulacak:** 30 gün uygun mu; aydınlatma metni yerel yedeği ve saklama süresini anmalı mı. Metin bu PR'da
  değişmedi.

## Önerilen düzen

Haftada bir `yedekle`, ayda bir `dogrula --canli`. Otomatik zamanlama yok (anahtar bu bilgisayarda saklanmasın diye);
istenirse ayrı karar.

## Açık kalanlar

| Konu | Durum |
|---|---|
| Gerçek dosyalarla ilk yedek | Ürün sahibinin çalıştırmasını bekliyor |
| Yerel Supabase ile uçtan uca geri yükleme denemesi | Yapılmadı |
| Dosyası kayıp belge için ekran iletisi | Yok |
| Yedeğin şifreli saklanması (betik içinde) | Yok; disk şifrelemesine bırakıldı |
| Supabase Pro'da sağlayıcı yedeği | Storage dosyalarını kapsamaz; bu plan Pro'da da gerekir |
