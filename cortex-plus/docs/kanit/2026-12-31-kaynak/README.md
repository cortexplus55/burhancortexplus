# Kaynak sürümü ve üç hazırlığın takibi

31 Aralık 2026 · K009, 8.8 ve 6.9 kısmi. Önceki sürüm `b240364e43a7a9b61e41e77b3a926529634ac231`. Sonraki sürüm bu kaydın eklendiği #942 değişikliği. Görsel eşikler ve onaylı referanslar aynı.

## Öğrencinin gördüğü değişiklik

| Yerel Chromium, 800 px yükseklik | Sekmeleri kapatıp döndükten sonra, önce | Aynı koşulda, sonra |
| --- | --- | --- |
| 390 px koyu, %100 | [Kartlar bekliyor](once-390-dark-100.png) | [Üçü de hazır](sonra-390-dark-100.png) |
| 360 px açık, %200 | [Önce](once-360-light-200.png) | [Kaydırılabilir liste](sonra-360-light-200.png) |
| 430 px açık, %100 | [Önce](once-430-light-100.png) | [Sonra](sonra-430-light-100.png) |

Gerçek Next bileşenleri ExamNodeSession, PrepPodcastSession, MockExamSetup, ExamPrepHome ve RunningJobsIndicator ayrı yerel derlemede çalıştı. Sayfa verisi, oturum ve iki hesap yapay. Üç başlatma uç noktası, deneme ve podcast işçileri ile iş durumları taklit edildi. Kart durumu için gerçek aday GET işleyicisi, yerel adaptör ve yalnız sentetik satırlar içeren PostgreSQL 17 kullanıldı. Tam uygulama oturumu, üç gerçek üretim, cüzdan ve fiziksel cihaz bu provada yok.

1. Aynı hazırlıkta üç sekmeden podcast, yazılı deneme ve kart başlatıldı. Her biri için bir başlatma isteği görüldü. Denemenin 7/20 sorusu için %35, diğer ikisinde açıkça tahmini yüzde ve yaklaşık süre gösterildi.
2. Sekmeler kapatıldı, ana hazırlık tekrar açıldı. Deneme ve podcast tamamlandı. Kart üretim yanıtı alınmadan PostgreSQL satırı hazırlandı. Önce kart durumu hiç sorgulanmıyordu. Aynı tarayıcıda ikinci hesaba geçince ilk hesabın simgesi de kalıyordu.
3. Sonra yalnız hesabın kendi işleri listelendi. Kartta hesap, hazırlık, adım ve istek kimliği eşleşen tek kayıt doğrulandı. Bu koşuda farklı yeni istek sayısı 1, farklı kart kaydı artışı 1. Açma bağlantısı o kaydın kimliğine gitti. Diğer hesapta gösterge sayısı 0 ve aynı isteğin sonucu `unknown`. Hazır podcast bağlantısı yalnız kayıtlı bölümü istiyor. Kayıt yoksa yeni ücretli iş başlatamaz.
4. 360, 390 ve 430 px, açık/koyu, %100 ve %200 yazıyla 12/12 geçti. Liste yatay taşmadı. Asgari hedef yükseklikleri 44 ve 88 px. Büyük yazıda son bağlantı kaydırılarak erişilebilir ve tarayıcının tıklama denemesinden geçti. Ekran görüntüsü listenin ilk konumudur.

## Belge ve sürüm sınaması

Kaynaklar MIT ders depolarındaki [SVD çalışması](https://github.com/mitmath/1806/blob/main/notes/svd-practice.pdf) s.2, [Jordan vektörleri](https://github.com/mitmath/1806/blob/main/notes/jordan-vectors.pdf) s.2 ve s.3, [önbellek](https://github.com/mitmath/18335/blob/main/notes/ideal-cache.pdf) s.1 ve [sayısal örnek](https://github.com/mitmath/1806/blob/main/notes/Demo-Mar18.pdf). Kişisel veri içermeyen eğitim sayfaları yerel testte kullanıldı. Kaynak PDF'ler repoya eklenmedi.

- K009 seçim işlevinde 5 PDF, 2 hazırlanmış eğitim sunumu ve 10 belge görseli arasından birebir aynı PDF ile JPEG ayrıldı. 17 → 15. Dört farklı PDF içinde önbellek konusu 0,22 ortaklıkla ayrı ders adayı oldu. Yerel İngilizce OCR, 1. görselde 1.802 bayt ve 9. görselde 0 bayt döndürdü. Okunmayan 9. sayfa bilgisi onarım kararına ayrıca verildi. Sunumdaki tek satırlı çoktan seçmeli sınav provası daha önce 0, şimdi 1 soru adayı verdi. Bu bir geçmiş sınav doğrulaması değildir. Çelişki testi kontrollü metinlerle yapıldı. Bu koşuda 17 dosya gerçek uzak okuyucuya gönderilmedi.
- 8.8 için iki üç sayfalık yerel PDF'de ilk ve son sayfanın metni aynı. Yalnız ortadaki Jordan örneği özgün s.2'den s.3'e değiştirildi. Normalize karakter sayıları 1.837 / 4.281 → 3.386 / 1.806. Aynı görünen dosya adına ayrı belge kimliği verildi. Aşağıdaki özetler yerel türev dosyalara aittir.
  - İlk PDF SHA-256 `56bec5d4287f83843970ca98a5cea5920683e35c74f74b399ba4eee1732b1a60`
  - İkinci PDF SHA-256 `9c9461e6c7cfafd06b5adaf3f26d3fb409086264c151bd35bda70ef291571b8f`
- İlk analiz kontrollü olarak hazırdı. Aynı Node sürecindeki 4 eşzamanlı analiz çağrısı yalnız değişen 2. sayfa için 1 taklit model çağrısı yaptı. İki sabit konunun analiz noktaları değişmedi. İki analiz kaydı ve 0 yeni taklit rezervasyon ölçüldü. Birden çok sunucu için tekillik veya fatura kanıtı yok.
- Sınav sabahı kâğıdındaki analiz alıntısı eski sürümde çift kök kuralına, yeni sürümde vektör bağıntısına bağlı. Yeni kaynağın hedefi ikinci belgenin 2. sayfası. Kart ve podcast üretim girdilerinde yeni dayanak var, eski kural yok. Deneme için sayfa aralığı ikinci belgeye ait. Diğer hesap aynı aralığı alamadı. Deneme kaydı ve tek kredi ayırma ayrıca kontrollü üretim testinde sınandı. Gerçek model çıktısının doğruluğu bu sonuçtan çıkarılamaz.

## Kod ve denetim sınırı

- Kaynak seçimi `teacher-analysis-run.ts`, `cram-sheet-load.ts`, `cram-concepts.ts`, `cram-sheet.ts`, `node/source.ts`, `source-context.ts`, `mock-exam/create.ts`, `mock-exam/past-questions.ts` ve hazırlık podcast rotasında denetlendi. Aynı adlı konular farklı belgeye bağlıysa ana belgenin alıntısı kendiliğinden seçilmez. Kaynak belirsizse kesin sayfa bağlantısı kurulmaz.
- İş takibi `running-jobs.ts`, `use-running-jobs.ts`, hazırlık göstergesi, kart yaşam döngüsü, salt okunur `node/cards/status` rotası ve ilgili başlatma bağlantılarında değişti. Büyük yazıda listede satırların sıkışması önlendi. İstek kimliği olmayan eski kart kaydı için son desteden başarı tahmin edilmez.
- Yerel 52 dosyada 654 test geçti (302 + 352). İki ek dosya/sürüm senaryosu yerel test düzeneğinde çalıştı. Değişen TS dosyalarında ESLint ve kapsamlı bağımlılıklarıyla tip denetimi geçti. Testler kayıp yanıt, aynı kimlikle tekrar, başka desteye düşmeme, doğrulanamayan iade, boş denemede iade, ölçüm ve bildirim tekilliği kurallarını kontrollü bağımlılıklarla sınadı.
- Üç gerçek sunucu işinin tümünde tek kütüphane kaydı ve tek cihaz bildirimi, tüm ücretli çıktılarda sürüme göre yenileme ve değişmeyenlerin ücretsiz geri açılması henüz kanıtlanmadı. Eski podcast anahtarı hazırlık, konu ve süreye dayanıyor. Sürümü bilinmeyen eski bir bölümü yeni PDF'ye mal etmek veya otomatik üretmek güvenli değil. Gerçek sağlayıcı maliyeti, fatura mutabakatı, ödeme, %25 vergi sonrası net kâr ve tüm paket/kanallarda tam kullanımda zarar etmeme açık.
- #945 eski yazıcısında tahsilat ile teslimin eşleşmediği durum ve önceki canlı adreste iOS açılış sorunu yayın engelidir. Canlı öğrenci, veri, dağıtım, fiyat, kredi ve özellik ayarlarına dokunulmadı.

## Hazır bildiriminden geri dönme

İlk değişiklikten (`687dca01`) sonra kayıt kaybını üst simgeden ayrı olarak çan bağlantısında da denedik. Hazırlık podcast'inin gerçek POST/GET işleyicileri, iş takibi ve uygulama içi bildirim kodu yerelde çalıştı. Üretim, temiz sayfa sağlayıcısı, kimlik, veritabanı istemcisi ve arka plan zamanlayıcısı kontrollü taklitti. Dışa bildirim kapalıydı.

- Aynı kimlikle üretim devam ederken ve bittikten sonra tekrar başlatma, bir arka plan görevi, bir bölüm satırı ve bir çan kaydı verdi. Başka hesapta durum yoktu ve açma isteği 404 döndü. Bölüm varken yalnız kayıttan açma başarılı oldu.
- Ardından yalnız testte bölüm satırını kaldırdık. Önce çan bağlantısının parametreleri ile açma 202 dönüp ikinci kez üretim işlevine girdi. Bu, ikinci tahsilat kanıtı değildir. Sonra aynı denemede 409 döndü, toplam taklit üretim çağrısı 1 ve bildirim 1 kaldı. Eski uygulama içi kayıtlar da okunurken korunuyor. Dış cihazlara önceden teslim edilmiş bir bildirimin içeriği değiştirilemez.
- İlk bildirimin yanı sıra tamamlandı denilen işte bölüm yokken ve yanıtı kaybolan işin durumu bilinmezken elle yeniden deneme de sınandı. Düzeltmeden önce üç olumsuz test başarısızdı. Sonra 12 dosyada 152 test geçti. Önceki testlerle kesişir, sayılar toplanmaz. Gerçek PrepPodcastSession bileşeninde yerel HTTP taklidiyle her senaryoda iki kez dokunuldu. 360 px bildirim girişinde 0 üretim isteği ve 3 kayıt araması, 390 px kayıp bölümde 1 başlangıç ve 3 kayıt araması, 430 px belirsiz işte 1 başlangıç ve 2 kayıt araması görüldü. Yeni üretim veya iade varsayılmadı.
- Son derlemede 12 görünüm yeniden geçti. Üç yayımlanan «sonra» görüntüsü bayt bayt aynı kaldı. Tüm 12 yerel görüntünün 8'i birebir eşleşti. Üçünde sol üst kontrolün görüntü anındaki durumu, birinde 360 px açık listede 2 × 158 px alana yayılan 30 değişik piksel görüldü. Bunlar insan onayı veya onaylı galeri karşılaştırmasının yerine geçmez.

## Aynı aday koduyla ek doğrulama

- İlk tam birim koşusunda sekiz hata yeniden üretildi. Yedi fiziksel sayfa testinin yapay hazırlığında sahip ve sorgudaki belge kimliği eksikti. Sahiplik denetimi bu yüzden beklenenden önce güvenli duruyordu. Fikstürde sahipli kayıt ve sahip olmayan ikinci hesap ayrıldı. Sahibi için 3–4 sayfa isteğinde yalnız 3 geldiğinde mevcut yedi ret koşulu korunuyor. Başka hesap için sayfa okumasına dahi geçilmiyor. Üretim, arama ve kayıt yazımları yok.
- Sekizinci kontrol eski kurtarma kodunun birebir metnini arıyordu. Yeni istek kimliği ve doğru kayıt bağlantısı da denetlendi. Ek olarak gerçek ExamNodeSession bileşeninde başlatma yanıtı kaybedildi. Tek başlatma ardından tek sürdürme ile saklı ders metni ve Bitir düğmesi göründü. İkinci üretim olmadı. Bu düzeltmede ürün kodu değişmedi.
- Yerel HTTP işleyicisi sınamasında ayrıca PGlite belleğinde ürün SQL tanımlarından alınan bölüm tablosu, uygulama içi bildirim tablosu ve tekillik diziniyle kayıtlar tekrar ölçüldü. Tek iş ve yinelenen isteklerle 1 bölüm, 1 bildirim, diğer hesapta 0 bildirim, bölüm kaldırıldıktan sonra 409 ve 0 yeni üretim doğrulandı. Kimlik ve üretim taklit, diğer veriler yapay. Gerçek sunucu kümesi, tahsilat ve dış bildirim kapsam dışı kaldı.
