# Podcast konumu ve uzun soru geçmişi · 30 Aralık

## Karar düzeltmesi · K047, 6.1 ve K048

**27 Aralık tarihli C seçimine göre Devam et, Bilge’ye sorulduğunda durulan saniyeyi korur.** Daha önce cümle başına gitmek başarı sayılmıştı. Aşağıdaki 982110cc panel ölçümü bu nedenle önceki kusurun kaydıdır.

### K047 ve 6.1 · Sorudan sonra aynı saniye

İki bağımsız profille sınav hazırlığı oynatıcısını yeniden açtım. Önce öğrenci Oynat’a dokundu. Olağan duraklatma ve devamdan sonra ikinci satırda Bilge’ye sordu. İstek “Doğrusal bağımsızlık” bölümünü, “Üç tekil değer de pozitif.” cümlesini ve “Neden üçü de pozitif olmalı?” sorusunu içerdi. Sonraki cümleyi içermedi. [Yanıt · 360](soru.png) ve [büyük yazı · 390](soru-buyuk.png) ekranlarında sunulan açıklama yerel taklittir.

| Boyut ve tema | Soru sırasında duruş (sn) | Devam et ile ilk playing (sn) | Mutlak fark (ms) |
|---|---:|---:|---:|
| Önce · 360 açık | 7,23824 | 0,0 | 7238,24 |
| 360 açık | 7,207756 | 7,20325 | 4,506 |
| 390 koyu | 7,350784 | 7,350512 | 0,272 |
| 430 açık | 7,49505 | 7,494787 | 0,263 |
| 360 koyu | 7,334745 | 7,335075 | 0,33 |
| 390 açık | 7,259971 | 7,259786 | 0,185 |
| 430 koyu | 7,165206 | 7,165205 | 0,001 |

[Tarayıcı kaydı](bilge.json). 22 saniyelik aynı aranabilir ses satırında en yüksek fark 4,506 ms oldu. Yanıt gelince ses kendiliğinden açılmadı. Her koşuda yalnız bir sohbet isteği çıktı. Ekran bunu ayrı 1 kredilik işlem olarak gösterdi. Test yanıtı tarayıcıda verildi, sohbet için tahsilat veya sağlayıcı doğrulaması yapılmadı. Tekrar dinlemede yeni ses isteği, podcast üretimi ve ek kredi hareketi olmadı. 89. saniye testi ayrıca son zaman olayından sonra 375 ms ilerleyen taklit sesin 89,375’e döndüğünü doğruladı.

### K048 · Tek öneriyle başlama

[Önce](amac-once.png) beş seçim aynı anda görünüyordu. Sınavdan önce hızlı tekrar yazınca Diyalog kaldı. Aynı PDF ile her iki sentetik hesapta açık yanlış bulunduğu için ilk öneri Soru-Cevap oldu. Öğrenci biçim seçmeden amacını yazınca öneri değişti.

| Amaç | Önerilen yayın | Eksik kapsamı seçilirse | Onay |
|---|---|---|---|
| Sınavdan önce hızlı tekrar | [Özet · Ada · yaklaşık 1 dk](hizli.png) | Tilakoit zarı | [15 kredi](hizli-teklif.png) |
| Sıfırdan öğrenmek | [Basit anlatım · Ada · yaklaşık 4–10 dk](basit.png) | Oksijenli solunum | [15 kredi](basit-teklif.png) |

360, 390 ve 430 px genişliklerde, açık ve koyu temada altı koşu geçti. 390 px için yazı %125 olarak ayarlandı. Tek ana oluşturma düğmesi görünür. Beş biçim Ayarları değiştir ile açılır. Elle seçilen Derinlemesine yeni amaç girilince korundu. Öneriye dön ile otomatik seçim yeniden başladı. Kapsam kendiliğinden değişmedi. Öğrencinin seçtiği eksikler için sunucu teklifi alındı ve yalnız son onayda doğru biçim, PDF, kavram ve kredi ile tek üretim isteği çıktı. Bu isteğin cevabı hazır test verisiydi. Öneri sınırlı Türkçe amaç ifadeleri ve PDF ile eşleşen açık yanlışlara dayanıyor. Serbest dilin tamamını anlama, gerçek sesli içerik kalitesi veya fatura kabulü sağlamaz.

[Öneri kuralları](../../../src/lib/learning/podcast-formats.ts) · [Oynatıcı testi](../../../tests/unit/podcast-continuity.test.tsx) · [Tercih ve teklif testi](../../../tests/unit/study-position-ui.test.tsx). Düzeltme turunda 54 dosyada 573 yerel test geçti.

## 982110cc · Önceki deneyin kapsamı

**K047 ve 9.4** için ölçü, ikinci tarayıcıda kullanıcı dinlemeyi seçtiğinde ikinci satırın ilk `playing` olayındaki `HTMLAudioElement.currentTime` değeridir. Önceki [efb331d](https://github.com/cortexplus55/burhancortexplus/commit/efb331d59a930b4d5a4387aa7b1802ce19f631c6) sürümünde 7,069196 saniyede durdurduğumda yalnız `step=1` yazıldı. B profili 0,000 saniyeden başladı.

[Önce · 360](once.png) · [Sonra · 360](sonra.png) · [390 koyu, %125](hiz.png) · [Hazırlık çaları](hazirlik.png) · [Bilge paneli](ara.png) · [Geçersiz saniye](gecersiz.png) · [Geç yazım](gec.png)

## Ölçüm

20 yerel tarayıcı senaryosu tamamlandı. İki çaların 12 aktarımına ek olarak üç biçim teklifi akışı, iki hafıza arası ve üç soru geçmişi akışı sınandı. Aynı uygulama bileşenlerinin yerel görüntüleri paylaşıldı. Bunlar görsel karşılaştırma için yeni referans olarak kullanılmadı.

- Aynı sentetik hesabın iki ayrı Chromium profilinde Stüdyo ve deneme hazırlığı öğrenci rotalarını açtım. Yerel Next.js, PostgreSQL 17, taklit kimlik ve depolama adaptörü kullandım. Oturum, konum, kredi kaydı ve geçmiş sorguları yerel veritabanına gitti. Laboratuvarın eksik genel şema denetimi ve ilgisiz 404 kayıtları tam Supabase ve servis sağlığı kabulü sağlamaz.
- Her satır, aralık isteğini destekleyen yerel 22 saniyelik sessiz WAV dosyasını ayrı adresten oynattı. Medya saatini ve oynatmayı tarayıcı yönetti. İlk profil için ses yanıtı hazırlandı. İkinci profil imzalı bağlantı taklidini yalnız yerel dosyaya çevirdi. Stüdyo’da `cachedOnly` yolu, hazırlıkta kayıtlı ses okuması çalıştı. Ses üretimi ve sağlayıcı maliyeti ölçülmedi.
- A ikinci satırı açtı, yedi saniyeyi geçince durdurdu ve hesabına kaydetti. B sessiz açıldı. B'de Oynat sonrasındaki ilk oynatma olayında ikinci dosya ve aranabilir tek aralık doğrulandı. 390 pikselde kök yazı 20 px, diğerlerinde 16 px. Ölçüm toplam yayın zamanından bağımsızdır.

| Çalar | Genişlik ve tema | Hız | A duraklama (sn) | SQL (ms) | B ilk oynatma (sn) | SQL farkı (ms) |
|---|---|---:|---:|---:|---:|---:|
| Stüdyo | 360 açık | 1× | 7,199923 | 7200 | 7,2 | 0,0 |
| Stüdyo | 390 koyu | 1,25× | 7,101271 | 7101 | 7,101 | 0,0 |
| Stüdyo | 430 açık | 1× | 7,10106 | 7101 | 7,101 | 0,0 |
| Stüdyo | 360 koyu | 1× | 7,10358 | 7104 | 7,104 | 0,0 |
| Stüdyo | 390 açık | 1,25× | 7,108445 | 7108 | 7,108798 | 0,798 |
| Stüdyo | 430 koyu | 1× | 7,120557 | 7121 | 7,121 | 0,0 |
| Hazırlık | 360 açık | 1× | 7,10622 | 7106 | 7,106 | 0,0 |
| Hazırlık | 390 koyu | 1× | 7,066719 | 7066 | 7,066 | 0,0 |
| Hazırlık | 430 açık | 1× | 7,069071 | 7069 | 7,070118 | 1,118 |
| Hazırlık | 360 koyu | 1× | 7,060792 | 7061 | 7,061 | 0,0 |
| Hazırlık | 390 açık | 1× | 7,339999 | 7337 | 7,337 | 0,0 |
| Hazırlık | 430 koyu | 1× | 7,065074 | 7065 | 7,065 | 0,0 |

[Kimliksiz medya ölçümleri](olcum.json). Her satırda mevcut sentetik bakiye 100 kaldı. Rezervasyon ve kredi hareketi sayıları değişmedi. Bu, yerel tekrarın **0 ek kredisi** olduğunu gösterir. Fatura veya gerçek ödeme kanıtı yok.

## Kesinti ve tekrar

- **Stüdyo** konumunu açık istekle kaydetti. Ses geç gelince istenen saniyeyi bekledi. Üçüncü satıra geçiş sıfırdan başladı. Yazım işlendikten sonra yanıt kesildi. Öğrenciye kesin başarı gösterilmedi. Yeni sürümün üzerine geç yazım, eski istemcinin saniyesiz yazımı ve silmeden önceki sürümle tekrar 409 aldı. Geçersiz alanlar 400 aldı.
- **360 px, iki tema**. Önceki biçimde saklanan satır açık uyarıyla baştan dinlendi. 22 saniyelik seste 27. saniye isteği oynatılmadı. Başka hesabın oturumu 403, kesinleşmemiş işlem 409 aldı. Yeni ses ve tahsilat başlatılmadı.
- **Önceki ölçüm**. Hazırlık kaydında kullanıcı, hazırlık, konu, biçim, senaryo özeti, kesinleşmiş rezervasyon ve aynı tutardaki borç eşleşti. Aynı tarayıcıdaki durdurup devam etme farkı 1,569 ms veya daha azdı. Bilge’ye sor panelinden dönünce ikinci satırda ilk oynatma konumu en fazla 0,003506 saniyeydi. Yalnız panel geçişi sınandı. Gerçek öğretmen yanıtı yok. Ortak veya eski yerel kayıtlar için bu kanıttan cihazlar arası aktarım sonucu çıkarılamaz.
- Yeni isteğe bağlı alan `exam_prep_podcasts.study_position` yalnız yerel şemada denendi. Boş provada geri alınabildi. Veri varken kaldırma testi durdu. Uygulama geri alınırsa sütun korunmalı. Önceden kalmış #945 tahsilatının teslimi bilinmiyorsa **yayın durur**. Bu çalışma geçmiş hizmet teslimini doğrulamaz.

## K048 · Aynı PDF ile iki öğrenme amacı

[Kişisel verisiz biyoloji deneme PDF’i](../../../tests/fixtures/feature-audit/Biyoloji-Fotosentez-ve-Solunum.pdf) için `pdftotext -layout` çıktısının SHA-256 değeri `7b5f7e256518f21e9400685776b45a7ffd277281b83224e92685626d28c083dc`. Bu tur önceden işlenmiş PDF ve sentetik soru yanlışlarıyla başladı. Yeniden yükleme veya gerçek model değerlendirmesi yapılmadı.

Aynı PDF’nin [birinci hesabında tilakoit zarı](teklif-a.png), [ikinci hesabında oksijenli solunum](teklif-b.png) seçildi. Öğrenci kapsamı ve teklifi kabul edene kadar üretim isteği çıkmadı. Diyalog için Ada ve Kerem ile yaklaşık 4–10 dakika, Özet için Ada ile 1 dakika, Soru-Cevap için Ada ve Kerem ile 5–10 dakika gösterildi. Bu iki örnekte güncel V1 teklifi en fazla 15 kredi, tekrar 0 kredi oldu. Biçim değişikliği ücretli işlemi başlatmadı. Yalnız kabul edilen Soru-Cevap isteklerindeki PDF, kavram, biçim ve onaylanan ücret kontrol edildi. Üretim yanıtı taklitti.

[Hafıza seçeneği](hafiza.png) aynı kayıt içinde uygun soru ve yanıt arasına isteğe bağlı dört saniye koydu. Yanıt satırı bu sırada gizlendi. İlk satır sonuna yakın konumdan başlayarak iki farklı örnekte bitiş ile sonraki oynatma arasında 4,053 ve 4,068 saniye ölçüldü. Her örneğin yanıt başlangıcı kaynak metinde arandı. Yeni üretim, kendiliğinden hesap kaydı veya puanlama olmadı. Bu davranış altıncı ücretli format eklemez. Sınav Radyosu hazır yayınların ayrı listesidir. Her PDF'den yeni radyo üretimi ve beş öğrenme amacının gerçek sesli ders kalitesi açık.

## K029 · Aynı sorunun öncesi

Üçüncü sorudaki ilk görüşmenin üzerine aynı soruya ait 241, dördüncü soruya ait ayrıca 241 sentetik tur eklendi. Ayrı oturumda soru başına ilk 120 tur yüklendi. [Önceki mesajları göster](gecmis.png) ile iki kez geri gidince [en eski açıklama](ilk.png) açıldı. Okuma başına en fazla 120 işlem ve 240 öğrenci satırı, zaman ve kimlik sıralaması, soru sürümü ve sahiplik denetimi kullanıldı. Düzeltilmiş anahtarda eski sürüm 409, başka hesapta erişim 404 aldı. Önceki konuşmanın yapay bir kredilik hareketine yeni kesinti veya model çağrısı eklenmedi.

## Değişikliklerin izi

[Podcast değişiklikleri](https://github.com/cortexplus55/burhancortexplus/commit/89b9aaac832b987debccc307fd188bf9dd297c9f) · [Soru geçmişi değişiklikleri](https://github.com/cortexplus55/burhancortexplus/commit/eb2bd3b44249c6fa65c3d5ef6d3c39f8f4014c6c)

- [Stüdyo](../../../src/components/learning/studio/podcast-studio.tsx), [hazırlık çaları](../../../src/components/parity/exam-podcast-player.tsx), [tarayıcı medyası](../../../src/lib/learning/podcast-position.ts), [hesap konumu](../../../src/app/api/learning/study-position/route.ts), [teslim denetimi](../../../src/lib/learning/prep-recording-access.ts), [yerel şema](../../../supabase/migrations/20261230183100_prep_podcast_position.sql).
- [Geçmiş okuması](../../../src/lib/learning/mock-exam/review-thread.ts), [sayfalama testi](../../../tests/unit/review-thread.test.ts), [görünürlük ve taslak](../../../tests/unit/coach-recovery.test.tsx), [konum](../../../tests/unit/podcast-bookmark.test.ts), [şema](../../../tests/unit/study-position-db.test.ts), [hazır ses](../../../tests/unit/kredisiz-arsiv.test.tsx).
- 53 dosyada yinelenenleri çıkarınca 564 odaklı yerel test geçti. Değişen TypeScript dosyalarının tip ve lint denetimleri temiz. Görsel eşiklere ve referanslara dokunulmadı. Gerçek kilit ekranı, Bluetooth, gelen arama, fiziksel cihaz devri, sağlayıcı, mağaza, fatura ve kârlılık kabulü açık.
