# Ayarlar, alt gezinme ve Canlı Defter

31 Aralık 2026 · K073 ve K075 · [Önceki kaynak](https://github.com/cortexplus55/burhancortexplus/commit/623923e5aa76eb2d6b3efd8c4aa2a37883f52d0b) · İki karar da kısmi

## Değişen davranış

[Geçiş denetimi](../../../src/lib/ui/view-transition-nav.ts) yalnız telefonun hareket tercihini okuyordu. Öğrenci Hafif’i seçtiğinde ve Otomatik iki işlemci algıladığında kabuk zaten `data-calm` işaretini koyuyordu. Buna rağmen sekmelerde tarayıcı geçişi, derste 24 piksel kayma başladı. Denetim artık kabuktaki kararı da okuyor. Ayar, cihaz koşulu ve sekme yönü hesaplarını çoğaltmadık. Standart seçeneği, yükleniyor göstergeleri, [mevcut logo kararı](../../../src/styles/ui-v2-sakin.css), öğretmen ve kareli defter stilleri aynı kaldı.

| 390 px, %100 yazı, yerel Chromium | Önce | Aday |
| --- | --- | --- |
| Standart, titreşim açık, Sınavlar | 1 görünüm geçişi, 1 seçim dizisi | 1 görünüm geçişi, 1 seçim dizisi |
| Hafif, titreşim kapalı, Sınavlar ve Ana Sayfa | 2 görünüm geçişi | 0 |
| Hafif, Kesirler dersinde Devam et | 1 adet `translateX(24px)` | 0, örnek açıldı |
| Otomatik, 2 işlemci taklidi, aynı iki sekme | 2 görünüm geçişi | 0 |
| Standart, işletim sisteminde hareketi azalt, Sınavlar | 0 | 0 |

İlk tanı koşularında dersin iki açılış süresi bildirimi bilinmeyen istek olarak raporlandı. Yalnız `/api/learning/lesson-timing` yerel ölçüm olarak ayrılıp 390 px önceki sürüm yeniden ölçüldü. Model veya kredi isteği bu istisnaya girmiyor. Eski kodda [iki yeni birim testi](../../../tests/unit/sinematik-gecisler.test.tsx) birer beklenmeyen çağrı yakaladı. Düzeltmeyle sekiz dosyada 97/97 test geçti. Yayın ölçütü denetimi de dahil edildiğinde dokuz dosyada 106/106 geçti.

## Aynı öğrenci ekranlarının kayıtları

| Yol | Önce | Aday |
| --- | --- | --- |
| Sınavlar · 390 px | [Açık](once-390-exam.png) | [Açık](sonra-390-exam.png) |
| Yeni çalışma alt paneli · 390 px | [Açık](once-390-plus.png) | [Açık](sonra-390-plus.png) |
| Anlatımdan örneğe · 390 px | [Açık](once-390-example.png) | [Açık](sonra-390-example.png) |
| Yeniden açılmış krem defter · 390 px | [Koyu](once-390-reopen.png) | [Koyu](sonra-390-reopen.png) |
| Sınavlar · 360 px, %200 | [Açık, ilk tanı](once-360-large-exam.png) | [Açık](sonra-360-large-exam.png) |

Sekiz çiftte tüm pikseller aynı. Yukarıdaki tablodaki çözülmüş örnek dışında dört çift ve 390 px [önceki](once-390-paper.png) ve [yeni](sonra-390-paper.png) ilk defter sayfası, [önceki](once-390-low-exam.png) ve [yeni](sonra-390-low-exam.png) elle Koyu seçilmiş sınav listesi, [önceki](once-390-panel.png) ve [yeni](sonra-390-panel.png) Kütüphane ile [önceki](once-390-home.png) ve [yeni](sonra-390-home.png) ana ekran dahil.

İki çiftte maskesiz fark var. 390 px çözülmüş örnekte 671 pikselin tamamı [ilerleme çubuğunda](../../../src/components/parity/exam-lesson-steps.tsx#L1900) (x 70–237, y 70–73). İki ekran da 2/3 adımını gösteriyor. Ayarlar’da [önceki](once-390-preferences.png) ve [sonraki](sonra-390-preferences.png) kayıtlar arasında 215 pikselin tamamı hareketli logo alanında (x 16–71, y 20–55). PNG’ler yerleşimi gösteriyor. Geçiş sayıları, tarayıcının `startViewTransition` çağrılarından ve adımın Web Animations karelerinden ölçüldü. [Ham sayaçlar](olcum.json) ile [öğrenci senaryosu](../../../tests/local/settings-route.mjs) ayrı kayıttır. Hiçbir PNG görsel kabul referansına eklenmedi.

## Yeniden ölçüm

- Yalıtılmış yerel Next derlemesi, üretim ortamı dosyaları olmadan, uygulama 127.0.0.1:3178 ve yapay hesap servisi 127.0.0.1:3177. Yalnız test derlemesinde mevcut Hareket ve efektler seçicisi erişilebilir olmalı (`NEXT_PUBLIC_ADAPTIVE_MOTION=on`). Canlıda bu seçeneğin açık olduğu varsayılmadı. Sunucuda [yerel ağ sınırı](../../../tests/local/loopback-only.mjs), tarayıcıda izinli iki köken, gerçek hizmetlere çıkış yok.
- Görüntüler için mevcut boş bir çıktı dizinini `CP_CAPTURE` olarak verip `node tests/local/student-route.mjs --preferences` çalıştır. Gerçek Ayarlar yolundan (/ayarlar) uygulamanın kendi radyo düğmeleri, titreşim anahtarı ve hareket listesi kullanılır. Tema, hareket ve titreşim değerleri depoya test tarafından yazılmaz. Oturum çerezi yapaydır. [CI tarayıcı testi](../../../tests/e2e/studio-mobile.spec.ts#L126) ayrıca hesap fikstüründeki görünüm seçicisini kullanır.
- Her koşulda temiz kalıcı Chromium profili. Sistem açık → koyu, elle Açık → tarayıcı tamamen kapalıyken koyu sistemle yeniden açılış, elle Koyu → açık sistemle yeniden açılış, tekrar Sistem → yeniden açılış ve sistem rengi değişimi. Her açılışta aynı yapay öğrenciyle oturum kuruldu. Telefonun kendi oturum saklama özelliği sınanmadı.
- 360 × 800, 390 × 844 ve 430 × 932 CSS pikselde %100 ve %200 kök yazı (16 ve 32 px). Altı koşulun her birinde gerçek sekme bağlantısına altı kez dokunuldu. Seçili bağlantının `aria-current=page` değeri, 3 px renk şeridi, opaklığı ve görünür alanı 36/36 geçişte ölçüldü. İlk görüntü alma denemesinde yükleme iskeleti de sekmeyi işaretliyordu. O kayıtlar elendi. Sınav kartı veya gerçek ders bağlantısı görünmeden artık ekran kaydedilmiyor.
- 6/6 standart kontrolde taklit Android köprüsü birer `selectionStart → selectionChanged → selectionEnd` dizisi aldı. Titreşim kapatıldıktan sonraki 30 sekme dokunuşunda çağrı yok. Hafif ve Otomatik iki işlemci taklidinde 24, sistemin hareketi azalt tercihinde 6 geçişte tarayıcı kayması yok. Altı kez örnek açıldı, 24 px adım kayması tekrarlanmadı. Bu bir pil tasarrufu veya donanım testi değildir.
- Adayın 84 ekran ölçümünde belge genişliği görünüm alanını aşmadı. Kök yazı boyutu her adımda ölçüldü. Bazı denetimler sabit piksel boyutunda kalıyor. Her içerik satırının iki kat büyüdüğü sonucuna varılamaz. Ek örnekler [430 px sınav](sonra-430-large-low-exam.png), [alt panel](sonra-430-large-low-plus.png), [Kütüphane](sonra-430-large-panel.png) ve [krem defter](sonra-430-large-reopen.png).
- Altı koşulda hesap sınırındaki kredi yazımı sıfır. Yapay cüzdan her koşulda 100’de kaldı. Sunucu başlangıcındaki kullanıcı kimliği olmayan şema yoklamaları yerel taklit tarafından reddedildi. Ders süresi bildirimi yerel yanıt aldı. Canlı veri, bakiye ve sağlayıcı çağrısı kullanılmadı.
- 9/9 odaklı Playwright testi geçti (K073 ve sinematik geçişler). Altı koşulun ilk tam ölçümünden sonra yerel komut gereksiz yere genel ders testine geçiyordu. Tercihler senaryosu komutun ayrı dalına taşındı.

## Açık kabul

Sistem, Açık ve Koyu doğru uygulama sınıfını seçiyor. Aynı seçim her iç paneli yeniden renklendirmiyor. [Stüdyo eşlemesinde](../../../src/lib/studio-screen.ts) Ayarlar ve yeni çalışma yüzeyi koyu, sınav kartı ve Kütüphane açık kalıyor. Koyu seçiliyken [yeni çalışma](sonra-390-low-plus.png) ve [Kütüphane](sonra-390-low-panel.png) bunu gösteriyor. Bu yüzeyleri yeniden tasarlamadık veya otomatik istisna kabul etmedik. Krem kâğıt tekrar açılınca da `#faf6ee`. Öğretmen paleti değişmedi.

K073 ve K075 için gerçek telefonun işletim sistemi çubukları, düşük güç modu, fiziksel titreşim ve insan gözüyle tema kabulü açık. 117 örnek ölçüt, 59 kısmi, 4 dış test değişmedi. Eski canlı iOS açılışı ve eski podcast tahsilatı ile teslimin eşleşmemesi bu testle kapanmıyor.
