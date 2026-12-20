# Sesli görüşme ve tahta

## Önerilen PR

**Konuşmadan önce ücreti göster, canlı dökümü açık tut ve tahtayı aynı görüşmede aç**

Giriş yolu /ogretmen → Konuş. Öğretmen kimliği, mevcut dakika ücreti veya hediye bilgisi ve dökümün kaydedileceği bilgisi önce görünür. Yazıyla devam et ve geri dön oturum açmaz. Ses hazırlığı ve izin isteği Konuşmaya başla dokunuşunda yapılır. Hediye onayı açıkça hediye talebi gönderir. Hediye tükenince mevcut onay yolu korunur. Bu değişiklik ücret hesabını veya süreyi değiştirmez.

Telefonda görüşme boyunca durum, son sözler, yaklaşan metin, konuşmacılar, araya girme, fotoğraf, mikrofon, yazı, bitirme, hızlı istekler, küçültme ve ayarlar birlikte kalır. Renkli halka önizlemede büyük, görüşmede küçük bir durum işaretidir. Sözünü kes düğmesi klavyeyle de kullanılabilir. Masaüstünde onaydan sonra mevcut ince çubuk sürer.

Son 24 satır yalnız bileşen belleğinde tutulur. Kimliği aynı olan söz büyüdüğünde kendi satırını günceller. Boş kesinleşen ara satır silinir. Konuşmayı elle yukarı kaydırınca otomatik kaydırma durur. Altta kalındığında yeni metin takip edilir. Tahta ayrı bir katmanda aynı ekranda açılır. Escape önce tahtayı kapatır. Odak aynı düğmeye döner. Tahtayı açıp kapatmak ses kancasını sökmez, yeni tur, ders denemesi, arama veya seslendirme başlatmaz. Bu ekrandaki geçici taslak ayrıca kaydedilmez.

## Kaynağın sınırı

Sınırlı bir tahta kartı gelirse düğme belirir. Belge sorusunda sunucunun zaten öğrenci kapsamında bulduğu ilk eşleşmenin sade dosya adı ve varsa pozitif sayfa numarası gösterilir. İşaret yalnız o turdaki arama eşleşmesini bildirir. Yanıtın her cümlesi için doğrulanmış atıf anlamına gelmez. Belge gövdesi, bağlantı veya dosya yolu karta eklenmez. Model kart içinden kaynak ekleyemez. Eşleşme kapanış isteğine veya yeni bir mali izleme alanına gönderilmez. Eşleşme yoksa konu başlığı kullanılır. Kart olmadan görüşme normal sürer.

Mevcut kart sözleşmesi kavram, özet ve formül destekler. Referanstaki yaprak çizimi veya PDF görüntüsü için veri taşımaz. Bu aşamada örnek çizim uydurulmadı. Her ders için çizim ve sesin aynı zamana bağlanması, ayrı ve doğrulanmış bir içerik sözleşmesi gerektirir. Gerçek telefon, izin penceresi, Bluetooth, ekran okuyucu, işletim sistemi kesintisi, hesap, model, mikrofon, canlı tahsilat ve PDF yüklemesi bu provanın dışındadır.

## Yerel kabul

Sesli öğretmen provasındaki yalıtılmış derlemeyi çalıştırın. Sonra cortex-plus dizininde aşağıdaki komutları kullanın.

```sh
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{voice-replay,voice-meter,ses-modeli-gecisi,sesli-*,canli-ses-*,voice-transcript,ogretmen-karakterleri,practice-server,chat-voice-mode,exam-voice-*,ogretmen-sesi-tts,teacher-tutor,chat-single-call}.*
node --conditions=react-server tests/local/student-route.mjs --voice
npm run typecheck
npm run lint
```

Tarayıcı testi yerel Next ve sentetik hesapla doğrudan öğrenci yolunu kullanır. Ayrı e2e fikstüründe tests/e2e/sesli-gorusme.spec.ts için yerel sunucuda E2E_FIXTURE=1 ve sentetik yapılandırma gerekir. Üretim kapısı değişmez. Ekran görüntüleri için onaylı referansların yerel Figtree ve JetBrains Mono dosyaları Next yazı tipi yanıtı olarak verildi. Genel sahte yazı tipiyle aynı piksel değerleri beklenmemelidir.

İlk ölçümün amacı çıkış seviyelerini karşılaştırmaktır. Sabit kaynak kaydı ilk yanıttaki tüm sözcükleri temsil etmez. Sonraki Örnek ver turu farklıdır. Duru'nun depodaki kaydının ilk cümlesi, “Mitoz fotokopi gibi: aynısından iki tane!” metniyle birlikte yedi parçada çalınır. 3,85 saniyelik kesit iki cümle arasındaki sessizlikte biter. Aynı öğretmenin önceden üretilmiş kaydı kullanılır. Yeni sağlayıcı çağrısı yapılmaz. Kontrollü çıkışın 10 milisaniyelik RMS dizisi aynı 24 kHz girişinkiyle karşılaştırılır. En az 384 pencere ve 0,95 üstü kosinüs benzerliği gerekir. Bu kontrol konuşma temposundaki kayıp ve tekrarları yakalamaya yardımcı olur. Konuşmacı tanıma yapmaz. Yalnız sentetik senaryonun ekranları ve depodaki öğretmen örneğinin çıkış kopyası test-results/voice dizinindedir. Mikrofon kaydı alınmaz.

## Ölçüm kaydı

İki genişlikte de öğretmen adı ve işlem öncesi ücret görüldü. Önizlemede sıfır mikrofon isteği, sıfır oturum ve sıfır bağlantı vardı. 360 pikselde mikrofon reddinden sonra yazıya dönüldü. 360 ve 390 pikseldeki başarılı örneklerin her birinde tek mikrofon isteği, tek açılış, tek bağlantı ve tek kapanış oldu. Okunan son satır ve aynı taslak korunurken tahta kapatıldı. 610 piksel yüksekliğe geçince elle ayarlanan 19 piksellik kaydırma konumu da korundu.

İlk planlanan Web Audio örneğinden itibaren giriş sessizliği dahil 1,8 saniye ölçüldü. Selam ve ilk cümle −25,46 dBFS RMS, −25,3 LUFS-I, −9,84 dBFS tepe. İkinci cümle −25,68 dBFS RMS, −25,8 LUFS-I, −9,89 dBFS tepe. Ham girdi −24,9 LUFS-I ve filtreli WAV girişi −25,7 LUFS-I. Cümle farkı 0,22 dB ve 0,5 LUFS. Bu karşılaştırmada telefon çıkışında duyulan kısılma tekrarlanmadı.

İki ayrı tarayıcı koşulunda da yeni örnek için 385 pencere ve 0,9961 benzerlik ölçüldü. 390 pikseldeki uygulama çıkışı ayrıca dinlendi. Başlangıçtaki “Mitoz” ve sondaki “iki tane” dahil cümle duyuldu. Kanıt kısa, önceden üretilmiş öğretmen örneğiyle sınırlıdır.

## Geri alma

Yalnız arayüz değişikliğini geri almak için son yerel commit ayrı olarak geri çevrilebilir. İlk iki değişiklik veya eski sekiz commit etkilenmez. Veritabanı, uzaktan özellik ayarı, model hesabı ve tahsilat geçişi gerekmez.
