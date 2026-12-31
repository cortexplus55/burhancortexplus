# K094 · Bir öğrenci işleminin maliyetini doğrulama

**Yayın için finans kanıtı açık.** Bu çalışma yalnız adayda kullanım kayıtlarını denetler. Canlı sistemden veri okunmadı. Gerçek harcama, gelir ve vergi sonrası marj hesaplanmadı.

## Neyi sayıyoruz?

- Yazılı sohbet ve sınav hazırlığında taslak, denetim, yeniden yazım ve yedek istek ayrı kaydedilir. Luna akışında son görülen kullanım korunur. Bir yanıtın tekrar kaydı aynı hesap ve birimde tek gider oluşturur. Yeni bir istek farklı gider doğurabilir.
- Sesli derste dinleme ve yanıt, sunucuda doğrulanan oturuma bağlanır. Dakika için aynı hesap, işlem kodu, özellik, oturum, dakika numarası ve defter anahtarı eşleşir. Oturum açılışındaki dakika bilgisi bir tahsilat kanıtı vermez. Bir tur iki dakikaya uzanabilir. Oturum maliyetini her dakikaya yeniden yazmayın.
- Realtime Mini seslendirmesinde aynı yanıtın metin ve ses birimleri ayrı toplanır. Önbellek isabeti bildirildiyse girdi toplamının içinde kalır. Fiyatta önbellek indirimini varsaymayın. Ses çözümlemede süre varsa saniyenin üçte biri, yoksa türetilmiş süre veya dosya ölçüsü kullanılır. Web aramasında yalnız tekil tamamlanmış araç kimlikleri sayılır. Belirsiz sayı boş kalır.
- Tahta sesi sunucunun imzaladığı kayıtla, podcast sesi doğrulanmış bölümün tahsilat kaydıyla, video sesi üretimin rezervasyonuyla ilişkilendirilir. Eski kanıtsız içerik, hazır ünite, ön hazırlık, teknik iş, hediye, muafiyet ve QA ayrı kalır. Tekrar dinlenen önbellek yeni üretim sayılmaz. Arşivde tutar veya zaman benzerliğinden öğrenciye gider atanmaz.
- Sağlayıcı kimliği dönmediyse kaydın yerel kimliği yalnız o denemede geçerlidir. Aynı dış isteği daha sonra kesin eşleştirmeye yetmez. Ham metin, ses, sağlayıcı anahtarı, istek kimliği veya kullanıcı kimliği rapora çıkmaz.

## Mutabakat dosyası nasıl hazırlanır?

1. Yetkili finans ortamında [okuma sorgusunu](k094-mutabakat.sql) çalıştırın. Aynı işlemin tüm hareketlerini birlikte değerlendirin. Dönem giderini her satırın `items[].utc` zamanına göre başlangıç dahil, bitiş hariç kesin UTC aralığında toplayın. Kredi, iade ve nominal hak işlem düzeyindedir. Kalemleri açtıktan sonra bunları yeniden toplamayın.
2. Aynı hesap, proje, hizmet sınıfı, UTC aralığı ve para birimi için sağlayıcının kullanım dökümünü ve nihai gider belgesini alın. Model, kullanım türü, girdi, önbellek alt kümesi, çıktı, süre ve araç sayısını ayrı karşılaştırın. Varsa istek ve yanıt kimliklerini yalnız güvenli ortamda [hesaba bağlı özet](../src/lib/billing/usage-meter.ts) ile eşleştirin. Kimliksiz toplamlarda sadece grup düzeyinde karşılaştırın. Ortak gideri birden çok öğrenciye tam tutarıyla yüklemeyin. QA öğrenci sesi ve yanıtı yeniden yazıya çevirme ayrı test giderleridir.
3. `known_usd` yalnız fiyatlanabilen kısmın tahminidir. Bilinmeyen bileşen varsa `estimate_usd` boş kalır. `provider_invoice_usd` her zaman boştur. Fatura ayrı kaynaktan gelir. Olay eksikliği, iptal, ağ kaybı, sıfır kredi veya başarısızlık ücretsiz kullanım kanıtı vermez. `budgeted_completion` teslimi, nakit ödemeyi veya kârı doğrulamaz.
4. İsteğe bağlı [ölçüm alanı](review/sql/20261229140000_usage_metering.sql) ayrıca incelenmeli ve yetkilendirilmelidir. Uygulanmadı. Eski şemada sınırlı olay kaydı sürer. Geçmiş eksikler geriye dönük doldurulmaz. Yarım kalan süreçler, yazılamayan kayıtlar ve sağlayıcı dökümünde kalem kimliği bulunmayan giderler ayrıca incelenir.

### Eksik eşleşmeler

`reconciliation` ile `funding` ayrı okunur. `matched` yalnız aynı hesaptaki işlem bağını gösterir. `usage_only` kullanım giderini korur. `credit_only` geçerli işlem kimliğindeki olay eksikliğini, `unlinked_debit` güvenli bağ kurulamayan kesintiyi ayrı gösterir. İkincisinde net kredi belirsizdir. Kredi kaydından model kullanıldığı sonucunu çıkarmayın. Yalnız kredi olan satırlarda kalemler boş, tahmini maliyet NULL kalır. Bunları `items` açılımıyla kaybetmeyin. İnceleme için `first_debit` zamanını kullanın. `delivery_status` bu raporda daima doğrulanmamıştır. Teslimi ürünün sahiplik ve kayıt kanıtıyla ayrıca doğrulayın.

## İki bağımsız finans koşulu

Aynı sürümde ücretli dönemin vergi sonrası net kârı / pozitif net satışları en az %25 olmalı. Web, iOS ve Android için haftalık 350, aylık 600, Sigma 2.200, ek 200 ve ek 600 kredilik hakların her birinde V1 ile izin verilen en pahalı tam kullanımın net sonucu en az sıfır olmalı. Reklam fiyatı yerine gerçekleşen satış, iade, indirim, vergi, kur, mağaza ve ödeme kesintisi, sağlayıcı faturası, altyapı ve dağıtılan diğer giderler gerekir. Dönem ve ek kredi havuzlarından hangi hakkın satın alındığı veya hediye olduğu tek başına çıkmaz. Hak kaynağı satış kayıtlarıyla doğrulanmalıdır.

[Kontrol](../scripts/release-acceptance.mjs) aynı SHA için `invoicesVerified`, `paidNetSalesVerified`, `providerCostsReconciled`, `afterTaxNetMarginVerified`, yuvarlanmamış `netMarginPct` ve `fullUseReview` içinde `sha`, `tariff=v1`, 15 ayrı `channel, slug, credits, allCostsAllocated, netSign` sonucu ister. Bunlar yetkili incelemenin beyanıdır. CI faturayı kendisi okuyamaz. Eksik satır, tahsis edilmemiş maliyet, yanlış hak veya zarar yayını durdurur. CI'ya ham satış ve fatura satırları verilmez.

## Çevrim dışı kanıt

[PostgreSQL deneyi](../tests/local/k094-reconciliation.sql) iki sentetik hesapta 19 maliyet bileşeni, 14 grup, üç belirsiz ölçüm ve iki geçerli V1 dakikasında 30 kredi doğruladı. Tek Realtime yanıtında iki bileşenin yapay toplamı 0,10 USD. Aynı oturum etiketini taşıyan hatalı anahtar, hediye ve QA bu tutara girmedi. Eski şemada 19 bileşen korundu, doğrulanmış dakika ve fatura üretilmedi. Deney geçici tablolarda geri alındı.

[İstek ve akış testleri](../tests/unit/k094-meter.test.ts), [SDK ve hata tekrarı](../tests/unit/usage-attribution.test.ts), [ortak analiz](../tests/unit/shared-analysis-revision.test.ts) ve [yayın koşulları](../tests/unit/release-acceptance.test.ts) yapay verilerle çalıştı. Gerçek model veya cihaz kabulü açık.

[31 Aralık tekrarı](kanit/2026-12-31-podcast-85/README.md) önceki 14 kullanım grubunu ve ayrıca bir bağsız kesintiyi korudu. Bağımsız podcast örnekleri eklenince 24 kullanım bileşeni, 20 farklı işlem satırı çıktı. Üç podcast kesintisinden kullanım verisi eksik olan artık kaybolmuyor.
