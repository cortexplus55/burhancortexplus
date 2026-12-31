# Hazırlık 61 · İkinci soruya tek dokunuşla geçiş

31 Aralık 2026 · K024 ve 10.9 kısmi. Önceki sürüm `65e94ec0ea7b9ca1ad6ca49217ad5c40b35a7eba`. Bu klasörü ekleyen commit aday sonucu içerir.

## Neyin nedeni biliniyor?

[30 Aralık](https://github.com/cortexplus55/burhancortexplus/actions/runs/52696180701/job/163084423924) ve [31 Aralık](https://github.com/cortexplus55/burhancortexplus/actions/runs/52923384471/job/163848600602) günlüklerinde Chromium, “Hazırlık 61 · öğrenci görünümünde açılır ve dar ekrana sığar” testinde ilk turda takıldı. Eski `mobil-hazirlik.spec.ts:24` içinden [mobil-hazirlik.ts:97](https://github.com/cortexplus55/burhancortexplus/blob/65e94ec0ea7b9ca1ad6ca49217ad5c40b35a7eba/cortex-plus/tests/e2e/mobil-hazirlik.ts#L95-L104) satırına gelindi. 0, 1, 1 seçimlerinin ilkinde “Kontrol et” ve “Devam et” sonrasında “Soru 2 / 3” beklenirken **testin toplam 30 saniyesi** doldu. Tekrar geçti. İlk denemenin olay izi elde yok. Tekrar sırasında açılan iz, ilk tıklamanın nereye gittiğini göstermiyor. İki tarihsel neden de açık. Kart kütüphanesinin farklı zaman aşımı bunun kapsamında değil.

Yerel öğrenci sayfasında aynı belirtiyi kaydettik. 360 × 740 pikselde şık ve açıklama için yumuşak kaydırma, tarayıcı otomasyonunun düğmeyi görünür alana kaydırmasıyla çakışabiliyordu. Normal tarayıcı tıklamasına yakın ama ayrı olan kontrolde ilk iki ileri düğmesinde basma süresi 100 ms idi. Önce dört turdan birinde şu sıra ölçüldü.

| Tarayıcı zamanı | Olay | Gözlem |
|---|---|---|
| 1349 ms | Kontrol et | İlk soru, ilk yanıt saklı, başlangıç isteği 200 |
| 1352–1443 ms | Açıklama ve kaydırma | Kaydırma 157 → 182 px, etkin düğme 598–646 px |
| 1461 ms | Kaydırma sonu | Kaydırma 352 px, düğme yaklaşık 538–586 px |
| 1462–1565 ms | Basma, bırakma, tıklama | y ≈ 585,89 px. Gerçek olay hedefi düğmenin dışındaki `div.cp-quiz-action-bar`. Odak gövdeye geçti. Sonradan aynı koordinattaki `elementFromPoint` düğmeyi buluyordu. |
| Süre dolumu | Soru 1 açık kaldı | Sekme konumu 0. Sonuç, tanı, erteleme veya kredi yazımı yok. |

Bu yerel örnekte olay düğmeye gitmediği için React’in ilerleme işlevi çağrılmadı. İlk iki sorunun geçişi yereldir. Başlangıçtan sonra ağda kayıt yalnız bitişte yapılır. Sabit ekrandaki elle hedeflenmiş 175 ms basışlar önce de geçti. Fiziksel telefonda aynı tıklama kaybı olduğunu söyleyemeyiz.

## Ne değişti?

- [Tanışma](../../../src/components/parity/exam-intro-quiz.tsx) [soru bileşeninde](../../../src/components/parity/exam-quiz-play.tsx) sadece bu akış için şık ve açıklama konumunu animasyonsuz ayarlıyor. Düğme, çift dokunuş koruması, diğer sınavların geçişleri, puan ve kayıt kodu korunuyor.
- [Mobil kaydırma payı](../../../src/styles/studio-exams.css) sabit alt menü varken onun 84 pikselini de hesaba katıyor. Menü ve düğme stili aynı. 360 pikselde otomasyon düğmeyi tekrar kaydırmadan ölçülen açıklamanın son satırını düğme 11 piksel örtüyordu.
- [Birim kontrolü](../../../tests/unit/intro-continuity.test.tsx) önce iki yumuşak kaydırmayı yakaladı. [Tarayıcı testi](../../../tests/e2e/mobil-hazirlik.spec.ts) aynı [başlangıç örneği](../../../tests/e2e/mobil-hazirlik.ts) ile açıklama ve düğme aralığını en az 28 piksel, düğme yüksekliğini en az 44 piksel ölçüyor. Otomatik yeniden konumlama olmadan görünen merkeze tek dokunuşla ikinci soruyu arıyor. Mevcut üç sorulu test de aynen çalışıyor. Başarısızlıkta yalnız 61 örneğinin en fazla 36 hedef, konum ve odak olayı CI günlüğüne gider. İçerik, kimlik ve yanıt yazılmaz. Süre, tekrar, görsel eşik ve referans değişmedi.

## Karşılaştırma

Aynı iki Playwright testini eski ürün derlemesine de bağladık. Eski üç soruluk akış, basış süresini değiştirmeden yine **Soru 2 / 3** beklerken 30 saniyede durdu. [Olaylar](fixture-before.json) ilk soruda 4390 ms'de “Kontrol et” tıklamasını, 4574 ms'de düğme 537,89–585,89 px iken y=585,89 px koordinatının **DIV** üzerinde sonlandığını gösteriyor. Düğme etkin, `hit=false`. Yeni görünürlük testi de eski üründe 28 piksel yerine −31,89 piksel ölçtü. Bu iki yerel kayıt, GitHub'daki ilk denemelerin izi yerine kullanılamaz.

| Öğrenci rotası, ilk açıklama | Önce | Sonra | Kart altı ile düğme arası |
|---|---|---|---|
| 360 × 740 · %100 · açık | [Önce](360_100-once.png) | [Sonra](360_100-sonra.png) | −32 → 34 px |
| 390 × 844 · %125 · koyu | [Önce](390_125-once.png) | [Sonra](390_125-sonra.png) | −32 → 40 px |
| 430 × 932 · %200 · açık | [Önce](430_200-once.png) | [Sonra](430_200-sonra.png) | −41 → 43 px |

Kısa alana sığmayan açıklamalar başından açılır. %200 yazıda 360 pikselde üç soru, 390 pikselde son soru kaydırma gerektirdi. [360 pikselde elle kaydırma taklidi](360_200-kaydirma.png) ve 390/430 pikselde aynı kontrolle dokuz açıklamanın tamamında son satır ve düğmeye erişildi. Açık/koyu, kök temanın seçimidir. Ekranın kendi koyu yüzeyi korundu. Görseller ölçüm kanıtıdır, görsel karşılaştırma referansı değildir.

## Kapsam ve sınırlar

- [Tur listesi](cases.csv) ayrı tarayıcı bağlamlarında önce 50/51, sonra **69/69**. Yerel Chromium, daraltılmış Next üretim derlemesi, dış ağ kapalı. 360/390/430 px, %100/125/200, açık/koyu, seçili birleşimler. `fixture` adıyla çalışan fikstürün 16 aday turu hazır yanıt kullandı. Puan veya kredi kanıtına alınmadı.
- Ayrı **53 aday turunda** gerçek `/deneme-sinavlari/[prepId]/tanisma` sayfası ve [Next kayıt ucu](../../../src/app/api/learning/exam-prep/intro/route.ts) çalıştı. Birinde hazırlıktaki “Seviye tespiti” ile girilip plana geri dönüldü. Soru bankası, kimlik ve Supabase HTTP sınırı bellek içi taklitti. Gerçek PostgreSQL veya fiziksel telefon sonucu yok. Her turda 55°, 20 ve 10 sırasıyla işlendi, ekranda ve kayıt taklidinde 2/3, bir deneme güncellemesi, bir tanı, 100 → 100 bakiye, sıfır kredi yazımı. Veri servisi taklidi kapsamı dışındaki şema kontrollerini reddetti.
- [Seçili öğrenci olayları](events.ndjson) her serinin başında yapay hazırlık ve deneme kimliğini, istekleri ve yazımları içeriyor. Koşucu, başlangıç yanıtındaki kimliği denetledi. Bitişte kimlik istekten okunur. `ss` sekmedeki sıfır tabanlı soru konumu, `ys` kaydırma, `bar` yuvarlanmış düğme kenarları, `target` gerçek olay hedefi, `hit` olay anında aynı noktadan ayrıca sorgulanan öğe. Fikstür JSON'unda ise `hit` gerçek hedefin düğme içinde olmasıdır.
- `click/tap` tek, `burst` aynı noktaya peş peşe iki dokunuş. `hold` Devam et üzerinde 100 ms basış, `press175` görünür merkezde 175 ms basış. Bunlar sadece yerel girdi çeşitleri. Adayda aynı dört `hold` koşusu geçti. `slow` 85 ms ağ gecikmesi ve iki kat CPU yavaşlatma, fikstürde ayrıca üç kat CPU yavaşlatma. `back` sekme dondurma ve dönüş, `offline` ilk sorudan ikinciye ağ kapalı, `resume` ikinci soruda B seçilip bağlantı döndüğünde yenileme, `read` büyük yazıda son satıra kaydırma.
- `late` ilk başlangıç yanıtı bekletilip ekran yenilendi. Yeni başlangıç yüklendikten ve ikinci soruya geçildikten sonra eski sayfanın yanıtı serbest bırakıldı. Yeni seçim korunuyordu. Bu, aynı bileşene iki eşzamanlı yanıt işlendiğini göstermiyor. `drop` iki turda kayıt öncesi kesinti, `lost` iki turda yazımdan sonra kayıp yanıt. Tekrar öncesi doğrulanan yazım sayıları sırasıyla 0 ve 1. Öğrenci tekrar denediğinde aynı deneme ve cevaplar kullanıldı.
- Yedi dosyada 32 birim testi ve değişen dosyaların ESLint denetimi geçti. İki Playwright senaryosu adayda ilk çalıştırmada 2/2 ve ayrıca beş bağımsız tekrarda 10/10 geçti. Otomatik yeniden deneme kapalıydı. Sunucu kurulumu yalıtılmışken `playwright test tests/e2e/mobil-hazirlik.spec.ts --grep 'Hazırlık 61 ·' --project=chromium --retries=0` ile uygulanabilir. 69 tura bu ayrı kontroller dahil edilmedi.
