# Soru geçmişi ve cihaz değişimi · 30 Aralık 2026

[Önceki sürüm](https://github.com/cortexplus55/burhancortexplus/commit/91d82acd31bf826a8c4fdbd411ef07c26ae0fc15) · [soru geçmişi](https://github.com/cortexplus55/burhancortexplus/commit/fe84e3089834c93436febf880d8cad55cdccd77c) · [defter ve podcast](https://github.com/cortexplus55/burhancortexplus/commit/4eab5f7796999ca9be9d715fa7332587c58c4eb5) · [şema kontrolü](https://github.com/cortexplus55/burhancortexplus/commit/ba1d5102312f367e630e235524f27afc3af2586a)

## Neyi sınadık?

Yerel Next.js uygulamasında öğrenci sayfaları, Chromium dokunma benzetimi, ayrı tarayıcı profilleri ve iki yapay öğrenci kullanıldı. İlgili uygulama dosyaları aynen alındı. Yerel sunucuda ilgisiz rotalar kapalıydı. Dış servis bağlantıları engellendi. PostgreSQL 17 yalnız yerel soket üzerinde çalıştı. Sentetik temel tablolara cihaz yönetimi, tahta, sınav devri ve konum göçleri uygulandı. Supabase HTTP arayüzünün yerine ilgili sorguları yerel SQL'e aktaran bir test servisi kullanıldı. Oturum belirteçleri, içerik, ses, model, soru havuzu ve ödeme verileri yapaydı. Fatura, donanım, gerçek kimlik sağlayıcı veya gerçek öğrenci verisi kullanılmadı.

| Yol | Genişlik ve tema | Sonuç |
|---|---|---|
| Deneme incelemesi, 3 → 4 → 3 ve temiz oturum | 360, 390, 430 piksel, her birinde açık ve koyu | 6/6 |
| Tahtayı ve defteri ikinci tarayıcıda açma | 360 açık, 390 koyu, 430 açık, yatay ve dikey | 3/3 |
| Stüdyo podcast satırını aktarma | 360 koyu, 390 açık, 430 açık | 3/3 |
| Devam eden denemeyi ikinci tarayıcıya devretme | 360 açık, 390 koyu, 430 koyu → 430 piksel | 3/3 |

390 senaryolarında kök yazı boyutu %125, diğerlerinde %100. Uygulama içi sabit yazı ölçüleri korundu. Görüntüler gerçek bileşenlerin yerel ekran görüntüleridir. Görsel eşikler ve referanslar değiştirilmedi.

## K029 · Soru geçmişi

`/deneme-sinavlari/[prepId]/deneme/[examId]/incele` içinde **Bilge’ye sor → Bilge ile tahtada çalış** yolu kullanıldı. Yapay öğrencinin ilk soru mesajının yanıtı kaybedildi. Aynı kimlikle tekrar gönderimde tek konuşma çifti ve tek sentetik kredi kesintisi kaldı. Dördüncü soruya 241 daha yeni tamamlanmış işlem ve 241 öğrenci satırı eklendi. Önceki sürüm üçüncü sorunun kaydı dururken boş konuşma gösteriyordu.

| 360 piksel, önce | Aynı koşul, sonra | Anahtar ve seçenek değişince |
|---|---|---|
| ![Boş konuşma](q3-once.png) | ![Öğrencinin sorusu ve Duru'nun kayıtlı yanıtı](q3-sonra.png) | ![Yeni anahtara eski yanıt taşınmadı](q3-yeni-anahtar.png) |

İlk yükleme yalnız son soru kimliğini belirliyor. Geçmiş isteği öğrenci, hazırlık, deneme, giriş ve soru sürümünü doğruluyor. Önce sürüm süzülüyor, ardından en yeni 120 tamamlanmış tur ve yalnız bu konuşmalara bağlı en çok 240 öğrenci satırı okunuyor. Tüm geçmişi sınırsız indirme yok. Kaynak değişikliği ayrıca üç senaryoda denendi. Eski sürüm için okuma 409, diğer hesapla aynı soru adına yazma 404 döndü. Yeniden açılışta ek model isteği ve ek kredi yok. Bir soruda 120 turun öncesine gitme ayrıca sunulmuyor.

## K057 ve K082 · İzin, sahiplik ve kayıt çakışması

`/tahta?hazirlik=…` üzerinde **Son tahtayı aç** ile kesinleşmiş yapay işlem geri alındı. Önceki fotoğraf yolunda kullanılan MIT 18.06 sayfa 3 örneğinin kayıtlı, sabit tahta modeli kullanıldı. Yeni fotoğraf okuması yapılmadı. Duru'nun ikinci satır işareti taklit öğretmen çıktısıydı. Bu deney gerçek sesle eşzamanlı öğretmen çizimi göstermiyor.

1. [Bu sekmeye kaydet](board-consent.png) sonrasında hesap alanı hâlâ boştu. [Bağlantı kesildiğinde](board-lost.png) ilk sunucu yazımı olmadı ve çözüm açık kaldı. Öğrenci ayrıca **Hesabıma kaydet** dediğinde kalem, klavye, son öğretmen notu ve tahta adımı kendi dersine kaydedildi. Fotoğraf ve ses kaydedilmedi.
2. İkinci profil **Hesabımdaki tahta ve defterler** yoluyla doğru başlığı seçti. [Kalem](board-ink.png), [iki satır](board-keyboard.png), [öğretmen notu](board-marked.png) ve [2/3 konumu](board-portrait.png) korundu. [Tamamlanmış tahta](board-end.png) ilk denemede adım dizisinin sonundan bir sonraki konum nedeniyle reddedilmişti. Bitiş işareti ayrı doğrulandı. Altı daha yeni liste girdisinin arkasındaki çalışma da açıldı.
3. İkinci tarayıcı 4 × 4 satırını 3 × 3 olarak düzeltti. [Eski sekmenin yazımı](board-conflict.png) 409 aldı. Mevcut yazı ve iki cihazdaki kalem izi korundu. Açıkça silinen kaydı geç kalan ilk kayıt isteği yeniden oluşturamadı. Çalışmanın yerine yalnız silme sürümü kaldı.
4. PostgreSQL oturum iptalinden sonra yeni konum isteği ilk profilde 403, ikincide 200 döndü. Farklı hazırlık 404, diğer hesapla eski hesap kapsamı 403, diğer hesabın kendi kapsamıyla aynı tahta kimliği 404 döndü. Çıkış formu bileşeninde sekme defteri, sınav taslağı ve sekme kimliği temizlendi. Önceden çevrimdışı açılmış ekranın uzaktan silinmesi veya gerçek oturum yenileme döngüsü sınanmadı.

## 9.4 · Devam eden deneme ve podcast

**Deneme.** Aynı denemede ikinci profil [cihaz seçimini](exam-choose.png) onayladı. İlk cevap 5 ve [ikinci sorunun konumu](exam-transfer.png) korundu. Yeni cevap 8 kaydedildi. [İlk cihazın geç kaydı](exam-blocked.png) 409 aldı. Üç denemede de devirden önceki, devirden sonraki ve teslimdeki bitiş saati aynıydı. İki aynı teslim isteği bir sonuç kimliği, iki soru kaydı ve 100 puan döndürdü. Her deneme için veritabanında tek tamamlanmış giriş kaldı. Mevcut sınav motoru değiştirilmedi.

**Podcast.** `/studio/podcast?podcastId=…` üzerinde kesinleşmiş bölümün [ikinci satırı](podcast.png) ikinci profilde sessiz açıldı. Üçüncü satır orada kaydedilince [eski sekmenin kaydı](podcast-conflict.png) 409 aldı. İlk açılışta bir taklit ses isteği vardı. Devirde yeni ses, senaryo veya bölüm isteği yoktu. Konum satır düzeyindedir. Kesin fişi olmayan arşivleri, sınava özel ayrı oynatıcıyı ve sesin saniyesini kapsamaz.

**Ölçüm.** Dokuz devir senaryosunda kurulumdan sonra rezervasyon ve defter satır sayısı değişmedi. Yapay cüzdan her birinde 100 → 100 kaldı. Öğretmen kontrolü ve ses servisleri taklit edildiği için bu bulgu gerçek sağlayıcı giderini ölçmez. Ödeme beklemeye alındığında tahta ve podcast okumaları 409 ile durdu.

## Doğrulama ve sınırlar

- 42 dosyada 382 test, ayrıca 18 geri yükleme testi ve yeni bir izin testi geçti. Tür denetimi ve ESLint değişen dosyalarda temizdi. [Geçmiş](../../../tests/unit/review-thread.test.ts), [erişim](../../../tests/unit/study-position.test.ts), [çıkış ve ses](../../../tests/unit/study-position-ui.test.tsx), [sürüm ve silme](../../../tests/unit/study-position-db.test.ts), [deneme](../../../tests/unit/exam-handoff-db.test.ts).
- Mevcut iki tabloya isteğe bağlı birer alan ekleyen [aday göç](../../../supabase/migrations/20261230172000_study_position.sql) yalnız izole veride denendi. İlk aşamada eksik iki prova kaydı tamamlandı. Boş geri alma geçti. Kayıtlı veri varken [geri alma](../../../supabase/rollback/20261230172000_study_position.sql) `study_positions_present` ile durdu ve kayıt sayısı korundu. Uygulama geri alınırsa alanlar korunmalı.
- Canlı öğrenci, veritabanı, fiyat, kredi tarifesi, bayrak ve yayın ayarları değişmedi. #945 üzerinde tahsilatı kesinleşmiş ancak teslimi belirsiz podcast örneği ve mükerrer veya belirsiz tahta/ses teslimi yayını durdurur. Fiziksel cihaz, gerçek kimlik, Bilge sesi, mağaza ve fatura mutabakatı açık.

### Özel tahta kaydının geri yükleme provası

[İlk sentetik koşu](https://github.com/cortexplus55/burhancortexplus/actions/runs/52805115207/job/163452251453) şema kontrolünde durdu. Yetkileri içermeyen yedeğe yerel prova betiği bütün tablolarda genel okuma izni ekliyordu. PostgreSQL 17 üzerinde aynı komutlarla ziyaretçi, öğrenci ve servis için tablo okuma yetkileri sırasıyla `t/t/t` çıktı ve 63. kontrol başarısız oldu. Bu, satır güvenliğinin kalkması veya gerçek öğrenci içeriğinin okunduğu anlamına gelmez. [Betik](../../../scripts/geri-yukleme-provasi.sh) ilk tahta göçündeki erişim kuralını yeniden kurunca sonuç `f/f/t` oldu. Aynı sorgu `63|study_position|t` döndürdü. Kontrol gevşetilmedi. İki veritabanı testi ve 18 prova testi birlikte tekrar geçti. Son işlemde ürün veya yayın ayarları değişmedi.

### Sorgu ve üretim ayrımı

[İkinci otomatik koşuda](https://github.com/cortexplus55/burhancortexplus/actions/runs/52805759417/job/163454445478) kalan tek birim hatası, eğitmen rotasının yalnız POST dışa aktardığını varsayan denetimdi. Hata aynı testte yerelde tekrarlandı. Şimdi izin verilen iki yöntem tam adlarıyla sınanıyor. Geçmiş GET ile okunuyor, yeni mesaj POST ile gönderiliyor. [Geçerli soru sürümü](../../../tests/unit/bilge-review-source.test.ts) için yalnız okuma sorgusu, sınırlı sonuç, önbelleksiz yanıt, sıfır model ve kredi çağrısı ayrıca denetlendi. Kaynak önceliği ve sahiplik kontrolleri korundu. İlgili beş dosyanın 31 testi, tüm odaklı koşuda 44 dosyanın 412 testi geçti. Bu ek düzeltmede ürün mantığı değişmedi.
