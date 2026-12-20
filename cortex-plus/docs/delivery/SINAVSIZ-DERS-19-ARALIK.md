# Kaynak sayfasından tek derse geçiş

## Sınır ve karar

Yalnız yerel denetim. `SINAVSIZ-PDF-YUKLEME.md` içindeki kapalı düzen geçerli. Sunucu geçici çalışma kimliği, yerel test anahtarları, 127.0.0.1 ve yerel yükleme kataloğunu birlikte arar. Vercel’de ve PostgreSQL kipinde bu yükleme yolu açılmaz. Üretim hesabı, API anahtarı veya ortam dosyası kullanmayın.

Öğrenci **Yeni → Çalışma planı → Sınavsız öğren** ya da öğretmen sohbetinde **Dosyalar → Ders yoluna dönüştür** yolunu izler. Tarihli seçenek eski sihirbazda kalır. Amaç ve düzey isteğe bağlıdır. Dinleme ile örnekten sonra soru istememe ayrı tercihlerdir. Başlangıçta sınav, tarih, puan, mikrofon ve ücretli etkinlik oluşturulmaz.

Dosya adından bağımsız olarak seçilen tek sayfa incelenir. Bir sayfada yalnız bir doğrulanabilir konu, örnek ve çözüm gerekir. Pilot 512 KB sınırında, ilk 100 sayfadan birinde ışık ve fotosentez, sabit oran veya doğrudan tanıklık için dar metin yapılarını tanır. Uygulamanın özgün örnek PDF’si ayrı SHA-256 eşleşmesiyle açılır. Diğerlerinde gerçek metin çıkarıcı, yerel belirlenimci yazıcı, mevcut `teacherLessonPipeline` ve `LessonV3` kullanılır. Tarama ve yetersiz grafik reddedilir. Genel amaçlı üretici, OCR ve görüntü yorumlama denenmedi.

Ders tercihi, yükleme anındaki açık hesap tercihi ve doğrulanan konu sıralaması uygulanır. Öğretmen değişikliği yalnız ilgili denemenin sürümünü artırır. Otomatiğe dönüş yükleme anındaki seçimi geri getirir. Aynı konu ve sayfa olsa bile farklı içerik veya sınav kaydına bağlanan deneme öğretmen bağlamı ve kanıt için kabul edilmez. Kaynak PDF ve sürümlü kayıt yerel geçici dizindedir. Özgün dosya ve içeriğin tümü bu yalıtılmış dizin içinde kaldığından gerçek öğrenci verisi burada kullanılamaz.

Mevcut `advance` ve `view` ders adımını yönetir. `decideNext` tek ders ve vadesi gelen tekrar önerisinde kullanılır. Örnekten önce zorunlu yanıt yoktur. Konu için bağımsız ilk yanıt, yardım sonrası yanıt ve sunucu saatine göre en erken 24 saat sonra alınan yeni yanıt ayrı tutulur. Anlaşılmayan metin puan üretmez. Açık yardım istemi yanlış sayılmaz. Araya girme ayrı bir konuşmadır. Yeni konu otomatik oluşturulmaz, seçim sayfasına dönülür. İlk yanıt alınmadığında sonraki başarı gelişim olarak yorumlanamaz.

## Ses ve tahta

- **Dinle · cihaz sesi** yalnız mevcut yerel Türkçe sesi kullanır. Dinleme yarıda kalırsa aynı sekmede bitmemiş cümlenin başına dönülür. Ses bulunmazsa metin kalır.
- **Öğretmenle konuş** kullanıcının ayrıca başlatması gereken görüşmeyi açar. Otomatik tahta sessizdir. **Araya gir** oynatıcıyı durdurur. Konuşma sırasında tahta kısayolları kapalıdır. Görüşme bittiğinde aynı açık tahtayı **Oynat** ile sürdürün. Tahtayı tümüyle kapatmak çizimi sonlandırır. Yenileme sonrasında ders adımı ve kapatma tercihi korunur, çizimin kare konumu saklanmaz.
- Dikte yalnız cihazda yüklü Türkçe tanıyıcı açıkça destekleniyorsa kullanılabilir. Döküm taslaktır. Öğrenci düzeltip kendisi gönderir. Açık uygulama sırasında yardım isteyen öğrenci destek adımına geçer. Gelecek soru ve çözüm öğretmene verilmez.
- Yukarıdaki pilotta canlı öğretmen konuşmasını yeniden oluşturmak için dış servise çıkmayın. Tarayıcı kabulü sahte bir mikrofon sinyali, önceden yazılmış yerel yanıtlar ve taklit ses uçları kullanır. Normal ses uçları ve konuşma sağlayıcısına giden veri biçimi ayrıca bağımsız yerel testlerle denetlenir. Cihaz sesi ile kişi sesi aynı kalite kanıtı sağlamaz.

## Tekrar çalıştırma

`cortex-plus` altında bağımlılıkların kurulu olduğu temiz, internete kapalı test bilgisayarı kullanın. `DERS-KANITI-YEREL-PROVA.md` içindeki yalıtılmış Next derlemesini ve Chromium kurulumunu kullanın. 3177 ve 3178 portları boş olmalıdır. Özel paketin **lesson-audit** klasöründe altı kişisel verisiz PDF ve özetleri bulunur. Bunlardan ilk dördü denetim kümesidir. Son ikisi bu deneme için hazırlanmış özgün, metin katmanlı dosyalardır. `CP_CAPTURE` isteğe bağlıdır. Senaryoları art arda çalıştırın.

```bash
export CP_FLOW_PDFS=/mutlak/yol/lesson-audit
export CP_PDF_CORPUS="$CP_FLOW_PDFS"
export CP_CAPTURE=/mutlak/yol/ekranlar
mkdir -p "$CP_CAPTURE"
node_modules/.bin/vitest run --maxWorkers=1 general-upload general-pages general-lesson practice-server a7-sirali-karar k5-ekspres canli-ses-ogretmen sesli-ogretmen tahta-
node --conditions=react-server tests/local/student-route.mjs --upload --flow
CP_STALL=1 node --conditions=react-server tests/local/student-route.mjs --upload
node --conditions=react-server tests/local/student-route.mjs --general
node --conditions=react-server tests/local/student-route.mjs --practice
node --conditions=react-server tests/local/student-route.mjs --closed
node --conditions=react-server tests/local/student-route.mjs
node --conditions=react-server tests/local/student-route.mjs --dated-stream
node --conditions=react-server tests/local/student-route.mjs --voice
```

`--upload --flow` gerçek seçiciden üç farklı PDF’yi aynı **ders.pdf** adıyla iletir. İlk öğretmen sırayla Bilge, Aras ve Duru olmalı. Oran uygulamasında yalnız sayı ölçülür. Tarihte yalnız doğrudan kaynağı seçme ölçülür. Serbest açıklama doğruluğunu bu iki ölçütten çıkarmayın. Sonuçtan 24 saat önceki son milisaniyede yeni soru gizlidir. Tam vadede ana sayfadaki **Bugünün uygulaması** görünür. Erteleme yanıt oluşturmaz.

`--upload` içinde gecikme yapaydır. Soru bekliyor durumunu var olan ders yanıtına test aracı ekler. İlerleme okumasına önce 503 döndürülür, sonra 60 saniye gecikme uygulanır. Üretim kuyruğunun neden geciktiği bu testle belirlenemez. `--general` içinde eski işaretsiz tarihsiz kaydın 14 gün eklemesi bilinen ve ayrı bir bulgudur. Yeni kayıtta `local_general` ayrımı korunmalıdır.

## Yayın öncesi ayrı kabul listesi

- [ ] Yedek geri yükleme, silme ve saklama politikasını ayrı test projesinde sınayın. Gerçek depolamada aynı yola ve aynı boyuta yazılan nesneyi ayıran değişmez belge sürümü gerekir. Geçici dosya deposu kalıcı kullanıcı kaydı için onay sağlamaz.
- [ ] Kapalı ağdaki ayrı uygulama kimliğiyle Android debug ve iOS test hedefi oluşturun. Mevcut Capacitor yapılandırması üretimi açıyor. Yalnız yerel test adresine izin verin. Tüm gerçek API, oturum, bildirim, ödeme, telemetri ve sağlayıcı çıkışlarını ağ düzeyinde engelleyin. Android SDK ve adb ile USB üzerinden yerel sunucuya erişimi, iOS için Mac, Xcode, imzalama ve güvenli test adresini doğrulayın.
- [ ] Temiz kurulum, ilk açılış, Dosyalar ve sistem paylaşımıyla PDF seçimi, URI izinleri, arka plana alma, süreç sonlandırma ve geri dönüşü iki cihazda deneyin.
- [ ] Dar klavye, yatay görünüm, büyük yazı, ekran okuyucu, düşük güç, zayıf bağlantı, ikinci sekme ve kayıt kaybında tek yanıtı kontrol edin.
- [ ] Mikrofon izni ve reddi, hoparlör, kulaklık, ilk ve ikinci cümle düzeyi, bilinen öğretmen kimliği, söz kesme, aynı adımda devam ve sessiz yedeği cihazda sınayın. Gerçek sağlayıcı için ayrı maliyet onayı gerekir.
- [ ] Web ödemesinden ayrı Android ve iOS mağaza kabulünü, iptal, geri yükleme, iade ve yinelenen işlem korumasıyla yalnız yetkili mağaza test ortamında planlayın. Bu teslimde satın alma yapılmadı.
- [ ] Ağır kullanımda konuşma tanıma, model, ses, arama, depolama ve tekrarların P95 maliyetini ölçün. Mağaza payı, vergi ve iadeler düşülmüş gelirin en çok %75’i bütün kalan giderlere ayrılmalı ki %25 net hedefi sağlansın. Gerçek maliyet ve marj henüz kanıtlanmadı.

Geri dönüş için yerel dalı birleştirmeden bırakın ve önceki doğrulanmış sürümü kullanın. Test kayıtlarını yeni komutları tanımayan eski sürüme taşımayın. Üretimde veri veya şema işlemi gerekmez.
