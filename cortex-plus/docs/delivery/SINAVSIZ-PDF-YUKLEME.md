# Sınavsız PDF yükleme · Yalıtılmış kabul

## Öğrencinin yolu

Yerel çalıştırıcıda telefondaki **+** (erişilebilir adı **Yeni**) veya masaüstündeki **Başla** menüsünden **Çalışma planı → Sınavsız öğren** açılır. Telefonun ortasında aynı adı taşıyan sohbet selamı ayrı bir düğmedir. Tarihli seçim doğrudan eski sihirbazı açar.

`/ogretmen` üzerinden **Notunu yükle** ile `/deneme-sinavlari/olustur` ekranı açılır. Mobil ilk ekranda **Not seç** ile önceden seçilmiş dosya, aynı sekmedeki mevcut IndexedDB aktarımından alınır. **Sınavsız öğren** yolunda öğrenci tek PDF’nin adını görür. İsterse dosyayı değiştirir. **PDF ile öğren** düğmesine basmadan yükleme yapılmaz. Desteklenen dosya için **Derse başla** açılır. Birden çok dosya varsa veya aktarım okunamazsa öğrenci tek PDF seçer.

**Sınava hazırlan** mevcut sihirbazı açar. Sihirbaz ilk ekranda tarih ve puan içeren bir taslak yazabildiği için seçim ondan önce yapılır. Mevcut belge kimliği, ders veya sohbet istemi taşıyan bağlantılar kendi akışlarına gider. Yerel katalog olmadan seçim gösterilmez. Sınav oluşturma API’si, sihirbazın tarih ve hedef varsayılanları, eski tarih kurtarma kodu ve ücretlendirme aynı kalır.

### Sohbet eki ve dinleme

Yalnızca yalıtılmış koşuda, öğretmen sohbetinin **Dosyalar** seçeneğine eklenen PDF için **Ders yoluna dönüştür** iki seçenek sunar. Aynı seçim hem ilk ekranda hem devam eden sohbette açılır. İptal edilince metin ve ek korunur. Açık bir “test istemiyorum” isteği **Örnekten sonra soru sorma** seçeneğini işaretler. Öğrenci bunu değiştirebilir. Yükleme isteğine metin eklenmez. Seçim etkinse ilk örneğin ardından **Ölçmeden bitir** sunulur. Ertesi günün isteğe bağlı uygulaması ayrı kalır.

Cihazdan seçilen dosya doğrudan yalıtılmış alıcıya gider. Önden yüklenmiş telefon eki için sunucu yalnız oturum sahibine ait tamamlanmış, silinmemiş, tek parça ve kapsamı daraltılmamış PDF’yi sahiplik denetiminden sonra yerel Storage taklidinden indirir. Bu denemede kaynak kimliği korunur. Ders yeniden açıldığında belge kaydı, sahip, yol, dosya adı, boyutu, konu ve saklanan PDF’nin özeti denetlenir. Aynı yolda aynı boyutla uzaktaki nesne değiştirildiyse bunu ayrıca keşfetmez. Gerçek Storage için değişmez nesne sürümü ve silme politikası ayrıca gerekir. Dosya URL’sinden veya istemcinin bildirdiği bir öğrenci kimliğinden veri alınmaz.

**Dinle · cihaz sesi** ilk anlatımda, örnekte ve onarımda görülebilir. Yalnız yerel Türkçe ses seçilebilir. Ses bulunmazsa metin ve devam düğmesi kalır. Bu seçenek canlı öğretmen görüşmesi açmaz. Öğretmen oturumuna aktarılan bağlamın testi ayrı sunucu kontratını kapsar. Açık ölçüm sırasında ipucu ve yanıt aktarılmaz. Tarihli öğretim sırası ve ücretli araçlar değişmez.

### İlk kurulum

Uygulama tarayıcı kimliğiyle açılan, dersi olmayan yeni öğrencide “Hangi sınava hazırlanıyorsun?” katmanı dosya seçicinin önüne geliyordu. Bu geçiş yalnız sunucudaki yalıtılmış yükleme kapısı açıkken ve öğrenci henüz hazırlık oluşturmamışsa sunulur. **Sınav seçmeden devam et** mevcut geri dönme davranışını kullanır. Cihazdaki açılış işareti kaydedilir. Profil, öğrenme hedefi ve bildirim izni değiştirilmez. Ardından normal **Not seç** düğmesi kullanılır. Testte açılış işareti önceden yazılmaz. Kapalı durumda önceki sınav sorusu ve tarihli yol korunur.

## Kaynak ve sınır

- Eski örnek yolu `public/ornek/fotosentez-ders-notu.pdf`. Boyutu 214184 bayt. SHA-256 özeti `7c31bf5c20a681d05e322b4da8a0f0fe31f540135d1a884b872707e9f4efef1f`. Sayfa 1 ve ışığın enerji sağladığı bağıntı Poppler ile kontrol edilir. Yalnızca bu özet için elle hazırlanmış `tests/fixtures/general-lesson.json` kullanılır. Dosyanın adını değiştirmek serbesttir. Diğer dosyalar bu dersi devralamaz. Yükleme üst sınırı 512 KiB.
- Gerçek Next POST işlemi, oturumdan gelen kullanıcıyı ve isteğe ait UUID’yi kullanır. Başka kullanıcı, tarih, puan, kaynak veya cevap anahtarı gövdeye konmaz. Gövde ham PDF’dir. Dosya adı yalnızca görüntüleme içindir. PDF ve ders kaydı özel bir geçici dizinde birlikte hazırlanıp tek adımda görünür hâle getirilir. Aynı kullanıcı ve istek kimliği aynı kayda döner. Yeni seçim ayrı ders, konu, kaynak, düğüm, oluşturma ve deneme kimlikleri alır.
- Kaynak bağlantısı, seçilen dosyayı oturum ve ders sahipliği kontrolünden sonra özel, önbelleksiz bir yanıtta açar. Dosya özeti tutmazsa örnek PDF’ye dönülmez. `tests/local/upload-route.mjs` sadece sunucunun yazdığı kayıtları sentetik PostgREST satırlarına çevirir. Başlangıçta ders yoktur. Telefon eki testinde yalnızca asıl PDF’nin sentetik belge kaydı önceden vardır. Gerçek veritabanına satır yazılmaz.
- Çalıştırıcı mevcut yerel sunucu koşullarına ek olarak geçici dizinde `upload.json` hazırlar. PostgreSQL modu, Vercel, gerçek anahtarlar ve haricî servis adresleriyle bu yol kapalı kalır. Sorgu parametresi yetki vermez. Dosya yolu yalnız sınama içindir. Çalıştırıcı kapanınca test kayıtları silinir. Canlı saklama ya da silme güvencesi yoktur.
- Tahta kararı, elle açıp kapatma, erken tekrar, ipucusuz yeni sorunun en az 24 saat sonra açılması ve yanıt vermeden geçmenin ölçülmemesi önceki sözleşmeyi kullanır. Tarih, hedef puanı veya sınav geri sayımı kaydedilmez. Ertesi gün kartının yerleşimi hakkında ürün kararı alınmadı.

## Tek sayfalık pilot

Öğrenci bir sayfa numarası seçer (varsayılan 1, en çok 100). PDF.js ile yalnız bu sayfanın metni çıkarılır. Metin yoksa, ilgili açıklama ve örnek birlikte bulunamazsa, sayfa yoksa veya 6.000 karakter sınırı aşılırsa kayıt açılmaz. Tarama ve grafik yorumlama kapalı. Dosya 512 KiB ile sınırlı. Bir bölümden kitabın tamamı için sonuç çıkarılmaz.

Mevcut `teacherLessonPipeline` kendi ayrıştırıcısını ve kaynak düzeltme kontrollerini çalıştırır. Yazar yerine `page-lesson.ts` sayfadaki ifadelerden tek taslak oluşturur. Destek iki dar kalıpla sınırlı. Işık notundaki açıklama ve karanlık bitki örneği birlikte aranır. Sabit oran notunda verilen çift ile iki katına çıkarılmış çözümün tutarlılığı gerekir. Giriş ve sonuç sayıları sayfadan gelir. Yeni uygulama, farklı açıklama, yeniden deneme ve ertesi gün sorusu yerel kurallarla hazırlanır. Genel amaçlı model üretimi, model doğrulayıcısı ve OCR denenmedi. Kaynak metni değişirse destek düşebilir.

Ayarlarındaki öğretmeni seçen öğrencide seçim korunur. Diğer durumlarda yeni başlayan için Bilge, oran işlemi için Aras, tanıdığı sözel konu için Duru, diğer durumda Bilge önerilir. Düzey beyana dayanır. Öğrenci yardım isterse yanlış yazılmaz. Erteleme, doğru yanıt yerine geçmez. Ders oturumunun sonuç ve zaman kaydı tek kaynaktır. Stüdyo bu dersin özetini ve aynı düğüme dönüşü sunar. Başka bir aracın açılması, izlenmesi veya dinlenmesi doğru cevap sayılmaz. Bağımsız kart, ses ve video uygulamalarından otomatik sonuç aktarımı bu dilimin dışında. Sesli ve yazılı öğretmenin mevcut oturum yolları aynı hazırlığın yetkili kaydından adım, düzey ve bu derse ait yanıt sayılarını alır. Başka dosyalara ait sonuçlar birleştirilmez.

Aynı kullanıcı, istek kimliği, dosya adı, içerik, sayfa ve düzey ile tekrar gönderim mevcut denemeyi döndürür. Aynı süreçte bekleyen istekler tek iş paylaşır. Farklı süreçler taslağı tekrar hesaplayabilir, yayın tek ve atomiktir. Yeni bir istek kimliği ayrı bir denemedir. Yol herhangi bir ücretlendirme veya harici üretim çağrısı içermez. Canlı ücretli üretime bağlanması için kalıcı benzersiz iş kimliği, hesap başına kota, eşzamanlı kilit, saklama ve silme politikası ile tek tahsilat ayrıca doğrulanmalıdır.

Net gelirden vergi, mağaza kesintisi ve iadeler düşüldükten sonra kalan tutarın en fazla %75'i tüm giderlere ayrılabilir. PDF okuma, üretim, kontrol, görseller, ses, arama, depolama, başarısız denemeler ve sabit gider payı dahil en az P95 yoğun kullanım ve daha ağır senaryo ayrı ölçülmelidir. Gerçek maliyet kayıtları olmadan %25 net kâr doğrulanamaz. Bu pilotta fiyat veya kredi değişikliği yoktur.

## Yeniden çalıştırma

Denetim klasörünü kişisel bilgisinin bulunmadığı doğrulanan dört özgün PDF ve `manifest.json` ile hazırla. `CP_PDF_CORPUS` bu özel klasörün tam yolu olmalı. Özel dosyalar Git'e gönderilmez. Değişken yoksa denetim seti atlanır. Uygulamanın eski örnek PDF testi yine çalışır.

```sh
export CP_PDF_CORPUS=/yerel/pdf-denetim
node_modules/.bin/vitest run tests/unit/general-pages.test.ts tests/unit/general-upload.test.ts
```

Linux, Node 24, npm, Poppler `pdftotext` ve Chromium gerekir. Gerçek ortam dosyası ve anahtarı bulunmayan bir kopyanın `cortex-plus` dizininde çalıştır. Bağlantılar 127.0.0.1 ve 3177–3178 portlarıyla sınırlıdır.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node_modules/.bin/vitest run --maxWorkers=1 general-lesson lesson-practice practice-server practice-postgres exam-countdown p2-countdown study-reminder local-reminders exam-prep-insert exam-path-backfill exam-path-skeleton lesson-v3 lesson-retry-grading lesson-open-gate exam-node-page-source node-route-contract verified-exam-scope scope-evidence final-yenilik general-upload exam-wizard-draft exam-create-wizard exam-create-entry misafir-dosya-koprusu first-step-launcher native-acilis-akisi u1-ilk-deneyim
node_modules/.bin/eslint src/app/ogretmen/page.tsx src/components/native/native-onboarding.tsx src/components/parity/sor-shell.tsx tests/unit/native-acilis-akisi.test.tsx src/app/deneme-sinavlari/olustur/page.tsx src/app/api/learning/general-lesson/route.ts src/components/parity/general-pdf-upload.tsx src/lib/learning/local-practice/{contract,server,store,uploads}.ts tests/local/{student-route,general-route,upload-route}.mjs tests/unit/general-upload*.ts*
NODE_OPTIONS=--max-old-space-size=5500 npm run typecheck
```

`docs/delivery/DERS-KANITI-YEREL-PROVA.md` dosyasının “Next ve Chromium” bölümündeki Chromium ve `CHROMIUM_PATH` kurulumunu, ardından yalnız yerel servis ve yerel yazı tipi sağlayan `npm run build` alt kabuğunu kullan. Playwright’ın kendi tarayıcısı yüklüyse `CHROMIUM_PATH` gerekmez. Testleri ayrı ayrı çalıştır.

```sh
node tests/local/student-route.mjs --upload
node tests/local/student-route.mjs --general
node tests/local/student-route.mjs --closed
node tests/local/student-route.mjs --practice
```

Ek denetimi için `CP_PDF_CORPUS` değerini özel teslimdeki dört PDF ve manifestin bulunduğu `pdf-denetim` dizinine ayarla. Aksi durumda test yalnız yerleşik örnekler üzerinden gider. `CP_PDF_CORPUS=/tam/yol/pdf-denetim node --conditions=react-server tests/local/student-route.mjs --upload` ile çalıştır. Sahte telefon dosya durumu ve yerel ses arayüzü girişleri ile kontrollü bekleyen soru yanıtı kullanılır. 440 CSS piksellik kullanılabilir yükseklik gerçek telefon klavyesini temsil eden bir boyut testidir.

`--upload` hem Playwright hem gerçek HTTP kontrollerini çalıştırır. İsteğe bağlı `CP_CAPTURE` yalnız yerel ekran görüntüleri için bir dizindir. Telefon görünümü 360 ve 390 CSS pikselde Chromium ile taklit edilir. 390 genişliğinde mobil ilk ekranı seçmek için tarayıcı kimliğine uygulama işareti eklenir. Fiziksel cihaz, yerel uygulama köprüsü, iOS WebKit, sistem dosya seçicisi, gerçek Supabase, OCR, serbest PDF’den otomatik ders üretimi, ücretli ses ve bildirim gönderimi kapsam dışındadır.

`--general` önceki hazır dersin kontrolüdür. Eski işaretsiz boş hazırlık için “REPRO” satırı beklenir. Yerel sınavsız kayıtta aynı tarih üretimi görülürse test durur. Gerçek hazırlık silinmişse kurtarma iddiası yoktur. Yeniden başlatma testi yerel sunucuyu yeniden açar ve özgün dosyalardan sentetik kayıtları okur.

## Geri alma

Yerel çalıştırıcı durduğunda yol kapanır. Önceki 14 commit'in son durumu ayrı Git paketinde korunur. Şema, göç, canlı özellik anahtarı veya servis ayarı eklenmedi. Daha geniş kabul için önce içerik üretimi, kalıcı öğrenci ve belge sahipliği, saklama ve silme sınırları ayrı bir yalıtılmış ortamda kararlaştırılmalıdır.
