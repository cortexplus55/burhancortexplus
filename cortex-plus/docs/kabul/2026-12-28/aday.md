# Taslak #942 için yalıtılmış öğrenci denemesi

Bu deneme yalnız yerel makinede çalışır. Dışarıya açılan bir öğrenci adresi yoktur. Kişisel belge, canlı hesap, bulut projesi, hizmet anahtarı veya satın alma gerekmez. Ayrı bir dizinde, sır içermeyen kullanıcıyla çalıştırın. Test uygulamasının adresini paylaşmayın.

## Temiz çalıştırma

Linux üzerinde Git, tar, Node 22 veya üstü, npm ve PostgreSQL 17 araçları (`initdb`, `pg_ctl`, `psql`) gerekir. PostgreSQL yönetici hesabıyla başlatılamaz. Yerel 3177 ve 3178 portları boş olmalıdır. Aynı anda yalnız bir deneme çalıştırın. Örnek çalıştırmada Node 24 ve Chromium kullanıldı.

```sh
cd cortex-plus
npm ci
npm ci --prefix tests/local/qa-fonts --ignore-scripts
npx playwright install chromium
git rev-parse HEAD
node tests/local/candidate.mjs
```

Chromium kuruluysa indirme adımı atlanabilir. Bu durumda `CHROMIUM_PATH` tam yürütülebilir dosya yolu olmalıdır. Paket ve tarayıcı kurulumu ağ gerektirebilir. Deneme bu kurulumları kendisi yapmaz.

[Başlatıcı](../../../tests/local/candidate.mjs) HEAD arşivini özel bir geçici dizine çıkarır. Kaydedilmemiş değişiklikler denemeye giremez. Ortam dosyalarını ve URL parametrelerini kabul etmez. Yerel yazı tipi dosyalarını kullanır. Next işlemi için [TCP bağlantı sınırı](../../../tests/local/loopback-only.mjs) uygulanır. Bu uygulama düzeyindeki kısıt bir işletim sistemi güvenlik duvarı sağlamaz. Sunucu ve yerel HTTP taklidi yalnız 127.0.0.1 üzerinde dinler. PostgreSQL geçici parola ve ayrı port kullanır. Her çalıştırma bitince sunucular kapanır. Geçici dizindeki `results.json` tam sürümü, her adımın durumunu ve süresini tutar. `captures` altındaki özgün görüntüler yalnız o koşuya aittir. Başlamayan, kesilen ya da başarısız adım geçmez.

| Adım | Ölçülen davranış | Sınır |
| --- | --- | --- |
| worker, build | PDF işçisi ve Next üretim derlemesi | Yerel fontlar ve boş HTTP yanıtları |
| quiz | Altı sayfalık anonim fizik PDF’si, adet, iki doğru, yanlış anahtar, yeniden açma, itiraz, iki oturum, eski puan ve bir kez ödül | Soru üreticisi, denetçi ve oturumlar taklit. PDF okuma ve puanlama gerçek, ödül PGlite üzerinde |
| learning | Kart, podcast, öğretmen, kaynak uyuşmazlığı, PDF sürümü, planın güncellenmesi, ses ve tahta kesintisi, belge silme | Gerçek uygulama işlevleri, sentetik kayıtlar. Cihaz, model, ağ ve dosya deposu taklit |
| postgres | İki sahip, erişim, eşzamanlı yanıt, yeniden başlatma, 24 saat eşiği, silme ve geri alma | Geçici PostgreSQL içinde ders tabloları ve gerekli üst tablolar. Supabase hizmeti kapsam dışı |
| wallet | [Ses](../../../tests/local/voice-wallet-db.mjs) için ayrı Node sürecinde kesinti, teslim izni, kayıt hatası, iade ve tekrar. [Tahtada](../../../tests/local/board-wallet-db.mjs) ayırma, iade, içerik kaydı ve kesinleşme sonrası veritabanını yeniden başlatma | Her olayda ayrı geçici PostgreSQL. Cüzdan SQL’i ve uygulama işlevleri gerçek. Redis yerine süreçler arası kayıt, kimlik ve HTTP yerine yerel bağlayıcılar. Ödeme veya ses sağlayıcısı yok |
| photo | Galeriden PNG, sayım ve çözümde birebir dosya, iki ayrı tutar, iptal, onay, tek tahta isteği, yeniden açma, yeniden çekim uyarısı | Kamera, okunabilirlik kararı, çözüm, cüzdan ve tahta senaryosu taklit |
| pdf | Dosya seçici, PDF içeriği, yanlış dosya, tarama, kaynak, sayfa, öğretmen, yazım, isteğe bağlı kavrama ve dönüş | Kişisel verisiz belgeler. Yerel öğretim örnekleri. Kimlik ve dosya deposu taklit |
| resume | 65 sayfalık PDF, aradan sonra aynı örneği getir, açık istekle 11–15 aralığındaki beş başlığı doğrula, yeniden aç ve 11. sayfayı geri getir | Önceki konuşmalar hazırlanmış. Next süreci ve tarayıcı oturumu kapatılıyor. Model, içerik doğrulayıcısı ve kredi işlemi taklit. Gerçek sağlayıcı, moderasyon ve fiziksel telefon açık |
| devices | Aynı hesaba ait iki tarayıcı, çakışan seçim ve ertelenen çalışma | İki fiziksel cihaz doğrulanmıyor |
| cards | Vadesi gelen kartı çevirme, yanıta göre erteleme ve yeniden açma | Kart verisi ve ses taklit |
| dated | Tarihli LessonV3 anlatım, örnek, uygulama ve sonuç | [Görsel karşılaştırma](defter/README.md) ayrı çalışır |
| practice-db | Ders düğümünden uygulama, yanıtın kalıcı yazılması, geri dönüş ve ertesi gün yeni soru | Ders kaydı gerçek yerel PostgreSQL. Saat ilerlemesi ve kimlik yerel |

## Yayımdan önce bağımsız kanıt

- Aynı SHA için [#942](https://github.com/cortexplus55/burhancortexplus/pull/942) kontrolleri ve Burhan’ın görsel kabulü ayrı izlenir. Bu denemede görsel referans güncellenmez.
- Gerçek ses için yalnız yalıtılmış hesapta Türkçe konuşma, ilk cümle, kimlik, araya girme, arka plan, kesinti ve tekrar ölçülür. Gerçek model için üretilen soruların sayısı, kaynak paragrafı, zorluk, her şıkkın gerekçesi, tek doğru ve yanlış cevaba ikinci anlatım ayrıca incelenir. Sağlayıcı izni ve harcama sınırı olmadan bu adımlar çalıştırılmaz.
- Gerçek Android ve iPhone üzerindeki kapatıp açma, iki cihaz, özel dosya deposunda geri yükleme, silinenin dönmemesi, ödeme ve iade defteri ayrı kayıt ister. Deneme bu hizmetlere bağlanmaz.
- Öğrenciye tekrarlı mikrofon denemesi yaptırılmaz. Bildirim, satın alma, canlı ayar, veri taşıma ve yayın bu komuta bağlı değildir.

### Dış kabul için gerekenler

Bu liste bir çalışma izni vermez. Her kayıt sınanan tam commit kimliğini, hesapların sentetik olduğunu ve ölçüm saatini içermeli.

| Deneme | Ön koşul ve üst sınır | Geçme ölçütü |
| --- | --- | --- |
| Bilge’nin gerçek sesi ve öğretimi | Burhan ayrıca izin verirse sadece izole anahtarla, harcamayı gerçekten durduran toplam **1 ABD doları** sınırı öneriliyor. Fiyat tahmini veya onaylanmış bütçe yok. Bir temel tur ve en çok beş öğretim turu. Yeniden deneme yok. | [Ses testi](../../../tests/live/bilge.live.ts) Türkçe metin, seçilen ses, ilk ses süresi ve ilk cümle düzeyini kaydeder. [Öğretim denetimi](../../../tests/live/bilge-pedagogy.ts) hatalı 32 ve 42 cevaplarını geçirmemeli. Sınırda kesilen ya da doğrulanamayan tur açık kalır. |
| İki fiziksel telefon | Bir Android ve bir iPhone. Test ekibi aynı sentetik hesap ve ikinci bir kontrol hesabı kullanır. Burhan’dan mikrofon tekrarı istenmez. Ücretli istekler kapalı. | Başlangıçta Bas Konuş, araya girme, arka plana alma, iki dakika bekleme, bağlantı kesilmesi ve tekrar. İki cihazdan eşzamanlı dönüşte ilerleme kaybolmamalı. Öğrenci beklerken, kayıt yeniden çalarken ve iptalde ek kesinti olmamalı. |
| Özel Storage ve dönüş | Canlı projeyle hiçbir kimlik, anahtar, veri veya kova paylaşmayan iki temiz yerel ortam. Kişisel verisiz iki kullanıcı, PDF ve defter geçmişi. Ücretli ortam açılmaz. | İlk hesabın dosya özeti, eski defter sürümü ve ders konumu geri gelsin. Diğer hesaptan dosya görülemesin ve o hesabın kayıtları değişmesin. 29. günde geri dönüş çalışsın. 30. gün silindikten sonra kesinti ve yedek tekrarı belgeyi geri getirmesin. |
| Ödeme ve itiraz | Yalnız ayrıca izin verilmiş mağaza test hesabı ve yalıtılmış ödeme denemesi. Gerçek ücret üst sınırı sıfır. | Aynı satın alma bildirimi iki kez ve sıra dışı gelince tek hak yazılsın. İade hakkı geri alsın. Hatalı sorunun kanıtlı ücretini işlem kaydıyla eşleştir. Soru başına ücret belirsizse bildirim ödülünü iade olarak sayma. |
| Maliyet | Harcama yapmadan yetkili kişinin doğruladığı fatura ve tahsilat toplamları. | Gerçek net marj en az yüzde 25 olmalı. Eksik fatura, tahmini maliyet ve yuvarlama bu koşulu karşılamaz. |

Gerçek modelle PDF okuma kalitesi, fotoğraf çözümü, podcast, sınav üretimi ve kapsamlı ses kesintileri yukarıdaki altı turluk öneriye dahil değildir. Bu çalışmaların harcama izni sıfırdır. Yeni maliyetli aşama için ayrı izin ve teknik sınır gerekir.
