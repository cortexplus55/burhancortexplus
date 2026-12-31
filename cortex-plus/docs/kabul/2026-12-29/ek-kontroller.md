# 29 Aralık 2026 · Ek kabul kontrolleri

Bu denemeler [#942](https://github.com/cortexplus55/burhancortexplus/pull/942) üzerindeki 40755962 sonrasındaki düzeltmeleri kapsar. Aynı kontrolün farklı adımlarını ayrı ürün kararları gibi saymadık. Aşağıdaki altı örneğin bir bölümü aynı senaryoyu kullanır. Fiziksel cihaz veya yayın onayı verilmedi.

## 3.7 · İlk PDF ile devam etme ve eksik dört sayfayı tamamlama

Ağ erişimi kısıtlı Chromium’da gerçek sihirbaz, yükleme bileşenleri ve tarayıcının oluşturduğu ek PDF’ler kullanıldı. Belgelerin saklandığı servis, oturum ve plan yanıtı taklit edildi. Uygulamanın PDF okuyucusu ve kalite eşiği çalıştı. Görüntü tanımada uzaktaki sağlayıcının yerine yerel Tesseract kullanıldı.

80 sayfalık örnek fizik notunda 72 metin, 4 net ve 4 bulanık görüntü vardı. Okuyucu iki 40 sayfalık bölümde 76 okunabilir sayfa buldu. Sorunlu sayfalar 7, 12, 39 ve 63’tü. Önceki sürümde dört özdeş görsel ya da ters sıra yalnız sayıya bakılarak kabul edilebiliyordu.

| 360 pikselde denenen yol | Gözlem |
|---|---|
| 76 sayfayla başla | Planda yalnız ilk PDF kaldı. |
| Sıralı seçim, ters numaralı seçim, kamera adlarıyla elle sıralama, silip yeniden ekleme | Dört ayrı çıktının her birinde ek sayfalar 7, 12, 39, 63 sırasında okundu. İlk belgeyle toplam 80 ayrı sayfa etiketi bulundu. |
| Özdeş dosya, üç fotoğraf, açılamayan görüntü | Üçünde de eksik ek yüklenmedi. |
| Yeni 39. sayfa da bulanıktı | Onarım tamamlanmadı. 76 ile başlatınca taslakta ve iki plan isteğinde yalnız asıl belge vardı. |

Dört ayrı fotoğrafın içeriğinin gerçekten o sayfaya ait olduğunu öğrenci önizlemede kontrol eder. Yanlış ama okunabilen dört başka sayfa onaylanırsa otomatik içerik denetimi yoktur. Fotoğraf ekleri kaynak PDF’yi yeniden yazmaz. Kopya denetimi dosya baytlarını karşılaştırır. Farklı açılardan çekilen aynı sayfanın tanınmasını sağlamaz.

## K071 ve K072 · Profil ve mikrofon ayarı

360, 390 ve 430 pikselde uzun adla profil, ilerleme, hafıza, ayarlar, mikrofon araması ve ders menüsü denendi. Yüzde 200 yazıda öğrenme süresi grafiği önce 390 ve 430 pikselde sırasıyla 169 ve 129 piksel taşıyordu. Düzeltmeden sonra kartın kendi içindeki taşma sıfırdı. Yazı normal boydayken günler tek sırada, büyütüldüğünde tarih ve sütunu birlikte alt satıra taşındı. İlk ölçüm tek satır varsaydığından yeni satırları çakışma saydı. Yatay ve dikey kesişim birlikte ölçüldüğünde 18 kontrol geçti.

Ders içinde dinleme tercihi değiştirilip menü kapatıldı. 16 sayfalı defterde 15. sayfa, altyazı ve odak, kaydırmalı örnekte 120 piksel konum korundu. Tarayıcıda ses denetleyicisi ve hesap verileri taklit edildi.

## 6.2 · Podcast ve son belge

360 × 740, 390 × 844 ve 430 × 932 görünümde iki web ayarı, Android ve 34 piksel alt güvenli alanlı iOS benzetimiyle 12 senaryo geçti. 90 saniyelik sessiz yerel WAV, tarayıcının ses oynatıcısı, 30 örnek belge ve uygulamanın kendi bileşenleri kullanıldı. Sunucu ve yönlendirme taklit edildi.

Kütüphane sonuna gidildi, küçük oynatıcı duraklatıldı ve başlığından tam oynatıcıya dönüldü. 11 dokunma hedefi erişilebildi. Son kart ve oynatıcı arası en az 151,5 piksel, alt menüyle oynatıcı arası 8 pikseldi. Konum farkı en fazla 4,5 milisaniyeydi. Ek 360 × 640 denemesinde en sonda kartın üst boşluğunun 12,3 pikseli yukarıda kaldı. Başlık ve tüm eylemler görünürdü. 32 piksel geri kaydırılınca bütün kart göründü.

## K065 ve 8.7 · İlk ders, ödeme ve davet

[Yerel veritabanı testi](../../../tests/unit/merkezi-kredi-sql.test.ts#L466) gerçek uygulama işlevleri ve SQL ile çalıştı. Supabase bağlantısı yerel PGlite’a uyarlandı. Özellik yalnız bu ortamda açık tutuldu.

11 ayrı davetlide ilk ders ve ödeme farklı sıralarda ikişer defa işlendi. Davetli ile davet eden birer kez 15 kredi aldı. İlk on ödeme için yalnız davet edene 300’er kredi verildi. Tekrar gönderilen ilk iade 300 krediyi bir kez geri aldı. Davet edenin bakiyesi 11 × 15 + 10 × 300 − 300 = 2.865 oldu. Aynı cihaz, eksik cihaz, ödülü engellenmiş hesap ve doğrulanmamış hesapta davet ödülü oluşmadı. Satın alınan 600 kredi dört örnekte de korundu. Gerçek fiş, hesap veya ödeme kullanılmadı.
