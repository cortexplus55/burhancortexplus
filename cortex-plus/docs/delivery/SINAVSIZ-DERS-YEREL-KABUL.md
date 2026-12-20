# Sınavsız PDF dersi · Yerel kabul

> Bu belge hazır kayıtla başlayan ilk kabulü anlatır. Seçilen PDF’den boş hesapla başlayan sonraki kabul için [Sınavsız PDF yükleme](SINAVSIZ-PDF-YUKLEME.md) belgesine bak.

**Hedef**  ·  Sınava hazırlanmayan öğrenci bir belgeyi çalışır. Dersin takvimi, konu kanıtı ve sınav takvimi birbirinden bağımsız kalır.

## Riskin kaynağı

- `src/components/parity/exam-create-wizard.tsx` sınav tarihini önceden dolduruyor. Tarih boşken başlatma işlemi geri dönüyor. `src/app/api/learning/exam-prep/create/route.ts` tarih bekliyor ve hedef puanı isteğe bağlı tutuyor. Gerçek Next API’si yalnız başlık, konu ve belge kimliği içeren sentetik isteğe 400 verdi.
- `src/lib/learning/exam-prep-insert.ts` içindeki `writePrepNodes` düğümler boşsa ve tarih yoksa 14 gün sonrasına bir tarih yazıyor. Ardından `buildExamPlan` çalışıyor. `ensurePathSkeletonNodes` da eksik final ve hazırlık adımlarını ekleyebiliyor. Önceki yerel ders provası baştan 75 puan, yedi gün sonrası ve hazır düğüm verdiği için bu durum görünmüyordu.
- Yeni HTTP testinde eski davranışı aynen çalıştırıyoruz. Sentetik, işaretsiz, tarihsiz ve düğümsüz kayda gerçek sayfa üzerinden tarih ve 13 adım yazıldı. Tarihli ikinci kaydın kendi tarihi ile 75 hedefi değişmedi. İki örnekte de deneme sınavı adımı var. Deneme ortamında bu yazılar yalnız bellekteki hizmet taklidine gider.
- Sınav sihirbazı, oluşturma API’si, eski tarih kurtarma kodu, şema, bildirim görevleri ve üretim ayarları değiştirilmedi.

## Pilotun sınırı

`--general` bir kimlik doğrulama ve veri servisi taklidi başlatır. İlk hazırlık, belge, konu, iki V3 ekranı ve etkin deneme bu katmanda oluşturulur. Yalnız yerel provada kullanılan `local_general` işareti, boş hedef ve tarih yanında yerel çalışma kapısı ve ders sözleşmesi gerekir. Sayfa sahibi, belge, konu, kaynak sayfası ve etkin deneme uyuşmayınca ders bağlantısı sunulmaz. İşaretli kaydın yerel yapılandırması kaybolursa yol sınav akışına düşmez.

Gerçek `/ogretmen` sayfasından hazırlık bağlantısını ve hazırlık sayfasından ders bağlantısını HTML’de doğrulayıp aynı yolları HTTP ile açıyoruz. Öğrencinin yaptığı gerçek dosya yüklemesi, OCR, model üretimi ve sınavsız hazırlığı ürün içinde sıfırdan oluşturan akış bu testin dışındadır. Örnek PDF yerel Next’ten alınır, SHA-256 özeti ve `pdftotext` ile ilk sayfadaki enerji bağıntısı doğrulanır. Ekran metni ve ölçütler elde hazırlanmıştır.

Yerel örnek, ışığın enerji sağladığını sorar. Yeşil ışığın yansıması ve klorofilin tanımı zorunlu değildir. İlk örnek sera, kısa düzeltme sonrası örnek uydu laboratuvarı, bağımsız gecikmeli soru iki su bitkisidir. Yeni soruyu görene dek bu karşılaştırma içerikte yoktur. Değerlendirme sınırlı ifadeleri kabul eder ve belirsizlikte puan vermez.

Öğretmenin konudaki tercihi ilk anlatımın sessiz tahta ile açılmasını belirler. Öğrenci tahtayı kapatıp yeniden açabilir. Bağımsız sorularda tahta yalnız o sorunun metnini gösterir. Tekrar önceki kanıtı değiştirmez. İlk yanıt ve tamamlamadan en az 24 saat sonraki bağımsız yanıt ayrı kayıtlardır. Atlamada yeni yanıt üretilmez. Ertesi gün için yeni ekran yeri seçilmedi.

Sunucu yeniden başladığında yerel deneme dosyası korunur. İki boş okumada sınav tarihi veya sınav düğümleri yazılmaz. Yeniden deneme sunulur. Özgün kaynak ve deneme kayıtları sentetik servise geri konduğunda öğrenci aynı adıma döner. Kalıcı olarak silinmiş veriyi otomatik kurtarma doğrulanmadı. Geri sayım ve sınav uyarıları gerçek karar işlevleri ile kuru çalıştırıldı. Sıradan çalışma hatırlatmaları mümkün. E-posta, anlık bildirim ve cihaz bildirimi gönderilmedi.

## Yeniden çalıştırma

Node 24, npm ve Poppler içindeki `pdftotext` gerekir. Gerçek ortam dosyaları olmayan temiz kopyanın `cortex-plus` dizininde, 3177 ve 3178 portları boşken çalıştır. Çalışma dizini ve test hesapları geçicidir. Portlar yalnız 127.0.0.1 üzerindedir.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node_modules/.bin/vitest run --maxWorkers=1 general-lesson lesson-practice practice-server practice-postgres exam-countdown p2-countdown study-reminder local-reminders exam-prep-insert exam-path-backfill exam-path-skeleton lesson-v3 lesson-retry-grading lesson-open-gate exam-node-page-source node-route-contract verified-exam-scope scope-evidence final-yenilik
npm run typecheck
```

`docs/delivery/DERS-KANITI-YEREL-PROVA.md` içindeki “Next ve Chromium” bölümünde boş servis ve yerel yazı tipleriyle yapılan `npm run build` alt kabuğunu çalıştır. Bu regresyon için tarayıcı ya da PostgreSQL kurulumu gerekmez.

```sh
node tests/local/student-route.mjs --general
```

Test, gerçek Next sayfasını ve düğüm API’sini kullanır. Çerezler, yetkili kullanıcılar, PostgREST ve ders zamanı sentetiktir. Üretim saati değiştirilmez. React bileşen testinde iletişim kutusu yöntemleri ve BoardPlayer taklit edilir. HTTP testinde gerçek tahta betiği işlenir. Fiziksel telefon, tarayıcı otomasyonu, canlı TTS ve gerçek veritabanı uçtan uca test edilmedi.
