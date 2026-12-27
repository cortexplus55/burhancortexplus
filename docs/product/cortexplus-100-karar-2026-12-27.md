# CortexPlus · 100 ürün kararı ve mevcut uygulama

27 Aralık 2026 · [İncelenen sürüm 44ddde55e9](https://github.com/cortexplus55/burhancortexplus/commit/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a) · [#939](https://github.com/cortexplus55/burhancortexplus/pull/939)

## 100 · C · Önce karşılaştır, sonra geliştir

Önce 99 kararı tek bir belgede koru. Mevcut uygulamayla tek tek karşılaştır. Çalışan davranışı ve onaylı tasarımları koruyarak eksikleri on aşamada önceliklendir. Yayın kararını ayrıca al.

**99 ürün kararı** için 270 kod, test ve iş akışı bağlantısı ile 99 kabul senaryosu var. **54 dosyada 634 testin tamamı geçti.** 99 kararın her biri birden fazla koşul içeriyor. Hiçbir kararın tüm koşulları için yeterli kanıt toplanmadı. Bu sayılardan ürünün hazır olma yüzdesi çıkarılamaz.

| Durum | Karar sayısı | Ölçüt |
|---|---:|---|
| Mevcut ve doğrulanmış | 0 | Kararın tüm şartları için karşılık ve yeterli kanıt var. |
| Mevcut ancak geliştirilmesi gerekiyor | 90 | Çalışan bir parça var. Kalan şartlar eksik veya doğrulanmayı bekliyor. |
| Eksik veya hatalı | 7 | İstenen ana davranış incelenen yolda bulunamadı veya tersine işliyor. |
| Henüz doğrulanmamış | 2 | Belirleyici kanıt için cihaz ya da hizmet tarafında ölçüm gerekiyor. |

## Yönetici özeti

### Çalışanları koru

Denemede geçersiz anahtar ilk şıkka indirgenmiyor. İtiraz eski çift anahtarı geri getirmiyor ve kazanılmış puanı düşürmüyor. “Bilmiyorum” satırı yeşil işaret almıyor. Sesli soru-cevapta “devam” öğrenci yanıtı sayılmıyor. Bunlar sınanmış alt davranışlar.

### Önce kayıp riskini kapat

85 numaralı kararla mevcut belge silme yolu çelişiyor. Bağlı çalışmalar için kalıcı silme uyarısı var ve temizlik hemen başlatılıyor. Geri alma sağlanmadan toplu silme denenmemeli. Sesin saklanması ve yedekten dönüş için gerçek kayıt kullanmadan kanıt toplanmalı.

### Mobilde ilk düzeltme

Ortak görünümde tema, klavye ve alt menü davranışını düzelt. Daha önce bildirilen cevap inceleme, eğitmen paneli ve podcast ekranlarını gerçek öğrenci akışıyla karşılaştır. Kritik görsel taşma yalnız rapora yazıldığında yayın kendiliğinden durmuyor.

### Ardından ilk dersi birleştir

Hedefi ilk soruya taşı. Sabit fizik örneğini öğrencinin hedefine bağla. Örnek ders, plan, kayıt ve plana geri dönüşte bağlamın kaybolmadığını iki öğrenme yolunda da kanıtla.

## Önce incelenecek dokuz karar

| Karar | Durum | Temel ihtiyaç |
|---|---|---|
| 29 | Eksik veya hatalı | Deneme incelemesinden soruya bağlı Bilge ve tahta |
| 55 | Eksik veya hatalı | Dil çalışmasında seviyeye uygun rol canlandırma |
| 56 | Eksik veya hatalı | Dil pratiğinde doğru zamanda düzeltme |
| 58 | Eksik veya hatalı | Öğrencinin kod yazıp çalıştırdığı düzenleyici |
| 60 | Eksik veya hatalı | Zamanla değişen, etkileşimli tarih haritası |
| 85 | Eksik veya hatalı | Belgeyi çalışmalardan ayırma ve 30 gün geri alma |
| 86 | Eksik veya hatalı | Belgede değişen sayfaları ayrı güncelleme |
| 84 | Kanıt bekliyor | Ham sesin tüm hizmetlerde saklanma ve silinme durumu |
| 98 | Kanıt bekliyor | Düşük donanımlı telefonda hız ve pil ölçümleri |

## Denetim kapsamı

- Her satırda öğrencinin görmesi gereken davranış, incelenen sürümde karşılığı, kaynak bağlantısı ve önerilen kabul senaryosu yer alır. Karar metinleri ürün dilinde özetlendi. Senaryolardaki örnek süreler ve sayılar yalnız o denemeyi tarif eder.
- Karar 100 çalışma yöntemini belirler. Durum sayımına yalnız 1–99 girer. Bir bileşenin bulunması, cihazda ve tüm koşullarda çalıştığını göstermez. Tam doğrulama için aynı karardaki tüm koşulların kanıtı gerekir.
- İncelenen ana dal ve cortexplus.app için yayın kaydı aynı kod sürümünü gösterdi. Bu eşleşme özellik anahtarlarının açık olduğunu, mağaza sürümlerinin aynı olduğunu veya 150 ekranın birebir göründüğünü kanıtlamaz.
- Bu inceleme kaynak kodu, otomatik testler ve mevcut yayın kayıtlarıyla sınırlı. Canlı öğrenci hesabında işlem, geçmiş puan düzeltmesi, veri silme, ödeme, ses saklama incelemesi, gerçek yedekten geri yükleme ve fiziksel Android veya iPhone testi yapılmadı.

## Uygulamada korunacak kurallar

- Onaylanan öğretmen yüzü, krem kareli Canlı Defter, tipografi, gezinme, kartlar ve renk dili korunur. Yeni davranış mevcut ekrana bağlanır. Görsel değişiklikler otomatik kabul edilmez.
- Önce hedefe uygun ücretsiz örnek gelir. İsteğe bağlı seviye tespiti daha sonra sunulur. Öğrencinin verdiği bilgi tekrar sorulmaz. Sınavsız öğrenme yolunda sınav tarihi zorunlu olamaz.
- Bas konuş başlangıç tercihidir. Sürekli dinleme ayarlarda kalır. Bekleme ve düşünme harcama oluşturmaz. Çalışma süresi ve kredi aynı olaylarla sınanır.
- Tek seçimli soruda iki doğruyu göstermek veya ilk şıkkı keyfî seçmek kabul edilmez. Soru geçersizse incelemeye ayrılır. Geçmiş puan yalnız öğrenci lehine güncellenebilir. Eski 31 kayıt ve daha önce puanlanmış 27 kayıt için canlı sonuç bu denetimde tekrar sorgulanmadı.
- Deneme ve geliştirme ayrı ortamda yapılır. Kullanıcı verisi, fiyat, kredi politikası ve açık özellikler korunur. Yeni özellikler başlangıçta kapalı tutulur. Net kâr hedefi en az %25. Gerçekleşen kârlılık bu incelemede hesaplanmadı.
- Her değişiklikte işlev testi, 360 ve 390 pikselde eski ve yeni gerçek ekran karşılaştırması, dar ve geniş ekran kontrolü, fiziksel Android ve iPhone kabulü ayrı raporlanır. Açık kritik hata varsa yayın durur. Birleştirme, veri değişikliği ve yayın için ayrıca ürün sahibi onayı gerekir.

## On aşamalı çalışma sırası

Birinci aşama bu belgedir. Diğer aşamalar için belirtilen bağlantılar ve kabul ölçütleri plan niteliğindedir. Her karar birincil uygulama aşamasında listelenir. Veri kaybı riski taşıyan bulgular ilgili işlemden önce ele alınır.

| Sıra | Aşama | Kararlar | Tamamlama ölçütü |
|---|---|---|---|
| 1 | Mevcut sistemin kapsamlı denetimi | 100 | Her kararı kaynağa ve kabul senaryosuna bağla. Eksik kanıtı işaretle. |
| 2 | Ortak tasarım ve mobil ekran altyapısı | 20, 71, 72, 73, 74, 75, 76, 77, 78, 99 | Onaylı görünümde tema, klavye ve alt çubuk çakışmalarını gider. |
| 3 | İlk kayıt ve kişiselleştirme | 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 36, 37, 38, 39 | İki yolda da hedeften örnek derse, hesaba ve doğru plana dönüşü kanıtla. |
| 4 | Bilge ve interaktif öğrenme motoru | 5, 12, 13, 14, 15, 16, 17, 18, 19, 40, 41, 45, 51, 52, 53, 61, 62, 63, 64, 87 | Öğrenci yanıtı, ipucu, bekleme, kalan kredi ve geri dönüşü birlikte sına. |
| 5 | Sınavlar, soru kalitesi ve değerlendirme | 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 42, 43, 44 | Tek doğruyu, yazılı puanını, itirazı ve eksik çalışmasını uçtan uca doğrula. |
| 6 | Podcast, defter, kartlar ve kütüphane | 46, 47, 48, 49, 50, 79, 80, 86, 88, 89, 90 | Kaynağı, oynatma konumunu ve çevrimdışı ilerlemeyi koru. |
| 7 | Dinamik öğrenme stüdyoları | 54, 55, 56, 57, 58, 59, 60 | Araçları ortak derste aç. Sonucu ve erişilebilir alternatifi doğrula. |
| 8 | Abonelik, kredi ve maliyet optimizasyonu | 65, 66, 67, 68, 69, 70, 94 | Ödeme ve iadeyi test hesabında doğrula. Net marjı gerçek giderlerle ölç. |
| 9 | Yönetim, güvenlik ve performans | 81, 82, 83, 84, 85, 91, 93, 95, 96, 98 | İzin, silme, yedek, cihaz devri ve hız için ayrı kanıt topla. |
| 10 | Uçtan uca öğrenci deneyimi ve yayın testleri | 92, 97 | Gerçek Android ve iPhone sonuçlarını sun. Kritik açıkları kapat ve yayın onayını ayrıca al. |

## CortexPlus V2 · 150 tasarım tercihi

Bu diziler tasarım seçimini gösterir. Karar numaralarıyla ilişkili değildir. Her satırdaki ilk harf soldaki ilk ekran numarasına aittir. 72 A, 12 B ve 66 C seçildi. Seçimlerin kodda veya canlıda aynı göründüğünü kanıtlamak için ayrıca görsel karşılaştırma gerekir.

| Ekranlar | Sırayla seçilen tasarımlar |
|---|---|
| 001–010 | `ACAAAAAAAA` |
| 011–020 | `CAACACCCCB` |
| 021–030 | `AAACAAACCB` |
| 031–040 | `BAAAAAACCB` |
| 041–050 | `CABBCAACAC` |
| 051–060 | `AACAACCCBC` |
| 061–070 | `ACACAAAAAA` |
| 071–080 | `ABACBACBAC` |
| 081–090 | `CCACCAACCC` |
| 091–100 | `CCCCCCACCC` |
| 101–110 | `CCAAAAAACC` |
| 111–120 | `AAAACCCCAA` |
| 121–130 | `CACCCCCACA` |
| 131–140 | `CACBAAACBA` |
| 141–150 | `CACCCCAAAC` |

## 99 karşılaştırma

Kabul senaryoları yapılacak kontrolleri anlatır. Bu turda çalıştırılan otomatik testler en sonda ayrıca listelendi.

### 01 · İlk karşılaşma

**Seçim B** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

Kayıttan önce öğrencinin hedefini öğren. Hedefine göre yaklaşık 30 saniyelik ücretsiz ve etkileşimli bir Bilge dersi sun. Kayıt adımını bu deneyimin ardından göster.

**Mevcut durum** — Hesap açmadan örnek ders görülebiliyor. Ancak önce karşılama ve ad adımları geliyor, örnek ders hedefe göre seçilmiyor.

**Kabul senaryosu** — Temiz kurulumda öğrenci ilk adımda hedefini seçsin, o hedefe uygun örnek dersi görsün ve ancak sonrasında hesap açma seçeneği çıksın.

[first-run.ts · 481](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/platform/first-run.ts#L481) · [native-first-run.tsx · 888](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/native/first-run/native-first-run.tsx#L888) · [mobil-ilk-acilis-v2.test.tsx · 77](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-ilk-acilis-v2.test.tsx#L77)

### 02 · İki öğrenme yolu

**Seçim A** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

İlk seçim yalnızca “Sınava hazırlanıyorum” ve “Bir konuyu öğrenmek istiyorum” olsun. İkinci yol sınav bilgisi istemeden ilerlesin.

**Mevcut durum** — Sınava hazırlanma ve konu öğrenme yolları var. Hedef ekranında iki ana seçenek yerine beş ayrı seçenek gösteriliyor.

**Kabul senaryosu** — İlk ekranda yalnızca “Bir sınava hazırlanıyorum” ve “Bir konuyu öğrenmek istiyorum” seçenekleri görünsün ve her biri kendi akışını açsın.

[first-run.ts · 126](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/platform/first-run.ts#L126) · [native-first-run.tsx · 953](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/native/first-run/native-first-run.tsx#L953)

### 03 · Sınav türü

**Seçim A** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

Sınav yolunda okul veya üniversite ders sınavı ile merkezî sınavı ayır. Bir sonraki soruyu seçime göre değiştir.

**Mevcut durum** — Okul, üniversite ve merkezî sınav grupları aynı hedef listesinde. Önce okul sınavı ile merkezî sınav arasında seçim yaptıran bir adım yok.

**Kabul senaryosu** — Sınavı seçen öğrenciye önce iki yol sunulsun. Okul sınavlarında yazılı ve vize seçenekleri, merkezî sınavlarda YKS ve KPSS gibi sınavlar açılsın.

[first-run.ts · 127](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/platform/first-run.ts#L127) · [first-run.ts · 141](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/platform/first-run.ts#L141) · [native-first-run.tsx · 953](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/native/first-run/native-first-run.tsx#L953)

### 04 · Hedefi doğal dille anlatma

**Seçim B** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

Öğrenci hedefini yazarak veya konuşarak anlatabilsin. Verdiği bilgileri tanı, yalnız eksik kalan bilgiyi sor ve düzeltmesine izin ver.

**Mevcut durum** — İlk açılışta sınıf ve sınav bilgileri sabit seçeneklerden alınıyor. Sonradan yazıyla konu girilebiliyor ancak ilk adımda sesli veya yazılı anlatımdan bilgi çıkarıp yalnızca eksikleri sorma akışı görünmüyor.

**Kabul senaryosu** — “10. sınıf fizik yazılıma çalışıyorum” ifadesini hem sesle hem yazıyla dene. Sınıf, ders ve sınav türü tekrar sorulmasın, eksik bilgi varsa yalnızca o sorulsun.

[first-run.ts · 141](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/platform/first-run.ts#L141) · [first-screen.ts · 45](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/mobile/first-screen.ts#L45) · [exam-create-chat.tsx · 168](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-create-chat.tsx#L168)

### 05 · Ücretsiz örnek ders

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Önce denetlenmiş ders havuzuna bak, eşleşme yoksa hazırla. Ses, tahta, örnek, tek soru ve kişisel geri bildirim bir arada olsun. Bekleme süreden veya krediden düşmesin.

**Mevcut durum** — Kayıtsız dersin soru, ipucu ve yeniden deneme adımları çalışıyor. İçerik sabit bir fizik örneğiyle sınırlı, öğrencinin konusuna göre örnek seçilmiyor veya üretilmiyor.

**Kabul senaryosu** — Hazır örneği olan ve olmayan iki konuda yaklaşık 30 saniyelik sesli tahta anlatımı, soru ve dönüt gösterilsin. İlkinde onaylı örnek seçilsin, ikincisinde yenisi üretilsin ve beklerken kredi harcanmasın.

[first-lesson-preview.tsx · 11](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/native/first-run/first-lesson-preview.tsx#L11) · [first-lesson-preview.tsx · 104](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/native/first-run/first-lesson-preview.tsx#L104) · [mobil-kayitsiz-ders.test.tsx · 54](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-kayitsiz-ders.test.tsx#L54)

### 06 · Kayıt öncesi plan

**Seçim B** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

Öğrenci kişisel planının önizlemesini görsün. “Ücretsiz planımı oluştur” seçimiyle kayda geçsin.

**Mevcut durum** — Örnek ders “Tanışmaya geç” ile bitiyor. Uzun akışta plan özeti var ancak örnek dersin hemen ardından kişiye özel plan ve tek kayıt düğmesi gelmiyor.

**Kabul senaryosu** — Örnek dersi bitiren öğrenciye hedefiyle uyumlu plan önizlemesi ve tek ana düğme gösterilsin. “Ücretsiz planımı oluştur” kayıt ekranını açsın.

[first-lesson-preview.tsx · 131](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/native/first-run/first-lesson-preview.tsx#L131) · [native-first-run.tsx · 1476](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/native/first-run/native-first-run.tsx#L1476) · [first-run.ts · 481](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/platform/first-run.ts#L481)

### 07 · Hesap açma ve geri dönüş

**Seçim A** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

Android’de Google ve e-posta, iOS’ta Apple ve diğer uygun yöntemleri sun. Onayları ayrı al. Hedefi koru, plana dön ve 25 krediyi mevcut doğrulama koşullarıyla bir kez tanımla.

**Mevcut durum** — iOS’ta Apple, Android’de Google öne çıkıyor. E-posta seçeneği var. Sağlayıcıların tek menüde toplanması ve ilk plandan doğrulamaya kadar 25 kredinin yalnız bir kez verilmesi birlikte doğrulanmadı.

**Kabul senaryosu** — İki sağlayıcı açıkken Android’de Google ve e-posta, iOS’ta Apple ve “Diğer kayıt seçenekleri” görünsün. Onaylı kayıtta hedef ve plan korunsun, 25 kredi yalnızca bir kez verilsin.

[sign-in-providers.ts · 45](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/auth/sign-in-providers.ts#L45) · [native-first-run.tsx · 1973](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/native/first-run/native-first-run.tsx#L1973) · [mobil-ilk-acilis-v2.test.tsx · 582](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-ilk-acilis-v2.test.tsx#L582)

### 08 · Derse başlama

**Seçim B** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

Kayıttan sonra iki yol sun. Öğrenci “Ders notlarımı yükle” veya “Notum olmadan başla” ile devam etsin.

**Mevcut durum** — İlk çalışma ekranı önceki seçimleri kullanıyor. Dosya, kamera, hazır müfredat ve tek soru gibi seçenekler doğrudan gösterildiği için iki başlangıç eylemiyle sınırlı kalmıyor.

**Kabul senaryosu** — Kayıt sonrası ilk ekranda seçilen ders ve yalnızca “Ders notlarımı yükle” ile “Notum olmadan başla” görünsün. İki yol da aynı ders bilgisiyle ilerlesin.

[mobile-first-screen.tsx · 17](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/mobile/mobile-first-screen.tsx#L17) · [first-screen.ts · 16](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/mobile/first-screen.ts#L16) · [first-screen.ts · 30](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/mobile/first-screen.ts#L30)

### 09 · Birden fazla kaynak

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

PDF, slayt, fotoğraf ve kamerayı birlikte destekle. Yinelenen, okunamayan, çelişen veya ilgisiz içeriği ayır. Ders sırasını kur ve farklı sınavları karıştırma.

**Mevcut durum** — Birden fazla dosya seçilebiliyor, fotoğraflar sıralanabiliyor ve okunamayan dosyalar yeniden denenebiliyor. Karışık dosyaları derslere ayıran, çakışmaları ve çıkmış soruları birlikte gösteren bir inceleme adımı görünmüyor.

**Kabul senaryosu** — 5 PDF, 2 sunum ve 10 fotoğrafı birlikte yükle. Tekrarlar ayıklansın, başka dersler ve geçmiş sorular ayrı gruplansın, çelişkili ve okunamayan sayfalar işaretlensin.

[exam-create-wizard.tsx · 454](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-create-wizard.tsx#L454) · [exam-create-wizard.tsx · 1496](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-create-wizard.tsx#L1496) · [exam-create-wizard.tsx · 2120](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-create-wizard.tsx#L2120)

### 10 · Hazırlık sırasında kişiselleştirme

**Seçim D** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

Hazırlık arka planda sürerken tarih, günlük süre ve hedef notu sırayla ve isteğe bağlı sor. Öğrenci atlayabilsin, ayrılırsa hazır olduğunda haberdar olabilsin.

**Mevcut durum** — Okunan dosyalarla devam edilirken diğerleri arka planda işlenebiliyor. Kurulumda tarih ve hedef yüklemeden önce soruluyor, yükleme sırasında atlanabilen tek bir planlama adımı yok.

**Kabul senaryosu** — Dosyalar işlenirken sınav tarihi, günlük süre ve hedef soruları atlanabilsin. Başka ekrana geçildiğinde işlem sürsün ve plan hazır olduğunda tek bildirim gelsin.

[exam-create-wizard.tsx · 358](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-create-wizard.tsx#L358) · [exam-create-wizard.tsx · 2253](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-create-wizard.tsx#L2253) · [exam-prep-home.tsx · 974](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-prep-home.tsx#L974)

### 11 · Planı ilk kez görme

**Seçim B** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

Kapsamı, konu sayısını, tahmini süreyi ve ilk dersi tek ekranda özetle. Başlamak ve planı incelemek iki ana seçenek olsun.

**Mevcut durum** — Özette konu sayısı, günlük süre ve sınava kalan gün var. İlk ders arka planda hazırlanıyor ancak ders sayısı, toplam süre ve ilk ders adıyla birlikte iki açık seçenek sunulmuyor.

**Kabul senaryosu** — Bilinen bir planda ders sayısı, toplam saat, kalan gün, günlük dakika ve ilk ders adı doğru görünsün. “İlk derse başla” o dersi, “Planımı gör” tüm programı açsın.

[exam-create-wizard.tsx · 2562](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-create-wizard.tsx#L2562) · [exam-create-wizard.tsx · 2580](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-create-wizard.tsx#L2580) · [exam-create-wizard.tsx · 2594](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-create-wizard.tsx#L2594)

### 12 · Etkileşimli ders

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Öğretmen kısa bir giriş, krem kareli canlı tahta, örnek ve kavrama kontrolüyle ilerlesin. Öğrenci araya girebilsin. Bas konuş varsayılan olsun. Yazı, sessiz kullanım ve ayarlarda sürekli dinleme korunsun.

**Mevcut durum** — Sesli tahta soruda durabiliyor, adım adım derste çözümlü örnek ve bölüm kontrolü var. Bu parçaları öğrenciye göre uyarlayan ve aynı derste sesle araya girme ya da sessiz yazışma sunan tek akışı doğrulayamadım.

**Kabul senaryosu** — Ders somut bir örnekle başlasın ve sesli tahtadan çözüme, ardından kavrama sorusuna geçsin. Öğrenci bas konuşla veya sessizce yazarak araya girebilsin, yanıtına göre anlatım değişsin ve aynı anda en fazla iki ana eylem görünsün.

[board-player.tsx · 40](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/board/board-player.tsx#L40) · [exam-lesson-steps.tsx · 294](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-lesson-steps.tsx#L294) · [lesson.tsx · 39](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-node/lesson.tsx#L39)

### 13 · Gerçek soru ve cevap

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Konuya göre sözlü, yazılı, hesaplamalı veya senaryolu bir soru sor ve cevabı bekle. “Devam” başarı sayılmasın. “Bilmiyorum” ipucu açsın. Düşünmek ücretsiz olsun.

**Mevcut durum** — Sesli soru-cevapta “devam” yanıt sayılmıyor, “bilmiyorum” ipucu istiyor. Konuya göre soru biçimi seçimi, yalnızca kritik noktalarda soru sorulması ve beklerken kredi korunması bir arada doğrulanmadı.

**Kabul senaryosu** — Farklı konularda kısa yazılı, sayısal, hatırlama, senaryo ve karşılaştırma soruları uygun anlarda gelsin. Bir dakika düşünmek krediyi değiştirmesin, “devam” puan eklemesin, “bilmiyorum” ipucu versin.

[exam-voice-qa.ts · 19](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/exam-voice-qa.ts#L19) · [lesson.tsx · 38](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-node/lesson.tsx#L38) · [exam-voice-qa.test.ts · 9](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/exam-voice-qa.test.ts#L9)

### 14 · Yanlışı anlamak

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Hatalı adımı bul, açıklama biçimini değiştir ve yeniden denetle. İki denemeden sonra aynı soruda kilitlemeden konuyu tekrar sırasına al.

**Mevcut durum** — İlk yanlış tekrar sırasına alınıyor ve yanılgılar kaydedilebiliyor. Hatanın nedenine göre farklı örnekle ikinci deneme sunulması ve iki başarısız denemeden sonra ilerlenmesi tek bir kurala bağlı görünmüyor.

**Kabul senaryosu** — Aynı kazanımda iki kez yanlış yapan öğrenci ilk hatanın nedenine uygun yeni bir örnek görsün. İkinci hatadan sonra ders ilerlesin ve eksik, daha sonra farklı bir soruyla tekrar edilmek üzere kaydedilsin.

[exam-lesson-steps.tsx · 1758](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-lesson-steps.tsx#L1758) · [exam-lesson-steps.tsx · 2740](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-lesson-steps.tsx#L2740) · [misconceptions.ts · 14](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/node/misconceptions.ts#L14)

### 15 · Ders içinden komut verme

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Birden çok isteği ayrı adımlara böl. Kart veya podcast üretmeden önce maliyeti ve onayı göster. Öğrenciyi işlemden sonra derste kaldığı yere döndür.

**Mevcut durum** — Sesli kart isteği tanınınca işlem başlatılıyor ve konuşma turu bitiyor. Aynı cümledeki açıklama talebini de işleyip maliyeti onaylattıktan sonra derse dönme akışı görünmüyor.

**Kabul senaryosu** — Öğrenci bas konuşla “Anlamadım, bir de beş kart hazırla” desin. Açıklama verilsin, ücretli üretim onay beklesin, onayla kütüphaneye tam beş kart eklensin ve ders kesildiği yerden sürsün.

[voice-turn.ts · 406](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/tutor/realtime/voice-turn.ts#L406) · [voice-conversation.ts · 944](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/tutor/realtime/voice-conversation.ts#L944) · [use-teacher-deck.ts · 83](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/tutor/use-teacher-deck.ts#L83)

### 16 · Ders sonu

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Öğrenileni ve açık kalan noktayı tek kısa özette göster. İlerleme ve iki dakikalık eksik tamamlama dışında ana işlem ekleme.

**Mevcut durum** — Ders sonunda tekrar edilecekler gösterilebiliyor ve sınava girmek zorunlu değil. Ana düğme sıradaki adıma götürüyor, öğrenilenlerin yanında eksiklere özel iki dakikalık pekiştirme sunulmuyor.

**Kabul senaryosu** — İki kazanımdan birinde zorlanan öğrenci ders sonunda öğrendiği ve tekrarlayacağı konuları ayrı görsün. “Eksiklerimi pekiştir · 2 dk” ve “Sonraki ders” çalışsın, sınav zorunlu olmasın.

[result.tsx · 213](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-node/result.tsx#L213) · [result.tsx · 237](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-node/result.tsx#L237) · [ders-sonu-testi.test.tsx · 26](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/ders-sonu-testi.test.tsx#L26)

### 17 · Eksiği giderme

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Eksik için kısa bir örnek, farklı bir soru ve gerekirse ön koşul sun. İlk düzeltme derse dahil olsun. Kısmen öğrenileni ertesi gün yeniden ele al.

**Mevcut durum** — Bazı yanılgılarda iki dakikalık ücretsiz tekrar öneriliyor. Her eksikte ilk turun ücretsiz olması ve kısmi başarıda ertesi güne tekrar konması doğrulanmadı.

**Kabul senaryosu** — İlk iki dakikalık turda kredi değişmeden farklı bir örnek ve kontrol sorusu sunulsun. Başaran ilerlesin, kısmen başaranın yarınki planına tekrar eklensin, temel eksiği olan öğrenci önce eksik temeli çalışsın.

[mastery-policy.ts · 324](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/mastery-policy.ts#L324) · [session-engine.ts · 766](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/adaptive/session-engine.ts#L766) · [faz4-akilli-kavrama.test.ts · 126](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/faz4-akilli-kavrama.test.ts#L126)

### 18 · Ertesi gün dönüş

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Tek bir kişisel sonraki adım ve bugünün planını göster. Tamamlanan öneriyi kaldır ve sıradakini güncelle.

**Mevcut durum** — Günlük planlayıcı zayıf konuları ve zamanı gelen tekrarları alabiliyor. Mobil ana ekran seçili hazırlığın sıradaki adımına odaklanıyor ve günlük plana ayrı bir geçiş sunmuyor.

**Kabul senaryosu** — Dün zorlanılan bir konu varken ertesi gün ana ekranda tek öncelikli görev, “Çalışmaya başla” ve “Bugünkü planımı gör” görünsün. Görev bittiğinde öneri güncellensin.

[daily-planner.ts · 386](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/adaptive/daily-planner.ts#L386) · [mobile-home.tsx · 33](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/mobile/mobile-home.tsx#L33) · [mobile-home.tsx · 238](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/mobile/mobile-home.tsx#L238)

### 19 · Birden fazla hedef

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Sınav tarihi, unutma, konu açığı ve kullanılabilir zamana göre hedeflere pay ayır. Kaçan işleri yığma. Öğrencinin önceliği değiştirmesine izin ver.

**Mevcut durum** — Öğrenci mobilden sınav değiştirebiliyor. Günlük süre sınırı tek hazırlık için uygulanıyor, birden çok sınavı ortak süreye göre önceliklendiren dağılım görünmüyor.

**Kabul senaryosu** — İki sınavı olan öğrencinin süresini 60 dakikadan 20 dakikaya indir. Tarih, eksikler ve unutma riskiyle seçilen işler toplam 20 dakikayı aşmasın, ertelenen işler tek güne yığılmasın ve öğrenci ücretsiz ders değiştirebilsin.

[mobile-home.tsx · 103](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/mobile/mobile-home.tsx#L103) · [daily-planner.ts · 97](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/adaptive/daily-planner.ts#L97) · [daily-planner.ts · 388](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/adaptive/daily-planner.ts#L388)

### 20 · Bugünün planı

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 2 · Mobil tasarım

İlerleme halkasıyla süreli bir günlük liste sun. Sıra ve süre düzenlenebilsin. Tamamlanan adımlar katlansın.

**Mevcut durum** — Ana ekrandaki halka hazırlık veya ders ilerlemesini gösteriyor. Günlük dakika ayarı ayrı bir ekranda ve günlük görevleri sıralayıp tamamlananları katlayan bir görünüm yok.

**Kabul senaryosu** — Dört günlük görevden biri bitince halka dörtte bir ilerlesin ve biten görev katlansın. Öğrenci süreyi ve sırayı değiştirip ekrandan çıktığında seçimleri korunsun, devam düğmesi yeni sıradaki işi açsın.

[mobile-home.tsx · 182](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/mobile/mobile-home.tsx#L182) · [mobile-home.tsx · 34](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/mobile/mobile-home.tsx#L34) · [exam-prep-settings-panel.tsx · 154](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-prep-settings-panel.tsx#L154)

### 21 · Denemenin zamanı

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Başlangıç tespiti, mini deneme, gerçek prova, eksik tamamlama ve son provayı ihtiyaca göre öner. Denemeyi zorunlu geçiş yapma.

**Mevcut durum** — Planda tanı, test, eksik kapatma ve deneme aşamaları tanımlı. Kısa takvimde son güne de ders ve genel deneme konabiliyor, son günün tekrara ayrılması güvence altında değil.

**Kabul senaryosu** — Tanı testini atlayan öğrenci yalnızca çalıştığı konulardan mini deneme görsün. Gerçek biçimli deneme sınavdan önce yapılsın, yanlışlara göre pekiştirme eklensin ve son gün kısa tekrara ayrılsın.

[exam-plan-phases.ts · 31](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/exam-plan-phases.ts#L31) · [exam-schedule-v2.ts · 786](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/exam-schedule-v2.ts#L786) · [exam-schedule-v2.ts · 1127](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/exam-schedule-v2.ts#L1127)

### 22 · Sınava uygun soru hazırlama

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

İzinli kaynaktan öğretmenin soru tarzını ve dağılımını çıkar. Gerekirse not veya resmî biçimi kullan. Soru sayısı değişebilsin. Her tek seçimli soru özgün ve tek doğru cevaplı olsun.

**Mevcut durum** — Geçmiş sınavların konu ağırlığı ve soru tarzı kullanılabiliyor, çoktan seçmeli sorularda tek anahtar kontrolü var. Geçmiş sınavı örnek alan mod 20 soruya sabitleniyor.

**Kabul senaryosu** — Geçmiş sınavdan kopyasız sorularla yeni deneme oluşturulsun. Özel denemede sayı ve süre değiştirilebilsin, resmî sınavda biçim korunsun ve birden fazla doğru şıkkı olan soru yayımlanmasın.

[mock-exam-setup.tsx · 842](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/mock-exam-setup.tsx#L842) · [create.ts · 252](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/mock-exam/create.ts#L252) · [deneme-tek-anahtar.test.ts · 5](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/deneme-tek-anahtar.test.ts#L5)

### 23 · Prova ve öğrenme

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Gerçek provada süre işlesin ve yardım kapansın. Öğretici mod süresiz ve ipuçlu olsun, tahmini etkilemesin. Dijital çözüm ve kâğıda basıp fotoğrafla gönderme desteklensin.

**Mevcut durum** — Süreli ve yardımsız deneme uygulamada veya fotoğrafla teslim edilen kâğıtta çözülebiliyor. Aynı kurulumda anında dönüt veren ve sonucu sınav tahmininden dışlayan ayrı bir pratik seçimi görünmüyor.

**Kabul senaryosu** — Uygulamada ve kâğıtta varsayılan sınav süreli ve yardımsız olsun, açıklama bitince açılsın. Yardımlı pratikte anında dönüt verilsin, sonuç puan tahminini etkilemesin ve fotoğraflar okunabilsin.

[mock-exam-setup.tsx · 488](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/mock-exam-setup.tsx#L488) · [mock-exam-setup.tsx · 526](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/mock-exam-setup.tsx#L526) · [paper-exam-runner.tsx · 266](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/paper-exam-runner.tsx#L266)

### 24 · Soru ekranı

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Tek soruya odaklan. Soru haritası, işaretleme, elle geçiş ve çevrimdışı kayıt sun. Yazılı soruda klavye, ses ve fotoğrafı sınav kuralları içinde destekle.

**Mevcut durum** — Denemede tek soru, süre, soru haritası ve otomatik taslak kaydı var. Açık uçlu yanıtta metin ya da sayı giriliyor, soru başına fotoğraf veya ses ekleme seçeneği görünmüyor.

**Kabul senaryosu** — Telefonda bir soruyu işaretle ve bağlantıyı kesip sayfayı yenile. Yanıt ve sıra korunsun, izin verilen açık uçlu soruya metin, fotoğraf veya sesle cevap verilebilsin.

[exam-runner.tsx · 209](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-runner.tsx#L209) · [exam-runner.tsx · 478](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-runner.tsx#L478) · [exam-runner.tsx · 627](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-runner.tsx#L627)

### 25 · Teslim

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Bitirmeden önce boş ve işaretli soruları göster. Süre biterse mevcut yanıtları koru. Bağlantı dönünce sınavı yalnız bir kez teslim et.

**Mevcut durum** — Bitirme penceresi boş ve işaretli soru sayılarını gösteriyor. Soru numaralarını ve yalnız bu sorulara dönme seçeneğini sunmuyor.

**Kabul senaryosu** — 2 ve 5 boş, 5 ve 8 işaretliyken özette kalan süre ve üç farklı numara görünsün. Sadece bu sorulara dönülsün, süre çevrimdışıyken dolarsa bağlantı gelince tek teslim yapılsın.

[exam-runner.tsx · 321](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-runner.tsx#L321) · [exam-runner.tsx · 392](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-runner.tsx#L392) · [exam-runner.tsx · 752](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-runner.tsx#L752)

### 26 · Sonuç özeti

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Puanı halkada, doğru, yanlış, boş ve kısmi başarıyı kısa bir özette göster. Öğrenci yanıtları inceleyebilsin veya eksiklerine geçebilsin.

**Mevcut durum** — V2 sonuç ekranında puan ve renkli bir çubuk var. Tek ana düğme sonuca göre değişiyor, inceleme ve eksik çalışma seçenekleri birlikte sunulmuyor.

**Kabul senaryosu** — Bir doğru, bir kısmi, bir yanlış ve bir boşla denemeyi bitir. Puan halkası, dört sayı, kısa değerlendirme ve iki ayrı işlem tek ekrana sığsın, ayrıntılar istenince açılsın.

[sonuc/page.tsx · 233](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/deneme-sinavlari/%5BprepId%5D/sonuc/page.tsx#L233) · [sonuc/page.tsx · 389](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/deneme-sinavlari/%5BprepId%5D/sonuc/page.tsx#L389) · [sonuc/page.tsx · 410](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/deneme-sinavlari/%5BprepId%5D/sonuc/page.tsx#L410)

### 27 · Cevap inceleme

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Zayıf sorulardan başlayarak bir seferde tek soruyu göster. Tek geçerli doğruyu, öğrencinin yanıtını ve açıklamayı ayır. Harita, filtre ve Bilge desteği sun. Hatanın nedenini varsayma.

**Mevcut durum** — Özet ve tüm şıklar görünümünde doğru cevap bir kez gösteriliyor. İnceleme doğrudan açıldığında tüm sorularla başlıyor, yanlışlara öncelik vermek için bağlantıda filtre gerekiyor.

**Kabul senaryosu** — İncelemeyi filtresiz aç. Önce yanlış, kısmi ve boş sorular gelsin, her soruda seçim, tek doğru ve gerekçe görünsün. Bilge, sonraki soru, harita, tüm şıklar ve itiraz aynı soruyu korusun.

[exam-question-review-client.tsx · 428](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-question-review-client.tsx#L428) · [incele/page.tsx · 186](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/deneme-sinavlari/%5BprepId%5D/deneme/%5BexamId%5D/incele/page.tsx#L186) · [exam-review-focus.test.tsx · 50](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/exam-review-focus.test.tsx#L50)

### 28 · Yazılı yanıtın puanlanması

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Anlamı ve matematiksel adımları ölçütlere göre değerlendir. Aynı hatayı iki kez cezalandırma. “Bilmiyorum” yeşil görünmesin. Kırmızı kalem ayrıntıları isteğe bağlı açılsın.

**Mevcut durum** — Puanlama yönergesi eş anlamlı ifadeleri kabul ediyor ve puan ayrıntıları başlangıçta gizli. Testte “bilmiyorum” doğru işareti almıyor, tek hatanın birden çok ölçütten puan götürmediği doğrulanmadı.

**Kabul senaryosu** — İki eşdeğer çözüm aynı puanı alsın. Tek işlem hatası bir kez puan götürsün, kısmi çözüm kısmi puan alsın ve “bilmiyorum” sıfır puanla, yeşil işaret olmadan gösterilsin.

[open-grade.ts · 34](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/mock-exam/open-grade.ts#L34) · [exam-question-review-client.tsx · 153](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-question-review-client.tsx#L153) · [exam-review-focus.test.tsx · 13](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/exam-review-focus.test.tsx#L13)

### 29 · Soruyla birlikte öğretmen

**Seçim C** · Eksik veya hatalı · Aşama 5 · Sınav ve değerlendirme

Soruyu katlanabilir tutan tam ekran öğretmen ve tahta aç. Her sorunun konuşma geçmişini ayrı sakla. Geri dönünce öğrencinin yerini koru.

**Mevcut durum** — Deneme incelemesinde soru araçları açılıyor. Pratik ekranında eğitmen var, ancak incelemede soruya özel Bilge oturumuna, tahtaya ve konuşma geçmişine geçiş bulunmuyor.

**Kabul senaryosu** — İncelemedeki üçüncü sorudan Bilge’yi aç, soruyu küçültüp tahtada sesli açıklama al. Dördüncü soruda boş bir sohbet açılsın, geri dönünce üçüncü sorunun geçmişi ve inceleme sırası korunsun.

[exam-question-review-client.tsx · 454](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-question-review-client.tsx#L454) · [exam-question-review-client.tsx · 470](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-question-review-client.tsx#L470) · [exam-node-coach.tsx · 163](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-node-coach.tsx#L163)

### 30 · Yanlışlardan çalışma planı

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Aynı kavramdaki hataları birleştir. Boş bırakmada zaman ve bilgi nedenlerini ayır. Yeni bir soruyla kontrol et. Şimdi başlama veya plana ekleme sun.

**Mevcut durum** — Deneme sonrasında en fazla iki konu için odaklı pratik ekleniyor. Eksikleri süre sorunlarından ayırıp konu grupları halinde şimdi veya daha sonra çalıştıran bir adım görünmüyor.

**Kabul senaryosu** — Üç konuya dağılan sekiz hatayı ve süre yüzünden boş bırakılan bir soruyu işle. Üç konu grubu ve ayrı bir süre uyarısı oluşsun, hemen başlatma ve erteleme sonrasında kısa ders ve yeni soruyla kontrol yapılsın.

[prep-writeback.ts · 184](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/mock-exam/prep-writeback.ts#L184) · [prep-writeback.ts · 216](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/mock-exam/prep-writeback.ts#L216)

### 31 · Yanlışlar defteri

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Yanlışları ve emin olunmayan doğruları kavrama göre grupla. Aralıklı ve farklı sorularla ücretsiz tekrar sun. Öğrenilenleri arşivle, iptal edilenleri dışarıda tut.

**Mevcut durum** — Defter geçersiz deneme sorularını eliyor ve üst üste iki doğruyla bir soruyu kapatıyor. Günlük tur sabit sorular kullanıyor, öğrenmenin yeni örneklerle doğrulandığı gösterilemedi.

**Kabul senaryosu** — Aynı konudaki yanlış, kararsız doğru ve iptal edilmiş soruları işle. İlk ikisi konu altında ayrı türlerde görünsün, iptal edilen dönmesin, kayıtlı tekrar ücretsiz olsun ve yeni örneklerle öğrenilen konu unutulunca yeniden açılsın.

[mistake-notebook.ts · 186](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/mistake-notebook.ts#L186) · [daily-drill.ts · 14](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/daily-drill.ts#L14) · [mistake-notebook.test.ts · 24](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mistake-notebook.test.ts#L24)

### 32 · Emin olunmayan doğru

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Öğrencinin işaretini ve geçmişini dikkate al. Yalnızca hızdan tahmin çıkarma. İsteğe bağlı farklı bir soruyla doğrula, sınav puanını değiştirme.

**Mevcut durum** — Ders ekranında öğrenci doğru cevabından emin olmadığını belirtebiliyor. Deneme tesliminde cevaplar, işaretler ve toplam süre var, soru başına tereddüt ve değişiklik geçmişi taşınmıyor.

**Kabul senaryosu** — İki doğru yanıt ver, ilkini hızlı işaretle ve ikincisinde seçimi değiştirip emin olmadığını belirt. Yalnız ikinci yanıt için yeni soruyla kontrol önerilsin ve puan değişmesin.

[lesson-revisit.tsx · 28](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/lesson-revisit.tsx#L28) · [exam-runner.tsx · 348](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-runner.tsx#L348) · [exam-runner.tsx · 369](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-runner.tsx#L369)

### 33 · Hazırlık düzeyi

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Yeterli veri oluşunca gelişim grafiği ve belirsizliği gösteren tahmin aralığı sun. İki ana işlemle sınırla.

**Mevcut durum** — Hazırlık yüzdesi, konu grupları ve yeterli yanıtta net aralığı gösteriliyor. Ana işlemin yanında iki ek düğme daha çıkabiliyor, her sınav için puan tahmini doğrulanmadı.

**Kabul senaryosu** — Veri eşiğinin altında puan tahmini gösterme. Eşiğin üstünde dayanağı açık bir aralık, konu bazında hazırlık ve en fazla iki işlem sun, aynı öğrencinin yeni sonuçlarıyla tahmini güncelle.

[exam-readiness-screen.tsx · 142](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-readiness-screen.tsx#L142) · [mastery-map.tsx · 518](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/level-check/mastery-map.tsx#L518) · [net-kpss-tahmini.test.ts · 22](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/net-kpss-tahmini.test.ts#L22)

### 34 · Son 24 saat

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Eksiklere göre kısa tekrar öner. 10, 30 veya 60 dakikalık plan ve podcast seçeneği sun. Kapatma tercihi ve sessiz saatlere uy.

**Mevcut durum** — Hızlı çalışma modunun eşiği iki gün ve kısa ders hedefi beş dakika. Son 24 saate özel 10, 30 veya 60 dakikalık tekrar seçimi bulunmuyor.

**Kabul senaryosu** — Sınava 25 ve 23 saat kala ekranı karşılaştır. Son gün 10, 30 ve 60 dakikalık seçeneklerde zayıf konular, unutulanlar, önemli formüller ve sesli tekrar süreye uysun, gece bildirim gelmesin.

[express-mode.ts · 16](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/express-mode.ts#L16) · [express-mode.ts · 18](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/express-mode.ts#L18) · [prep-express-card.tsx · 18](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/prep-express-card.tsx#L18)

### 35 · Sınav sonrası

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Gerçek sonuç ve izinli sınav analizi paylaşımı isteğe bağlı olsun. Tahminle karşılaştır, sonraki sınava uyarla. Erteleme ve arşivleme sun.

**Mevcut durum** — Gerçek not soruluyor, öğrenci yanıtı erteleyebiliyor ve hazırlık yüzdesini görebiliyor. İzinli sınav kâğıdı incelemesinin sonraki dönem planına nasıl yansıdığı doğrulanmadı.

**Kabul senaryosu** — Notu önce ertele, sonra gerçek notu girip sınav öncesi tahminle farkı gör. İzin verilen kâğıttan yalnız konu ve soru tarzı çıkarılsın, yeni döneme aktarılsın ve eski hazırlık arşivde açılsın.

[exam-result.ts · 152](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/exam-result.ts#L152) · [exam-result.ts · 188](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/exam-result.ts#L188) · [exam-result-card.tsx · 180](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-result-card.tsx#L180)

### 36 · Not olmadan ders

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

Onaylı müfredat ve güvenilir ek kaynaklardan başla. Genel planı açıkça belirt ve düzenlenebilir yap. Sonradan not eklenince ilerlemeyi koru.

**Mevcut durum** — Belgesiz kurulumda resmî müfredat veya ders adına göre sohbet seçilebiliyor. Okulun yayımladığı programın önceliği ve kaynak bulunamayınca genel programın açıkça belirtilmesi doğrulanmadı.

**Kabul senaryosu** — Bir okulda yayımlanmış ders programıyla, diğerinde kaynağı bulunamayan dersle PDF olmadan başla. İlkinde kaynak ve güncel kayıt kullanılsın, ikincisinde genel içerik etiketi ve düzenleme sunulsun. Sonradan eklenen not ilerlemeyi korusun.

[exam-create-wizard.tsx · 1875](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-create-wizard.tsx#L1875) · [exam-create-entry.tsx · 42](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-create-entry.tsx#L42) · [exam-catalog-pages.tsx · 155](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-catalog-pages.tsx#L155)

### 37 · Merkezî sınav seçimi

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

İlgili sınavları öne çıkar. Yazılı ve sesli aramada bulunamayan sınav için de öğrenciyi bekletmeden uygun bir başlangıç sun.

**Mevcut durum** — Resmî sınavlar sabit sırayla kartlarda listeleniyor ve dokununca ders seçimine geçiliyor. Bu adımda profile göre sıralama, metin araması ve sesli arama yok.

**Kabul senaryosu** — Ortaokul ve lise profillerinde uygun sınavlar önce gelsin, profili eksik öğrenci popüler sınavları görsün. Aynı sınav yazıyla ve sesle bulunup tek dokunuşta derslerine geçilebilsin.

[official-setup-flow.tsx · 351](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/official-setup-flow.tsx#L351) · [official-setup-flow.tsx · 358](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/official-setup-flow.tsx#L358) · [official-setup.test.ts · 16](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/official-setup.test.ts#L16)

### 38 · Seviye belirleme

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

Sonuç belgesini PDF veya fotoğrafla al ya da kısa, uyarlanan bir seviye çalışması öner. Atlanabilsin. Yetersiz veriden kesin düzey çıkarma.

**Mevcut durum** — Hızlı tarama atlanabiliyor ve ünite başına bir veya iki sorudan tahmini düzey çıkarılıyor. Bu adımda önceki denemenin PDF veya fotoğrafından net okuma seçeneği yok.

**Kabul senaryosu** — Aynı deneme sonucunu PDF ve fotoğraf olarak ayrı oturumlarda yükle, onaylanan netler eşleşsin. Belgesiz öğrenci taramayı çözebilsin veya atlayabilsin ve sonraki cevaplar seviyeyi güncellesin.

[official-setup-flow.tsx · 648](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/official-setup-flow.tsx#L648) · [official-setup-flow.tsx · 659](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/official-setup-flow.tsx#L659) · [official-setup-flow.tsx · 678](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/official-setup-flow.tsx#L678)

### 39 · Hedef puan ve sıralama

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 3 · İlk kayıt

Program, puan veya sıralamayı isteğe bağlı al. Resmî geçmiş veriyi yılıyla göster. Yerleşme garantisi verme.

**Mevcut durum** — Plan hedef yüzdesine göre sıkılaşıyor. Resmî sınav kurulumunda üniversite, bölüm veya sıralama hedefini geçmiş yerleştirme verileriyle aylık ve haftalık hedeflere bağlayan adım görünmüyor.

**Kabul senaryosu** — YKS için bölüm ve sıralama seçildiğinde kullanılan resmî verinin yılı, aylık hedef ve bu haftanın çalışması görünsün. Kararsız öğrenci de ilerleyebilsin, başka sınavda o sınava uygun hedef türü sunulsun.

[target-plan.ts · 19](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/target-plan.ts#L19) · [official-setup-flow.tsx · 704](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/official-setup-flow.tsx#L704) · [official-setup-flow.tsx · 731](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/official-setup-flow.tsx#L731)

### 40 · Gerçekçi çalışma süresi

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Hafta içi, hafta sonu, okul ve iş saatleri ile dinlenmeyi hesaba kat. Öğrenci o günkü yorgunluğuna göre planı değiştirebilsin.

**Mevcut durum** — Çalışma günleri seçilebiliyor, günlük süre tek değer olarak alınıyor ve kaçırılan oturumlar yeniden dağıtılıyor. Hafta sonu için ayrı süre ve yorgunluğa göre boşluk bırakma doğrulanmadı.

**Kabul senaryosu** — Hafta içi 30, hafta sonu 60 dakika seç, bir akşamı ve bir dinlenme gününü kapat. İki gün aksatıp yorgunluk bildirince plan boş saatlere dağılsın, yetişmeyen iş için uyarı verilsin.

[official-setup-flow.tsx · 731](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/official-setup-flow.tsx#L731) · [exam-schedule-v2.ts · 122](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/exam-schedule-v2.ts#L122) · [missed-day-reschedule.ts · 28](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/missed-day-reschedule.ts#L28)

### 41 · Konu sırası

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Ön koşul, öğrenme düzeyi, sınav ağırlığı, kalan süre ve unutmayı birlikte değerlendir. Bilineni atlamaya ve elle sıralamaya izin ver.

**Mevcut durum** — Zayıf üniteler ön koşullarıyla erkene, bilinenler sona alınıyor. Bu sıralama işlevi sınav ağırlığı, kalan zaman ve unutma riskini birlikte değerlendirmiyor.

**Kabul senaryosu** — İki zayıf konunun ağırlığı ile unutma riskini ayrı ayrı değiştir ve ön koşulları koruyarak sıranın güncellendiğini denetle. Doğrulanmış konuyu atla, elle konu seçip plana geri dön.

[official-plan-order.ts · 32](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/curriculum/official-plan-order.ts#L32) · [official-plan-order.ts · 40](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/curriculum/official-plan-order.ts#L40) · [official-plan-order.test.ts · 37](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/official-plan-order.test.ts#L37)

### 42 · Soru kalitesi

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Denetlenmiş bankaya öncelik ver. Eksikleri özgün sorularla kapat. İkinci bağımsız inceleme, tek cevap, tekrar ve kalite kontrollerinden geçmeyenleri ayır.

**Mevcut durum** — Havuzdan seçilen deneme sorularında tek anahtar ve çelişkili şık gerekçeleri kontrol ediliyor. Her sorunun bağımsız ikinci çözümden geçtiği ve sorunlu soruların tüm havuzda otomatik durdurulduğu doğrulanmadı.

**Kabul senaryosu** — Resmî kaynaklı ve özgün adaylara çift doğru, bilimsel hata, zayıf çeldirici ve benzer kopya ekle. Bağımsız çözüm ve doğrulama sonrasında sorunlu adaylar yayımlanmasın, gerçek başarı verisi zorluğu güncellesin ve şüpheli soru kullanımdan çekilsin.

[pool-exam.ts · 110](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/mock-exam/pool-exam.ts#L110) · [publication-key.ts · 33](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/mock-exam/publication-key.ts#L33) · [mock-exam-publication-key.test.ts · 26](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mock-exam-publication-key.test.ts#L26)

### 43 · Uyarlanan pratik

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Alıştırma zorluğu başarıya göre değişsin. Öğrenci düzeyi elle seçebilsin. Gerçek denemede dağılım ve zorluk sabit kalsın.

**Mevcut durum** — Öğrenci zorluk seçebiliyor. Yeni öğretim akışında konu düzeyi üretimi etkiliyor, ancak yanıt süresiyle birlikte soru bazında ayarlama ve denemenin bundan ayrı tutulması doğrulanmadı.

**Kabul senaryosu** — Aynı konuda hızlı ve doğru yanıtlarla, ardından yavaş ve hatalı yanıtlarla pratik yap. Sonraki soruların zorluğu uyarlansın, elle seçim korunsun ve eşzamanlı gerçek denemenin soru dağılımı değişmesin.

[difficulty-picker.tsx · 37](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/difficulty-picker.tsx#L37) · [generation.ts · 404](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/node/generation.ts#L404) · [session-signals.ts · 84](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/session-signals.ts#L84)

### 44 · Soru itirazı

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 5 · Sınav ve değerlendirme

Ücretsiz, gerekçeli ve bağımsız yeniden inceleme sun. Gerçek sınavda sonucu teslimden sonra göster. Kesin hatada yalnız öğrenci lehine düzelt, gerekiyorsa iade et. Belirsizliği insana aktar.

**Mevcut durum** — Kabul edilen itirazda geçersiz anahtar temizleniyor ve kazanılmış puan korunuyor. Hediye kredi var, ancak harcanan kredinin tüm öğrencilere iadesi ve belirsiz itirazların uzman incelemesine gitmesi doğrulanmadı.

**Kabul senaryosu** — İki öğrencinin çözdüğü çift doğru soruyu ücretsiz bildir. Bağımsız inceleme sonrası iptal kalıcı olsun, hiçbir eski puan düşmesin, boşa giden kredi bir kez iade edilsin ve soru tekrar seçilmesin. Belirsiz bildirim incelemeye ayrılsın.

[apply.ts · 292](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/question-report/apply.ts#L292) · [question-report/route.ts · 135](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/api/learning/question-report/route.ts#L135) · [deneme-tek-anahtar-itiraz.test.ts · 128](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/deneme-tek-anahtar-itiraz.test.ts#L128)

### 45 · Fotoğraftan yardım

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Okunamayan kısmı öğrenciye doğrulat. Öğreterek ilerleme veya çözümü görme seçeneklerini sun. Çalışma kaydedilebilsin.

**Mevcut durum** — Fotoğraftan çözümde tam anlatım, ipucuyla ilerleme ve sesli tahtaya geçiş var. Çözücü son çözümü sekmede saklıyor, farklı oturumlarda geçmişten devam etme doğrulanmadı.

**Kabul senaryosu** — Bulanık fotoğrafta yeniden çekim uyarısı al. Net fotoğrafta öğretme kipinde yanıt hemen görünmesin, çözüm kipinde adımlar ve sesli tahta açılsın. Yeni oturumda aynı çözüm geçmişten açılsın.

[question-solver.tsx · 110](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/learning/question-solver.tsx#L110) · [question-solver.tsx · 861](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/learning/question-solver.tsx#L861) · [question-solver.tsx · 933](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/learning/question-solver.tsx#L933)

### 46 · Kütüphane

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 6 · İçerik ve kütüphane

Klasörler, tüm içerik türlerinde bağlama göre arama, sabitleme ve kaldığı yerden devam tek bir kütüphanede birleşsin.

**Mevcut durum** — Kütüphane belgeler, yanlışlar ve podcast gibi ayrı sayfalara bağlantı veriyor. Ortak konu görünümü, anlamla arama, sabitleme ve kullanıcı klasörleri bu panelde yok.

**Kabul senaryosu** — Farklı hazırlıklardaki aynı konulu not, soru ve podcast tek konu altında toplansın. Eş anlamlı sözcükle üçünü bul, birini sabitle, diğerini özel klasöre ekle ve podcast’i kaldığı saniyeden sürdür.

[sor-shell.tsx · 84](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/sor-shell.tsx#L84) · [sor-shell.tsx · 678](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/sor-shell.tsx#L678) · [profil-kutuphane.test.tsx · 136](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/profil-kutuphane.test.tsx#L136)

### 47 · Podcast dinleme

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 6 · İçerik ve kütüphane

Oynatıcı tek ekrana sığsın. Sabit kontroller ve birkaç satır metin göster. Bölümler ve tam metin isteğe bağlı açılsın. Hız, indirme, kilit ekranı, arka plan ve Bilge’ye sorup dönme desteklensin.

**Mevcut durum** — Oynatıcı konuşan kişiyi ve güncel satırı gösteriyor, konumu saklıyor ve kilit ekranı denetimleri sunuyor. Bilge’ye soru sorarken durup aynı saniyeye dönme akışı görünmüyor.

**Kabul senaryosu** — Telefonda tek ekranda dinlerken hız değiştir, bölümleri ve metni açıp kapat. 89. saniyede Bilge’ye sor, dönüşte ve kilit ekranından sürdürünce konum en çok bir saniye farklı olsun.

[exam-podcast-player.tsx · 605](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-podcast-player.tsx#L605) · [exam-podcast-player.tsx · 963](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-podcast-player.tsx#L963) · [podcast-chrome.test.tsx · 23](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/podcast-chrome.test.tsx#L23)

### 48 · Podcast hazırlama

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 6 · İçerik ve kütüphane

Sohbet, hızlı tekrar, hafıza, eksik odaklı çalışma ve radyo biçimleri arasından uygununu öner. Ayarlar değiştirilebilsin. Maliyeti önceden bildir, tekrar dinleme ücretsiz olsun.

**Mevcut durum** — Stüdyoda öğrenci beş türden birini seçiyor ve tahmini süreyi görüyor. Sınav Radyosu ayrı bir seçenek, eksiklerine göre tür ve sunucu önerisi görünmüyor.

**Kabul senaryosu** — Aynı kaynağı farklı eksikleri olan iki öğrenciyle aç. Sohbet, hızlı tekrar, hafıza, eksikler ve radyo seçeneklerinde kapsam, sunucular, süre ve kredi önceden görünsün, tekrar dinleme bakiyeyi değiştirmesin.

[podcast-studio.tsx · 580](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/learning/studio/podcast-studio.tsx#L580) · [prep-radio-stations.ts · 111](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/prep-radio-stations.ts#L111) · [podcast-formats.test.tsx · 46](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/podcast-formats.test.tsx#L46)

### 49 · Etkileşimli özet

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 6 · İçerik ve kütüphane

Krem defterde tek kavrama odaklan. Kaydırarak geçiş, kaynağın PDF sayfasını açma, soru sorma, işaretleme ve dışa aktarma sun.

**Mevcut durum** — Ders özeti ön sözü açıyor. Yazdırılabilir tekrar kâğıdında filtreler var ama kaydedilen her kavramı ayrı sayfada kaynak ve öğretmenle buluşturan akış eksik.

**Kabul senaryosu** — Üç kavramı krem zeminli üç sayfada kaydır, birini işaretle ve yalnız önemli olanları getir. Bilge’ye sorunca seçili kavram korunsun, kaynağa dokununca doğru PDF sayfası açılsın ve seçki dışa aktarılabilsin.

[exam-lesson-steps.tsx · 1345](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-lesson-steps.tsx#L1345) · [cram-sheet-view.tsx · 32](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/cram-sheet-view.tsx#L32) · [cram-sheet-view.tsx · 73](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/cram-sheet-view.tsx#L73)

### 50 · Hafıza kartları

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 6 · İçerik ve kütüphane

İki kolay değerlendirme hareketiyle kartları çalıştır. Aralıklı tekrar, ses ve kişisel öneri ekle. Mevcut kartın tekrarı ücretsiz olsun.

**Mevcut durum** — Tekrar algoritması ve bilinmeyen kartları yeniden sunan tur var. Kütüphanedeki kartlar hâlâ üç seçenekle değerlendiriliyor.

**Kabul senaryosu** — Bir yanlış cevaptan önerilen kartı sesli aç, iki yönde kaydırarak yalnız Hatırladım veya Tekrar seç. Tekrar seçilen kart daha erken ve sınavdan önce gelsin, kayıtlı kartı çalışmak ücretsiz olsun.

[flashcard-deck.tsx · 15](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/learning/flashcard-deck.tsx#L15) · [review-sm2.ts · 17](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/review-sm2.ts#L17) · [flashcard-round.test.ts · 6](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/flashcard-round.test.ts#L6)

### 51 · Sınavsız öğrenme

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Tek soru, konu, program veya belgeyle doğrudan öğrenmeye izin ver. Sınav, puan ve deneme adımlarını zorunlu tutma.

**Mevcut durum** — Öğretmen sınav dışı soruyu yanıtlayabiliyor ama sohbetten ders yolu kurulumu sınav tarihi istiyor. Tarihsiz dersin deneme sürümü yalnız yerel ortamda etkin.

**Kabul senaryosu** — Sınav oluşturmadan yazı, ses ve belgeyle birer öğrenme isteği gönder. Basit soruda yanıt, konu ve beceride sürdürülebilir ders açılsın, hiçbirinde tarih veya zorunlu test istenmesin.

[topic-freedom.ts · 12](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/teacher/topic-freedom.ts#L12) · [lesson-path.ts · 50](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/teacher/lesson-path.ts#L50) · [gate.ts · 9](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/local-practice/gate.ts#L9)

### 52 · Öğretmen seçimi

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Konuya göre öğretmen öner. Yüz, anlatım tarzı ve ses uyumlu olsun. Favoriyi veya başka bir öğretmeni seçince dersin bağlamı korunsun.

**Mevcut durum** — Hesaptan seçilen karakter ses ve üslubu belirliyor. Ders düzeyine göre öğretmen önerip öğrencinin seçimini öne alan akışı yerel denemede gördüm.

**Kabul senaryosu** — İki farklı düzey ve ders için önerinin gerekçesini ve ses örneğini aç. Favori ve elle seçilen öğretmenin önceliğini dene, ders ortasında öğretmeni değiştirince son soru ve ilerleme korunsun.

[characters.ts · 15](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/teacher/characters.ts#L15) · [character-client.ts · 12](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/teacher/character-client.ts#L12) · [contract.ts · 78](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/local-practice/contract.ts#L78)

### 53 · Az soruyla başlama

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

En fazla iki yeni bilgi iste. Öğrencinin verdiği bilgiyi yeniden sorma. Tek seferlik soruyu doğrudan yanıtla.

**Mevcut durum** — Kısa kavram sorularına doğrudan yanıt ve öğrenci verisi yoksa tek seviye sorusu için yönerge var. Görüşmenin tamamında iki açıklayıcı soru sınırını uygulayan bir sayaç görünmüyor.

**Kabul senaryosu** — Düzeyi bilinen öğrenci basit soru sorduğunda ek soru olmadan yanıt alsın. Belirsiz bir hedefte yalnız eksik bilgiler sorulsun ve en geç iki yanıttan sonra ders başlasın.

[tutor-pacing.ts · 77](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/teacher/tutor-pacing.ts#L77) · [director.ts · 222](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/teacher/director.ts#L222) · [answer-feedback.ts · 14](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/teacher/answer-feedback.ts#L14)

### 54 · Konuya göre çalışma alanı

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 7 · Öğrenme stüdyoları

Dersin ihtiyacına göre uygun etkileşimli aracı aç. Ortak görsel dil, öğretmen ve derse dönüş davranışı korunsun.

**Mevcut durum** — Sesli ders grafik, kuvvet ve akış çizimleri gösterebiliyor. Hücre gibi araçlar ayrı çalışıyor, ders içinde konuya göre deney, dil veya kod ekranına otomatik geçiş görünmüyor.

**Kabul senaryosu** — Tek derste fonksiyondan kuvvete, hücreye, yabancı dile ve koda geç. Her geçişte uygun etkileşimli araç kendiliğinden açılsın, geri dönünce önceki çalışma korunsun.

[lesson-visual.tsx · 240](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/chat/realtime/lesson-visual.tsx#L240) · [hucre-lab.tsx · 45](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/lab/tools/hucre-lab.tsx#L45) · [simulations.ts · 32](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/lab/simulations.ts#L32)

### 55 · Dil pratiği

**Seçim C** · Eksik veya hatalı · Aşama 7 · Öğrenme stüdyoları

Seviyeye uyarlanan rollü konuşma, serbest sohbet, altyazı, yardım ve kişisel kelime çalışması sun.

**Mevcut durum** — Genel sesli öğretmen dil konularını ayırt edebiliyor ve bas konuş ile hız ayarı sunuyor. Rol canlandırma, Türkçe yardım ve yeni kelimeleri otomatik karta dönüştüren dil dersi bulamadım.

**Kabul senaryosu** — Havalimanı ve restoran rollerinde bas konuşla yanıt ver, hızı değiştir ve Türkçe ipucu iste. Serbest konuşmaya geçince diyalog sürsün, iki yeni kelime birer kez kartlara işlensin.

[voice-topic.ts · 28](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/tutor/realtime/voice-topic.ts#L28) · [voice-prefs.ts · 19](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/tutor/realtime/voice-prefs.ts#L19)

### 56 · Konuşma düzeltmesi

**Seçim C** · Eksik veya hatalı · Aşama 7 · Öğrenme stüdyoları

Cümle bittikten sonra anlamı etkileyen hatalara öncelik ver. Küçük düzeltmeleri ertele. Ses tanıma belirsizliğini hata sayma. Düzeltme sıklığı ayarlanabilsin.

**Mevcut durum** — Öğretmene anlaşılmayan sözü tahmin etmeden doğrulatma talimatı veriliyor. Dil pratiğinde anlam, telaffuz ve tekrar sıklığına göre düzeltme zamanını seçen bir akış bulamadım.

**Kabul senaryosu** — Tek oturumda anlamı bozan hata, küçük hata, tekrarlanan telaffuz hatası ve belirsiz ses dene. Düzeltmeler tercih edilen anda verilsin, belirsiz ses puan düşürmesin ve kapanış özeti yalnız doğrulanan hataları göstersin.

[listening-repair.ts · 14](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/teacher/listening-repair.ts#L14) · [answer-feedback.ts · 14](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/teacher/answer-feedback.ts#L14)

### 57 · Ortak matematik defteri

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 7 · Öğrenme stüdyoları

Krem kareli zeminde öğrenci ve öğretmen beraber yazabilsin. Kalem, formül, konuşma, fotoğraf ve yatay kullanım desteklensin. Öğrencinin yazısını koruyarak ilk hatayı göster.

**Mevcut durum** — Tahta öğretmen çizimini sesle oynatıyor, soruda duruyor ve hazırlığa not kaydedebiliyor. Aynı yüzeyde öğrenci el yazısı ile satır bazında düzeltme akışı görünmüyor.

**Kabul senaryosu** — Yatay telefonda fotoğraftan açılan çözümde öğrenci elle ve matematik klavyesiyle iki satır eklesin. Öğretmen hatalı satırı sesle işaretlesin, yeniden açınca iki tarafın çizimleri korunsun.

[board-player.tsx · 40](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/board/board-player.tsx#L40) · [board-launcher.tsx · 18](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/board/board-launcher.tsx#L18)

### 58 · Kodlama alanı

**Seçim C** · Eksik veya hatalı · Aşama 7 · Öğrenme stüdyoları

Mobil düzenleyicide başlangıçta JavaScript, Python, HTML ve CSS destekle. Güvenli ve yalıtılmış çalıştırma, Bilge’ye sorma ve kaydetme sun.

**Mevcut durum** — Sohbette kod blokları biçimlendirilerek gösteriliyor. Öğrencinin yazıp çalıştırabildiği, çıktıyı ve hatalı satırı görebildiği bir editör bulamadım.

**Kabul senaryosu** — Telefonda Python ve HTML, CSS, JavaScript başlangıç projelerini açıp düzenle. Çalıştırınca yalıtılmış sonuç, hatada ilgili satır ve ipucu görünsün, kaydedilen proje yeniden açılsın.

[markdown-core.ts · 489](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/markdown-core.ts#L489)

### 59 · Etkileşimli deneyler

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 7 · Öğrenme stüdyoları

Fizik, kimya, biyoloji, anatomi, astronomi ve optik için doğrulanmış modeller kullan. Yatay ekran ve düşük güçlü telefonları destekle.

**Mevcut durum** — Hücrede organel yerleştirme ve matematik simülasyonları mevcut. Elektrik, optik, molekül, anatomi ve astronomide tahminle başlayan ortak deney akışını bulamadım.

**Kabul senaryosu** — Her alanda önce tahmini kaydet, bir değişkeni değiştir ve gözlemi doğrulanmış örnekle karşılaştır. Model döndürülebilsin, düşük güçlü telefonda hafif görünüm aynı sonucu versin.

[hucre-lab.tsx · 45](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/lab/tools/hucre-lab.tsx#L45) · [simulations.ts · 53](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/lab/simulations.ts#L53) · [simulations.test.ts · 28](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/simulations.test.ts#L28)

### 60 · Tarih ve coğrafya

**Seçim C** · Eksik veya hatalı · Aşama 7 · Öğrenme stüdyoları

Kaynaklı zaman çizelgesiyle etkileşimli, katmanlı haritayı ilişkilendir. Bilge seçili dönem veya bölge üzerinden anlatabilsin.

**Mevcut durum** — Derslerde zaman çizgisi ve tahtada şematik Türkiye haritası var. Tarih sürgüsünü döneme ait sınırlarla ve dokunulabilir şehirlerle birleştiren harita bulamadım.

**Kabul senaryosu** — İki tarih arasında sürgüyü oynat, ilgili dönemin sınırları ve olayları birlikte değişsin. Katman seçip şehre dokununca Bilge seçili dönem ile şehir üzerinden yanıt versin.

[lesson-v3.ts · 98](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/lesson-v3.ts#L98) · [maps.ts · 7](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/board/assets/maps.ts#L7)

### 61 · Öğrenci hafızası

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

İzinle yalnız gerekli kısa öğrenme özetini öğretmenler arasında taşı. Öğrenci görebilsin, düzeltebilsin, kapatabilsin ve silebilsin.

**Mevcut durum** — Öğrenci kendi notlarını görebiliyor, tek tek ya da topluca silebiliyor. Notları düzenleme ve dersler arasında paylaşımı ayrı ayrı kapatma seçenekleri kartta yok.

**Kabul senaryosu** — İzin verilen notu başka bir öğretmenle ilgili derste kullan, alakasız derste kullanma. Düzenlemeden sonra yalnız yeni bilgi görünsün, silme veya izni kapatma sonrasında eski not hiçbir yanıtta kullanılmasın.

[tutor-memory-card.tsx · 26](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/settings/tutor-memory-card.tsx#L26) · [memory-notes/route.ts · 38](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/api/teacher/memory-notes/route.ts#L38) · [ogretmen-v3-hafiza.test.tsx · 199](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/ogretmen-v3-hafiza.test.tsx#L199)

### 62 · Hatırlatmalar

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

İlgili anda izin iste. Eğitim bildirimleri varsayılan olarak günde en fazla iki kez gelsin. Sessiz saatleri koru ve dokununca ilgili çalışmayı aç.

**Mevcut durum** — Telefon bildirimlerinde sessiz saat ve yerel hatırlatmayla çakışmayı azaltan kurallar var. Çalışma bildirimlerinin tamamı için günde iki sınırı doğrulanamadı.

**Kabul senaryosu** — İzinsiz ve izinli hesapta bir günde üç çalışma bildirimi oluştur. İzinsiz hesaba hiç, diğerine gündüz en fazla iki farklı bildirim ulaşsın, yapılan görev tekrarlanmasın ve dokununca ilgili ders açılsın.

[push.ts · 14](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/notifications/push.ts#L14) · [push.ts · 72](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/notifications/push.ts#L72) · [daily-reminders.ts · 31](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/notifications/jobs/daily-reminders.ts#L31)

### 63 · Motivasyon

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Rozetleri gerçek öğrenmeye bağla. Kişisel ve isteğe bağlı tut. Dinlenme gününde öğrenciye kayıp veya baskı hissettirme.

**Mevcut durum** — Konu ustalığına bağlı rozet ve haftalık seri koruması var. Kutlamaları ve sıralamayı öğrencinin isteğine göre kapatan ortak ayar görünmüyor.

**Kabul senaryosu** — Öğrenci bir konuda yüzde 80 ustalığa ulaşınca ilgili rozeti bir kez alsın. Dinlenme gününde seri korunsun, sıralamaya katılmadan ve kutlamalar kapalıyken ders ilerlemesi aynen kaydedilsin.

[badges.ts · 187](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/gamification/badges.ts#L187) · [streak-freeze.ts · 7](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/streak/streak-freeze.ts#L7) · [gamification-host.tsx · 22](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/gamification-host.tsx#L22)

### 64 · Birlikte çalışma

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Davetli arkadaşlar arasında adil düello ve grup çalışması sun. Paylaşım isteğe bağlı, ilerleme bilgisi varsayılan olarak özel olsun.

**Mevcut durum** — Düelloda doğru cevaba hız puanı ekleniyor, son sorunun puanı iki katına çıkıyor. Sınıf davet bağlantısı var ancak izinli çalışma grubu ve ortak mola sayacı görünmüyor.

**Kabul senaryosu** — Davetle giren iki öğrenci aynı soruları çözsün ve daha çok doğru yapan daha yavaş olsa da kazansın. Grup dışında sonuçlar gizli kalsın, ortak çalışma ve mola sayaçları iki cihazda eşleşsin.

[duel.ts · 51](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/duel.ts#L51) · [prep-invite.ts · 6](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/prep-invite.ts#L6) · [duel.test.ts · 27](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/duel.test.ts#L27)

### 65 · Davet ödülü

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 8 · Kredi ve abonelik

Geçerli daveti ilk gerçek dersle etkinleştir. Abonelik ödülünü koşullara bağla. Kötüye kullanım, üst sınır ve bütçe kontrolü kur. Sabit bir ödül miktarı belirleme.

**Mevcut durum** — Özellik açıkken ilk ders için iki tarafa, ilk ödemede aylık sınırla davet edene ödül tanımlı. Aynı cihaz sorgusu hata verirse cihaz eşleşmemiş kabul ediliyor.

**Kabul senaryosu** — İlk dersi ve ödemeyi ikişer kez bildir, iki tarafa ders ödülü ve yalnız davet edene ödeme ödülü birer kez işlensin. Aynı cihaz, doğrulanamayan cihaz, sahte hesap ve aylık sınır aşımında ödül oluşmasın.

[complete.ts · 625](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/node/complete.ts#L625) · [referral-v2.ts · 24](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/credits/referral-v2.ts#L24) · [referral-v2.ts · 68](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/credits/referral-v2.ts#L68)

### 66 · Kredi şeffaflığı

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 8 · Kredi ve abonelik

İşlemden önce kesin bedeli veya değişken kullanım tavanını göster. Bekleme, başarısız işlem, yinelenen istek ve hazır içeriği tekrar kullanma ücretsiz olsun.

**Mevcut durum** — Etkin süreyle sesli ders, aynı işlemin tekrar ücretlenmesine karşı kontrol ve hata iadesi var. Kredi etiketi eşik üstündeki işlemlerle sınırlı, işlem sonrası bakiye her adımda görünmüyor.

**Kabul senaryosu** — Düşük ve yüksek maliyetli iki işlemde tutar, üst sınır ve kalan bakiye önceden görünsün. İki dakika sessizlik, yeniden oynatma ve çift dokunma ek kredi tüketmesin, başarısız işlemden sonra bakiye tam olarak geri gelsin.

[usage-view.ts · 15](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/credits/usage-view.ts#L15) · [session.ts · 472](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/tutor/realtime/session.ts#L472) · [service.ts · 147](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/credits/service.ts#L147)

### 67 · Kredi bittiğinde

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 8 · Kredi ve abonelik

Kredisi ayrılan adım tamamlansın. Mevcut ücretsiz içerik erişilebilir kalsın. Paketleri isteğe bağlı sun. Kendiliğinden yeni harcama başlatma.

**Mevcut durum** — Pencere bakiyeyi ve eksik krediyi gösteriyor. Tahta ve video için daha ucuz seçenek ancak bakiye yeterliyse çıkıyor, sıfır bakiyede kişiye özel ücretsiz tekrar yolu görünmüyor.

**Kabul senaryosu** — Yarım kalan derste krediyi sıfırla. Son yanıt kaybolmasın, öğrenci paket almadan kayıtlı yanlışlarını ve notlarını ücretsiz açabilsin, kredi yüklerse aynı adıma dönebilsin.

[insufficient-credits-dialog.tsx · 103](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/credits/insufficient-credits-dialog.tsx#L103) · [usage-view.ts · 169](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/credits/usage-view.ts#L169) · [prep-review-card.tsx · 36](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/prep-review-card.tsx#L36)

### 68 · Paket seçimi

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 8 · Kredi ve abonelik

İhtiyacı karşılayan en ekonomik Go, Pro veya Elite paketini öner. Mevcut fiyatları ve kredileri koru. Seçenekleri ve koşulları açıkça karşılaştır.

**Mevcut durum** — Yeni adlandırmada Go, Pro ve Elite tanımlı. Web ekranındaki öneri etiketi öğrencinin kullanımından bağımsız biçimde Pro paketine bağlı.

**Kabul senaryosu** — Az, orta ve yoğun kullanım geçmişiyle aynı tarifeleri karşılaştır. Her profilde ihtiyacı karşılayan en ucuz seçenek gerekçesiyle öne çıksın, süre, sınır, ücret ve yenileme bilgisi ödeme öncesinde görünsün.

[plan-identity.ts · 38](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/student/plan-identity.ts#L38) · [subscription-cards.tsx · 439](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/subscription-cards.tsx#L439) · [pay/page.tsx · 123](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/pay/page.tsx#L123)

### 69 · Ödeme ve geri yükleme

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 8 · Kredi ve abonelik

Google Play, Apple ve web ödemesinde doğrulanmış işlemden sonra tek kez hak tanımla. Geri yükleme, yeniden deneme ve kaldığı adıma dönme sun. Onaysız kredi harcama.

**Mevcut durum** — Web ödemesinde PayTR doğrulaması, mağaza akışında bekleyen işlemi sorgulama ve geri yükleme var. Gerçek mağazalarda satın alma sonrası aynı ders adımına dönüş doğrulanmadı.

**Kabul senaryosu** — Android, iOS ve web için deneme ödemesinde onayı geciktir, bildirimi tekrarla ve uygulamayı yeniden aç. Doğrulamadan önce kredi eklenmesin, sonra yalnız bir kez eklensin, geri yükleme ve derse dönüş çalışsın, iptal bakiye değiştirmesin.

[callback/route.ts · 155](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/api/payments/paytr/callback/route.ts#L155) · [use-store-checkout.ts · 131](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/billing/use-store-checkout.ts#L131) · [store-checkout.test.tsx · 129](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/store-checkout.test.tsx#L129)

### 70 · Kullanım ve abonelik

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 8 · Kredi ve abonelik

Kalan kredi, tahmini kullanım süresi, kazanım, işlem ve iade geçmişini göster. Paket değiştirme, iptal, makbuz ve geri yüklemeye kolay erişim sağla.

**Mevcut durum** — Kullanım ekranında dönem bakiyesi, kazanımlar, tarife ve son işlemler var. Kalan gün tahmini ve aboneliğin bütün işlemlerini aynı yerden yönetme doğrulanmadı.

**Kabul senaryosu** — Kazanım ve iade eklenen test hesabında toplamı kontrol et. Yeterli veri yoksa gün tahmini verme. Makbuz ve iptal yoluna git.

[usage-overview.tsx · 60](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/credits/usage-overview.tsx#L60) · [usage-overview.tsx · 161](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/credits/usage-overview.tsx#L161)

### 71 · Öğrenci profili

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 2 · Mobil tasarım

Kimlik, avatar, haftalık gelişim ve rozetleri öne çıkar. Hafıza, krediler, arkadaşlar ve ayarlara sade geçişler sun.

**Mevcut durum** — Mobil profilde kimlik, haftalık durum, kredi ve ilerleme bağlantıları var. Hafıza, arkadaşlar ve ayarları aynı kısa görünümden yönetme eksik.

**Kabul senaryosu** — Küçük telefonda öğrenci adını uzat ve yazıyı büyüt. İlerleme, hafıza ve ayarların taşmadan açıldığını denetle.

[mobile-profile.tsx · 51](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/mobile/mobile-profile.tsx#L51) · [mobile-profile.tsx · 126](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/mobile/mobile-profile.tsx#L126)

### 72 · Ayarları bulma

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 2 · Mobil tasarım

Ayarları anlaşılır başlıklara ayır. Aramayla ve ilgili ekran içinden doğru tercihe doğrudan ulaşılabilsin.

**Mevcut durum** — Profil, öğrenme, kullanım ve görünüm grupları ile bazı doğrudan bağlantılar hazır. Ayarlar içinde anahtar sözcükle arama bulunmuyor.

**Kabul senaryosu** — “Mikrofon” aramasıyla ses ayarına ulaş. Aynı ayarı ders içinden açıp dönüşte dersin konumunu kontrol et.

[ayarlar/page.tsx · 107](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/ayarlar/page.tsx#L107) · [ayarlar/page.tsx · 153](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/ayarlar/page.tsx#L153)

### 73 · Tema bütünlüğü

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 2 · Mobil tasarım

Başlangıçta telefonun temasını izle. Açık ve koyu seçimlerini sakla. 150 ekranda defter, sistem çubukları ve açılır katmanlar aynı temaya uyum sağlasın.

**Mevcut durum** — Sistem temasını izleme seçeneği var. Tercihi olmayan yeni hesap için başlangıç değeri koyu. Telefonu açık temada kullanan öğrenci ilk girişte farklı bir görünüm alabilir.

**Kabul senaryosu** — Temiz kurulumda telefonu açık ve koyu temalar arasında değiştir. Elle seçimi yeniden başlatmada, defter ve alt panellerde de doğrula.

[providers.tsx · 13](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/providers.tsx#L13) · [ayarlar/page.tsx · 153](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/ayarlar/page.tsx#L153)

### 74 · Telefon boyutuna uyum

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 2 · Mobil tasarım

Genişlik, yükseklik, yön, yazı büyütme, klavye ve güvenli alanlara uyum sağla. En fazla iki ana işlem göster. Kısa içerik gereksiz kaymasın, uzun içerik kesilmesin.

**Mevcut durum** — Ortak dokunma alanları ve deneme incelemesinde farklı genişlik kontrolleri var. 150 ekranın tamamında yatay kullanım, klavye ve büyük yazıyla çakışmasız görünüm kanıtı yok.

**Kabul senaryosu** — 320, 360, 390 ve 430 pikselde uzun Türkçe metin ve açık klavyeyle dene. Ana düğmelerin görünür, son satırın erişilebilir olduğunu ölç.

[mobile-tap-targets.css · 26](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/styles/mobile-tap-targets.css#L26) · [deneme-inceleme.spec.ts · 9](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/e2e/deneme-inceleme.spec.ts#L9)

### 75 · Hareket ve dokunma

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 2 · Mobil tasarım

Geçiş ve titreşim yalnız anlam taşıdığında kullanılsın. Hareket ve dokunma geri bildirimi ayrı yönetilsin. Azaltılmış hareket ve düşük güç tercihlerini koru.

**Mevcut durum** — Hareket azaltma kuralları, ses ve titreşim tercihleri var. Düşük güçte bütün geçişlerin ve farklı dokunma türlerinin aynı tercihe uyduğu doğrulanmadı.

**Kabul senaryosu** — Titreşimi kapat, hareketi azalt ve düşük güçte sekme değiştir. Görsel geri bildirim kalsın, gereksiz efekt ve titreşim olmasın.

[brand-motion.css · 66](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/styles/brand-motion.css#L66) · [ayarlar/page.tsx · 158](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/ayarlar/page.tsx#L158)

### 76 · Alt gezinme

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 2 · Mobil tasarım

Dört sekme, artı ve Bilge girişlerini koru. Odak gerektiren ders, sınav ve klavye açıkken alt çubuk içeriği kapatmasın.

**Mevcut durum** — Alt çubukta dört sekme ve artı var. Oturum görünümünde çubuk kaldırılıyor. Bu kural her sınav ve klavye durumunu tek başına kapsamıyor.

**Kabul senaryosu** — Sınavdan yanıt incelemeye ve Bilge’ye geç. Klavyeyi açıp kapat. Alt menü, yanıt veya gönder düğmesini kapatmasın.

[student-bottom-nav.tsx · 63](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/student-bottom-nav.tsx#L63) · [sor-shell.tsx · 298](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/sor-shell.tsx#L298) · [sor-shell.tsx · 631](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/sor-shell.tsx#L631)

### 77 · Artı menüsü

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 2 · Mobil tasarım

Bulunulan ekran ve derse uygun en fazla üç hızlı işlem sun. Diğer işlemler tek bir yerden açılsın.

**Mevcut durum** — Artı menüsünde işlemler gruplu. Ortak ekran menüye son hazırlık kimliğini boş gönderiyor. Bu yolda derse özel üç öneri seçilemiyor.

**Kabul senaryosu** — Ana sayfa, PDF ve denemeden menüyü aç. En fazla üç önerinin doğru kaynağı taşıdığını ve tüm işlemlere erişildiğini denetle.

[plus-sheet.tsx · 53](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/mobile/plus-sheet.tsx#L53) · [sor-shell.tsx · 649](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/sor-shell.tsx#L649)

### 78 · Hızlı Bilge

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 2 · Mobil tasarım

Soldaki Bilge girişinden mevcut bağlamla yazı veya bas konuş aç. Mikrofonu kullanıcı başlatsın. Ücretli ve geri alınamaz işlemlerde açık onay al.

**Mevcut durum** — Öğretmene gönderme ve sesli oturum açma yolları var. Her ekranda aynı bağlamı, mikrofon durumunu ve işlem onayını koruyan kısa erişim doğrulanmadı.

**Kabul senaryosu** — PDF’nin üçüncü sayfasından Bilge’yi aç. Dokunmadan kayıt başlamasın. Kart üretimini iptal et, bakiyeyi ve dönüş sayfasını kontrol et.

[ask-bar.tsx · 104](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/mobile/ask-bar.tsx#L104) · [chat-panel.tsx · 2522](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/chat/chat-panel.tsx#L2522) · [sor-shell.tsx · 254](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/sor-shell.tsx#L254)

### 79 · Arka plan hazırlığı

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 6 · İçerik ve kütüphane

Birden fazla hazırlığı ayrı ilerleme durumlarıyla göster. Hatalarda yeniden deneme ve maliyet bilgisini koru. Tamamlanan içeriği kütüphaneye bağla.

**Mevcut durum** — Çalışan işlerin durumu sorgulanıyor ve başarısız işler için yeniden deneme yolu var. Her işin ayrı maliyeti, ilerlemesi ve kütüphane kaydı birlikte doğrulanmadı.

**Kabul senaryosu** — Aynı anda iki içerik hazırla. Birini kesip yeniden dene. Diğerinin kaydı değişmesin, her iş için yalnız bir ücret oluşsun.

[running-jobs-indicator.tsx · 21](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/learning/running-jobs-indicator.tsx#L21) · [sor-shell.tsx · 475](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/sor-shell.tsx#L475) · [retry/route.ts · 1](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/api/learning/jobs/%5Bid%5D/retry/route.ts#L1)

### 80 · Çevrimdışı çalışma

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 6 · İçerik ve kütüphane

İsteğe bağlı Wi-Fi hazırlığı, saklama sınırı ve elle temizleme sun. Çevrimdışı ilerlemeyi bağlantı dönünce tek kez eşitle, tekrar ücretlendirme.

**Mevcut durum** — Özet ve kartlar telefona kaydedilip ücretsiz açılıyor. Çevrimdışı tekrarın ders ilerlemesini değiştirmediği açıkça yazıyor. Günlük hazırlık ve sonradan ilerleme eşitleme eksik.

**Kabul senaryosu** — Uçak modunda bir kart turu tamamla. Bağlantıyı iki kez aç. İlerleme bir kez işlensin, kredi değişmesin ve kayıt temizlenebilsin.

[offline-study.js · 286](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/mobile/www/offline-study.js#L286) · [offline-study.js · 313](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/mobile/www/offline-study.js#L313)

### 81 · Cihazlar arası devam

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 9 · Yönetim ve güvenlik

Ders, medya, tahta ve sınavda en güncel konumu koru. İki cihaz çakışırsa güvenli devret. Sınav saatini sıfırlama.

**Mevcut durum** — Yerel güncellik kontrolü ve aynı adımın iki sekmede kaydedilmesine karşı koruma var. Telefon ve tablet arasında tahta, medya ve sınav süresinin birlikte devri doğrulanmadı.

**Kabul senaryosu** — Sınavı ikinci cihazdan aç, ilk cihazdaki eski taslağı gönder. Yanıt kaybı, ikinci teslim veya süre artışı olmadığını doğrula.

[progress-freshness.ts · 42](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/learning/progress-freshness.ts#L42) · [use-node-lifecycle.ts · 1528](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/exam-node/use-node-lifecycle.ts#L1528)

### 82 · Cihaz ve oturum yönetimi

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 9 · Yönetim ve güvenlik

Etkin cihazları listele, seçilen oturumu kapat. Riskli girişlerde ek doğrulama, biyometrik kilit ve ortak cihaz seçeneği sun.

**Mevcut durum** — Öğrenci hesabında iki etkin cihaz sınırı ve uygulama kilidi var. Üçüncü girişte en uzun süredir görünmeyen cihaz düşüyor. Öğrencinin cihazı seçerek kapatması ve ortak cihaz ayarı doğrulanmadı.

**Kabul senaryosu** — İki test cihazından birini uzaktan kapat. Diğerinin oturumu korunsun. Ortak cihazda çıkıştan sonra özel içeriğin açılamadığını denetle.

[device-sessions.ts · 6](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/auth/device-sessions.ts#L6) · [app-lock-setting.tsx · 20](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/native/app-lock-setting.tsx#L20)

### 83 · İzinler

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 9 · Yönetim ve güvenlik

Mikrofon, kamera, dosya, bildirim ve biyometri iznini ilgili işlem sırasında gerekçesiyle iste. Ret halinde tekrar zorlamadan alternatif sun.

**Mevcut durum** — Kamera ve bildirim için ayrı izin yolları var. Bildirim izni ilk açılışta gündeme gelebiliyor. Tüm izinlerin yalnız ihtiyaç anında istendiği ve ret sonrası alternatif sunduğu doğrulanmadı.

**Kabul senaryosu** — Kamera ve mikrofonu ayrı ayrı reddet. Öğrenci dosya veya yazıyla ilerleyebilsin. Yeniden açınca kendiliğinden ikinci kez izin istenmesin.

[native-push.ts · 11](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/platform/native-push.ts#L11) · [native-camera.ts · 61](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/platform/native-camera.ts#L61) · [native-acilis-akisi.test.tsx · 1](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/native-acilis-akisi.test.tsx#L1)

### 84 · Ses ve ders kayıtları

**Seçim C** · Henüz doğrulanmamış · Aşama 9 · Yönetim ve güvenlik

Ham sesi varsayılan olarak kalıcı saklama. Metin, ders özeti ve notların saklanması, yeniden açılması, kapatılması ve silinmesi öğrencinin kontrolünde olsun.

**Mevcut durum** — Ders notu konuşma metninden üretilebiliyor. Hafıza ayarları var. Bu kaynaklar cihaz, sunucu ve hizmet sağlayıcıda ham sesin ne kadar saklandığını veya silmenin kapsamını kanıtlamıyor.

**Kabul senaryosu** — Yapay bir kayıtla veri akışını izle. Saklama ayarları, kayıt yerleri ve silme sonucunu doğrula. Gerçek öğrenci sesi kullanma.

[lesson-notebook.ts · 7](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/tutor/realtime/lesson-notebook.ts#L7) · [lesson-memory/route.ts · 15](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/api/teacher/lesson-memory/route.ts#L15)

### 85 · Belge silme

**Seçim C** · Eksik veya hatalı · Aşama 9 · Yönetim ve güvenlik

Yalnız belgeyi silme ve ilişkili içeriklerle silme seçeneklerini ayır. Paylaşılan kaynakları koru. Etkilenecek bağlantıları göster. 30 günlük çöp kutusu, geri alma ve kalıcı silme sun.

**Mevcut durum** — Silme ekranı belge ile bağlı çalışmaların kalıcı olarak silineceğini söylüyor. Sunucu işaretlemenin ardından temizliği başlatıyor. İki ayrı seçenek ve 30 günlük geri alma adımı görünmüyor.

**Kabul senaryosu** — Deneme belgesini iki plana bağla. İki silme türünü ayrı dene. 29. günde geri yükle ve süre sonunda yalnız yetkili kayıtların temizlendiğini doğrula.

[document-delete-button.tsx · 61](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/documents/document-delete-button.tsx#L61) · [documentId/route.ts · 40](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/api/documents/%5BdocumentId%5D/route.ts#L40)

### 86 · Belgeyi güncelleme

**Seçim C** · Eksik veya hatalı · Aşama 6 · İçerik ve kütüphane

Değişen bölümleri belirle. Yeni sürüm ve güncelleme seçeneklerini maliyetiyle sun. İlerlemeyi koru ve güncelliğini kaybeden içeriği belirt.

**Mevcut durum** — Aynı dosyayı tanıyıp daha önce işlenen içeriği kullanma altyapısı var. Tek sayfası değişen belgede bölüm farkı, maliyet önizlemesi ve sürüm seçimi bulunamadı.

**Kabul senaryosu** — On sayfalık notun bir sayfasını değiştir. Dokuz sayfanın ilerlemesi korunsun. Güncellemenin bedeli ve etkilenen içerikler onaydan önce görünsün.

[document-dedup.ts · 23](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/documents/document-dedup.ts#L23) · [document-dedup.ts · 68](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/documents/document-dedup.ts#L68)

### 87 · Kaynağın güvenilirliği

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 4 · Bilge ve öğrenme

Öğrenci notu ve ek bilgiyi ayır. Çelişkiyi ve belirsizliği açıkla. Yalnız kaynaktan yanıt seçeneği ve yüksek riskli konularda ek kontrol sağla.

**Mevcut durum** — Belgedeki ifadeleri denetleme, dış bilgiyi ayırma ve atıf üretme var. Çelişen iki kaynak ve yüksek riskli soruda aynı kuralların bütün öğretmenlerde çalıştığı kanıtlanmadı.

**Kabul senaryosu** — İki notta farklı değerler ver. Yalnız kaynak modunda her iki sayfayı göster ve çelişkiyi belirt. Belgede olmayan bir değer üretme.

[document-answer-verification.ts · 137](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/ai/document-answer-verification.ts#L137) · [document-answer-verification.ts · 339](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/ai/document-answer-verification.ts#L339) · [chat-citations.ts · 15](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/ai/chat-citations.ts#L15)

### 88 · Kaynağa geri dönme

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 6 · İçerik ve kütüphane

Atıftan doğru PDF sayfasına ve vurgulu bölüme git. Tam okuyucu, işaretleme, soru sorma ve kart üretme sun.

**Mevcut durum** — PDF önizlemesinde sayfa numarası ile çizim aynı kaynaktan yönetiliyor. Hızlı geçişte eski çizim iptal ediliyor. Atıf metnini vurgulayıp seçili parçayı karta dönüştürme doğrulanmadı.

**Kabul senaryosu** — Bir atıftan doğru paragrafa git. Art arda sayfa değiştir. Başlık ile metni karşılaştır, seçili parçayı işaretle ve geri dön.

[source-pdf-viewer.tsx · 15](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/source-pdf-viewer.tsx#L15) · [chat-citations.ts · 10](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/ai/chat-citations.ts#L10)

### 89 · Kişisel dijital defter

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 6 · İçerik ve kütüphane

Krem defterde kalem, ses, formül ve PDF alıntısını birleştir. Öğretmen notlarını eklemeye izin ver. Yazıyı tanırken özgün hâlini koru.

**Mevcut durum** — Canlı Defter öğretmenin açıklamasını adım adım yazıyor. Konuşma notları da var. Serbest el yazısı, ses, formül ve PDF alıntısını saklayan kişisel defter akışı görünmüyor.

**Kabul senaryosu** — Öğrenci formül yazsın ve PDF alıntısı eklesin. Yazı tanımayı düzeltip kapatsın. Yeniden açınca asıl çizim ve kaynak konumu korunsun.

[board-notebook.tsx · 16](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/board/board-notebook.tsx#L16) · [lesson-notebook.ts · 7](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/tutor/realtime/lesson-notebook.ts#L7)

### 90 · Dışa aktarma

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 6 · İçerik ve kütüphane

Defter, deneme, kart ve seçili parçalar için amaca uygun çıktı önizlemesi sun. Mevcut içeriğin çıktısı ücretsiz ve varsayılan olarak özel olsun.

**Mevcut durum** — Tahta görseli dışa aktarılabiliyor ve deneme yazdırılabiliyor. Kart ve seçili bölüm dahil tüm çıktılar için aynı önizleme ve gizlilik denetimi doğrulanmadı.

**Kabul senaryosu** — Çıktıya tek bölüm seç. Önizleme ile dosyayı karşılaştır. Özel notların ve cevap anahtarının izinsiz eklenmediğini, bakiyenin değişmediğini doğrula.

[export.ts · 48](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/board/export.ts#L48) · [paper-exam-runner.tsx · 96](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/parity/paper-exam-runner.tsx#L96)

### 91 · Destek talebi

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 9 · Yönetim ve güvenlik

Sorunun yaşandığı ekrandan talep aç. Tanılama ve hassas alanları gizlenmiş görsel için onay al. Benzer sorunları grupla ve durumu öğrenciye göster.

**Mevcut durum** — Destek formu ve talep gönderme işlemi var. Hassas alanları kapatılmış ekran görüntüsü, ayrı tanılama izni ve benzer bildirimlerin takibini birleştiren akış doğrulanmadı.

**Kabul senaryosu** — Sahte öğrenci verisi içeren ekranda talep aç. Görsel eklemeyi reddet ve gönder. Öğrenci yalnız kendi talebinin durumunu görebilsin.

[support/route.ts · 14](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/app/api/support/route.ts#L14) · [support-form.tsx · 32](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/components/support/support-form.tsx#L32)

### 92 · Yayın öncesi kalite

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 10 · Yayın testleri

150 seçimi iki temada ve farklı boyutlarda denetle. Öğrenme kalitesi ve teknik hataları da ölç. Kritik hata yayını durdursun.

**Mevcut durum** — Mobil galeri üç boyutta ölçüm üretiyor. İş yalnız değişiklik isteklerinde çalışıyor ve hata ana kontrolü durdurmuyor. İki temada 150 seçimin tamamını bağlayıcı biçimde karşılaştıran kanıt yok.

**Kabul senaryosu** — Test ekranına sığmayacak kadar uzun bir başlık ekle. Kritik farkın yayını engellediğini gör. İki tema için 150 ekranın ölçümlerini ve karşılaştırmalarını listele.

[ci.yml · 122](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/.github/workflows/ci.yml#L122) · [ci.yml · 126](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/.github/workflows/ci.yml#L126) · [quality-gate.test.ts · 1](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/quality-gate.test.ts#L1)

### 93 · Yönetim paneli

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 9 · Yönetim ve güvenlik

Mobil yönetim ekranında gelir, gider, yapay zekâ kalitesi, hatalar, kullanıcılar ve sürümleri birleştir. Türkçe günlük özet ve net marj yüzde 25 altındaysa uyarı sun.

**Mevcut durum** — Günlük özet kayıt, ödeme, hata, takılan işler ve yapay zekâ harcamalarını izliyor. Bütün giderler dahil net marj yüzde 25 altına indiğinde çalışan uyarı doğrulanmadı.

**Kabul senaryosu** — Yapay veride yüzde 26 ve yüzde 24 marjı sırayla dene. Eşik uyarısını, tek günlük özeti ve eksik gider bilgisinin açıkça gösterildiğini kontrol et.

[daily-digest.ts · 21](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/admin/daily-digest.ts#L21) · [ops-gauges.ts · 1](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/admin/ops-gauges.ts#L1) · [daily-digest.test.ts · 1](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/daily-digest.test.ts#L1)

### 94 · Model ve maliyet seçimi

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 8 · Kredi ve abonelik

Görev riski ve kaliteye göre model seç. Yinelenen maliyetleri önle ve bütçe uyarısı üret. Fiyat veya model değişikliklerinde ürün sahibinin onayını koru.

**Mevcut durum** — Model seçiminde işlem, görsel, abonelik ve sayfa sayısı kullanılıyor. Kalite ve risk eşiğine göre karar ile her model değişikliğinde ürün sahibinin onayı birlikte doğrulanmadı.

**Kabul senaryosu** — Aynı isteği tekrar gönder. Tek maliyet oluşsun. Bütçe uyarısı sırasında kalite sınırının ve onaylı model listesinin korunduğunu denetle.

[model-router.ts · 65](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/ai/model-router.ts#L65) · [model-router.test.ts · 1](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/model-router.test.ts#L1) · [ops-gauges.ts · 1](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/admin/ops-gauges.ts#L1)

### 95 · Hizmet kesintisi

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 9 · Yönetim ve güvenlik

Onaylı yedek sağlayıcıya bağlamı koruyarak geç. Çift ücretlendirmeyi önle. Gerekirse hazır içerikle devam et ve sorunu bildir.

**Mevcut durum** — Bazı metin üretim hatalarında aynı hizmetin yedek modeliyle bir kez daha deneniyor. Bu yol ses ve görseli kapsamıyor. Başka sağlayıcıya güvenli geçiş ve hazır içeriğe dönüş doğrulanmadı.

**Kabul senaryosu** — Deneme ortamında metin ve ses hizmetlerini sırayla kes. Bağlam, izinler ve bakiye korunsun. Öğrenciye kullanılabilir içerik, yöneticiye uyarı ulaşsın.

[openai-client.ts · 80](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/ai/openai-client.ts#L80) · [openai-client.ts · 359](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/ai/openai-client.ts#L359) · [transient-retry.ts · 72](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/lib/ai/transient-retry.ts#L72)

### 96 · Yedek ve geri dönüş

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 9 · Yönetim ve güvenlik

Veritabanı ve dosyaları şifreli yedekle. Ayrı ortamda kurtarmayı ve seçili kaydı geri getirmeyi doğrula. Gizlilik ve ürün sahibi onayını koru.

**Mevcut durum** — Veritabanı yedeğinin alınması, içindekiler listesinin okunması, şifreleme ve 14 günlük saklama tanımlı. Dosyalarıyla birlikte geri açılmış bir sistem veya tek kayıt kurtarma sonucu doğrulanmadı.

**Kabul senaryosu** — Üretimden ayrı ortamda yapay veriyi ve dosyayı kurtar. Satırları, dosya bütünlüğünü ve erişim izinlerini karşılaştır. Gerçek yedek için ayrıca onay al.

[veritabani-yedek.yml · 76](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/.github/workflows/veritabani-yedek.yml#L76) · [veritabani-yedek.yml · 86](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/.github/workflows/veritabani-yedek.yml#L86) · [veritabani-yedek.yml · 123](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/.github/workflows/veritabani-yedek.yml#L123)

### 97 · Kontrollü yayın

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 10 · Yayın testleri

Ön kontroller, risk özeti ve önizlemeden sonra ürün sahibinden onay al. Yüzde 5, 25 ve 100 aşamalarıyla ilerle. Sorunda durdur ve devam eden dersi koruyarak geri al.

**Mevcut durum** — Yayın süreci ana dalın başarılı kontrolünü ve aynı sürümün kullanılmasını denetliyor. Bu süreçte ürün sahibi onayıyla yüzde 5, 25 ve 100 dağıtımı ve otomatik durdurma kanıtlanmadı.

**Kabul senaryosu** — Deneme ortamında ilk grupta hata üret. İkinci gruba geçilmesin. Geri dönüşten sonra açık ders ve sınav taslaklarının korunduğunu kontrol et.

[vercel-deploy.yml · 35](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/.github/workflows/vercel-deploy.yml#L35) · [vercel-deploy.yml · 63](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/.github/workflows/vercel-deploy.yml#L63)

### 98 · Gerçek telefonda hız

**Seçim C** · Henüz doğrulanmamış · Aşama 9 · Yönetim ve güvenlik

Düşük donanımda açılışı 2 saniyenin, dokunma yanıtını 100 ms’nin, sayfa geçişini 300 ms’nin, hazır ders ve podcast başlangıcını 1 saniyenin altında hedefle. Pil ve takılmaları ölç.

**Mevcut durum** — Hızla ilgili bazı kod kuralları sınanıyor. Düşük donanımlı fiziksel cihazda çalıştırılmış açılış, dokunma, geçiş, oynatma ve pil ölçümleri bu incelemede yok.

**Kabul senaryosu** — Aynı içerik ve ağ koşullarında soğuk açılışı ve hazır içeriği tekrar ölç. Ortanca ve en yavaş yüzde beşlik dilim sınırını, takılmaları ve pil değişimini raporla.

[perf-o12.test.ts · 4](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/perf-o12.test.ts#L4) · [mobil-denetim-6-kasim.test.ts · 1](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-denetim-6-kasim.test.ts#L1)

### 99 · Erişilebilirlik

**Seçim C** · Mevcut ancak geliştirilmesi gerekiyor · Aşama 2 · Mobil tasarım

Ekran okuyucu sırası, büyütülmüş yazı, kontrast, altyazı, sesli okuma ve azaltılmış hareketi destekle. Durumlar renksiz de anlaşılabilsin. TalkBack ve VoiceOver ile dene.

**Mevcut durum** — İçeriğe atlama, ana alan ve azaltılmış hareket için kontroller var. TalkBack ve VoiceOver ile baştan sona gezinme, büyük yazı ve kontrastın bütün ekranlarda korunması doğrulanmadı.

**Kabul senaryosu** — Ekran okuyucuyla kayıt, ders ve deneme incelemeyi bitir. Yüzde 200 yazıda doğru ve yanlış ayrımını renk olmadan kontrol et.

[faz3-erisilebilirlik.test.tsx · 6](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/faz3-erisilebilirlik.test.tsx#L6) · [brand-motion.css · 66](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/styles/brand-motion.css#L66) · [mobile-tap-targets.css · 26](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/src/styles/mobile-tap-targets.css#L26)

## Doğrulama kaydı

### Mevcut sürüm kontrolleri

- [Değişiklik kontrolleri](https://github.com/cortexplus55/burhancortexplus/actions/runs/52133225327) geçti.
- [Lesson V3 görsel kontrolü](https://github.com/cortexplus55/burhancortexplus/actions/runs/52133225338) geçti.
- [Ana dal kontrolleri](https://github.com/cortexplus55/burhancortexplus/actions/runs/52135621541) geçti.
- [Yayın ve temel işlev kontrolü](https://github.com/cortexplus55/burhancortexplus/actions/runs/52138097532) geçti.

Mobil galeri değişiklik isteğinde çalışıyor. Görüntü veya ölçüm farkı tek başına süreci durdurmuyor. Yerel test ortamı tarayıcının gerçek kaydırma ve sayfa değiştirme davranışını tam çalıştırmıyor. Bu nedenle fiziksel cihaz kabulü açık.

### Bu denetimde yeniden çalıştırılan testler

54 farklı dosya tek çalıştırmada denetlendi. 634 geçti, 0 başarısız, 0 atlandı. Aşağıdaki dosyalar uygulamanın tüm test kümesinin bir bölümüdür.

| Test dosyası | Geçen test |
|---|---:|
| [answer-key.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/answer-key.test.ts) | 10 |
| [bilge-onay-kaynak.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/bilge-onay-kaynak.test.tsx) | 7 |
| [canli-defter-hareket.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/canli-defter-hareket.test.tsx) | 1 |
| [credit-settlement.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/credit-settlement.test.ts) | 2 |
| [credit-system-v2.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/credit-system-v2.test.ts) | 8 |
| [daily-digest.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/daily-digest.test.ts) | 9 |
| [deneme-tek-anahtar-itiraz.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/deneme-tek-anahtar-itiraz.test.ts) | 6 |
| [deneme-tek-anahtar.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/deneme-tek-anahtar.test.ts) | 16 |
| [ders-sonu-testi.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/ders-sonu-testi.test.tsx) | 3 |
| [document-answer-verification.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/document-answer-verification.test.ts) | 17 |
| [document-signed-upload.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/document-signed-upload.test.ts) | 3 |
| [document-upload-error-messages.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/document-upload-error-messages.test.ts) | 3 |
| [duel.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/duel.test.ts) | 7 |
| [exam-review-focus.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/exam-review-focus.test.tsx) | 7 |
| [exam-voice-qa.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/exam-voice-qa.test.ts) | 3 |
| [faz3-erisilebilirlik.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/faz3-erisilebilirlik.test.tsx) | 17 |
| [faz4-akilli-kavrama.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/faz4-akilli-kavrama.test.ts) | 9 |
| [flashcard-round.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/flashcard-round.test.ts) | 4 |
| [giris-saglayicilari-ekran.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/giris-saglayicilari-ekran.test.tsx) | 12 |
| [ikiz-sinav-belgeler.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/ikiz-sinav-belgeler.test.ts) | 3 |
| [merkezi-kredi-cuzdan.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/merkezi-kredi-cuzdan.test.ts) | 17 |
| [mistake-notebook.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mistake-notebook.test.ts) | 15 |
| [mobil-adim-1.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-adim-1.test.ts) | 36 |
| [mobil-ana-ekran-gezinme.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-ana-ekran-gezinme.test.tsx) | 9 |
| [mobil-denetim-6-kasim.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-denetim-6-kasim.test.ts) | 47 |
| [mobil-genel-ilk-adim.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-genel-ilk-adim.test.tsx) | 7 |
| [mobil-genel-ogrenme.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-genel-ogrenme.test.ts) | 10 |
| [mobil-ilk-acilis-v2.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-ilk-acilis-v2.test.tsx) | 39 |
| [mobil-kayitsiz-ders.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-kayitsiz-ders.test.tsx) | 3 |
| [mobil-materyal-akisi.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-materyal-akisi.test.tsx) | 24 |
| [mobil-sinavlar-profil.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-sinavlar-profil.test.tsx) | 13 |
| [mobil-tema-galeri.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mobil-tema-galeri.test.tsx) | 17 |
| [mock-exam-publication-key.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/mock-exam-publication-key.test.ts) | 3 |
| [model-router.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/model-router.test.ts) | 14 |
| [native-acilis-akisi.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/native-acilis-akisi.test.tsx) | 14 |
| [net-kpss-tahmini.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/net-kpss-tahmini.test.ts) | 3 |
| [official-setup.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/official-setup.test.ts) | 13 |
| [ogretmen-v3-hafiza.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/ogretmen-v3-hafiza.test.tsx) | 18 |
| [p1-dedup.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/p1-dedup.test.ts) | 14 |
| [paket-j1-cihaz.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/paket-j1-cihaz.test.ts) | 22 |
| [paket3-kalite-hata-gunlugu.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/paket3-kalite-hata-gunlugu.test.ts) | 14 |
| [perf-o12.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/perf-o12.test.ts) | 2 |
| [podcast-chrome.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/podcast-chrome.test.tsx) | 8 |
| [podcast-formats.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/podcast-formats.test.tsx) | 6 |
| [profile-dashboard.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/profile-dashboard.test.ts) | 2 |
| [profile-dialog.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/profile-dialog.test.tsx) | 7 |
| [quality-gate.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/quality-gate.test.ts) | 23 |
| [question-difficulty.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/question-difficulty.test.ts) | 22 |
| [simulations.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/simulations.test.ts) | 10 |
| [stale-credit-reservations.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/stale-credit-reservations.test.ts) | 5 |
| [store-checkout.test.tsx](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/store-checkout.test.tsx) | 36 |
| [transient-retry.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/transient-retry.test.ts) | 5 |
| [usage-cost-record.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/usage-cost-record.test.ts) | 2 |
| [usage-limits.test.ts](https://github.com/cortexplus55/burhancortexplus/blob/44ddde55e9479c25ed689371d1ac13f5b0c8bf8a/cortex-plus/tests/unit/usage-limits.test.ts) | 7 |

### Sonraki incelemede

Karar numarasını ve seçimini koru. Yeni sürüm kimliğini, değişen davranışı, test sonucunu ve varsa cihaz görüntüsünü ekle. Doğrulanmamış koşulu kanıtsız kapatma.
