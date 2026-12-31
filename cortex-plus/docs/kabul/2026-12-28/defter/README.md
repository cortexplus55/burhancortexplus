# Sınavsız PDF dersi · Burhan’ın görsel kararı bekleniyor

**29 Aralık ek ölçümü** · [16ae710f üzerinde tamamlanmış tahta çizimi dahil 20 çift ve ayrı fotoğraf yolu](16ae710f/README.md). Bu denemede 20/20 çiftte piksel farkı sıfırdı. Duraklatma anının farklı koşulardaki değişkenliği aşağıda kayıtlı. Burhan’ın görsel kararı açık.

**Solda [#941](https://github.com/cortexplus55/burhancortexplus/commit/ec01b49d3ef32181836ab13213ee64fe0a4c5391) üzerinde öğrencinin Defter’i seçtiği ekran, sağda [#942](https://github.com/cortexplus55/burhancortexplus/commit/132fdc1dc711ba973853f60cd34d52b6153d5c46) üzerinde ilk açılış** var. Aynı ders, aynı kaynak ve aynı telefon ölçüsü kullanıldı. Sol sütun eski uygulamanın sunduğu Defter görünümüdür. Eski uygulamanın otomatik ilk seçimi Gece idi. Bu karşılaştırma ayrıca bir görsel onay sağlamaz.

| Öğrenci adımı | 360 × 800 | 390 × 800 | İki yarı arasında değişen piksel sayısı |
| --- | --- | --- | --- |
| Kısa anlatım ve öğretmen | [Aç](defter-360.png) | [Aç](defter-390.png) | 0 ve 0 |
| Öğretmen seçimi | [Aç](ogretmen-360.png) | [Aç](ogretmen-390.png) | 0 ve 0 |
| Duraklatılmış tahta | [Aç](tahta-360.png) | [Aç](tahta-390.png) | 42 ve 0 |
| İki yenileme, kapatma ve çözümlü örneğe dönüş | [Aç](donus-360.png) | [Aç](donus-390.png) | 0 ve 0 |
| İsteğe bağlı kavrama | [Aç](kavrama-360.png) | [Aç](kavrama-390.png) | 0 ve 0 |

360 piksel tahtada değişen 42 piksel üstteki oynatma kontrollerinde. Koordinatlar x 35–192, y 68–111. En büyük kanal farkı 4/255. Hiçbir piksel maskelenmedi. [Karşılaştırma](../../../../tests/local/lesson-pairs.mjs) orijinalleri aynı boyda yan yana kopyalıyor ve yeniden okuyarak iki yarıyı da doğruluyor. Mevcut [LessonV3 denetimi](../../../../tests/local/lesson-pixels.mjs) ve #891 referansı değişmedi. Bu ek karşılaştırma o denetimin yerine geçmez.

## Görüntü nereden geldi?

[İlk kayıt](https://github.com/cortexplus55/burhancortexplus/commit/bbe5cb4f1b1a5654d2aabae9296823c63fc9031b) 6458fc5e raporuna taşınmıştı. 360 px tarayıcıda öğrenci /ogretmen → Notunu yükle → Sınavsız öğren → PDF ile öğren → Derse başla yolunu izledi. 390 ve 430 px Android kullanıcı aracında ilk açılışta Sınav seçmeden devam et → Not seç ile aynı yola bağlandı. Her iki sürümde de [gerçek Next düğüm rotası](../../../../src/app/deneme-sinavlari/%5BprepId%5D/dugum/%5BnodeId%5D/page.tsx) ve aynı [LessonPlay](../../../../src/components/parity/exam-node/lesson.tsx) çalıştı.

- [Yerel deneme kapısı](../../../../src/lib/learning/local-practice/gate.ts) açıkken [PracticeSteps](../../../../src/components/parity/practice-steps.tsx) yalnız o anda izin verilen içeriği [ExamLessonSteps](../../../../src/components/parity/exam-lesson-steps.tsx) bileşenine aktarıyor. Bu dal #941’de de mevcut. #895’teki ayrı ekran kullanılmıyor.
- #903’ten gelen otomatik yazım kapalı ayarı, #936’daki [yeni mobil ders görünümü](../../../../src/components/parity/live-notebook/live-prefs.ts) seçimini engelliyordu. Gece dalı ekran numarası ve Studio tasarımını almıyordu. İlk görselin yerel derlemesinde Google yazı tipi yerine Local taklidi de kullanılmıştı. Bunlar birbirinden ayrı sorunlar.
- [df0efc80 düzeltmesi](https://github.com/cortexplus55/burhancortexplus/commit/df0efc80747010946ae81f80d9dfac0a84bb1265) yazım ve ilk görünüm seçimini ayırdı. [16/C](../../../../src/styles/studio-core.css), [kareli kâğıt](../../../../src/styles/live-notebook.css), [yazı tipleri ve renkler](../../../../src/styles/studio-system.css), TeacherFace, BoardPlayer ve [tahta stili](../../../../src/styles/board.css) uygulamada zaten vardı. Kayıtlı Gece tercihi korunuyor.
- İki temiz derlemede aynı yerel yazı tipleri, aynı Chromium, koyu sistem tercihi ve azaltılmış hareket kullanıldı. #941’de yalnız test sürücüsü dosya seçimi, görünüm düğmesi, duraklatma ve ekran kaydı için uyarlandı. Uygulama kodu değişmedi. Sayfa görüntüleri üzerinde yeniden çizim veya kırpma yok.

## Kanıt sınırı

[Kaynak](../../../../public/ornek/fotosentez-ders-notu.pdf) kişisel veri içermeyen gerçek PDF. Dosya seçicisindeki baytlar ve kaynak bağlantısının döndürdüğü baytlar aynı. Bu örneğin içeriği dosya özetiyle eşlenen önceden hazırlanmış dersten geliyor. [Yükleme sürücüsü](../../../../tests/local/upload-route.mjs) ek olarak başka sayfalardaki dört kişisel verisiz PDF’yi sınayabiliyor. Kimlik, Supabase HTTP hizmeti ve model taklit. Yüzler uygulamadaki portreler. Tahta sessiz. Fiziksel telefon veya ücretli üretim ölçülmedi.

[Boyut kontrolü](../../../../tests/local/lesson-design.mjs) açık ve koyu sistem teması, %100 ve %125 kök yazı boyutunda 360/390/430 px için genişliği, yatay taşmayı, başlık yazı tipini, 16/C arka planını ve 24 px kareleri denetledi. Kısa anlatım, öğretmen seçimi, tahta ve örneğe dönüşte 48, kavramaya katılan 360 ve 390 px üzerinde 8 ek durum çalıştı. 430 px akışı uygulamayı geçerek puan verilmediğini denetledi. Dikey kaydırma gerekebilir. Fiziksel cihazda işletim sistemi yazı büyütme davranışı açık.

## Tarihli LessonV3 kontrolü

Aynı [öğrenci rotası denetimi](../../../../tests/local/student-route.mjs) bu kez yerel PDF deneme kapısı kapalıyken, kayıtlı ve tarihli bir dersin dört adımını açtı. Solda #941, sağda 132fdc1d var. Sentetik öğrenci, hazırlanmış fotosentez içeriği, 360 px Android ve 390 px iOS kullanıcı aracı, Chromium. Bu bölüm bir fotoğraf veya model okumasını ölçmez.

| Adım | 360 × 800 | 390 × 800 | Fark |
| --- | --- | --- | --- |
| Anlatım | [Aç](tarihli/intro-360.png) | [Aç](tarihli/intro-390.png) | 0 ve 0 |
| Örnek | [Aç](tarihli/example-360.png) | [Aç](tarihli/example-390.png) | 0 ve 0 |
| Kavrama | [Aç](tarihli/apply-360.png) | [Aç](tarihli/apply-390.png) | 0 ve 0 |
| Sonuç | [Aç](tarihli/result-360.png) | [Aç](tarihli/result-390.png) | 0 ve 0 |

İlk çalıştırmada önbellekte kalan Local yazı tipi ile sekiz karşılaştırma başarısız oldu. İki taraf aynı yazı tipleriyle temizden derlenip aynı Chromium’da yeniden açıldığında mevcut sıfır fark denetimi 8/8 geçti. [#891 ile bağımsız iş akışı](https://github.com/cortexplus55/burhancortexplus/actions/runs/52381531531) önceki 29f06a39 sürümünde ayrıca başarılı.
