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
| student-pdf | Yerel ders pilotu kapalıyken Öğretmen → ilk yükleme → sınavsız seçim → gerçek 65 sayfa → açık onay → düzenlenebilir, gönderilmemiş ders isteği. Ayrıca [ders çipi, müfredat, tarihli sınav ve yerel taslağa dönüş](../../../tests/local/exam-entry.mjs) | Next, tarayıcı, dosya seçimi, baytlar ve sayfa sayımı gerçek. Kimlik, imzalı yükleme hedefi, ön kontrol, işleme, uzaktaki taslak ve ilk ders yanıtı taklit. Gerçek ücretli öğretim ve fiziksel cihaz açık |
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

### İki özel dosya deposu ile ayrı geri yükleme provası

Bu deneme Docker kullandığı için yukarıdaki tarayıcı komutundan ayrı çalışır. Yerel Docker soketi, Linux ve aşağıdaki iki sabit imaj yeterlidir. Betik yalnız bu imajları kabul eder ve kendisi indirme yapmaz. Komutlar `cortex-plus` içinden çalışır.

```sh
docker pull postgres@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325
docker pull supabase/storage-api@sha256:7f7f2b14b0e47b30fecc79fc46603f56d411c930a474109429c68b7da5ed4ba4
node tests/local/storage-recovery.mjs
```

[Deneme](../../../tests/local/storage-recovery.mjs) dışarıya kapalı bir ağda iki PostgreSQL 17.12 ve iki Supabase Storage API v1.112.8 sunucusu başlatır. Canlı anahtar, konak dosyası bağlama, açık bağlantı noktası ve dış veritabanı adresi kullanılmaz. Kapanışta yalnız kendi oluşturduğu kapsayıcıları, geçici disklerini ve ağı kaldırır. [İstemci](../../../tests/local/storage-recovery-client.mjs) gerçek Storage API isteklerini kullanır. Yerel yönlendirici yalnız `/storage/v1` önekini kaldırır.

1. İki sentetik kullanıcıya ait üç nesne oluşturulur. 214.184 baytlık anonim PDF’nin tüm baytları karşılaştırılır. Başka hesaptan ve herkese açık adresten okuma engellenmelidir.
2. Uygulamanın çöp kutusu işlemiyle bir belge kaldırılır. Kayıttaki süre 29 güne ilerletildikten sonra geri alma, sonraki silmede 30. gün dolduğunda kalıcı kaldırma denenir. Yedek için ayrı saklama süresi sınanır.
3. Yedek alındıktan sonra Yanlışlar Defteri kaydı değiştirilir. `pg_dump` çıktısı ayrı bir geçici veritabanına `pg_restore` ile açılır. Son durum kontrolünden geçen tek hesabın etkin belgesi ve önceki defter kaydı temiz hedefe aktarılır. İkinci hesabın güncel kaydı değişmemelidir.
4. [Uygulamanın dosya geri yüklemesi](../../../scripts/dosya-yedegi.mjs) güncel listeyle eski yedeği karşılaştırır. Silinen belgenin tekrar oluşmadığı ve yeniden denemenin var olan dosyayı ezmediği kontrol edilir.

Kapsam, gerçek Storage sunucuları ve uygulamanın ilgili SQL kurallarıyla sınırlı. Dosya sistemi depolaması, asgari uygulama tabloları, yerelde imzalanan kısa süreli oturumlar ve örnek veriler kullanılıyor. Kimlik sağlayıcısı, zamanlanmış üretim işi, canlı yedeğin tamamı ve fiziksel cihazdaki öğrenci oturumu denenmiyor. Deneme içindeki günler kayıt zamanıyla ilerletiliyor.
