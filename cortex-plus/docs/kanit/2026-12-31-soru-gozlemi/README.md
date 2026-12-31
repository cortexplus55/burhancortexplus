# K042 · Soru zorluğu için hangi cevaplara güvenebiliriz?

**Kısmi.** Eski denemenin notu, açık soru sırası, seçme kuralı ve öğrencinin ustalık hesabı korunuyor. Gerçek kullanıcı, dış model ve canlı veritabanı kullanılmadı.

## Sorunun kaynağı

[Havuzdan deneme üretimi](../../../src/lib/learning/mock-exam/pool-exam.ts) soru kimliğini zaten saklıyordu. Ancak 7fdf63e7 üzerinde [aynı test](../../../tests/unit/pool-difficulty-scope.test.ts) 20 dakikalık denemede kaynak sürümünü bulamadı. Süresiz pratikte böyle bir kayıt beklenmiyordu. Yeni süreli kâğıtta soru sırasına göre program, ünite, kazanım, sürüm ve konuyu sabitledik. Test iki kipte de geçti. Öğrenciye dönen soru alanlarına anahtar veya değerlendirme eklenmedi.

[Notlandırma](../../../src/lib/learning/mock-exam/grade-exam.ts) sonrasındaki havuz kaydında “practice” başka çalışma yollarıyla ortak. İpucunu veya teslimi bu etiketten çıkarmak güvenli değil. [SQL inceleme taslağı](../../review/sql/20261231120000_pool_difficulty_observations.sql) süreli kâğıdın teslimini, sınav sahibini, konuyu, asıl soruyu ve sunucudaki değerlendirmeyi doğrudan karşılaştırıyor. Önceki karşılaşmaları elemeden önce sonuca göre seçim yapmıyor. Sonradan iptal edilen soru da gözlemden düşüyor. Görünümde öğrenci, cevap metni ve deneme kimliği yok. Okuma yalnız hizmet rolünde. Otomatik göç veya öğrenci isteği sırasında çalışan bir toplu sorgu eklenmedi.

## Yalıtılmış ölçüm

[Sentetik örnek](../../../tests/local/pool-observations-fixture.sql) ve [sınama](../../../tests/unit/pool-difficulty-observations.test.ts) gerçek ilk açılış korumasını, oturum devrini ve tek teslim işlevini çalıştırıyor. İnceleme satırları yapay. PostgreSQL 17.12 geçici kümesinde yalnız gerekli şema bölümü var.

| Durum | Ölçüm |
|---|---|
| İlk öğrenci, ilk doğru | 1/1 gözlem. Etiket orta kaldı. |
| 17 hesap, 22 kâğıt, 21 teslim, 1 açık | Asal sayılarda 10 bağımsız ilk yanıtın 7’si doğru. İkinci kazanımda 1/1 ayrı kaldı. İki etiket de değişmedi. |
| Aynı öğrencinin ikinci kâğıdı, aynı teslimi yeniden gönderme, önceki pratik, işaretli soru, eski sürümsüz kâğıt, yanlış konu, çelişkili değerlendirme | Ek gözlem yok. Başkasının sınavını açma reddedildi. Taslak yeniden açıldığında yanıt korundu. |
| Sürüm, kazanım, anahtar, açıklama veya seçenek değişimi, karantina, itiraz, iptal | Etkilenen sorunun gözlemi kayboldu. İkinci kazanım değişmedi. |
| Yeniden başlatma ve görünümü geri alma | Kâğıt, soru, teslim, inceleme ve banka satırları karşılaştırıldı. Değişiklik yok. |

## Öğrencinin kullandığı yol

Yerel Next.js derlemesi ve Chromium ile 390 × 844 boyutunda iki ayrı yapay hesap ve her biri için temiz PostgreSQL kümesi kullanıldı. Kimlik, izin durumu, cüzdan ve PostgREST bağlantısı yerel taklit. Örnek kâğıt önceden yerleştirildi. Havuzdan oluşturma işlevi ayrıca birim testinde çalıştı. Öğrenci ekranı, oturum ve notlandırma uçları, çoktan seçmeli puanlama ve PostgreSQL teslimi gerçek uygulama kodu.

1. `/deneme-sinavlari/[prepId]/deneme/[examId]` adresinde [soru açıldı](ilk.png). Öğrenci E şıkkındaki 2’yi seçti. Sunucu kaydı tamamlandıktan sonra sayfa yenilendi. [Aynı şık seçili kaldı](donus.png). Sayaç sıfırlanmadı.
2. “Sınavı bitir” ve onay sonrasında [100 puan, bir doğru](sonuc.png) elde edildi. Aynı yapay hesabın yeni tarayıcı profilinde kayıtlı sonuç tekrar açıldı. İkinci teslim yok.
3. İkinci hesapta 9 seçildi. Aynı yenilemeden sonra [0 puan, bir yanlış](yanlis.png) görüldü. İki koşuda da oturum sırası aç, kaydet, yeniden aç, teslimi al ve bir kez kaydet. Son teslimden önce sıfır gözlem, sonra ayrı kümelerde 1/1 ve 0/1. Taklit bakiye 100 kaldı. Gerçek kredi hareketi sınanmadı.

Yerel derleme geçti. 30 dosyada 258 odaklı test geçti. Bu sayının içindeki üç yeni test ayrıca PostgreSQL 17.12 ile çalıştırıldı. SQL sınamasını geçici kümede yinelemek için PostgreSQL araçları PATH üzerindeyken `CP_LOCAL_PG=1 npx vitest run tests/unit/pool-difficulty-` kullanılır. Varsayılan koşuda PGlite kullanılır. Mevcut 20 soruluk teslim ve 320/360/390/411/430 piksel inceleme senaryoları da 6/6 geçti. Fiziksel cihaz denenmedi.

## Sınır

[Mevcut karantina kuralının](../../../supabase/migrations/20261103120000_item_responses_chosen_quarantine.sql) düşük başarı eşiği şüpheli soruyu ayırıyor. [Öğrenci ustalığı](../../../src/lib/level-check/mastery.ts) ise zorluk etiketini girdi olarak kullanıyor. İkisinden de soru zorluğunu güncelleyecek bir sınıflama kuralı çıkmıyor. Örnek sayısı ve doğru oranı yalnız gözlemdir. Kayıt dışı yardımı, dışarıda görülmüş soruyu veya silinmiş geçmişi saptayamayız. Gerçek öğrenci başarısıyla kalibrasyon, yeterli örnek ve düzey değişimi için onaylı ölçüt, tüm branşlarda bilimsel doğruluk ve çeldirici kalitesi açık. Soru bankasına otomatik etiket yazılmadı.
