# CortexPlus · 180 kararın uygulama kontrolü

28 Aralık 2026 · PR #942 · K001–K100 ana kararları ve 3.1–10.10 ayrıntılarını birlikte izliyoruz. Aynı davranışı farklı açılardan ele alan maddeler var. 150 tasarım ekranı ayrıca ölçülür.

“Ölçüt geçti” ilgili örneğin otomatik kontrolde çalıştığını gösterir. “Kısmi” satırlarında ek geliştirme veya doğrulama gerekir. “Dış test” için cihaz, sağlayıcı veya gerçek geri yükleme kanıtı gerekir. Bağlantılar inceleme başlangıç noktalarıdır. Bir testin varlığı o satırın tüm koşullarını doğrulamaz.

## Yayın durumu

Yayın bekliyor. Kabul koşulları 10.9 ve 10.10’da. Üretim ortamındaki CP_RELEASE_ACCEPTANCE yalnız doğrulanan sürüm için doldurulur. [Gerekli ölçümler](../scripts/release-acceptance.mjs) ve [kontrol testleri](../tests/unit/release-acceptance.test.ts) aynı sürümde incelenir. Veritabanı değişiklikleri ile geri alma provası ayrıca izlenir. Yüzde 5 ve yüzde 25 geçişlerinde ölçümler ve onay gelmeden artırılmaz.

## Kayıt ve ilk plan

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K001 · İlk karşılaşma | 50 | Kısmi | Hedef, konuya uygun örnek, kontrol ve kayıt sırası mobil ayar açıkken çalıştı. Temiz fiziksel kurulumda doğrulama açık. | [Kod](../src/components/native/first-run/native-first-run.tsx) · [Kontrol](../tests/unit/mobil-kayitsiz-ders.test.tsx) |
| K002 · İki öğrenme yolu | 50 | Ölçüt geçti | İlk hedef seçiminde iki yol var. Sınavsız İngilizce örneği sınıf veya sınav istemeden açıldı. | [Kod](../src/components/native/first-run/native-first-run.tsx) · [Kontrol](../tests/unit/mobil-kayitsiz-ders.test.tsx) |
| K003 · Sınav türü | 51 | Ölçüt geçti | Okul ve merkezî sınav seçenekleri ayrıldı. Yazılı, vize, YKS ve KPSS seçenekleri ve geri dönüş doğrulandı. | [Kod](../src/components/native/first-run/native-first-run.tsx) · [Kontrol](../tests/unit/mobil-kayitsiz-ders.test.tsx) |
| K004 · Hedefi doğal dille anlatma | 51 | Kısmi | 10. sınıf fizik yazılısı yazılı ve benzetilmiş cihaz diktesiyle tek adımda tanındı, sınıf eksikse yalnız sınıf soruldu. Katalog dışı dersler ve gerçek dikte açık. | [Kod](../src/lib/platform/guest-goal.ts) · [Kontrol](../tests/unit/mobil-kayitsiz-ders.test.tsx) |

## Bilge ile öğrenme

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K005 · Ücretsiz örnek ders | 52 | Kısmi | Beş hazır örnek, yerel Türkçe ses, tahta, ipucu ve ücretsiz tekrar var. Havuz dışı istek için yeni örnek üretimi eksik. | [Kod](../src/components/native/first-run/first-lesson-preview.tsx) · [Kontrol](../tests/unit/mobil-kayitsiz-ders.test.tsx) |

## Kayıt ve ilk plan

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K006 · Kayıt öncesi plan | 52 | Ölçüt geçti | Seçilen ders, süre, iki çalışma adımı ve ücretsiz kayıt düğmesi aynı önizlemede doğrulandı. | [Kod](../src/components/native/first-run/guest-lesson.tsx) · [Kontrol](../tests/unit/mobil-kayitsiz-ders.test.tsx) |
| K007 · Hesap açma ve geri dönüş | 53 | Kısmi | Android’de Google ile e-posta, iPhone’da Apple ile diğer kayıt seçenekleri sınandı. Gerçek sağlayıcı dönüşü ve doğrulamada tek seferlik 25 kredi testi açık. | [Kod](../src/components/native/first-run/native-first-run.tsx) · [Kontrol](../tests/unit/mobil-kayitsiz-ders.test.tsx) |
| K008 · Derse başlama | 53 | Kısmi | İki seçim de plan kaydı doğrulanınca aynı sınıf ve dersi kuruluma taşıyor. Sınavsız öğrenciye öğretmen alanı dolu açılıyor. Oturumlu uçtan uca deneme açık. | [Kod](../src/app/deneme-sinavlari/planimi-kaydet/choose-study-plan.tsx) · [Kontrol](../tests/unit/guest-plan-transfer.test.tsx) |
| K009 · Birden fazla kaynak | 54 | Kısmi | Çoklu yükleme ve bozuk sayfa onarımı var. 17 dosyalı karışık paketin çelişki, ders ve geçmiş soru ayrımı doğrulanmadı. | [Kod](../src/components/parity/exam-create-wizard.tsx) · [Kontrol](../tests/unit/exam-intake-decisions.test.tsx) |
| K010 · Hazırlık sırasında kişiselleştirme | 54 | Kısmi | Hazır plan bağlantısı günlük dakika seçimini saklıyor. Başka ekranda hazırlığın sürmesi ve tek bildirim kanıtı eksik. | [Kod](../src/components/parity/exam-create-wizard.tsx) · [Kontrol](../tests/unit/exam-intake-decisions.test.tsx) |
| K011 · Planı ilk kez görme | 55 | Kısmi | Başlamamış, takvimi tam ve ilk adımı ders olan V2 planında ders sayısı, toplam tahmini süre, kalan gün ve ilk ders görülüyor. Dersin onay kartı ve tüm plan ayrıldı. Gerçek hesapta geçişler açık. | [Kod](../src/components/parity/exam-prep-home.tsx) · [Kontrol](../tests/unit/exam-prep-home-path.test.tsx) |

## Bilge ile öğrenme

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K012 · Etkileşimli ders | 55 | Kısmi | Çözümlü örnek ve kavrama adımları var. Sesli tahtada araya girme, sessiz yanıt ve iki ana eylem kuralının bütün derslerde kabulü açık. | [Kod](../src/components/parity/exam-lesson-steps.tsx) · [Kontrol](../tests/unit/lesson-turn-continuity.test.tsx) |
| K013 · Gerçek soru ve cevap | 56 | Kısmi | Devam ve duraklatma komutları gerçek yanıttan ayrılıyor. Beş soru tipini, ipucunu ve bir dakikalık beklemeyi aynı oturumda doğrulama açık. | [Kod](../src/lib/learning/exam-voice-qa.ts) · [Kontrol](../tests/unit/exam-voice-qa.test.ts) |
| K014 · Yanlışı anlamak | 56 | Kısmi | İlk hata tekrar kuyruğuna giriyor. İki hatadan sonra farklı örnekle ertelenen çalışmanın uçtan uca kanıtı eksik. | [Kod](../src/components/parity/exam-lesson-steps.tsx) · [Kontrol](../tests/unit/faz4-akilli-kavrama.test.ts) |
| K015 · Ders içinden komut verme | 57 | Kısmi | Kart sayısı ve konu tespiti var. Açıklama ile ücretli beş kartı birlikte isteyen komutun onay ve derse dönüş zinciri açık. | [Kod](../src/lib/tutor/realtime/voice-turn.ts) · [Kontrol](../tests/unit/voice-pause.test.ts) |
| K016 · Ders sonu | 57 | Kısmi | Tekrar edilecekler ve sonraki adım gösteriliyor. Kazanımlar ile iki dakikalık pekiştirme seçeneğinin birlikte sunulması eksik. | [Kod](../src/components/parity/exam-node/result.tsx) · [Kontrol](../tests/unit/ders-sonu-testi.test.tsx) |
| K017 · Eksiği giderme | 58 | Kısmi | Bağımsız başarı işleniyor. Ücretsiz ilk turdan temel eksiğe veya ertesi gün tekrarına geçişin birleşik kabulü açık. | [Kod](../src/lib/learning/mastery-policy.ts) · [Kontrol](../tests/unit/a6-hazirlik-puani.test.ts) |
| K018 · Ertesi gün dönüş | 58 | Kısmi | Tek çalışma önerisi ve bugünkü plan açılıyor. Tamamlanan adım öneriden düşüyor. Gerçek hesapla ertesi güne dönüş açık. | [Kod](../src/components/mobile/mobile-home.tsx) · [Kontrol](../tests/unit/mobile-study-day.test.tsx) |
| K019 · Birden fazla hedef | 59 | Kısmi | İki hazırlık, sınav tarihi, son ölçüm ve konu açığı ortak süreye göre sıralanıyor. 60→20 dk testi geçti. Çok günlük erteleme dağılımı doğrulanmadı. | [Kod](../src/lib/mobile/study-day.ts) · [Kontrol](../tests/unit/mobile-study-day.test.tsx) |

## Mobil tasarım

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K020 · Bugünün planı | 59 | Ölçüt geçti | Dört görevden biri tamamlandığında yüzde 25, katlanan tamamlananlar, sırayı ve süreyi koruyan öğrenciye özel yerel kayıt test edildi. | [Kod](../src/components/mobile/mobile-home.tsx) · [Kontrol](../tests/unit/mobile-study-day.test.tsx) |

## Sınav ve değerlendirme

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K021 · Denemenin zamanı | 60 | Kısmi | 2, 3, 5, 12 ve 70 günlük örneklerde prova sondan önceki güne, son güne 15 dakikalık kart tekrarı kondu. Tek gün ve dolu iki günde dersler korunuyor. Tanıyı atlayanın mini sınav kapsamı açık. | [Kod](../src/lib/learning/exam-schedule-v2.ts) · [Kontrol](../tests/unit/exam-schedule-v2.test.ts) |
| K022 · Sınava uygun soru hazırlama | 60 | Kısmi | Tek doğru, anahtarı görmeden çözme ve sayı denetimleri var. Her resmî biçim ile geçmiş sınavdan özgünleştirme bağımsız değerlendirme bekliyor. | [Kod](../src/components/parity/mock-exam-setup.tsx) · [Kontrol](../tests/unit/mock-exam-independent-review.test.ts) |
| K023 · Prova ve öğrenme | 61 | Kısmi | Öğretici sonuçlar ayrı etiketlendi ve tahmin ile kazanım ölçümünden çıkarıldı. Uygulamada ipucu var. Fotoğraflı teslim ve anlık dönüt birlikte sınanmalı. | [Kod](../src/lib/learning/mock-exam/grade-exam.ts) · [Kontrol](../tests/unit/deneme-ilerlemeye-yansir.test.tsx) |
| K024 · Soru ekranı | 61 | Kısmi | Yanıt ve soru konumu taslaktan geri geliyor. Süresiz yazılı çalışmaya cihaz içi dikte eklendi. Tek soruya fotoğraf ekleme ve cihaz testi açık. | [Kod](../src/components/parity/exam-runner.tsx) · [Kontrol](../tests/unit/paket-j1-deneme-koruma.test.tsx) |
| K025 · Teslim | 62 | Kısmi | Özette 2, 5 ve 8 birer kez göründü. Kontrol turu bu üç soruyla sınırlı. Açık ekranda ağ dönüşü tek teslim üretti. Gerçek ağ geçişi ve sunucuya ulaşmamış son yanıtlar ayrıca sınanmalı. | [Kod](../src/components/parity/exam-runner.tsx) · [Kontrol](../tests/unit/paket-j1-deneme-koruma.test.tsx) |
| K026 · Sonuç özeti | 62 | Kısmi | İki sonuç görünümünde dört karar ve iki inceleme yolu sınandı. Puan halkası ve açılır ayrıntılar eklendi. Gerçek telefonda tek ekrana sığma ölçümü açık. | [Kod](../src/app/deneme-sinavlari/%5BprepId%5D/sonuc/page.tsx) · [Kontrol](../tests/unit/prep-result-review-scope.test.tsx) |
| K027 · Cevap inceleme | 63 | Kısmi | Filtresiz turda eksikler doğru yanıtlardan önce geliyor. Harita ilk soru numarasını koruyor. Bilge karşılaştırması, tek doğru ve bekleyen itiraz ayrı sınandı. | [Kod](../src/components/parity/exam-question-review-client.tsx) · [Kontrol](../tests/unit/exam-review-decisions.test.tsx) |
| K028 · Yazılı yanıtın puanlanması | 63 | Kısmi | Bilmiyorum yanıtı eski kayıtta da yeşile dönmüyor. Eşdeğer çözüm ve bir hatanın iki kez puan düşürmemesi için bağımsız puanlama kıyası gerekli. | [Kod](../src/lib/learning/mock-exam/open-grade.ts) · [Kontrol](../tests/unit/exam-review-focus.test.tsx) |
| K029 · Soruyla birlikte öğretmen | 64 | Kısmi | Bilge seçilen sorudaki iki şıkkı karşılaştırıyor. Her soruya ayrı tam ekran sesli sohbet geçmişi doğrulanmadı. | [Kod](../src/components/parity/exam-question-review-client.tsx) · [Kontrol](../tests/unit/exam-review-decisions.test.tsx) |
| K030 · Yanlışlardan çalışma planı | 64 | Kısmi | 8 hata 3 konuda toplandı. Yeni tek soru tekrarında ücret ve yıldız yok. Örnek yoksa kayıtlı incelemeye dönülüyor. Aynı soruyu ekleme için tekillik denetimi eklendi. Gerçek hesapta erteleme ve dönüş açık. | [Kod](../src/components/parity/exam-review-practice.tsx) · [Kontrol](../tests/unit/exam-review-deferred.test.ts) |
| K031 · Yanlışlar defteri | 65 | Kısmi | Kayıtlı kararsız doğrular yanlış sayısına eklenmeden aynı konuda ayrı gösterildi. İptal ve itirazlar dışarıda. Öğrenilen konunun unutulma sonrası yeni örnekle açılması eksik. | [Kod](../src/lib/learning/notebook-uncertain.ts) · [Kontrol](../tests/unit/notebook-uncertain.test.tsx) |
| K032 · Emin olunmayan doğru | 65 | Ölçüt geçti | Değişmiş şıkların son 20 seçimi cihaz değişimi ve teslim boyunca korundu. İki doğrudan yalnız işaretli olan için izinle doğrulanmış başka soru planlandı. Puan 100 kaldı, hızdan tahmin yapılmadı. | [Kod](../src/app/api/learning/exam/review-actions/route.ts) · [Kontrol](../tests/unit/exam-review-actions.test.ts) |
| K033 · Hazırlık düzeyi | 66 | Kısmi | Hazırlık ve ölçüm dayanağı sunuluyor. Her sınavda dayanaklı aralık ve en çok iki işlem sınırı doğrulanmadı. | [Kod](../src/components/parity/exam-readiness-screen.tsx) · [Kontrol](../tests/unit/ready-for-target.test.tsx) |
| K034 · Son 24 saat | 66 | Kısmi | Ekspres tekrar mevcut. Son 24 saate özel 10, 30 ve 60 dakika ile sesli tekrar ve bildirimlerin birlikte kontrolü açık. | [Kod](../src/lib/learning/express-mode.ts) · [Kontrol](../tests/unit/k5-ekspres-mod.test.ts) |
| K035 · Sınav sonrası | 67 | Kısmi | Gerçek not girişi ve erteleme var. İzinli kâğıttan yalnız konu ve tarzı yeni döneme aktarma açık. | [Kod](../src/lib/learning/exam-result.ts) · [Kontrol](../tests/unit/basari-karnesi.test.tsx) |

## Kayıt ve ilk plan

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K036 · Not olmadan ders | 67 | Kısmi | Belgesiz girişte müfredat ya da konu seçimi var. Okula özgü güncel ders programı ile sonradan eklenen notun birleşmesi doğrulanmadı. | [Kod](../src/components/parity/exam-create-wizard.tsx) · [Kontrol](../tests/unit/setup-familiarity.test.tsx) |
| K037 · Merkezî sınav seçimi | 68 | Kısmi | Ortaokulda LGS, lisede ve profilsiz YKS ilk sırada. Yazı ve cihaz içi dikte aynı sınavı buldu, bulunamazsa özel kurulum açılıyor. Dikte testi benzetimle yapıldı. | [Kod](../src/components/parity/official-setup-flow.tsx) · [Kontrol](../tests/unit/official-setup-search.test.tsx) |
| K038 · Seviye belirleme | 68 | Kısmi | Kısa tarama ve atlama seçenekleri mevcut. Aynı sonucun PDF ve fotoğraftan okunup onaylı netlerin eşleşmesi açık. | [Kod](../src/components/parity/official-setup-flow.tsx) · [Kontrol](../tests/unit/first-lesson-level.test.tsx) |
| K039 · Hedef puan ve sıralama | 69 | Kısmi | Hedef puanın çalışma temposuna etkisi var. Resmî yıl, program ve yerleştirme verisiyle aylık hedef bağlantısı eksik. | [Kod](../src/lib/learning/target-plan.ts) · [Kontrol](../tests/unit/target-plan.test.ts) |

## Bilge ile öğrenme

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K040 · Gerçekçi çalışma süresi | 69 | Kısmi | Günlük süre ve tarih seçimi var. Hafta içi ile hafta sonu bütçelerini, kapalı saatleri ve yorgunluğu birlikte ele alan prova açık. | [Kod](../src/components/parity/official-setup-flow.tsx) · [Kontrol](../tests/unit/official-setup.test.ts) |
| K041 · Konu sırası | 70 | Kısmi | Zayıf üniteler ön koşullarıyla öne alınıyor. Sınav ağırlığı ve unutma riski birlikte değiştiğinde sıralama kanıtı eksik. | [Kod](../src/lib/curriculum/official-plan-order.ts) · [Kontrol](../tests/unit/official-plan-order.test.ts) |

## Sınav ve değerlendirme

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K042 · Soru kalitesi | 70 | Kısmi | İki doğru şıklı sayı sorusu eleniyor ve bağımsız denetim anahtarı görmüyor. Tüm branşlarda hata ve çeldirici kalitesi ayrıca incelenmeli. | [Kod](../src/lib/learning/mock-exam/pool-exam.ts) · [Kontrol](../tests/unit/mock-exam-independent-review.test.ts) |
| K043 · Uyarlanan pratik | 71 | Kısmi | Elle zorluk seçimi var. Hız ve doğruluğa göre değişimin eşzamanlı gerçek sınavı etkilemediği doğrulanmadı. | [Kod](../src/components/parity/difficulty-picker.tsx) · [Kontrol](../tests/unit/kurulum-ve-egitmen-8-kasim.test.tsx) |
| K044 · Soru itirazı | 71 | Kısmi | İptal ve anahtar düzeltmesinde puan korunuyor. Aynı soruya maruz kalan tüm öğrenciler için tek iade ve belirsiz itirazın uzman incelemesi açık. | [Kod](../src/lib/learning/question-report/apply.ts) · [Kontrol](../tests/unit/deneme-tek-anahtar-itiraz.test.ts) |

## Bilge ile öğrenme

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K045 · Fotoğraftan yardım | 72 | Kısmi | Fotoğraf, ipucu ve çözüm seçenekleri var. Bulanık çekim ve başka oturumdan aynı çözüme dönüş cihazda sınanmalı. | [Kod](../src/components/learning/question-solver.tsx) · [Kontrol](../tests/unit/question-solver.test.ts) |

## Podcast ve kütüphane

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K046 · Kütüphane | 72 | Kısmi | Eş anlamlı aramada ortak konu başlığı altında farklı dersler listeleniyor. Sabitlenen içerik ve özel klasör seçimi bu cihaz ve hesaba ait. Sözlük dışı anlam araması ve her kayıtlı podcast’te kesintisiz dönüş doğrulanmadı. | [Kod](../src/components/parity/library-search.tsx) · [Kontrol](../tests/unit/library-folders.test.tsx) |
| K047 · Podcast dinleme | 73 | Kısmi | Duraklatma, cümle başına dönüş ve metin takibi otomatik sınandı. Kilit ekranı ile telefon araması kesintisi gerçek cihazda açık. | [Kod](../src/components/parity/exam-podcast-player.tsx) · [Kontrol](../tests/unit/podcast-continuity.test.tsx) |
| K048 · Podcast hazırlama | 73 | Kısmi | Beş mevcut tür, süre ve kayıtlı dinleme var. Aynı kaynakta iki öğrenciye eksiklerine göre farklı öneri ve tüm biçimlerin gider dökümü doğrulanmadı. | [Kod](../src/components/learning/studio/podcast-studio.tsx) · [Kontrol](../tests/unit/podcast-formats.test.tsx) |
| K049 · Etkileşimli özet | 74 | Kısmi | Tekrar kâğıdında filtre ve özel bilgi seçimi var. İşaretli kavramı koruyan kaydırmalı özet, Bilge ve PDF sayfası arasında tam geçiş gösterilemedi. | [Kod](../src/components/parity/cram-sheet-view.tsx) · [Kontrol](../tests/unit/sinav-sabahi-kagidi-paketi.test.tsx) |
| K050 · Hafıza kartları | 74 | Kısmi | Kütüphane kartında ses, iki yönlü kaydırma ve ücretsiz tekrar var. Aynı gün ilk yanıt korunuyor. Yanlıştan karta öneri ve fiziksel cihazdaki ses doğrulanmadı. | [Kod](../src/components/learning/flashcard-deck.tsx) · [Kontrol](../tests/unit/flashcard-library.test.tsx) |

## Bilge ile öğrenme

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K051 · Sınavsız öğrenme | 75 | Kısmi | Sınav dışı sorular destekleniyor. Genel PDF dersinin yerel akışı Vercel’de devre dışı. Bu yoldan canlı belge ve ses sürekliliği doğrulanamadı. | [Kod](../src/lib/learning/local-practice/gate.ts) · [Kontrol](../tests/unit/general-lesson.test.ts) |
| K052 · Öğretmen seçimi | 75 | Kısmi | Yerel ders akışı tercih edilen öğretmeni ve konuya uygun önerinin gerekçesini taşıyor. Canlı derste öğretmen değişince aynı sorunun ve sesin korunması açık. | [Kod](../src/lib/learning/local-practice/uploads.ts) · [Kontrol](../tests/unit/general-lesson-ui.test.tsx) |
| K053 · Az soruyla başlama | 76 | Kısmi | Kısa yanıt ve öğretim temposu kuralları var. Tüm sohbet boyunca en fazla iki bilgi isteme koşulu için uçtan uca kanıt yok. | [Kod](../src/lib/teacher/tutor-pacing.ts) · [Kontrol](../tests/unit/ai-tutor-pedagogy.test.ts) |

## Öğrenme stüdyoları

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K054 · Konuya göre çalışma alanı | 76 | Kısmi | Konuya göre deney, kod, tarih, kalp ve gezegen araçları seçiliyor. Beş deneyde son çalışma kaydediliyor. Deneyler yayın ayarına bağlı. Tüm stüdyo durumlarının saklanması eksik. | [Kod](../src/components/chat/realtime/realtime-call-board.tsx) · [Kontrol](../tests/unit/lab-return.test.tsx) |
| K055 · Dil pratiği | 77 | Kısmi | Rol canlandırma ve kademeli yardım var. İki yeni kelimenin birer kez karta dönüşmesiyle gerçek mikrofon yolculuğu doğrulanmadı. | [Kod](../src/lib/tutor/realtime/language-practice.ts) · [Kontrol](../tests/unit/language-practice.test.ts) |
| K056 · Konuşma düzeltmesi | 77 | Kısmi | Anında veya sonda düzeltme tercihi ve yalnız doğrulanmış hataların özetlenmesi eklendi. Belirsiz sözde düzeltme yapılmıyor. Gerçek telaffuz değerlendirmesi açık. | [Kod](../src/lib/tutor/realtime/language-practice.ts) · [Kontrol](../tests/unit/language-practice.test.ts) |
| K057 · Ortak matematik defteri | 78 | Kısmi | Öğrenci seçerse sekmede iki saatlik kayıt açılıyor. Kalem, matematik işaretleri, çözüm ve son öğretmen notunun ücretsiz yeniden açılması, silme ve hesap/hazırlık ayrımı sınandı. Yatay telefonda fotoğraftan sesli hata işaretine geçiş açık. | [Kod](../src/components/board/math-notebook.tsx) · [Kontrol](../tests/unit/board-math-notebook.test.tsx) |
| K058 · Kodlama alanı | 78 | Kısmi | Dört dilde başlangıç örnekleri, sınırlı yorumlayıcı ve satır geri bildirimi var. Yedi günlük cihaz taslağı ve silme eklendi. Gerçek mobil klavye ve Bilge ses geçişi açık. | [Kod](../src/components/chat/realtime/code-lab.tsx) · [Kontrol](../tests/unit/lab-return.test.tsx) |
| K059 · Etkileşimli deneyler | 79 | Kısmi | Beş deneyde hafif görünüm tahmin ve ölçümü koruyor. Hücre küpünde altı yüz ve 1–6 µm ölçeğinde dönüş sınandı. Optik ve diğer alanların tümünde eşdeğer deney açık. | [Kod](../src/components/chat/realtime/lesson-experiment.tsx) · [Kontrol](../tests/unit/lesson-experiment.test.tsx) |
| K060 · Tarih ve coğrafya | 79 | Kısmi | Berlin örneğinde tarih, şehir, iklim, olay ve kaynak seçimi sınandı. Farklı coğrafyalar ve gerçek sesli yorum için doğrulama eksik. | [Kod](../src/lib/lab/history-lab.ts) · [Kontrol](../tests/unit/history-lab.test.tsx) |

## Bilge ile öğrenme

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K061 · Öğrenci hafızası | 80 | Kısmi | Öğretme tercihi açık izinle saklanıp silinebiliyor. Düzenlenebilir kişisel notun yalnız ilgili ders ve öğretmenlerde kullanılması açık. | [Kod](../src/lib/tutor/realtime/lesson-memory.ts) · [Kontrol](../tests/unit/bilge-lesson.test.tsx) |
| K062 · Hatırlatmalar | 80 | Kısmi | Günlük hatırlatma seçimi ve tekrar gönderim engeli var. İzin reddi ve kabulüyle telefon bildirimlerinin tüm kanallarda toplamı doğrulanmadı. | [Kod](../src/lib/notifications/jobs/daily-reminders.ts) · [Kontrol](../tests/unit/study-reminder.test.ts) |
| K063 · Motivasyon | 81 | Kısmi | Ustalık rozeti kayıtlı ilerlemeden hesaplanıyor. Dinlenme günü ile kapalı kutlama ve sıralama seçeneklerinin ortak senaryosu açık. | [Kod](../src/lib/gamification/badges.ts) · [Kontrol](../tests/unit/badges.test.ts) |
| K064 · Birlikte çalışma | 81 | Kısmi | Düello, eşit doğruda puanla sıralanacak şekilde düzeltildi. Daha yavaş ama daha çok doğru yapan kazanıyor. İki cihazdaki ortak çalışma sayacı ve grup gizliliği açık. | [Kod](../src/lib/learning/duel-board.ts) · [Kontrol](../tests/unit/duel.test.ts) |

## Kredi ve maliyetler

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K065 · Davet ödülü | 82 | Kısmi | Ders ve ücretli paket için ayrı kontrol var. Aynı cihaz ve cihazı doğrulanamayan hesap reddediliyor. Mevcut ödül tutarları değiştirilmedi. Canlı ödül onayı açık. | [Kod](../src/lib/credits/referral-v2.ts) · [Kontrol](../tests/unit/k3-davet-odulu.test.ts) |
| K066 · Kredi şeffaflığı | 82 | Kısmi | Sesli derste bekleme ve üst sınır, tahtada bozuk yanıt ve kayıp bağlantı sınandı. Tahta kaydedilmeden kesinti kesinleşmiyor. Tüm üretim araçlarında bu zincirin birlikte doğrulanması açık. | [Kod](../src/components/board/board-launcher.tsx) · [Kontrol](../tests/unit/tahta-baslatici.test.tsx) |
| K067 · Kredi bittiğinde | 83 | Kısmi | Yetersiz bakiye penceresinde ücretsiz çalışma ve satın alma ayrıldı. Uygulama kapatıldıktan sonra tüm ücretsiz arşiv yolları sınanmadı. | [Kod](../src/components/credits/insufficient-credits-dialog.tsx) · [Kontrol](../tests/unit/kredi-v3-gates-ui.test.tsx) |
| K068 · Paket seçimi | 83 | Kısmi | Farklı tüketimde en düşük yeterli ücret ve paket süresi sınandı. Mağazalardaki gerçek fiyat ve yenileme metinleri doğrulanmadı. | [Kod](../src/components/parity/subscription-cards.tsx) · [Kontrol](../tests/unit/credit-forecast.test.ts) |
| K069 · Ödeme ve geri yükleme | 84 | Kısmi | İlk ders ve hesapla sınırlı işlem kurtarma eklendi. Cihaza makbuz yazılmıyor. Üç ödeme kanalının deneme hesaplarıyla kabulü açık. | [Kod](../src/components/billing/use-store-checkout.ts) · [Kontrol](../tests/unit/store-checkout.test.tsx) |
| K070 · Kullanım ve abonelik | 84 | Kısmi | Kalan süre ve kullanım geçmişi veriden hesaplanıyor. Makbuz, iptal ve geri yükleme yolları her mağazada doğrulanmadı. | [Kod](../src/components/credits/usage-overview.tsx) · [Kontrol](../tests/unit/credit-forecast.test.ts) |

## Mobil tasarım

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K071 · Öğrenci profili | 85 | Kısmi | Profilde kimlik, kredi ve ilerleme bölümleri var. Rozet, hafıza ve arkadaş geçişlerinin tüm durumlarına dair kabul kaydı eksik. | [Kod](../src/components/mobile/mobile-profile.tsx) · [Kontrol](../tests/unit/profile-dashboard.test.ts) |
| K072 · Ayarları bulma | 85 | Kısmi | Profilde mikrofon araması ses bölümüne bağlandı. Ayarlarda aynı arama dinleme anahtarına odaklandı. Ders içinde eller serbest tercihi değiştirilip menü kapatıldığında odak aynı düğmeye döndü. Fiziksel cihazda dersin kaydırma konumu ölçülmedi. | [Kod](../src/components/settings/settings-search.tsx) · [Kontrol](../tests/unit/mobile-settings-context.test.tsx) |
| K073 · Tema bütünlüğü | 86 | Kısmi | İlk açılış ve ücretsiz örnek telefonun temasına uyuyor. Diğer ekranların bir bölümünde renkler sabit. Deneme ve ayarlar dâhil tüm ekranlarda iki temanın kabulü açık. | [Kod](../src/components/providers.tsx) · [Kontrol](../tests/e2e/studio-mobile.spec.ts) |
| K074 · Telefon boyutuna uyum | 86 | Kısmi | 009 konuşma hızı metinleri dar ekranda bölünüyordu. 320, 360, 390 ve 740 pikselde normal ve yüzde 125 yazıyla yeniden kontrol edildi. Tüm ekranlarda fiziksel dokunma ve güvenli alan kontrolü açık. | [Kod](../src/styles/mobile-tap-targets.css) · [Kontrol](../tests/e2e/studio-viewport.spec.ts) |
| K075 · Hareket ve dokunma | 87 | Kısmi | Hareket tercihi ve düşük donanım seçimi sınanıyor. Titreşim ayarının telefondaki bağımsız etkisi doğrulanmadı. | [Kod](../src/styles/brand-motion.css) · [Kontrol](../tests/unit/motion-preference.test.ts) |
| K076 · Alt gezinme | 87 | Kısmi | Ana sekmeler ve klavye durumunda gizleme tarayıcıda sınanıyor. Gerçek yazılım klavyesi ve cihaz dönüşü açık. | [Kod](../src/components/parity/student-bottom-nav.tsx) · [Kontrol](../tests/e2e/studio-viewport.spec.ts) |
| K077 · Artı menüsü | 88 | Kısmi | Ana sayfadaki seçili hazırlık, açık PDF ve deneme kurulumu için üçer önerinin kaynak kimlikleri ile tüm işlem bağlantıları bileşen testinde kontrol edildi. Deneme sırasında K076 uyarınca alt çubuk kapalı kalıyor. Gerçek kullanıcı oturumunda uçtan uca kontrol açık. | [Kod](../src/lib/mobile/plus-context.ts) · [Kontrol](../tests/unit/mobile-settings-context.test.tsx) |
| K078 · Hızlı Bilge | 88 | Kısmi | Yazı ve bas konuş girişi korunuyor. Ücretli komutların tümünde onay ve geri dönüşü kapsayan tek senaryo henüz yok. | [Kod](../src/components/mobile/ask-bar.tsx) · [Kontrol](../tests/unit/bilge-active-clock.test.tsx) |

## Podcast ve kütüphane

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K079 · Arka plan hazırlığı | 89 | Kısmi | Hazırlıkları ayrı izleme, eski yanıtı reddetme ve çıkış temizliği sınandı. Tüm üretim türlerinde yeniden deneme ve ücret doğrulaması açık. | [Kod](../src/components/learning/running-jobs-indicator.tsx) · [Kontrol](../tests/unit/library-workflow.test.tsx) |
| K080 · Çevrimdışı çalışma | 89 | Kısmi | Wi-Fi tercihi, paket sınırı ve çevrimdışı kayıt kontrolü var. Uçak modundan sonra tek eşitleme gerçek telefonda açık. | [Kod](../mobile/www/offline-study.js) · [Kontrol](../tests/unit/offline-daily.test.ts) |

## Yönetim ve süreklilik

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K081 · Cihazlar arası devam | 90 | Kısmi | Sınav devrinde zaman ve tek teslim veritabanında sınandı. İki cihazda tahta, ders cümlesi ve medya devri birlikte doğrulanmadı. | [Kod](../src/lib/learning/progress-freshness.ts) · [Kontrol](../tests/unit/exam-handoff-db.test.ts) |
| K082 · Cihaz ve oturum yönetimi | 90 | Kısmi | Hesaba ait oturumları listeleme ve kapatma kontrolleri var. Riskli giriş, biyometri ve ortak cihaz senaryolarının kabulü açık. | [Kod](../src/lib/auth/device-sessions.ts) · [Kontrol](../tests/unit/student-device-api.test.ts) |
| K083 · İzinler | 91 | Kısmi | Bildirim izinlerini uygulama üzerinden yönetme var. Mikrofon, kamera, dosya ve biyometri reddinin tamamı gerçek cihazda denenmedi. | [Kod](../src/lib/platform/native-push.ts) · [Kontrol](../tests/unit/push-bildirim.test.ts) |
| K084 · Ses ve ders kayıtları | 91 | Kısmi | Başlangıç ve bitiş izni ile kayıt sahipliği sınandı. Ses, not ve hafızanın tamamı için indirme ve kalıcı silme zinciri açık. | [Kod](../src/lib/tutor/realtime/lesson-notebook.ts) · [Kontrol](../tests/unit/voice-history-write-db.test.ts) |
| K085 · Belge silme | 92 | Kısmi | Belgeyi ayrı kaldırma, süre ve geri alma sınandı. Gerçek yüklenmiş dosyada silme ve iki cihazdaki bağlantılar açık. | [Kod](../supabase/migrations/20261228090000_document_trash.sql) · [Kontrol](../tests/unit/document-deletion-db.test.ts) |

## Podcast ve kütüphane

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K086 · Belgeyi güncelleme | 92 | Kısmi | Belge sürümlerinde değişen bölümler saptanıyor. Maliyet onaylı yenilemenin tamamında ilerleme korunumu doğrulanmadı. | [Kod](../src/lib/documents/document-dedup.ts) · [Kontrol](../tests/unit/document-revision.test.ts) |

## Bilge ile öğrenme

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K087 · Kaynağın güvenilirliği | 93 | Kısmi | Belgeye dayalı cevap denetimi var. Gerçek modelle çelişkili not ve yüksek riskli örneklerin bağımsız incelemesi açık. | [Kod](../src/lib/ai/document-answer-verification.ts) · [Kontrol](../tests/unit/document-answer-verification.test.ts) |

## Podcast ve kütüphane

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K088 · Kaynağa geri dönme | 93 | Kısmi | Kaynak sayfası okuyucusu mevcut. Vurgudan karta ve sesli soruya dönüş her PDF türünde ölçülmedi. | [Kod](../src/components/parity/source-pdf-viewer.tsx) · [Kontrol](../tests/unit/document-reading.test.tsx) |
| K089 · Kişisel dijital defter | 94 | Kısmi | Öğrencinin yazısını koruma ve formül adımları için deneme var. Ses, kalem, alıntı ve el yazısı birleşik akışı açık. | [Kod](../src/components/board/board-notebook.tsx) · [Kontrol](../tests/unit/board-math-notebook.test.tsx) |
| K090 · Dışa aktarma | 94 | Kısmi | Seçili kart ve defter bölümlerini yazdırma geliştirildi. Tüm içerik türlerinde mobil paylaşımın gizlilik kontrolü açık. | [Kod](../src/components/learning/study-print.tsx) · [Kontrol](../tests/unit/flashcard-library.test.tsx) |

## Yönetim ve süreklilik

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K091 · Destek talebi | 95 | Kısmi | Destek ekranı adres ve kimlik eklemeden bağlamı alıyor. Ekler seçili başlamıyor. Gerçek destek kaydının kapanışı sınanmadı. | [Kod](../src/components/support/context-help.tsx) · [Kontrol](../tests/unit/student-support-context.test.tsx) |

## Yayın öncesi kabul

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K092 · Yayın öncesi kalite | 95 | Kısmi | Galeri başarısız olursa test artık zorunlu olarak duruyor. İki temada insan gözüyle tüm kararların onayı açık. | [Kod](../../.github/workflows/ci.yml) · [Kontrol](../tests/unit/release-acceptance.test.ts) |

## Yönetim ve süreklilik

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K093 · Yönetim paneli | 96 | Kısmi | Günlük yönetim özeti ve yüzde 25 eşiği için örnek veriler sınandı. Gerçek giderler ve tam ay mutabakatı eksik. | [Kod](../src/lib/admin/daily-digest.ts) · [Kontrol](../tests/unit/student-operations.test.ts) |

## Kredi ve maliyetler

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K094 · Model ve maliyet seçimi | 96 | Kısmi | Görev yönlendirme ve bütçe kuralları var. Gerçek sağlayıcı maliyetleri ve kalite dengesi için ölçüm açık. Modeller değiştirilmedi. | [Kod](../src/lib/ai/model-router.ts) · [Kontrol](../tests/unit/model-router.test.ts) |

## Yönetim ve süreklilik

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K095 · Hizmet kesintisi | 97 | Kısmi | Sağlayıcı kesintisi kayıtları ve geri dönüş kontrolleri var. Uzun canlı derste bağlam, öğretmen ve tek ücret birlikte sınanmadı. | [Kod](../src/lib/ai/openai-client.ts) · [Kontrol](../tests/unit/saglayici-kesintisi.test.ts) |
| K096 · Yedek ve geri dönüş | 97 | Kısmi | Sentetik geri yükleme sınandı. Gerçek yedek, ayrı belge deposu ve tek hesap kurtarma provası açık. | [Kod](../../.github/workflows/veritabani-yedek.yml) · [Kontrol](../tests/unit/geri-yukleme-provasi.test.ts) |

## Yayın öncesi kabul

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K097 · Kontrollü yayın | 98 | Kısmi | Sürüme bağlı onay, başarılı ana dal denetimi ve dağıtım kademeleri zorunlu. Deneme verileri korundu. Gerçek yüzde 5 grubunda durdurma ve dönüş test edilmedi. | [Kod](../../.github/workflows/vercel-deploy.yml) · [Kontrol](../tests/unit/release-acceptance.test.ts) |

## Yönetim ve süreklilik

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K098 · Gerçek telefonda hız | 98 | Dış test | Düşük, orta ve üst seviye telefonda açılış, dokunma, 300 ms geçiş, pil ve ısı ölçümleri gerekli. | [Kod](../src/styles/ui-v2-sakin.css) · [Kontrol](../tests/unit/perf-o12.test.ts) |

## Mobil tasarım

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K099 · Erişilebilirlik | 99 | Kısmi | Yıldız, ilerleme, kutlama düğmesi ve kaydırma alanları düzeltildi. Kontrast ve ad denetimi eklendi. TalkBack, VoiceOver, renksiz ayrım ve işletim sisteminde yüzde 200 yazı kontrolü açık. | [Kod](../src/styles/mobile-tap-targets.css) · [Kontrol](../tests/e2e/mobil-hesap.spec.ts) |

## Denetim

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| K100 · Çalışma yöntemi | 99 | Ölçüt geçti | İlk 100 karar ve 80 ek madde tek kayıtta eşleştirildi. Yayın kararı ayrı tutuldu. Bu satır çalışma yöntemini değerlendirir. | [Kod](../scripts/release-acceptance.mjs) · [Kontrol](../tests/unit/release-acceptance.test.ts) |

## Kayıt ve ilk plan

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| 3.1 · Öğrenciye hitap | 10 | Kısmi | Yeni öğrencinin adı örneği ve planı bitirdikten sonra soruluyor. Mevcut hesap doğrudan giriş yapabiliyor. Gerçek hesap sağlayıcısıyla kontrol açık. | [Kod](../src/components/native/first-run/native-first-run.tsx) · [Kontrol](../tests/unit/mobil-kayitsiz-ders.test.tsx) |
| 3.2 · İlk 30 saniyelik örnek | 10 | Ölçüt geçti | YKS seçimi tek ders sorusu açıyor. Matematik ve Bilge seçsin, ardından fizik örneğine geçiş doğrulandı. | [Kod](../src/components/native/first-run/guest-lesson.tsx) · [Kontrol](../tests/unit/mobil-kayitsiz-ders.test.tsx) |
| 3.3 · Ses tercihi | 11 | Ölçüt geçti | Sesli ve sessiz başlangıç, izinsiz ses başlatmama ve yeniden açıldığında son tercih test edildi. | [Kod](../src/components/native/first-run/guest-lesson.tsx) · [Kontrol](../tests/unit/mobil-kayitsiz-ders.test.tsx) |
| 3.4 · Kayıt öncesi plan | 11 | Ölçüt geçti | 320, 360, 390 ve 430 pikselde ilk ders, süre, iki adım ve ücretsiz plan düğmesi kaydırmadan aynı ekranda doğrulandı. | [Kod](../src/components/native/first-run/guest-lesson.tsx) · [Kontrol](../tests/e2e/mobil-hedef-ders.spec.ts) |
| 3.5 · Aynı telefonda geri dönüş | 12 | Ölçüt geçti | Dönüşte kayıtlı konu gizlendi. Devam ve yeni hedef seçenekleri ayrı çalıştı, yeni seçim eski planı temizledi. | [Kod](../src/components/native/first-run/native-first-run.tsx) · [Kontrol](../tests/unit/mobil-kayitsiz-ders.test.tsx) |
| 3.6 · Yarım kalan plan | 12 | Kısmi | Eski planda ilerleme korunuyor, ayrı kayıt çift dokunuşta bir kez işleniyor. İki gerçek sağlayıcı üzerinden deneme açık. | [Kod](../src/lib/platform/guest-plan-transfer.ts) · [Kontrol](../tests/unit/guest-plan-transfer.test.tsx) |
| 3.7 · Bulanık PDF sayfaları | 13 | Kısmi | 80 sayfadan yalnız 4 sorunlu sayfa ve 76 okunabilir sayfa hesaplandı. Tam 4 okunabilir ek sorunu kapatıyor. Gerçek karışık PDF kabulü açık. | [Kod](../src/lib/learning/exam-intake-decisions.ts) · [Kontrol](../tests/unit/exam-intake-decisions.test.tsx) |
| 3.8 · Okul sınavının kapsamı | 13 | Kısmi | 10. sınıf fizik önerisinde kapsam uyarısı ve iki konu seçeneği çalıştı. Değiştirilen ünitelerle nihai kayıt kontrolü açık. | [Kod](../src/components/parity/official-curriculum-panel.tsx) · [Kontrol](../tests/unit/exam-intake-decisions.test.tsx) |
| 3.9 · Seviyeyi belirleme | 14 | Ölçüt geçti | Bilinen seviyenin taramayı engellemesi ve ilk ders sonrasında isteğe bağlı seçeneklerin gösterilmesi otomatik test edildi. | [Kod](../src/components/level-check/first-lesson-level.tsx) · [Kontrol](../tests/unit/first-lesson-level.test.tsx) |
| 3.10 · Hazırlık sırasında seçim | 14 | Kısmi | 30 dakika taslakta korundu, hazır planın açılma koşulları sınandı. Hazırlık sırasında tercih ile sunucu yanıtının aynı anda gelmesi doğrulanmadı. | [Kod](../src/components/parity/exam-create-wizard.tsx) · [Kontrol](../tests/unit/exam-intake-decisions.test.tsx) |

## Bilge ile öğrenme

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| 4.1 · Örnekten derse geçiş | 15 | Ölçüt geçti | Aynı konuda ilk doğru yanıt farklı örneğe bağlandı. Hesap ve konu değişikliği ile zaman aşımı sınandı. Puan ve düzey değişmedi. | [Kod](../src/lib/platform/sample-continuity.ts) · [Kontrol](../tests/unit/sample-continuity.test.tsx) |
| 4.2 · Favori öğretmen | 15 | Kısmi | Yerel genel derste öğretmen seçimi, gerekçe ve otomatik seçime dönüş var. Tüm canlı derslerde favorinin önceliği doğrulanmadı. | [Kod](../src/components/parity/practice-steps.tsx) · [Kontrol](../tests/unit/general-lesson-ui.test.tsx) |
| 4.3 · Kareli defterde sayfa geçişi | 16 | Kısmi | Adım bütünlüğü ve önceki sonuca ayrılan yer sınandı. Gerçek telefonda uzun işlem ve tek dokunuşla dönüş açık. | [Kod](../src/lib/tutor/realtime/notebook-pages.ts) · [Kontrol](../tests/unit/notebook-pages.test.ts) |
| 4.4 · Çözüm sırasında soru | 16 | Kısmi | Adımı yeniden açıklama ve devam seçenekleri var. Araya girildiğinde sorulan eksi işaretinin doğru satırda vurgulanması açık. | [Kod](../src/components/parity/exam-lesson-steps.tsx) · [Kontrol](../tests/unit/lesson-turn-continuity.test.tsx) |
| 4.5 · Yanıt vermeden devam | 17 | Ölçüt geçti | Devam ve atlama komutları puansız geçiyor. Yavaş okuma ve yanıtsız geçiş varyantları eklenip ücretsiz komut olarak sınandı. Oturum sonunda atlananları tekrar seçeneği var. | [Kod](../src/lib/learning/exam-voice-qa.ts) · [Kontrol](../tests/unit/exam-voice-turn.test.ts) |
| 4.6 · Sesli yanıtta belirsizlik | 17 | Kısmi | Belirsiz “artar” düzeltilmeden değerlendirme yapılmadı. Cümlenin diğer kelimeleri korundu. Gerçek ses tanıma ayrıca sınanmalı. | [Kod](../src/components/parity/exam-voice-tutor.tsx) · [Kontrol](../tests/unit/exam-voice-resilience.test.tsx) |
| 4.7 · Kavrama kontrolü | 18 | Kısmi | Öğretmen yönergesi kavrama kanıtı varsa tekrar sormamayı istiyor. İki gerçek model oturumunun karşılaştırması açık. | [Kod](../src/lib/teacher/tutor-pacing.ts) · [Kontrol](../tests/unit/ai-tutor-pedagogy.test.ts) |
| 4.8 · Emin olunmayan doğru yanıt | 18 | Kısmi | Doğru ama kararsız yanıtta farklı soru ertesi güne ayrıldı. Puan ve kredi korunuyor. Yeni sorunun teslimi gerçek öğrenci akışında sınanmalı. | [Kod](../src/lib/learning/uncertain-review.ts) · [Kontrol](../tests/unit/uncertain-review.test.ts) |
| 4.9 · Kaynaklar arasında fark | 19 | Kısmi | İki PDF sürümü farklı kaynak sayfalarına yönleniyor. Yalnız değişen matematik işaretini vurgulama ve belirsizlik açıklaması açık. | [Kod](../src/components/documents/document-compare.tsx) · [Kontrol](../tests/unit/document-compare-ui.test.tsx) |
| 4.10 · Kalan süreye uygun öneri | 19 | Kısmi | 5 dakikada 15 dakikalık ders dışarıda bırakılıp 3 dakikalık çalışma seçiliyor. Uzun dersin sonraki uygun takvime taşınması doğrulanmadı. | [Kod](../src/lib/adaptive/daily-planner.ts) · [Kontrol](../tests/unit/adaptive-plan-order.test.ts) |

## Sınav ve değerlendirme

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| 5.1 · Deneme türü | 20 | Ölçüt geçti | Kurulumdaki çelişkili ipucu metni düzeltildi. Süreli provada ipucu kapalı, süresiz çalışmada yalnız yöntem ipucu sunuluyor. | [Kod](../src/components/parity/mock-exam-setup.tsx) · [Kontrol](../tests/unit/paket-j1-deneme-koruma.test.tsx) |
| 5.2 · Doğrulanmış soru sayısı | 20 | Kısmi | Eksik sayıda aday yayına çıkmıyor. Yedeklerden hedef sayıya tamamlama testli. Ekran değişikliği sırasında tek yayının gerçek oturumda doğrulanması açık. | [Kod](../src/lib/learning/mock-exam/fallback-exam.ts) · [Kontrol](../tests/unit/deneme-publish-cap.test.ts) |
| 5.3 · Soru bayrağı | 21 | Ölçüt geçti | İki ayrı işaret nedeni kaydedilip yeniden açıldığında doğru sorulara geri geldi. | [Kod](../src/components/parity/exam-runner.tsx) · [Kontrol](../tests/unit/paket-j1-deneme-koruma.test.tsx) |
| 5.4 · Son iki dakika | 21 | Ölçüt geçti | Son iki dakika geçişindeki uyarı yalnız boşları gösteriyor. Aynı oturumdaki duyuru bir kez tetikleniyor. | [Kod](../src/components/parity/exam-runner.tsx) · [Kontrol](../tests/unit/paket-j1-deneme-koruma.test.tsx) |
| 5.5 · Tek doğru yanıt | 22 | Ölçüt geçti | Yanlış yanıtta öğrenci seçimi üstte geliyor. Şıklarda tek doğru var, eski tutarsız anahtar dışarıda bırakılıyor. | [Kod](../src/components/parity/exam-question-review-client.tsx) · [Kontrol](../tests/unit/exam-review-focus.test.tsx) |
| 5.6 · Yazılı sınav puanı | 22 | Ölçüt geçti | 6/10 yalnız bir kez gösterildi. Eksik adım ve örnek düzeltme açılışta, tam yanıt ve puanlama ayrıntıları dokununca göründü. | [Kod](../src/components/parity/exam-question-review-client.tsx) · [Kontrol](../tests/unit/exam-review-partial.test.tsx) |
| 5.7 · Yanıtları karşılaştırma | 23 | Ölçüt geçti | Bilge tahtasında yalnız seçilen ve doğru şık gerekçeleri karşılaştırıldı. Öğrenciye bir niyet yüklenmiyor. | [Kod](../src/components/parity/exam-question-review-client.tsx) · [Kontrol](../tests/unit/exam-review-decisions.test.tsx) |
| 5.8 · Süresi yetmeyen öğrenci | 23 | Ölçüt geçti | Sekiz boşun seçilen üçüne süre nedeni yazıldı. Kalan beş yanıta neden atanmadı. | [Kod](../src/components/parity/exam-question-review-client.tsx) · [Kontrol](../tests/unit/exam-review-decisions.test.tsx) |
| 5.9 · Soruya itiraz | 24 | Ölçüt geçti | Bekleyen soru puanı değiştirmeden konu önerisinden çıkarılıyor. Sunucu da bekleyen soruyla plana eklemeyi reddetti. | [Kod](../src/components/parity/exam-question-review-client.tsx) · [Kontrol](../tests/unit/exam-review-actions.test.ts) |
| 5.10 · İlk çalışma önerisi | 24 | Ölçüt geçti | Üç konudaki 12 yanlış için gerekçe ve süreyle tek öneri gösterildi. Hemen çalışma ve plana ekleme ayrı testlerde doğrulandı. | [Kod](../src/lib/learning/mock-exam/prep-writeback.ts) · [Kontrol](../tests/unit/exam-review-decisions.test.tsx) |

## Podcast ve kütüphane

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| 6.1 · Bilge’den sonra devam | 25 | Ölçüt geçti | Otomatik oynatıcı testinde normal duraklama 89. saniyeyi, Bilge sonrası dönüş etkin cümlenin başını korudu. | [Kod](../src/components/parity/exam-podcast-player.tsx) · [Kontrol](../tests/unit/podcast-continuity.test.tsx) |
| 6.2 · Kütüphanede oynatıcı | 25 | Kısmi | Kütüphaneye geçerken ses ve oturum korunuyor. Alt menüyle son satırın çakışmaması tüm gerçek cihazlarda doğrulanmadı. | [Kod](../src/components/parity/podcast-continuity.tsx) · [Kontrol](../tests/unit/podcast-continuity.test.tsx) |
| 6.3 · Tam metin takibi | 26 | Ölçüt geçti | Metin kaydırılınca takip duruyor, ses sürüyor. Dinlediğim satıra dön seçimi takibi başlatıyor. 091-C için Chromium’da altı ekran boyutunda metin ve kontrollerin çakışmadığı doğrulandı. | [Kod](../src/components/parity/exam-podcast-player.tsx) · [Kontrol](../tests/unit/podcast-continuity.test.tsx) |
| 6.4 · Arama sonuçları | 26 | Ölçüt geçti | Basınç, basıncı ve tazyik aramalarında not, soru ve podcast derslerine göre gruplanıp son çalışmaya göre sıralandı. | [Kod](../src/lib/learning/library.ts) · [Kontrol](../tests/unit/library-folders.test.tsx) |
| 6.5 · PDF’den deftere alıntı | 27 | Ölçüt geçti | Seçili alıntının belgesi ve konu sahipliği doğrulandı. Defter sayfası değişirken kaynak sayfası korunuyor. | [Kod](../src/app/api/learning/library/route.ts) · [Kontrol](../tests/unit/library-ownership.test.ts) |
| 6.6 · Hatırlanmayan kart | 27 | Ölçüt geçti | İlk kart iki farklı kartın ardından döndü. İlk yanlış yanıt korunarak 31 Aralık sınavı için 29 Aralık tekrar tarihi kaydedildi. İstek gerçek uygulama kodundan geçti, veritabanı taklit edildi. | [Kod](../src/components/learning/flashcard-deck.tsx) · [Kontrol](../tests/unit/flashcard-library.test.tsx) |
| 6.7 · İnternetsiz çalışma | 28 | Kısmi | Wi-Fi ve alan sınırı, bağlantı kaybı, çift dönüşte tek kayıt ve tekrar üretim yapılmaması sınandı. Gerçek telefonda uçak modu açık. | [Kod](../src/lib/platform/offline-daily.ts) · [Kontrol](../tests/unit/offline-daily.test.ts) |
| 6.8 · Yenilenen ders notları | 28 | Kısmi | 100 sayfada değişen beş sayfa ve ilgili içerikler bulundu. Karşılaştırma veri yazmıyor. Ücret onaylı yenileme ve geri kalan ilerlemenin fiili korunması açık. | [Kod](../src/app/api/documents/compare/route.ts) · [Kontrol](../tests/unit/document-revision.test.ts) |
| 6.9 · Hazırlıkları izleme | 29 | Kısmi | Üç işi bir arada gösterme, tahmini ve ölçülen ilerlemeyi ayırma, yinelenen kaydı önleme sınandı. Gerçek eşzamanlı üretim açık. | [Kod](../src/components/learning/running-jobs-indicator.tsx) · [Kontrol](../tests/unit/library-workflow.test.tsx) |
| 6.10 · Seçili içeriği dışa aktarma | 29 | Ölçüt geçti | Kart, defter ve sınavda seçili öğeler aynı önizlemeden ücretsiz yazdırılıyor. Kart yanıtları açık seçimle ekleniyor, sınav anahtarı paylaşılmıyor. Chromium’da 360 ve 390 pikselde seçili metin ve sayfa numarası doğrulandı. Fiziksel telefonun yazdırma penceresi sınanmadı. | [Kod](../src/components/learning/study-print.tsx) · [Kontrol](../tests/unit/paper-exam.test.tsx) |

## Öğrenme stüdyoları

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| 7.1 · Tam ekran çalışma | 30 | Kısmi | Eğik atışta açı, yörünge, süre, yükseklik ve menzil hesabı eklendi. Sonuç seçili adımla Bilge’ye aktarılıyor. Gerçek ses ve altyazı sürekliliği açık. | [Kod](../src/components/chat/realtime/projectile-lab.tsx) · [Kontrol](../tests/unit/lab-return.test.tsx) |
| 7.2 · Dil pratiğinde yardım | 30 | Kısmi | Ardışık yardımda anahtar kelime, cümle başlangıcı ve sesli tam örnek yönergeleri sıralanıyor. Sesli modelle havalimanı diyaloğu açık. | [Kod](../src/lib/tutor/realtime/language-practice.ts) · [Kontrol](../tests/unit/language-practice.test.ts) |
| 7.3 · Konuşma düzeltmesi | 31 | Kısmi | Sıkılma ve sıkıcı olma bağlamlarına farklı yönerge, düzeltmeyi erteleme ve belirsiz sesi dışlama sınandı. Sesli çıktının kendisi doğrulanmadı. | [Kod](../src/lib/tutor/realtime/language-practice.ts) · [Kontrol](../tests/unit/language-practice.test.ts) |
| 7.4 · Ortak matematik defteri | 31 | Ölçüt geçti | İlk hatalı satır ve ipucu gösterildi. Öğrenci düzeltince önceki yazılar korundu. İkinci hatada mevcut yanıttan adımlar açıldı. | [Kod](../src/components/board/math-notebook.tsx) · [Kontrol](../tests/unit/board-math-notebook.test.tsx) |
| 7.5 · Mobil kod editörü | 32 | Kısmi | Dört başlangıç dili, sınırlı çalıştırma ve hatalı satır sınandı. Otomatik kayıt, yeniden açma ve hesap ayrımı eklendi. Yatay cihaz kabulü açık. | [Kod](../src/components/chat/realtime/code-lab.tsx) · [Kontrol](../tests/unit/lab-safe-workspace.test.tsx) |
| 7.6 · Bilim laboratuvarı | 32 | Kısmi | Sarkaçta tahmini kullanma ve atlama, uzunluk ve çekimle hesaplanan periyot sınandı. Bilge’nin gerçek sesli açıklaması açık. | [Kod](../src/components/chat/realtime/pendulum-lab.tsx) · [Kontrol](../tests/unit/lab-safe-workspace.test.tsx) |
| 7.7 · Üç boyutlu anatomi | 33 | Kısmi | İki boyutlu kalp şemasında odacık seçimi, üç dil, kan akışı ve yakınlaştırma var. Doğrulanmış üç boyutlu organ modeli yok. | [Kod](../src/components/chat/realtime/heart-atlas.tsx) · [Kontrol](../tests/unit/heart-atlas.test.tsx) |
| 7.8 · Astronomi | 33 | Kısmi | Ölçek, gezegen seçimi, yörünge zamanı, eksen eğikliği ve tutulma modeli mevcut. Gerçek telefon ve Bilge eşzamanlılığı açık. | [Kod](../src/components/chat/realtime/planet-lab.tsx) · [Kontrol](../tests/unit/planet-lab.test.tsx) |
| 7.9 · Tarih ve coğrafya | 34 | Kısmi | Berlin örneğinde sınır, tarih, iklim ve şehir katmanları kaynaklarıyla sınandı. Savaş, göç ve ticaret yollarının genel kapsamı açık. | [Kod](../src/components/chat/realtime/history-lab.tsx) · [Kontrol](../tests/unit/history-lab.test.tsx) |
| 7.10 · Stüdyodan derse dönüş | 34 | Kısmi | Beş deneyde gözlem ve kişisel özet korunuyor. Yanlış tahminde çalışma yoluna tek ücretsiz tekrar ekleniyor, doğru yanıtta kalkıyor. Yedi günlük kayıt aynı cihaz, hesap ve hazırlıkla sınırlı. Diğer stüdyolarda bu akış eksik. | [Kod](../src/components/chat/realtime/realtime-call-board.tsx) · [Kontrol](../tests/unit/lab-return.test.tsx) |

## Kredi ve maliyetler

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| 8.1 · Sesli dersin harcama sınırı | 35 | Ölçüt geçti | Üç dakika düşünmede harcama sıfır. İki etkin dakika 30 kredi tuttu. Tekrarlanan üçüncü dakika isteği onay olmadan durdu. Gerçek cihaz aramaları ayrıca açık. | [Kod](../src/lib/tutor/realtime/session.ts) · [Kontrol](../tests/unit/canli-ses-ogretmen-sunucu.test.ts) |
| 8.2 · Kredi yetersizse | 35 | Kısmi | Ücretsiz çalışma ve satın alma seçenekleri ayrılıyor. Tüm arşiv türleri için sıfır bakiyeyle uygulama yeniden açılışı doğrulanmadı. | [Kod](../src/components/credits/insufficient-credits-dialog.tsx) · [Kontrol](../tests/unit/kredi-v3-gates-ui.test.tsx) |
| 8.3 · Paket önerisi | 36 | Ölçüt geçti | Düşük kullanımda Go, artan kullanımda süreye göre Pro veya Elite seçildi. Yetersiz paketin önerilmediği de sınandı. | [Kod](../src/lib/credits/forecast.ts) · [Kontrol](../tests/unit/credit-forecast.test.ts) |
| 8.4 · Kalan kullanım tahmini | 36 | Kısmi | Günlük ve haftalık hesaplama, yetersiz veride tahmini gizleme ve farklı hızlarda kalan gün doğrulandı. Tüm erişim yolları açık. | [Kod](../src/components/credits/usage-overview.tsx) · [Kontrol](../tests/unit/credit-forecast.test.ts) |
| 8.5 · Kredi koruması | 37 | Ölçüt geçti | Çift istek, hesap ayrımı ve kesinti sonrası aynı anahtar yalıtılmış veritabanında sınandı. Tahtanın tekrar denemesinde teyitsiz iade gösterilmedi. Kayıtlı yanıt tek üretimle yeniden açıldı. | [Kod](../src/lib/board/delivery.ts) · [Kontrol](../tests/unit/tahta-sunucu.test.ts) |
| 8.6 · Ödeme sonrası dönüş | 37 | Kısmi | Kapanışta ürün, başlangıç zamanı ve güvenli ders adresi korunuyor. Mağaza geçmişi ve sunucu doğrulaması olmadan başarı gösterilmiyor. Cihazda mağaza denemesi açık. | [Kod](../src/components/billing/use-store-checkout.ts) · [Kontrol](../tests/unit/store-checkout.test.tsx) |
| 8.7 · İki aşamalı davet | 38 | Kısmi | İki aşamalı davet ve cihaz denetimi mevcut. Eski ödül tutarları korunuyor. Kesin ödül miktarı ve bütçesi onaylanmadı. | [Kod](../src/lib/credits/referral-v2.ts) · [Kontrol](../tests/unit/k3-davet-odulu.test.ts) |
| 8.8 · Ortak belge analizi | 38 | Kısmi | Tekrar belge kontrolü ve değişen bölümler sınandı. Tüm araçların aynı analizi ek maliyet olmadan kullandığı tek akışta ölçülmedi. | [Kod](../src/lib/documents/document-dedup.ts) · [Kontrol](../tests/unit/document-revision.test.ts) |
| 8.9 · Modele göre görev dağılımı | 39 | Kısmi | Soru anahtarı gösterilmeden çözüm kontrolü var. Farklı zorluklarda canlı model ve paketler arası eşdeğerlik testi açık. | [Kod](../src/lib/ai/model-router.ts) · [Kontrol](../tests/unit/mock-exam-independent-review.test.ts) |
| 8.10 · Kârlılık takibi | 39 | Kısmi | Örnek yüzde 24, 25 ve 26 marjlarla sınır kontrol edildi. Eksik gider halinde kesin oran gösterilmiyor. Faturalarla net kâr doğrulanmadı. | [Kod](../src/lib/admin/package-finance.ts) · [Kontrol](../tests/unit/student-operations.test.ts) |

## Yönetim ve süreklilik

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| 9.1 · Yönetici özeti | 40 | Kısmi | Günlük yönetim özeti ve düşük marj uyarısı var. Tüm kalemler gerçek tahsilatla eşleştirilmedi. | [Kod](../src/lib/admin/daily-digest.ts) · [Kontrol](../tests/unit/daily-digest.test.ts) |
| 9.2 · Kritik bildirimler | 40 | Kısmi | Üç kullanıcıdaki dört hata üç kişi sayıldı. Açık olay tekrarlanmadı, tek kapanış üretildi. E-posta ve telefon gönderimleri taklitle sınandı. | [Kod](../src/lib/founder-cockpit/alert-dispatch.ts) · [Kontrol](../tests/unit/student-operations.test.ts) |
| 9.3 · Öğrenci desteği | 41 | Kısmi | Yardım talebinde ekran bağlamı, ek izni ve kişisel bilgilerin gizlenmesi sınandı. Bilge önerisinden gerçek çözüm takibine geçiş açık. | [Kod](../src/components/support/context-help.tsx) · [Kontrol](../tests/unit/student-support-context.test.tsx) |
| 9.4 · Cihazlar arası devam | 41 | Kısmi | Sınav süresi ve tek değerlendirme için veritabanı provası var. Telefonlar arasında ses, çizim ve aynı cümleye geri dönüş açık. | [Kod](../src/components/parity/exam-node/use-node-lifecycle.ts) · [Kontrol](../tests/unit/exam-handoff-db.test.ts) |
| 9.5 · Hesap güvenliği | 42 | Kısmi | Oturum sahibinin cihazı seçmesi ve yetkisiz hesabın reddi kontrol edildi. Yeni cihaz bildirimi, biyometri ve ortak cihazın tamamı doğrulanmadı. | [Kod](../src/lib/auth/device-sessions.ts) · [Kontrol](../tests/unit/student-device-api.test.ts) |
| 9.6 · Ses ve ders geçmişi | 42 | Kısmi | Açık izin sürmüyorsa sesli ders geçmişine kayıt atılmıyor. Tüm indirme ve silme seçeneklerinin cihazda sınanması açık. | [Kod](../supabase/migrations/20261228193000_voice_history_write.sql) · [Kontrol](../tests/unit/voice-history-write-db.test.ts) |
| 9.7 · Yalnız belgeyi silme | 43 | Kısmi | Sahiplik, süre dolmadan kurtarma, süre sonunda temizlik ve arada güncellenen planın korunması sınandı. Gerçek dosya deposu provası eksik. | [Kod](../supabase/migrations/20261228090000_document_trash.sql) · [Kontrol](../tests/unit/document-deletion-db.test.ts) |
| 9.8 · Kesintide ders sürekliliği | 43 | Kısmi | Kesinti algılama ve hizmetin düzelmesi kontrol ediliyor. Yedek sağlayıcı geçişinde öğretmen sesi ve tek tahsilat henüz gerçek derste ölçülmedi. | [Kod](../src/lib/ai/openai-client.ts) · [Kontrol](../tests/unit/saglayici-kesintisi.test.ts) |
| 9.9 · Yedekleme ve kurtarma | 44 | Dış test | Örnek veriyle şifreli geri dönüş yapıldı. Gerçek yedek ve belge deposundan tek öğrenciye ait kayıtların ayrı ortamda kurtarılması açık. | [Kod](../../.github/workflows/veritabani-yedek.yml) · [Kontrol](../tests/unit/geri-yukleme-provasi.test.ts) |
| 9.10 · Cihaza uyarlama | 44 | Kısmi | Donanım ipuçları ve elle hareket seçimi var. Pil, ısı, bellek ve ağ etkisi eski cihazda ölçülmedi. | [Kod](../src/styles/ui-v2-sakin.css) · [Kontrol](../tests/unit/motion-preference.test.ts) |

## Yayın öncesi kabul

| Karar | Planda sayfa | Durum | Kanıt ve açık koşul | Bağlantılar |
| --- | --- | --- | --- | --- |
| 10.1 · On öğrenci profili | 45 | Kısmi | 10 ayrı misafir profili yanlış, ipucu, düzeltme, kesinti ve planı geri açma adımlarını geçti. Temiz hesap, gerçek bakiye ve bağımsız öğrenme göreviyle birlikte on tam yolculuk açık. | [Kod](../tests/e2e/authenticated.spec.ts) · [Kontrol](../tests/e2e/mobil-hedef-ders.spec.ts) |
| 10.2 · 150 ekranın görsel kabulü | 45 | Kısmi | 150 ekran iki tema ayarı ve yedi boyutta ölçüldü. İlk görünümde yazı ve dokunma uyarıları var. Tüm durumların gözle ve cihazda kabulü açık. | [Kod](../src/lib/studio-screen.ts) · [Kontrol](../tests/e2e/studio-viewport.spec.ts) |
| 10.3 · Bilge’nin öğretmenlik kalitesi | 46 | Dış test | Sesli komut ve kontrol örnekleri otomatik sınandı. Gerçek ücretli model, ses ve tahta eşzamanlılığı ile bağımsız öğrenme ölçümü yapılmadı. | [Kod](../tests/live/bilge.live.ts) · [Kontrol](../tests/unit/exam-voice-turn.test.ts) |
| 10.4 · Sınavın güvenilirliği | 46 | Kısmi | Tek anahtarlı birden fazla doğru yanıtı olan soru reddedildi. Deneme türü, inceleme ve teslim kontrolleri geliştirildi. Bağımsız uzman incelemesi açık. | [Kod](../src/lib/learning/mock-exam/create.ts) · [Kontrol](../tests/unit/mock-exam-independent-review.test.ts) |
| 10.5 · Fiziksel cihaz kabulü | 47 | Dış test | Fiziksel üç Android ve iki iPhone üzerinde çağrı, mikrofon, pil, ağ, kilit ve uzun kullanım kabulü eksik. | [Kod](../../.github/workflows/mobile-build.yml) · [Kontrol](../tests/e2e/mobil-podcast.spec.ts) |
| 10.6 · Ödeme ve kredi kabulü | 47 | Dış test | Sahte mağaza yanıtlarıyla yeniden deneme, iptal, iade ve dönüş kontrol edildi. Gerçek mağaza deneme ortamları ve web ödemesi uçtan uca açık. | [Kod](../src/components/billing/use-store-checkout.ts) · [Kontrol](../tests/unit/store-checkout.test.tsx) |
| 10.7 · Yük ve dayanıklılık | 48 | Kısmi | 12 bağlantı ve 10–1.000 eşzamanlı deneme hesabıyla beş kademe geçti. Ses, kuyruk ve diğer servislerin birlikte yük testi eksik. | [Kod](../scripts/cuzdan-eszamanli.py) · [Kontrol](../tests/unit/isolated-load.test.ts) |
| 10.8 · Gizlilik ve izinler | 48 | Kısmi | Yapay hesaplarda izin, veri sahipliği ve belge silme kontrol edildi. Çocuk hesabı, tam bilgi dışa aktarımı ve cihazdan çıkışın birleşik provası açık. | [Kod](../supabase/migrations/20261228193000_voice_history_write.sql) · [Kontrol](../tests/unit/document-deletion-db.test.ts) |
| 10.9 · Yayın öncesi kabul | 49 | Kısmi | Bozuk görsel ölçüm ve eksik doğrulama artık geçmiyor. Fiziksel cihazlar, incelemeler ve mağaza denemeleri tamamlanmadı. | [Kod](../../.github/workflows/ci.yml) · [Kontrol](../tests/unit/release-acceptance.test.ts) |
| 10.10 · Aşamalı uygulama ve yayın | 49 | Kısmi | On yapay hesapta açık ders, süre, yanıt ve kredi iadesi korundu. Bir saniye oynatılan süre reddedildi. Gerçek sürümün ilk gruptan geri çekilmesi sınanmadı. | [Kod](../scripts/kesinti-provasi.sql) · [Kontrol](../tests/unit/merkezi-kredi-sql.test.ts) |
