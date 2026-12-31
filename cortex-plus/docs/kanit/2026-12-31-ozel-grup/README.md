# K064 · İki kişilik özel çalışma grubu

31 Aralık 2026 · #942 taslağı · Başlangıç [6602de49](https://github.com/cortexplus55/burhancortexplus/commit/6602de490fb55712b1200fe339e8b8c76a172390) · Kısmi

## Öğrencinin gördüğü

| Aynı davet ekranı, 390 px | İlk sürüm | Aday |
| --- | --- | --- |
| İki öğrenci daveti kabul ettikten sonra | [Ortak süreler](before.png) | [Özel grup açıldı](group.png) |
| A'nın açık seçimi | Belge veya kart seçimi yoktu | [İzin öncesi metin](consent.png) |
| B'nin erişimi | İzin yolu yoktu | [Tek kart](card.png) · [Tek belgenin metni](doc.png) |
| Aynı yedi sorudan süresiz ortak deneme | Yalnız yarış vardı | [A kendi 7 doğrusunu görür](own.png) · [B kendi 4 doğrusunu görür](other.png) |

A kendi düellosundan tek kişilik daveti kopyaladı. B kabul etti. Davetin ve sayacın kendi başına özel içerik açmadığı görüldü. İlk ölçümde A'nın bir sayfalık belgesi, iki kartı, bir yanlış kaydı, bir konuşma ve mesajı ile tamamlanmış bir kişisel sınavı vardı. Bunların hiçbirini B veya dış hesap C doğrudan okuyamadı. Herkese açık düellonun soru metni ve seçenekleri eskisi gibi misafire de açık. Ortak deneme aynı kayıtlı soruları kullanıyor. Kişisel sınavın cevapları veya yeni bir sınav paylaşılmıyor.

- A gruba 15 dk hedef koydu. B hedefi gördü, hedef değiştirme isteği 404 aldı. A ardından hedefi 1 dk yaptı. B başlattı. [İki ekran da hedefin tamamlandığını gösterdi](target.png). Sunucuda 60.397 ms çalışmanın ardından 3.407 ms mola kaydedildi. Molada çalışma süresi artmadı. İkinci sorudan kart seçimine girip vazgeçince ikinci soru korundu. Çift bitirme ve farklı cevaplarla tekrar gönderim ikinci sonuç yazmadı. Yenilemede yalnız kendi puanı ve bitiren kişi sayısı görüldü. Ortak denemenin iki sonucu normal düello tablosuna eklenmedi.
- Kartın iki yüzünü yalnız B açtı. Diğer kart, kart kaynağı, dosya adı, depolama yolu, kişisel yanıt ve cevap anahtarı alıcıya gitmedi. Belge için ayrı önizleme ve onay gerekti. B'nin aldığı tek sayfa, [test PDF'inden](../../../tests/fixtures/study-sheet-tr.pdf) yerelde pdftotext ile çıkarılan metinle aynıydı. Dosya ve resimler kapalı. Metin paylaşım sınırı 50 okunabilir tam sayfa ve 100.000 karakter. Seçici son 20 tamamlanmış PDF'ye veya son 20 desteden en fazla 100 karta bakıyor.
- Geçerli erişim kimliğini kullanan C ve B gibi davranan C için 404, oturumsuz istekte 401. Yanıtlar özel ve önbelleksiz. B'nin profili C'ye geçince erişim kesildi. Çevrimdışı durumda içerik kapandı. İzin geri çekilince açık içerik sonraki denetimde kapandı. Eski istek yenileme ve yeniden izin verme sonrasında da 404 aldı. Kullanıcıya önceden alınan kopyaların silinemeyeceği yazıyor.
- Ayrı geçici kart ve belge üzerinde aynı iki izin yazımı 200 ve 409 döndürdü. Geri çekme ile yarışan eski paylaşım 409, geri çekme 200. Kart içeriği değişince ve belge çöpe taşınınca hem açma hem izin kontrolü 404. Fiziksel silmede iki yabancı anahtar da boşaldı. Gecikmiş tarayıcı yanıtı ve diğer sekmede değişmiş izin [bileşen testinde](../../../tests/unit/duel-workspace-ui.test.tsx) ayrıca kontrol edildi.
- Normal düelloda kayıp yanıt aynı istekle tekrar gönderildi. Yavaş 7 doğru ve 80 puan önce, hızlı 6 doğru ve 105 puan sonra geldi. İki ekranın sırası eşleşti. C'nin sıralaması boş, sayacı 404. Misafir normal oyunun 7 sorusunu tamamladı ve özel sıralamayı alamadı.

## Ölçümün sınırı

Gerçek sayfa fonksiyonu, DuelPlay, DuelStudy, PrivateStudy ve çalışma, grup, sonuç yolları yerel HTTP köprüsünde çalıştı. Chromium profilleri bağımsızdı. Giriş, Supabase taşıması, yıldız, hız sınırı ve bayrak yanıtları yerel taklitti. PostgreSQL 17 yalnız yerel soketteydi. İlgili tablolar, mevcut sahiplik politikaları ve [yeni göç](../../../supabase/migrations/20261231084000_private_duel_workspace.sql) kullanıldı. Kimlikler ve içerik yapaydı. Canlı kayıt okunmadı. Gerçek Supabase oturumu, iki fiziksel telefon, ağlar arası gecikme, daha kalabalık gruplar ve özgün PDF'nin indirilmesi bu örnekle kanıtlanmadı.

| PostgreSQL doğrudan erişim | Grup satırı | Belge / sayfa | Kart | Yanlış | Konuşma / mesaj | Kişisel sınav sonucu |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 0 | 1 / 1 | 2 | 1 | 1 / 1 | 1 |
| B | 0 | 0 / 0 | 0 | 0 | 0 / 0 | 0 |
| C | 0 | 0 / 0 | 0 | 0 | 0 / 0 | 0 |

Grup tablosunda anonim ve oturumlu rollerin doğrudan okuma izni yok. Ayrı geri alınan işlemde geçici okuma izniyle RLS de sınandı. Anonim dahil her rol sıfır grup satırı gördü. [Sunucu](../../../src/lib/learning/duel-workspace.ts) yalnız kabul edilmiş çifti kullanır. [Kaynak okuması](../../../src/lib/learning/duel-material.ts) sahiplik ve içerik sürümüne bağlı. Metin, yanıt listesi ve imzalı bağlantı grup tablosunda tutulmuyor. Kullanıcı bilgisayarında grup için kalıcı kopya yazılmıyor. Açık izni çevrimiçiyken beş saniyede bir denetliyor. Daha önce okunan bilgi geri alınamaz. Bu akış yeni üretim yapmıyor. Yerel köprünün izinli tablolarında kredi ve ödeme yoktu, model veya tahsilat yolu çağrılmadı. Bu ölçüm gerçek maliyet veya bakiye mutabakatı sağlamaz.

[Ölçümler](olcum.json) · [360 px koyu %200](group-360-dark-200.png) · [430 px açık %200](group-430-light-200.png). 360/390/430 × açık/koyu × %100/%200 koşullarında açık grup ve normal düello 12'şer kez ölçüldü. Yatay taşma yoktu. Grup özetinde en küçük düğme yüksekliği 44 px. İkincil metin ve kart zemini kontrastı açıkta 6,87, koyuda 8,54. Görsel referans ve eşik değişmedi. İnsan ve cihaz onayı açık.

[Sunucu ve SQL testi](../../../tests/unit/duel-workspace.test.ts) dahil 12 dosyada 104 test geçti. Yerelde tam TypeScript taraması bellek sınırında durdu. Değişen bileşenler, API, ilgili bağımlılıklar ve testlerin TypeScript kontrolü ve ESLint ayrı geçti. Tam depo kontrolleri aynı sürümün GitHub işlerinde izlenir.

## 10.7 · Ayrı karma yük provası planı

1. Yalnız yerel, boş ve atılabilir veritabanı ile sentetik kimlik servisini doğrula. Dış ağ, yönlendirme, gerçek anahtar, canlı alan adı ve gerçek sağlayıcı erişiminde başlamadan dur.
2. Her kademede 10, 50, 100, 500 ve 1000 **farklı öğrenci** oluştur. Her öğrenciye ayrı kimlik, oturum ve izleme numarası ver. Benzersiz katılımcı sayısını oturum kayıtlarından doğrula. [Önceki 40 bağlantı](../2026-12-31-ortak/README.md) yalnız üç hesaptı.
3. Her on öğrencide iki ortak çalışma çifti, iki kayıtlı ders okuyucusu, bir deneme, bir taklit ses turu, bir kart ve bir podcast kuyruğu kullan. Aynı öğrencinin yeniden bağlanmasını yeni kişi sayma. Bir kayıp yanıt, eşzamanlı yazım, kopya teslim ve geri çekilmiş izin ekle.
4. Her kademede hedefe alınan ve tamamlayan benzersiz öğrenci, p50/p95/p99 gecikmesi, kuyruk yaşı, beklenmeyen hata, işlem başına kayıt ve kredi hareketini karşılaştır. Başka hesaba sızıntı, yanlış sıra, kayıp ilerleme, çift ücret, belirsiz teslim veya giderek büyüyen kuyrukta dur. Tam mutabakat olmadan üst kademeye geçme. Bu turda karma yük uygulanmadı.
