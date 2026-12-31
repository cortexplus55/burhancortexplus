# Sürüm değişirken açık ders ve sınav

**Karar — dur.** Eski sunucu bir podcasti teslim etmeden 15 kredi kesinleştirebiliyor. Ayrıca eski sınav yazıcısı taslağın reddedildiğini öğrenciye güvenilir biçimde bildirmiyor. Yeni sunucu ve SQL korumaları çalışsa bile trafiği bu yazıcılara döndürme.

### Yerel kanıt

İki ayrı Next süreci, #945 `f1a626409e0f2f92fd0a25662c4064b31ceafc49` ve #942 `b2ec511738aac687740fab125176ec67bacd0a07` üzerine bu değişiklik. PostgreSQL 17.12, özel Unix soketi, gerçek SQL ve test için sınırlı üst şema. Kimlik, veri erişim adaptörü, model, ödeme ve dış servisler yerel taklit. İki yapay öğrenci ve depodaki [örnek PDF](../../../public/ornek/fotosentez-ders-notu.pdf). 390 × 844 Chromium ekranları, fiziksel telefon ölçümü yapılmadı.

| Deney | Gözlenen sonuç |
| --- | --- |
| [Eski deneme](OldExam.png) → [yeni](NewExam.png) → [ikinci cevap](Answer.png) → [eski ekranda okuma](RollbackExam.png) | Işık ve Karbondioksit aynı taslakta. Başlangıç 23.20.00,403 UTC, bitiş tam 40 dakika sonra, tek kimlik. Geri dönen ekranın süre sayacı sıfırlanmadı. |
| Gecikmiş ilk cevap, ayrı kopya | Eski yazıcı önce 200 ile iki cevabı bire düşürdü. Koruma sonrası aynı yazım P0421 ile reddedildi, iki cevap durdu. Yeni uç eski gövdeye 400 verdi. Eski uç istisna atan adaptörle 500 verdi. Supabase biçiminde hata nesnesi döndüren ikinci yerel adaptörle #945 aynı SQL reddine rağmen 200 ve ok=true döndürdü. Her iki denemede de iki cevap korundu. Eski kaydı kabul etme. |
| K042, iki PostgreSQL bağlantısı | 20 geçerli soru okunduktan sonra iptal önce kesinleşince önceden süre başladı. Artık P0420 → 409, saat, taslak ve devir kaydı yok. 19 soru da reddedildi. Eksik soru tamamlanınca açıldı. Başlatma önce kesinleşince iptalden sonra bir taslak ve aynı süre kaldı. [Test](../../../tests/local/question-void-db.mjs) |
| [Tahta yanıtını düşür](loss.png) → [aynı işlemi denetle](reopen.png) → [kayıt](new.png) → [eski ekranda dön](rollback.png) | 80 → 75, tek borç ve tek metin kaydı. Taklit yanıt çizim üretmedi. İkinci hesap PDF için 404 aldı, 13 kredi değişmedi. |
| İki işlem sürerken ileri şema | 80 → 75 → 60. Tahta ve podcast için iki rezervasyon 22 adım boyunca bekledi. Yeni sunucu tekrarı 409, kimliksiz isteği 400 ile reddetti. Eski çalışanlar birer teslimi tamamladı. Sonraki eski podcast yazımı 409. Yapay +200 bildirimi tekrarlanınca bakiye 260. Ders 2 → 3, eski sürümden gecikmiş kayıt 409, geri okumada 3. |
| Podcast işlemini sonlandır | Yeni yazıcıda kayıttan önce tek iade, kayıt ile kesinleşme arasında iade ve inceleme kilidi, kesinleşme sonrası tek kayıt ve tek borç. İki işçi turu sonucu çoğaltmadı. Eski yazıcı kesinleştirmeden hemen sonra durduğunda bakiye 65, bir borç, sıfır teslim ve sıfır iade. Yeni üretim veya varsayımsal iade yok. |
| K095 ve 9.2 | Ana metin hizmeti 503, yedek 429. Kayıtlı yazı, ilk yanıt, adım ve bakiye korundu. Metin yeniden çalışırken yalnız ses 503 verdi. Üç hesapta üç ses iadesi, diğer hesaplara ders 404. PGlite kredi kayıtları ve taklit ders saklama. Ayrı bildirim denemesinde üç kişi, dört iade, aynı olay iki kez tarandı. Taklit posta ve kurucu cihazının her birinde bir açılış, bir kapanış. Eksik, sessiz, karışık veya bekleyen veriyle kapanış yok. Ek yerel denemede sağlık kontrolüne üç ses iadesi aktarıldı. Boş pencere olayı kapatmadı. Yeni başarılı ses kaydından sonra tek kapanış, aynı kaydın tekrarında 0 kredi ve aynı ders konumu doğrulandı. Bu sinyal yalnız ayrı ses rezervasyonlarını görür. Sağlayıcı hatasının sebebini veya eşzamanlı bildirim işçilerinin tekilliğini kanıtlamaz. |

### Sıradaki geçiş koşulları

1. Eski yazıcılara yeni iş vermeyi durdur. Açık dersleri zorla kapatma. Taslakların kaydedildiğini, eski işçilerin boşaldığını ve geçmiş tahsilatların kimlikle eşleştiğini doğrula. Belirsiz tahsilatı uzman incelemesine ayır.
2. [Sıralı 22 dosyayı](migrations.txt) gerçek göç geçmişiyle yetkili ortamda karşılaştır. 17 dosyanın tarihi #945 son göçünden eski. Salt son tarihe göre uygulama veya mevcut göçleri tekrar etme. 65. salt okunur kontrol ve geri dönüş denetimi iki sınav korumasını doğrular. Her biri yalıtılmış işlemde ayrı ayrı kapatılınca iki denetim de durdu. Tekrar açılınca ikisi de geçti. Gerçek üretim şeması incelenmedi.
3. Eski istemciyi güvenli yenilemeye yönlendir. Ders, sınav, tahta, ödeme bildirimi, podcast ve zamanlanmış işleri tek uyumlu yazıcıya bağla. Geri dönüşte aynı korumaları ve ileri şemayı tut. #945'e doğrudan yazma yetkisi verme.
4. Her elle ilerleme öncesi Node 24 ile `node scripts/rollout-check.mjs < inceleme.json` çalıştır. Girdi `approval, sha, rollout, target, checkpoints` içerir. Hedef 25 için 5, hedef 100 için sırasıyla 5 ve 25 ölçümleri zorunlu. [Örnek test](../../../tests/unit/release-acceptance.test.ts). İlk grupta kritik/yüksek hata, bilinmeyen teslim, kayıp oturum, tutarsız defter, eksik kanıt veya onay varsa **STOP**. Bu çevrimdışı denetim Vercel'i yönetmez. Gerçek yönlendirme ve kademeler doğrulanmadı.

### iOS tanısı ve kapsam

[Önceki iş](https://github.com/cortexplus55/burhancortexplus/actions/runs/52854316869/job/163619541555) süreci başlattı. 26–88 saniyede on ölçümde karşılama sayaçları sıfır kaldı. [İlk ve son kare](https://github.com/cortexplus55/burhancortexplus/actions/runs/52854316869/artifacts/18284590750) özel GitHub arşivinde. Ham görsel indirilemedi. Gezinme veya çökme nedeni bilinmiyor. Eski iş canlı kökeni açtığından yeniden tetiklenmedi.

Yeni koşu, asıl paketi değiştirmeden geçici simülatör kopyasında aynı ağaçtaki Next karşılama sayfasını yerel olarak açar. Ön kontrolden sonra cihaz kimlikli /kayit yanıtı ve eski görsel eşiği birlikte gerekir. Hata durumunda yalnız tanı sayımları ve test kareleri tutulur. Chromium'da iki platform kimliğiyle yönlendirme 307, kayıt 200, iki görsel de geçti. Canlı DNS, TLS, gerçek dağıtım, imza ve fiziksel cihaz ayrı kabul gerektirir.
