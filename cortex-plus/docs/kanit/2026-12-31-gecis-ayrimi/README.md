# K097 ve 10.10 · Eski işlemleri ayırma ve açık sekme provası

**Yayın durdu.** Yalnız yapay verilerle çalışıldı. Gerçek hesap, üretim yönlendirmesi, oturumlar, fatura veya banka doğrulanmadı. [Önceki durdurma kararı](../2026-12-31-yazici-gecisi/README.md) sürüyor.

## Aynı verinin iki ayrı sayımı

[PostgreSQL 17.12 çıktısı](sayim.txt) · [sentetik veri](../../../tests/local/writer-bridge.mjs) · [salt okunur kontrol](../../../scripts/writer-snapshot.sql). Sekiz eski kesinleşmiş rezervasyonun tutarı ve ücretsiz harcaması sıfır, defter anahtarı boş. Kesinti yok. On iki ayrı sınav başlamış, teslim edilmemiş ve henüz devredilmemiş.

| Soru | Önce | Sonra |
| --- | --- | --- |
| Mali açıdan çözümlenmemiş kayıt | 8 | 0 |
| Sıfır kredili, teslimi ayrıca incelenecek kayıt | Ayrı sayılmıyordu | 8 |
| Devredilmemiş sınav | Hepsi açık sayılıyordu | 12 |
| Bitişi gelecekte / son 120 saniyede sona ermiş | 12 açık | 0 / 0 |
| Ek süresi de bitmiş / bitişi belirsiz | Ayrı sayılmıyordu | 11 / 1 |
| Açık eski sekme | SQL ölçmez | Bağımsız olarak izlenir |

Örnek, bildirilen toplamlara göre kuruldu. Gerçekte anahtar, harcama, kullanım veya oturum durumunu bu örnekten çıkaramayız. Sıfır kredili sınıfına yalnız beklenen işlemin kesinleşmiş sıfır tutarı ve kesintisiz, tutarlı defter izi girer. Eski anahtar deseni, doğrudan rezervasyon bağlantısı ve defter anahtarı taranır. Bağlantısız kesinti veya iade, tutarsız sahip, eksik durum, yanlış tutar veya doğrulanamayan anahtar geçişi durdurur. Mali istisna sayısı kişi veya kayıp kredi sayısı değildir. Pozitif örnekte tek kesintiyle 80 → 65, teslim kanıtı eksik olduğu için durdu. Eşleşen kesin iade örneği 80 kaldı. Otomatik iade, üretim ve zaman yakınlığıyla eşleştirme yok.

[Yayın denetimi](../../../scripts/release-acceptance.mjs) her adımda eksiksiz sayım ister. Sıfır kredili teslimler varsa ayrıca aynı SHA için incelenen adet tam eşleşmeli ve belirsiz teslim kalmamalı. Bu denetim dış kanıtı kendi başına üretemez. Gelecek bitiş, [120 saniyelik kayıt payı](../../../src/lib/learning/mock-exam/types.ts), bilinmeyen bitiş ve sayım uyuşmazlığı ayrı ayrı engeldir. Tüm taslaklar eski olsa bile tek açık eski sekme veya çalışan eski işçi geçişi engeller. Doğrudan giriş dahil bütün yazma yolları korumalı sürümü göstermeli. [Testte](../../../tests/unit/release-acceptance.test.ts) ilk gruptaki bu engeller %25 ve %100 ilerlemesini durdurdu. Gerçek onay oluşturulmadı.

## İki yerel Next.js süreci ve gerçek Chromium ekranları

[Bağlantı ve durum günlüğü](yerel.txt) · #945 `f1a626409e0f2f92fd0a25662c4064b31ceafc49` ve #942 `3581a50298721722ed7b61608428451dafd4a843`. Bu düzeltmede uygulamanın `src` ağacı aynı kaldı (`dc2d2ad32b6944aee885fca275a803a4b98baf6a`). İki sentetik hesap, yerel kimlik ve PostgREST adaptörü, gerçek PostgreSQL sınav ve kredi işlemleri. Beş ilgili ileri şema dosyası kullanıldı. Merkezi kredi havuzu ve davet yoklamaları eksik olduğu için günlükteki uyarılar korundu. Bu akışta geçmiş sınavlar ayrıca eklendi, sekiz sıfır kredili işlem üstteki ayrı SQL testinde ölçüldü.

- Yerel giriş 3178 önce iki isteği eski 3181'e gönderdi. Sonraki 32 korumalı yanıtın tamamında vekilin bağlandığı TCP ucu 3182 oldu. Bu sayı beklenen retleri de içerir. Ayrı olumsuz kontrolde eski sunucuya doğrudan istek SQL P0421 reddine rağmen HTTP 200 ve ok=true verdi. **Eski adrese bu erişim kalırsa yayın durur.**
- [Eski sekmede teslim](teslim.png) 409 verdi. Adayda aynı tarayıcıyla açılınca Işık ve Karbondioksit aynı taslakta, ilk bitiş saati aynı, puan boş kaldı. [Eski arayüze dönüş](geri.png) sırasında yazım 409 verdi. Eski süreç kapatılıp 3181 de 3182'ye yönlendirildiğinde izinli girişten gelen eski kayıt 409, izin verilmeyen köken 403 aldı. [Tekrar açılış](yeniden.png) ve [önceki](ders.png) / [sonraki](ders-son.png) ders görselleri saklandı. İki ders PNG dosyası birebir aynı.
- Yeni işlemde 80 → 65, bir bölüm ve tek kesinti. Aynı istek yeniden alınırken ek kesinti 0. İkinci hesap 13 kaldı, sınav 404 ve podcast 409. Eski adres, açık sekme ve arayüz geri dönüşü sırasında işçi ucu üç kez boş yerel kuyrukla çalıştı. Üç imzasız bildirim 400 aldı. Yalnız isteklerin ulaştığı süreç gözlendi. Gerçek işçilerin bittiği veya imzalı ödemenin işlendiği sonucuna varılamaz.
- Süresi geçmiş dolu ve boş taslaklar API üzerinden tekrar açıldığında süre 0, yeni yazma denemeleri reddedildi. [SQL testinde](../../../tests/unit/writer-bridge.test.ts) geç gelen boş teslim Işık yanıtını silmedi. Boş kayda sonradan gönderilen cevap da eklenmedi. Teslim için dondurma aşaması sınandı, otomatik not verilmedi.

14 dosyada 195 yerel test geçti. İki veritabanı testi ayrıca tek kullanımlık PostgreSQL ile doğrulandı. Fiziksel cihaz, gerçek öğretmen, ödeme, vergi sonrası kâr ve tam kullanım zarar denetimleri açık. Üretim trafiğinin bütün girişleri, eski oturum ve işçilerin tamamen bitişi, teslim incelemesi ve gerçek geri dönüş doğrulanmadan geçiş yok. Eski sunucunun yazma yetkisi geri verilmemeli.
