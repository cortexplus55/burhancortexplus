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
| postgres | İki sahip, erişim, eşzamanlı yanıt, yeniden başlatma, 24 saat eşiği, silme ve geri alma | Geçici PostgreSQL içinde ders tabloları ve gerekli üst tablolar. Supabase hizmeti kapsam dışı |
| wallet | [Ses](../../../tests/local/voice-wallet-db.mjs) için ayrı Node sürecinde kesinti, teslim izni, kayıt hatası, iade ve tekrar. [Tahtada](../../../tests/local/board-wallet-db.mjs) ayırma, iade, içerik kaydı ve kesinleşme sonrası veritabanını yeniden başlatma | Her olayda ayrı geçici PostgreSQL. Cüzdan SQL’i ve uygulama işlevleri gerçek. Redis yerine süreçler arası kayıt, kimlik ve HTTP yerine yerel bağlayıcılar. Ödeme veya ses sağlayıcısı yok |
| photo | Galeriden PNG, sayım ve çözümde birebir dosya, iki ayrı tutar, iptal, onay, tek tahta isteği, yeniden açma, yeniden çekim uyarısı | Kamera, okunabilirlik kararı, çözüm, cüzdan ve tahta senaryosu taklit |
| pdf | Dosya seçici, PDF içeriği, yanlış dosya, tarama, kaynak, sayfa, öğretmen, yazım, isteğe bağlı kavrama ve dönüş | Kişisel verisiz belgeler. Yerel öğretim örnekleri. Kimlik ve dosya deposu taklit |
| resume | 65 sayfalık PDF, 6. sayfada aradan sonra uygulamayı yeniden açma | Önceki sohbet kayıtları hazırlanmış. Telefon yeniden başlatılmıyor |
| devices | Aynı hesaba ait iki tarayıcı, çakışan seçim ve ertelenen çalışma | İki fiziksel cihaz doğrulanmıyor |
| cards | Vadesi gelen kartı çevirme, yanıta göre erteleme ve yeniden açma | Kart verisi ve ses taklit |
| dated | Tarihli LessonV3 anlatım, örnek, uygulama ve sonuç | [Görsel karşılaştırma](defter/README.md) ayrı çalışır |
| practice-db | Ders düğümünden uygulama, yanıtın kalıcı yazılması, geri dönüş ve ertesi gün yeni soru | Ders kaydı gerçek yerel PostgreSQL. Saat ilerlemesi ve kimlik yerel |

## Yayımdan önce bağımsız kanıt

- Aynı SHA için [#942](https://github.com/cortexplus55/burhancortexplus/pull/942) kontrolleri ve Burhan’ın görsel kabulü ayrı izlenir. Bu denemede görsel referans güncellenmez.
- Gerçek ses için yalnız yalıtılmış hesapta Türkçe konuşma, ilk cümle, kimlik, araya girme, arka plan, kesinti ve tekrar ölçülür. Gerçek model için üretilen soruların sayısı, kaynak paragrafı, zorluk, her şıkkın gerekçesi, tek doğru ve yanlış cevaba ikinci anlatım ayrıca incelenir. Sağlayıcı izni ve harcama sınırı olmadan bu adımlar çalıştırılmaz.
- Gerçek Android ve iPhone üzerindeki kapatıp açma, iki cihaz, özel dosya deposunda geri yükleme, silinenin dönmemesi, ödeme ve iade defteri ayrı kayıt ister. Deneme bu hizmetlere bağlanmaz.
- Öğrenciye tekrarlı mikrofon denemesi yaptırılmaz. Bildirim, satın alma, canlı ayar, veri taşıma ve yayın bu komuta bağlı değildir.
