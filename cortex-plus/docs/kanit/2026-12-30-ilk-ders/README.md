# İlk hedeften kayıtlı derse

**Yerel öğrenci ekranları.** Kararlar K001, K004, K005, K008, K010 ve 3.6. Onaylı planın 10–12 ve 50–54. sayfaları esas alındı. Aşağıdaki bağlantılar doğrudan Chromium görüntülerini açar. İlk iki satırın başlangıcı `0f459ded4f58cc6628dfea78556c9c7a4640c633`. Diğer satırlar aynı incelemede düzeltmeden hemen önce ve sonra alınmıştır. Görsel test referansları değişmedi.

| Öğrenci adımı | Önce | Sonra |
|---|---|---|
| “İngilizce geçmiş zamanı öğrenmek istiyorum, sınavım yok” | [Geçmiş zaman](once-past.png) | [Geçmiş zaman](sonra-past.png) |
| “İngilizce gelecek zamanı öğrenmek istiyorum, sınavım yok” | [Yanlışlıkla geçmiş zaman](once-future.png) | [Gelecek zaman](sonra-future.png) |
| “YDS için İngilizce şimdiki zaman” | [Doğrudan geçmiş zaman](once-yds.png) | [Kapsam uyarısı ve isteğe bağlı örnek](sonra-yds.png) |
| Matris PDF’ini onaylayınca | [Ana ekran metni gizledi](once-pdf.png) | [Belge ve düzenlenebilir istek](rank-draft.png) |
| Yarılanmış plan ya da yeni kayıt, 360 px | [Düşük kontrast](once-secim-360.png) | [İki seçenek](secim-360.png) |
| Yeni planı ayrıca açma, 390 px | [Düşük kontrast](once-ayri-390.png) | [Aynı üç görev](ayri-390.png) |

## Hedef ve ücretsiz örnek

- Her deneme temiz profilde başladı. “10. sınıf fizik yazılıma çalışıyorum” doğrudan [kütle ve ağırlık planını](okul-tam.png) açtı. “Fizik yazılısı” yolunda yalnız sınıf eksikti. İkisi de 10. sınıf seçimiyle [aynı müfredat önerisine](okul-basla-tam.png) vardı. Merkezî sınav yolunda YKS → Matematik → Yüzde hesabı korundu.
- İki sınavsız İngilizce isteği ayrı profillerde planın ilk görevine ve öğretmen taslağına aynı başlıkla geçti. Plan anahtarları `sample-v1:genel::english` ve `sample-v1:genel::future`. Desteklenmeyen [türev](sonra-turev.png) için yüzde hesabı otomatik açılmadı. Öğrenci konuyu düzeltebilir veya açıkça başka örnek seçebilir. Eşleşmeyen serbest metin kaydedilmez. Bu nedenle desteklenmeyen hedefin ayrı örnek üzerinden otomatik aktarımı ve genel serbest konu üretimi açık.
- Hazır örneklerin yanında kesir, doğru orantı ve [matrisin rankı](rank-ornek.png) için sayılar cihazda seçilir. Yedi günlük yerel sayı kaydı aynı örneği yineler. Depolama kapalıysa kalıcılık garantisi yok. Sınavsız örnekte yanlış seçim → ipucu → doğru seçim → ilk üç adım → tek kayıt düğmesi → ad alanı. Yenilemede “Kaldığım yerden devam et” seçilmeden konu gösterilmedi. Bekleme, yeniden açma, düzeltme ve tekrar dinlemede ücretli uçlara giden istek ve test defteri yazımı **0**.
- [Gelecek zaman sorusu](sesli-soru.png) için cihaz sesi arabirimi yerel bir test bağdaştırıcısıyla çalıştırıldı. eSpeak NG Türkçe, normal hız, üç gerçek WAV dosyası. Oynatıcı bitişleri 8,599 + 7,900 + 5,985 = 22,484 sn. Soruyu yeniden dinleme 5,985 sn. Yedi örneğin konuşma metni 12,19–22,55 sn tuttu. Düşünme süresi eklenmedi. Ekrandaki yaklaşık 30 saniye her ses ve konuda doğrulanmış değil.

## Belge ve hesap sürekliliği

Kaynak [MIT 18.06, SVD Practice, s. 2, §1.1 madde 2](https://github.com/mitmath/1806/blob/469ddbc94b68bbe7a121b503605c6683b94dabcc/notes/svd-practice.pdf#page=2). Kişisel veri içermeyen tek sayfalık alıntı PDF’nin SHA-256 değeri `cbf7828d77a98dbcfd8968ba08c663ed8f67090dedb769c83ea9f710979357d6`. PDF.js ile kural metni ve dosya seçiciden gelen baytlar doğrulandı. Örnekte pozitif tekil değerlerin sayısını bulma kuralı yerel kodda uygulanıyor. Örnek kayıt öncesinde PDF okutarak üretilmiyor.

“Ders notlarımı yükle” → “Sınavsız öğren” → [1 sayfa ve en çok 2 kredi teklifi](rank-fiyat.png). Öğrenci işlemeyi onaylayana kadar işlem sayısı 0, sonra 1. Hazır olunca gönderim öğrencide kaldı. “Gönder” ile çıkan iletide konu, sınavsız amaç, aynı belge kimliği ve `pdfIntro=true` görüldü. Önceki YKS hazırlık kimliği taşınmadı. Belge deposu, ön fiyat ve işlem cevabı taklit. Sohbet isteği sağlayıcıya varmadan durduruldu. Gerçek belge tahsilatı ve model yanıtı ölçülmedi.

YKS planı 2 adımın 1’i tamamlanmış olarak başlatıldı. Devam yolunda aynı hazırlık açıldı ve yeni taslak sayısı 0 kaldı. İki ayrı hesapta sunucu yazdıktan sonra ilk yanıt kesildi. Yeniden denemede aynı kimlik kullanıldı. Yenilemede hesap başına 1 ayrı yeni plan ve 3 görev vardı. Eski hazırlık nesnesi aynı kaldı. Yerel bakiye 100 → 100. Yeni plan ve adımlarda gerçek örnek kayıt rotası ve PGlite tablo kısıtları çalıştı. Eski plan, oturum ve cüzdan yerel örneklerdir. Google ve Apple üzerinden gerçek giriş sınanmadı.

## Hazırlık sürerken kapanış

[12/80 bekleyen sayfa](bekliyor.png) görülürken ilerletme isteği kesildi ve sekme çevrimdışı kapatıldı. Aynı yapay kullanıcı ve hazırlık anahtarıyla yerel işçi sınaması süre kesintisini, iki eşzamanlı devamı ve son tekrarı çalıştırdı. Bir çağrı meşgul, biri tamamlandı. Testte 1 belge kesinleştirme ve 1 çan kaydı kaldı. Bildirim satırı yerel bildirim yanıtına aktarıldı. Yeni sekmede [tek kayıt](hazir.png) seçilince aynı hazırlık açıldı. Bu adımda belge işleme ve bildirim taşıma taklit edildi. PostgreSQL kısmi benzersiz dizini ayrıca PGlite üzerinde sınandı.

Hazırlığın bekleyen kaydı kalmadığı doğrulanırsa ilk tamamlanmada hesap ve hazırlık başına en fazla bir uygulama içi kayıt yazılır. Tercih kapalıysa, belge silindiyse, işlem beklediyse veya başarısızsa hazır bildirimi yazılmaz. Son okunamayan dosyayı kaldırmak da başarı göstermez. Son ekleme ve bildirim arasındaki sunucu kaybında teslim garantisi yok. Telefon kapalıyken anlık bildirim, gerçek işletim sistemi ve arka plan hizmeti ayrıca sınanmalı.

## Ölçüm sınırı

Yerelde yalnız ilgili Next.js yolları, döngüsel yerel adresler, yapay oturumlar ve taklit servisler kullanıldı. Dış istekler engellendi. Yerel bağlantı uyarısı ekrandaki kapatma düğmesiyle kapatıldı. Önceden getirilen kapsam dışı yollar ve gerçek OAuth, ses, fiyat ve cüzdan servisleri bu koşunun dışında. Canlı öğrenci verisi okunmadı. Mobil görünüm tarayıcı emülasyonudur. Kök yazı boyutu denemesi işletim sisteminin erişilebilirlik ölçeğini tam olarak temsil etmez.

[Ölçüm kaydı](olcum.json) • 360, 390 ve 430 px × açık ve koyu × %100, %125 ve %200 kök yazı boyutunda 18/18 matris örneği. İki giriş seçeneği, yanlışın ardından düzeltme, plan, kaydetme ve ad adımı izlendi. Plan önizlemesinde 1 ana düğme ve 0 px yatay taşma vardı. [360 açık](360-light-100.png) · [390 koyu](390-dark-125.png) · [430 açık](430-light-200.png). Plan seçiminde üç, ayrıca kaydedilen planda iki görünüm ölçüldü. Yalnız bu kartların metin ve zemin renkleri eşlendi. En düşük metin kontrastı 6,65:1, iki eylem de en az 44 px. Aynı kodda kayıt ve ilk ders için 19 dosyada 292 test geçti.

## Kod ve tekrarlanabilir testler

- [Hedef ayrımı](../../../src/lib/platform/guest-goal.ts), [örnekler](../../../src/lib/platform/guest-lesson.ts), [sayı üretimi](../../../src/lib/platform/guest-arithmetic.ts), [konu testleri](../../../tests/unit/guest-topic-example.test.ts) ve [gerçek tarayıcı adımları](../../../tests/e2e/mobil-hedef-ders.spec.ts).
- [Planı taşıma](../../../src/lib/platform/guest-plan-transfer.ts), [öğretmen ekranı](../../../src/components/chat/chat-panel.tsx), [belge doğrulaması](../../../tests/unit/bilge-history-ui.test.tsx), [planın tekrarlanan kaydı](../../../tests/unit/guest-plan-transfer.test.tsx).
- [Hazırlık işçisi](../../../src/lib/learning/pending-windows.ts), [yarım kalan iş ve bildirim sınamaları](../../../tests/unit/pencereli-isleme.test.ts), [PostgreSQL dizini](../../../tests/unit/bildirim-tekillestirme.test.ts), [başarısız belgeyi kaldırma](../../../tests/unit/bekleyen-materyal-seridi.test.tsx).

## Tanışma testi · kayıtlı sorunun ilk dokunuşu

[İlk sürümdeki kontrol](https://github.com/cortexplus55/burhancortexplus/actions/runs/52832467510/job/163545374669) hata mesajı göründüğünde odağı yeniden deneme düğmesinde bulamadı. Değişiklik öncesi aynı senaryonun 120 yerel tekrarından birinde aynı sorun görüldü. Ek ölçümde düğme hazırken odak 3 ms sonra geldi. Hemen kontrol edilen kayıtlı soruda da gecikmiş sıfırlama açıklamayı kapatabildi. Bu ikinci durum [ayrı ve belirlenmiş olay sırasıyla](../../../tests/unit/intro-continuity.test.tsx) eski kodda tekrarlandı. Geçmişteki iki tarayıcı zaman aşımının nedeni bu bulgudan çıkarılamaz.

[ExamQuizPlay](../../../src/components/parity/exam-quiz-play.tsx) artık soru kilidini ve hata odağını tarayıcı boyamadan önce eşliyor. Testin anlık odak, aynı düğme ve tek yazım beklentileri değişmedi. Düzeltme sonrası 250/250 kesinti tekrarı ve ilgili 12 dosyada 139/139 test geçti.

Yalıtılmış `/deneme-sinavlari/[prepId]/tanisma` ve gerçek kayıt uç kodunda dört koşul, hem doğrudan hem son seçimde yenileme sonrası çalıştı. 320 px açık %200 ve 390 px koyu %100 kayıttan önce kesildi. 360 px koyu %125 ve 430 px açık %200 kaydedildikten sonra yanıtı kaybetti. 8/8 denemede [Tekrar dene](tekrar-dene.png) odakta ve en az 48 px yüksekliğinde kaldı. Aynı yanıtlarla [2/3 sonucu](sonuc.png), bir deneme yazımı, bir tanı ve sıfır ek kredi hareketi ölçüldü. Oturum, sorular, veri servisi ve bağlantı kaybı yapay. Cihaz, ödeme veya fiziksel klavye kabulü çıkarılmadı.
