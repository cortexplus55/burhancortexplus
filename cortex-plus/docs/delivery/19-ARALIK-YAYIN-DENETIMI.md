# 19 Aralık 2026 · Tek ders ve yayın denetimi

**İnceleme aşamasında. Yayın kararı yok.** #892, #893 ve #894 birbirine bağlı. Bu farkın tabanı #894. Tarihli sınavla genel öğrenme ayrı. Uygulama değişiklikleri mevcut yerel pilotun kapısı içinde. Harici hesap, hizmet anahtarı veya gerçek öğrenci dosyası gerekmez.

## Sıralı kabul listesi

| Sıra | Durum ve gözlem | Eksik kabul veya sonraki adım |
|---|---|---|
| 1 | **Kısmi.** Gerçek PDF baytları, gerçek sayfa çıkarıcı ve öğrenci ekranı. Oran, ışığın görevi ve tarihî kaynaklar. Depodaki AYT notunun 65 sayfası okunuyor. 2, 21, 36, 42 ve 65. sayfalarda ayrı içerik kontrolü var. Genel pilot AYT'nin ilk ve son sayfasında ders uydurmuyor. | AYT'nin tam tarihli üretimini, özet süresini ve doğruluğunu ücretsiz, yetkili, yalıtılmış sağlayıcıyla ölç. |
| 2 | **Yerel kabul tamam.** Tarihsiz ve puansız yol, örneğe kadar sorusuz anlatım, isteğe bağlı tek kontrol, farklı yolla destek, yeni uygulama, atlamada ölçülmedi. #893'te yayımlanmış örnek bekleyen sorudan önce erişilebilir. Hızlı Enter, dinleme ve devam regresyonları ayrı. | Gerçek üretim kuyruğunda henüz üretilmemiş örneğin gecikmesini izle. Eski türü belirsiz hazırlıkların tarih doldurma riskini ayrıca ele al. |
| 3 | **Yerel kabul tamam.** Açık ders seçimi, kayda alınmış ayar ve sonra içerik ile ihtiyaca göre öneri. Aynı biyoloji sayfasında konuya yeni başlayana Bilge, biraz bilip uygulama isteyene kısa anlatan Aras. Oran işleminde Aras, tarihî kaynak anlatısında Duru. | Eşleştirmeler birer öneri. Farklı konular ve anlatım tercihleriyle eğitmen değerlendirmesi al. |
| 4 | **Kısmi.** Aynı ders ve deneme kimlikleri, yerel tahta, altyazı, ara verme ve yerel ses taklidi. Yardım istemek yazılı ve sesli bağlamda yanlış yanıt doğurmuyor. | İlk cümle seviyesi, ses kimliği, kesinti ve gerçek mikrofonu yetkili sağlayıcı ve cihazla ayrı doğrula. |
| 5 | **Kısmi.** İkinci biyoloji notundaki tanım ve dengeli denklem aynı sayfadan doğrulanır. Ters yön, katsayı uyuşmazlığı, birden fazla ok, çelişki, eksik sayfa ve tarama için dar kontrol. Görselden nedensellik çıkarılmaz. | Farklı dersler, seviyeler ve görsel ağırlıklı notlar için bağımsız cevap anahtarıyla ölç. OCR ve serbest PDF genellemesi açık. |
| 6 | **Kısmi.** Yerel yeniden açma, iki sekme, sahiplik, işlem kimliği, kesinti sonrası tekrar ve 24 saat sınırı. Çalışılmış soruya sonradan dönmek yeni bağımsız kanıt sayılmaz. | Ayrı Auth oturumunda çıkış, yeniden giriş, hesap silme ve kalıcı depoyla iki cihaz denemesi yap. |
| 7 | **Kısmi.** Stüdyo aynı yetkili denemenin kanıtını ve sadece önceden görülmüş örneği gösterir. Okumak sonuç yazmaz. Yeni bağımsız cevap beklenirken sunucu kart vermez. Mevcut karar motorunun gerekçesi kullanılır. | Kalıcı deste ve podcast bağlantısı, çok konulu geçmiş ve gölge kararların ölçümü bekliyor. Zorunlu araç yok. |
| 8 | **Kısmi.** Chromium, 360 ve 390 CSS piksel, dokunma ve uygulama kullanıcı aracısı. Dört kat CPU yavaşlatma, ilk açılış, onaysız kayıt engeli, ders, geri dönüş, kredi ve kapalı mağaza ekranları. | Fiziksel Android, iPhone, işletim sistemi klavyesi, paylaşım, güvenli alan ve düşük bellek kabulü bekliyor. |
| 9 | **Bloke.** Yerel mağaza ayarı kapalı. Geri yükle yalnız sahte hesap durumunu okur. Mağaza olayları, iade, iptal ve yineleme birim testleridir. | Önce aşağıdaki Go çelişkisini çöz. Sonra yetkili iki mağaza sandbox'ında ürün türü, hak, geri yükleme ve iptal kanıtı al. |
| 10 | **Bloke.** Ücretli çağrı yapılmadı. Sentetik hesapta gerçek tahsilat veya gerçek birim fiyat ölçülmedi. | Fatura, ağır kullanım ve net tahsilat verilerini aynı dönem ve para biriminde eşleştir. |
| 11 | **Kısmi.** Yerel PostgreSQL veri dizini ve sahte Storage ile bozuk kopya, roller, silme, belge bütünlüğü ve üzerine yazmama provası. | Plan, bağımsız şifreli hedef, anahtar kurtarma ve tam sunucu geri yüklemesi için aşağıdaki prova gerekiyor. |
| 12 | **Envanter tamam, karar bekliyor.** Kod ve sürümlü metinler karşılaştırıldı. Canlı ayarlar okunmadı. | Danışman ve ürün sahibi metin, alıcı, yaş ve mağaza uyuşmazlıklarını karara bağlasın. |

## Yeniden çalıştırma

`SINAVSIZ-DERS-19-ARALIK.md` ve `DERS-KANITI-YEREL-PROVA.md` içindeki yalıtılmış Next derlemesini, yerel test anahtarlarını ve Chromium düzenini kullanın. Gerçek ortam dosyası kullanmayın. Aşağıdakileri `cortex-plus` içinde sırayla çalıştırın.

```bash
node_modules/.bin/vitest run --maxWorkers=1 pdf-release-evidence general-upload practice-server devir-belgesi
node --conditions=react-server tests/local/student-route.mjs --upload --release-check
node tests/local/recovery-check.mjs
```

`--release-check` için ek PDF gerekmez. Test AYT ve biyoloji notlarını aynı dosya adıyla seçer. Üç sayfalık biyoloji notunun ikinci ve üçüncü sayfaları ayrı konulardır. Birinci sayfada enerji açıklamasını ve denklem örneğini, kaynak dosyasını, elle açılan tahtayı, yeniden girişi, yanlış yanıtı, destek sonrası soruyu, puansız kartı ve 24 saat sonraki su bitkisi örneğini kontrol eder. Süreler makinenin yerel saatindendir. Eğitim içeriğini model üretmiyor. Örnekler sözleşmeyle sınırlı. Doğru ya da yanlış girilmiş test yanıtlarının sayısından öğrenme oranı çıkarılmaz.

Özel denetim kümesindeki diğer PDF'ler için önceki belgedeki `--flow` ve `--upload` komutlarını kullanın. `--dated-stream` gecikmiş tarihli soruyu, `--closed` pilot kapalıyken varsayılanları, `--voice` taklit ses uçlarını kontrol eder. Yerel tarayıcı kabulü ile GitHub CI ayrı kanıtlardır.

## Mağaza ve maliyet sınırları

**Mağaza açılışını durduran bulgu.** `src/lib/legal/terms-text.ts` Go'yu eski Sınav Haftası adıyla eşliyor ve mağazada da yenilenmeyen yedi günlük alım diyor. `src/lib/billing/store-products.ts` haftalık ürünü abonelik olarak listeliyor. `native-subscription-screen.tsx` haftalık otomatik yenileme yazıyor ve abonelik türünü seçiyor. `magaza-uyumluluk-ekran.test.tsx` bu yenileme yazısını bekliyor. Gerçek SKU türü ve panel konfigürasyonu bilinmiyor. Yalnız etiketi değiştirmek sorunu çözmez. Web, Android ve iOS ayrı değerlendirilmeli. Fiyat, ürün kimliği, ad, deneme, kredi ve ayar değiştirilmedi.

Net tahsilat N, aynı dönem brüt bedelinden vergi, mağaza veya ödeme kesintileri, iade ve indirimler bir kez düşülerek bulunmalı. Maliyet C, model giriş ve çıkışı, tekrar ve kesintiler, OCR, STT, TTS, arama, arka plan işleri, depolama, çıkış trafiği, hosting, yedek, ücretsiz kullanıcı payı ve tahsis edilen diğer giderleri içermeli. N pozitif ve C en çok 0,75 × N olmalı. Ortalama yanında ağır kullanıcı P95 ve stres varsayımı ayrı gösterilmeli. `scripts/review/voice-meter.ts` ve `voice-meter.test.ts` örnek hesap yapar. Gerçek marj kanıtı yok. Maliyet gözlemine ses, döküm, e-posta veya belge içeriği eklenmez.

## Kurtarma planı

- Depo en son ücretsiz plan kaydetmiş. Güncel plan yönetim ekranından yetkili teyit gerektirir. [Supabase belgesi](https://supabase.com/docs/guides/platform/backups) Pro planında son yedi günün günlük veritabanı yedeklerine erişimi açıklar. Storage nesnelerinin asılları ayrıca korunmalı. Plan yükseltimi veya noktasal geri dönüş varsayılmadı.
- `veritabani-yedek.yml` tanımında gece dökümü şifrelenmeden önce koşucuda oluşuyor. Şifreli çıktı 14 gün saklanıyor. Bu çalışma o işi tetiklemedi. Dökümde belge asılları yok. `scripts/geri-yukleme-provasi.sh` yetkileri yaklaşık kuruyor. Mevcut düzenin başarısı sahip ve izinlerin birebir döneceğini kanıtlamaz.
- Hedef önerisi RPO en fazla 24 saat, RTO en fazla 4 saat. Bunlar ölçülmüş taahhütler değil. Ayrı ve kısıtlı yürütücüde aynı kesim zamanına ait veritabanı, şema sürümü, roller, üyelikler, sahiplik, GRANT/REVOKE, RLS, fonksiyon, eklentiler, kova ilkeleri ve nesne özetleri birlikte envanterlenmeli. Açık CI yalnız yapay veri kullanmalı. En az 12 saatte bir yedek, son sağlam kopyanın yaşı 12 saati geçtiğinde uyarı ve 24 saatte kesinti kaydı önerilir. Kritik değişiklik öncesi ayrıca taze kopya doğrulanmalı.
- Aktarım öncesinde doğrulamalı şifreleme, Supabase ve GitHub dışında özel, sürümlü ve silmeye karşı korumalı ikinci hedef, ayrı yetkiler ve iki sorumlu ile anahtar kurtarma provası önerilir. Silme istekleri eski kopyadan dönüşte yeniden uygulanmalı. Saklama ve imha takvimi, bölge ve alıcı onayı gerekli. Bu depolar kurulmadı.
- Önce boş ve ağdan yalıtılmış hedefte sürümleri ve izinleri eşleştirin. Hash ve açma kontrolünden sonra veritabanı ile dosyaları geri alın. Kayıt, sayfa, nesne ve politika sayımları, ikinci kullanıcı ve anonim erişim reddi, silinmiş kayıtlar, ders kanıtı, ödeme tekrarları ve örnek dosya okumasını karşılaştırın. Sapmada geçişi durdurun, eski hedefi koruyun, son sağlam kopyaya dönün. Üretime geçiş ayrı onay ister.
- Yerel test iki gerçek tablo tanımını ve ilgili dört politikayı kullanır. PGlite veri dizini, sahte kimlik ve Storage, geçici AES-GCM anahtarı, iki geçici dizin. Bozuk kopya, silinmiş kayıt, diğer öğrenci, belge aslı ve üzerine yazma reddi kontrol edilir. Anahtar ve dosyalar koşu bitiminde bırakılmaz. Bu prova tam pg_dump, uzak ikinci kopya veya gerçek Auth kabulünü karşılamaz.

## Metin ve uygulama farkları

| Başlık | Sürüm ve kod bulgusu | Açık karar |
|---|---|---|
| Yaş ve onay | 17 Aralık metni 13 yaş altı kendi hesap açamaz diyor. `consent-age.ts` bilinen 13 altını reddediyor. Seçeneğin görünmesi kapıya bağlı. Yerel akışta 18 eşiği ve iki okuma var. | Veli, alt yaş ve rızanın yeterliliği danışmana. Sürüm ve onay delilini her giriş yolunda doğrula. |
| İndirme, silme ve saklama | `api/privacy/export`, `telif-bildirimi` ve `privacy/retention.ts` için `privacy_v2` gerekiyor. Güvenlik ve üretim hatası kayıtlarında 180 gün bu koşula bağlı. `privacy/account-deletion.ts` içerik silme ile ödeme izi bulunan hesabın anonimleştirilmesini ayırıyor. | Metindeki erişim ve süre vaatlerini açılacak yapılandırmada, başarısız silme ve yedekten dönüş dahil doğrula. |
| Ses ve denetim | Metin ham ses saklanmadığını, yazılı dökümün sohbette kaldığını söylüyor. `tutor/realtime/persist.ts` metni işler. `student-input-guard.ts` ve ses girişinde geniş denetim `moderation_v2` koşuluna bağlı. | Gerçek uç, sağlayıcı kayıt süreleri, kriz yolları ve reşit olmayanların onayı ayrıca incelensin. |
| Telif, alıcı ve aktarım | Telif başvurusu sayfası kapıya bağlı. Gece yedeği düzenindeki koşucu ve GitHub saklaması için alıcı açıklaması açık değil. Bağımsız yedek hedefi de yeni alıcı olabilir. | Başvuru kanalı, alt işleyen, ülke, aktarım dayanağı, saklama ve yeniden onayı danışman değerlendirsin. |

## Beş dakikalık cihaz kabulü

Önce üretime çıkışı engellenmiş, ayrı uygulama kimlikli paket, sentetik hesap ve izinli test ses uçları gerekir. Mevcut Capacitor paketi canlı adrese bağlı. Aşağıdaki akışı önce Android, sonra iPhone üzerinde ayrı ayrı yapın.

1. İlk dakika. Yaş ve onay adımlarını, işletim sistemi paylaşımından PDF seçimini, tarih istemeyen girişi ve kaynak sayfasını kontrol edin.
2. İkinci dakika. Öğretmen seçin. Ücret ve mikrofon izninden önce ses başlamamalı. İzni reddedin, yazıyla devam edin.
3. Üçüncü dakika. Yalnız onaylı yalıtılmış ses düzeneğinde üç öğretmeni sırayla seçin. İlk iki cümleyi, ses kimliğini, araya girmeyi ve tahtaya dönüşü dinleyin.
4. Dördüncü dakika. Klavyeyi açın, yanıtı yazın, ağı kesip geri getirin. Taslak ve tek kayıt korunmalı. Uygulamayı kapatıp açın.
5. Beşinci dakika. Kartın çözümünü ve alt çubukları kontrol edin. Sonuç değişmemeli. Kredi, mağaza ve geri yükleme durumuna bakın. Satın alma yapmayın. Ertesi gün yeni örnek ve mağaza doğrulaması ayrı kabuldür.

Hukuki görüş verilmedi. Canlı metin veya bayrak değişmedi. Geri almak için inceleme dallarını birleştirmeyin. Paylaşılan inceleme geçmişinde düzeltme gerekirse en üst değişiklikten geriye doğru ayrı geri alma commit'leri kullanın. Veritabanında işlem yok.
