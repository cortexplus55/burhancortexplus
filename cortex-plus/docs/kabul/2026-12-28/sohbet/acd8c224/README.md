# 65 sayfalık notta bırakılan yere dönüş

Bu görüntüler [acd8c224 uygulamasının](https://github.com/cortexplus55/burhancortexplus/commit/acd8c22483ba4070bb6cc4b71c5da61e1d621e0f) **Öğretmen sohbetini** gösteriyor. [LessonV3 karşılaştırması](../../defter/16ae710f/README.md) ayrı tutuldu. Görsel kabul bekliyor.

| Öğrencinin adımı | 360 × 800 | 390 × 800 |
| --- | --- | --- |
| İlk kapanıp açılmada 6–10 arasındaki yarım örneğe dön | [6. sayfa](devam-360.png) | [6. sayfa](devam-390.png) |
| Açıkça sonraki bölümü iste | [11–15](sonraki-360.png) | [11–15](sonraki-390.png) |
| İkinci kapanıp açılmada aynı cevabı getir | [11. sayfa](donus-11-360.png) | [11. sayfa](donus-11-390.png) |

## Neyi ölçtük?

[Tarayıcı testi](../../../../../tests/local/resume-pdf.mjs) gerçek PDF metnini okuyor. İki ayrı sentetik hesap kullanıldı. İlk hesabın asistan mesajında PDF işareti yoktu. İkinci hesabın araya giren 20 mesajı sesli görüşme işareti taşıyordu. İki denemede de önceki örnek 6. sayfaya bağlıydı.

Her kapanışta tarayıcı oturumu ve Next sunucusu kapatıldı. Yeni oturumdan `/ogretmen` içindeki aynı sohbet açıldı. Öğrenci giriş alanına yazıp gönderdi. İlk ve son dönüşte sunucu saklanan mesaj kimliğini, sayfayı ve sıfır kredi bilgisini döndürdü. Yalnızca açık yeni bölüm isteği bir sohbet kredisi ayırdı. PDF tekrar işlenmedi. [Yerel model taklidi](../../../../../tests/local/pdf-chat-model.mjs) yalnız 11, 12, 13, 14 ve 15. sayfalar sırasıyla ve her biri kendi konu başlığıyla geldiyse örnek metin veriyor.

## Kanıtın sınırı

Gerçek uygulama ve Chromium kullanıldı. Önceki geçmiş hazırlandı. Model ve içerik denetçisi, kimlik, kredi işlemi, kayıt ve sesli mesajlar benzetim. Gerçek moderasyon, STT, mikrofon, fiziksel cihaz, para hareketi ve modelin öğretim kalitesi ölçülmedi. Bu koşu temiz adayla aynı anda farklı yerel bağlantı noktalarında çalıştı. Ardından aynı denetim varsayılan yerel bağlantılarla da geçti. [Temiz deneme komutu](../../aday.md) sonraki koşularda bu akışı da içeriyor.

## Aynı uygulama sürümündeki diğer denetimler

[Temiz adayın 12 adımı](results.json) geçti. İlk koşudaki sohbet adımı yalnız 6. sayfaya ücretsiz dönüşü denedi. Bu sayfadaki 11–15 devamı ve 11 dosyadaki 490 sınama o derlemede ayrıca çalıştırıldı. İkisi de temiz deneme komutunun sonraki sürümüne eklendi.

[Önceki 20 çiftin](../../defter/16ae710f/README.md) ölçümü bu sürümde de tekrarlandı. Tarihli 8 ve sınavsız 12 görüntüde #941 ile piksel farkı sıfırdı. 360, 390 ve 430 pikselde toplam 17 adımın açık ve koyu temada, yüzde 100 ve yüzde 125 yazı ile 68 denetimi geçti. Karşılaştırma betikleri [sınavsız dersi](../../../../../tests/local/lesson-pairs.mjs) ve [tarihli dersi](../../../../../tests/local/lesson-pixels.mjs) ayrı ölçüyor. Bu karşılaştırma Burhan’ın görsel kararının yerine geçemez.
