# #941 ve #942 öğrenci ekranları

Solda [#941](https://github.com/cortexplus55/burhancortexplus/commit/ec01b49d3ef32181836ab13213ee64fe0a4c5391), sağda [#942 adayı](https://github.com/cortexplus55/burhancortexplus/commit/16ae710f678d10ebec9de1ee01e50ec6a6170333) yer alıyor. Solda öğrenci Defter’i seçti. Sağda aynı görünüm yeni hesapta kendiliğinden açıldı. Burhan’ın görsel kabulü bekleniyor.

| PDF dersindeki adım | 360 × 800 | 390 × 800 | Bu koşudaki farklı piksel |
| --- | --- | --- | --- |
| Kısa anlatım | [Aç](defter-360.png) | [Aç](defter-390.png) | 0 ve 0 |
| Öğretmen seçimi | [Aç](ogretmen-360.png) | [Aç](ogretmen-390.png) | 0 ve 0 |
| Tahtayı duraklatma | [Aç](tahta-360.png) | [Aç](tahta-390.png) | 0 ve 0 |
| Hepsini göster ile tamamlanmış çizim | [Aç](yazili-tahta-360.png) | [Aç](yazili-tahta-390.png) | 0 ve 0 |
| Çözümlü örneğe dönüş | [Aç](donus-360.png) | [Aç](donus-390.png) | 0 ve 0 |
| İsteğe bağlı kavrama | [Aç](kavrama-360.png) | [Aç](kavrama-390.png) | 0 ve 0 |

[İlk ölçüm ve kök neden](../README.md) korundu. Duraklatma anındaki fark farklı koşularda 360 ve 390 px için sırasıyla 42 ve 0, ardından 1.574 ve 18 piksel oldu. Bu yüzden oynatıcıda Hepsini göster ile aynı son adımı da açtım. İki karşılaştırmayı da kaydettim. Önceki #941 tekrarında PDF seçicisinin etiketi geçiş sırasında iki kez bulundu. Tamamlanmayan o koşunun görüntüleri kullanılmadı. Aynı deneme tekrarlandı. [Karşılaştırma](../../../../../tests/local/lesson-pairs.mjs) iki özgün ekranı birebir yan yana kopyaladı. Eşik, maske ve ürünün görsel referansları değişmedi.

Gerçek Next rotası ve aynı [PDF](../../../../../public/ornek/fotosentez-ders-notu.pdf) kullanıldı. Chromium mobil tarayıcı benzetiminde kısa anlatım, öğretmen seçimi, duraklatma, bitmiş çizim ve dönüş 360/390/430 genişliklerinde açık ve koyu sistem teması ile %100 ve %125 kök yazı boyutunda kontrol edildi. 360 ve 390’da kavrama da denendi. 430’da öğrenci bu adımı atladı. Yerel deneme kapısında anlatım ve tahta önceden hazırlanmış, kimlik ve dosya hizmeti taklittir. Fiziksel cihaz, canlı model veya ses ölçülmedi.

## Tarihli ders

Aynı iki derlemenin tarihli LessonV3 akışı [mevcut denetimle](../../../../../tests/local/lesson-pixels.mjs) çalıştı. Sekiz ekranın tamamında fark sıfırdı.

| Adım | 360 × 800 | 390 × 800 |
| --- | --- | --- |
| Anlatım | [Aç](intro-360.png) | [Aç](intro-390.png) |
| Örnek | [Aç](example-360.png) | [Aç](example-390.png) |
| Uygulama | [Aç](apply-360.png) | [Aç](apply-390.png) |
| Sonuç | [Aç](result-360.png) | [Aç](result-390.png) |

## Fotoğraftan tahtaya

Bu bölümde yalnız [adayın öğrenci rotaları](../../../../../tests/local/photo-board.mjs) var. Galeriden alınan 73.969 baytlık kişisel verisiz PNG hem sayım hem çözüm isteğinde doğrulandı. Seçilen soru dosyası gerçek. Okunabilirlik yanıtı, OCR, açıklama, tahta verisi, kimlik ve cüzdan taklit. Gerçek kamera ve ödeme kullanılmadı.

| Adım | Görüntüler |
| --- | --- |
| Çöz öncesi soru başına kredi | [360](fotograf/fotograf-360.png) · [390](fotograf/fotograf-390.png) |
| Çözümün ilk ekranı, alt bölüm için kaydırma gerekiyor | [360](fotograf/cozum-360.png) · [390](fotograf/cozum-390.png) |
| Ayrı tahta ücreti ve seçim | [360 iptal öncesi](fotograf/onay-360.png) · [390 onay öncesi](fotograf/onay-390.png) |
| Bir istekle tahta | [390](fotograf/tahta-390.png) |
| Okunamadı yanıtından sonra tekrar çekme uyarısı | [430](fotograf/yeniden-cek-430.png) |

360’ta kapatılınca tahta isteği çıkmadı. 390’da yalnız açık onaydan sonra bir istek gönderildi. Yenilemede kayıtlı tahtayı açma seçeneği göründü, yeni istek çıkmadı. 430’da aynı sağlam dosyaya kasıtlı olarak okunamadı yanıtı verildi. Bu son adım modelin bulanık görüntü ayırt etme yeteneğini ölçmez.
