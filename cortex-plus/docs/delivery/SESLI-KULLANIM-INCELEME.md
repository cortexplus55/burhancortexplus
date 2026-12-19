# Sesli dersin maliyet ve kullanım incelemesi

Bu belge karar taslağıdır. scripts/review/voice-meter.ts yalnız testler tarafından çağrılır. Hesaba bağlanmaz, ücret almaz, canlı sayacı, tarifeyi ve hediye kuralını değiştirmez.

## Bugünkü davranış

- src/lib/credits/config.ts dosyasındaki yerel katalogda Sınav Haftası 7 gün için 349 TL ve 350 kredi, Plus 30 gün için 599 TL ve 600 kredi, Sigma 30 gün için 1.999 TL ve 2.200 kredi içeriyor. Satıştaki fiyatı, mağaza komisyonunu veya hangi planın sunulduğunu doğrulamak için canlı sorgu yapılmadı. Başka kullanım yoksa tam ücretli ses dakikası karşılıkları 23, 40 ve 146. Kalan 5, 0 ve 10 kredi yeni bir dakika başlatamaz.
- src/lib/tutor/realtime/session.ts açılışta erişim ve bakiye kontrolü yapar. İzin reddi ve yakalayıcı kurulumu hatası normalde oturumdan öncedir. /connected anında ilk 15 kredi alınır. Sesli yanıtın gerçekten çalınmış olması aranmaz. Kurucu muafiyeti ve hediye ayrı yollardır.
- billing.ts ve config.ts içinde 60 saniyelik dakika, 0 saniye istemci ön süresi, 2 saniye erken istek toleransı, 15 saniye bağlantı penceresi ve 15 saniye sunucu kapanış payı var. Bakiye yetersizse son 15 saniyede uyarı verilir. Sessizlikte 45. saniyede uyarı ve 60. saniyede bitiş, oturum başına 30 dakika sınırı vardır. Arka planda yalnız görünürlük değişmesi ödeme saatini durdurmaz.
- Kilit ve live_voice:<oturum>:min:<n> anahtarı aynı oturumdaki mükerrer bildirimi önler. Aynı konuşmaya yeni oturumla dönüşte farklı anahtar üretilir. Eski oturumun kapanışı veya tahsilattan sonra oturum deposuna yazma aksarsa kalıcı cüzdan hareketiyle oturumu uzlaştırmak gerekir. Teknik hata ya da kopuşta ilk 5 saniyeden **önce** ilk dakika iade planına girer. Kullanılmadan önce alınmış sonraki dakikalar da ayrı iade adayıdır. /end veya watchdog her başarısız ses için otomatik iade garantisi vermez. Kesinti ve başarısız TTS sırasında ödenen süre işleyebilir.
- voice-gift-rules.ts dosyasında mevcut hediye 120 saniye, doğrulanmış hesap başına bir defa, pilot kapısı ve günlük üst sınırla tanımlı. Varsayılan küresel tavan 200. Etkinliği kontrol edilmedi. Hediye açıkça talep edilmişse reddedilince ücretliye düşülmez. Üçüncü dakika isteği hediye oturumunu kapatır. Krediyle devam yeni ve açık bir seçimdir. Hediye alanı gönderilmezse hak bulunmadığında mevcut ücretli yol mümkündür. Bu fark özellikle tekrar bağlanırken açıklanmalıdır.

## Denenecek adil ölçüm

Gölge hesap tek bir mantıksal görüşmenin tüm bağlantılarını birlikte alır. Giriş zamanı sunucunun tek zaman çizelgesine çevrilmiş milisaniyedir. Her başarılı turun kullanıcı konuşması ve gerçekten çalınan öğretmen sesi bir kez birleşir. Kullanıcı konuşması, yanıt oynatılana kadar bekler. Çakışan aralıklar bir kez sayılır. Hatalı, teyitsiz, kriz ve güvenlik turları ile sessizlik, yankı, arka plan, izin reddi ve kesinti çıkarılır. Teknik kopma ilk 5 saniyeden önceyse kullanım affedilir. Zaman kapanışta kesilir. Dakikaya yukarı yuvarlama görüşme toplamında bir kez yapılır. 20 ve 40 saniyelik iki parça toplam 15 kredidir. 60,001 saniye 30 kredi eder. Bu yuvarlama adaydır. Kısa konuşmalar için saniye bazlı mahsuplaşma ayrıca değerlendirilebilir.

Onay tavanı ile başlangıç bakiyesinin küçüğü tam dakikaya indirilir. 41 kredi ve 45 kredilik onayla en çok 30 kredi, 2 dakika. Sınıra gelince durulur. Hediye süresinin aşan kısmı ayrı raporlanır ve hiçbir zaman kendiliğinden krediye çevrilmez. Hediye modunda ücretli devam her zaman yeni onay ister. Önerilen önizleme “Bu görüşme en fazla 2 dakika ve 30 kredi. Bakiyen 41 kredi. Süre bitince duracağız.” Hediye için “5 dakika ücretsiz. Kart gerekmez. Bittiğinde durur.” Kapanışta başarılı süre, tahmini kesinti, kalan bakiye ve teyit bekleyen fark ayrı görünmeli. Bu iletiler uygulamaya eklenmedi.

Gerçek net hareket, tekil muhasebe kayıtlarının kesinti eksi iadesidir. Gölge fark pozitifse fazla kesinti incelemesi, negatifse eksik kayıt incelemesi gerekir. Otomatik ek kesinti veya iade yapılmaz. Denemede birim testleri yalnız yerel sıra numaraları ve miktarlar kullanır. Üretim kararı öncesinde bağlantılar arası yetkili konuşma ve tur anahtarları, oynatım kanıtı, çelişkili fiş karantinası, atomik kalan deneme süresi, yaş ve izin kontrolleri gerekir. Sadece istemcinin “oynatıldı” beyanı mali kanıt sayılmamalı. Finansal telemetride ham ses, transkript, içerik, ad, kimlik ve erişim anahtarı tutulmamalı.

## Rakip karşılaştırması ve deneme adayları

| Aday | Süre | Karşılaştırma |
|---|---:|---|
| Kartsız ilk deneme | bir kez 5 aktif dakika | Mevcut 2 dakika hediyenin 2,5 katı. Açık onay olmadan bitişte durur. |
| Aylık A | 30 gün için 30 aktif dakika | Ağır kullanım maliyeti için daha düşük risk. |
| Aylık B | 30 gün için 40 aktif dakika | Plus kredilerinin tamamı sese ayrıldığında bugünkü teorik karşılık. |
| Aylık C | 30 gün için 60 aktif dakika | Maliyet eşiği daha düşük. Önce yüksek kullanım ölçülmeli. |

Adayları mevcut kredilere ek hediye varsayarak gelir yazmayın. Aynı bütçenin içinden ayrılan dakika ile ilave dakika ayrı senaryolardır. İlave kullanımda kalan tüm kredi yükümlülüğünü de maliyete ekleyin. Astra için kesin konuşma tavanı ve yeniden bağlanma kuralları doğrulanmadı. Eşitlik, daha ucuzluk veya sınırsızlık iddiası yok. Türkiye, aynı mağaza, para birimi, vergi dahil fiyat ve aynı 30 günlük dönemde günlük sınır, reklam, bekleme, deneme, yenileme ve diğer özelliklerle paylaşılan hak ölçülmeli. Deneme ile normal ayı ayrı tutun. Etkin dakika başı tutar, toplam zorunlu harcamanın gerçekten kullanılabilen ses dakikasına bölümüdür. Limit bilinmiyorsa sonuç “bilinmiyor” kalır.

## Kârlılık kararı

Net tahsilat, mağaza mutabakatından dolaylı vergi, komisyon, iade, ters ibraz ve kur farkı düştükten sonra kalan tutardır. Aynı kalemi ikinci kez düşmeyin. Diğer maliyetler kredi kullanımının kalanı, destek, altyapı ve dağıtılan genel giderleri de kapsamalı. Kârlılık eşiği en az %25. Gerçek bir ölçüm olmadan hiçbir aday onaylanmamalı.

- Her çağrıyı ayrı ölçün. STT ses süresi ve gerçek fatura birimi, LLM geçmiş dahil giriş ve çıkış, TTS metin ve ses birimleri, arama aracı bedeli ve arama modelinin jetonları, varsa belge arama ve ağ giderleri. Karşılama, dolgu sesi, iptal, yeniden deneme ve başarısız ancak faturalanmış çağrılar dahildir. voice-turn.ts içinde STT saniye × 3 ve bazı TTS yollarında karakter sayısı tahmindir. voice-turn-deps.ts ile usageCostUsd tek başına fatura teyidi sağlamaz.
- Ağır kullanıcıların günlük ve aylık dağılımında tüm maliyeti başarılı aktif dakikaya bölün. Sıfır hizmetli gideri kaybetmeyin. Yüksek kullanım grubunun P95 birim maliyeti ile stres senaryosunun büyüğünü alın. Vergi, komisyon, kur, iade ve kötüye kullanım stresini de test edin. Tek bir P95 tek başına kesin zarar sınırı değildir.
- Deneme yükü, ödeme yapan kişi başına düşen tüm deneme gideridir. Örneğin %10 dönüşüm ve herkesin 5 dakika kullanması halinde ödeme yapan kişi başına 50 deneme dakikası finanse edilir. Günlük hak adedi × azami deneme maliyeti bütçeyi aşmamalı. Süre sınırı tek başına model çağrısı tavanı sağlamaz.
- Dakika için ayrılabilecek tutar = 0,75 × net tahsilat − diğer maliyetler − kişi başına deneme yükü. Bu tutarı ihtiyatlı dakika giderine bölüp aşağı yuvarlayın. Verisi eksik veya negatif bütçeli planı açmayın.
- **Tamamen sentetik** örnekte 300 TL net tahsilat, 90 TL diğer gider ve 45 TL deneme yükü ile 90 TL kalır. A/B/C için en yüksek dakika maliyeti sırasıyla 3,00 / 2,25 / 1,50 TL. P95 2 TL ve stres 3 TL ise marj sırasıyla %25 / %15 / −%5 olur. Bu örnek gerçek ürün maliyeti veya fiyat önerisi değildir.
- auditExposure her aşama için ayrı azami çağrı adedi × mikro-USD tavanını toplar. Testte 2×500 + 2×2.500 + 6×1.000 + 1×10.000 = 22.000 mikro-USD model tavanı. Aynı fiş tekrar sayılmaz. Farklı yeniden deneme fişleri dahil 12.550 mikro-USD bulunur. Bunlar test sayılarıdır. Eksik/kayıp ölçüm veya aşım geçerli bir onay üretmez. Gerçek sisteme uygulanan bir mali kilit yoktur.

Çalıştırma komutu `node_modules/.bin/vitest run --maxWorkers=1 tests/unit/voice-meter.test.ts`. Karardan önce örnek toplamları fatura ve cüzdan ile eşleştiren ayrı, onaylı bir pilot gerekir.
