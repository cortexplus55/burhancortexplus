# K064 · Düello daveti, sıralama ve ortak süreler

31 Aralık 2026 · Taslak #942 · Önceki sürüm [17b8374b](https://github.com/cortexplus55/burhancortexplus/commit/17b8374bdab9f7bd61d71ef1386a3f66fbe14d25). K064 ve 10.7 kısmi.

## Aynı paylaşım ekranı ve iki kayıt

| Koşul | Önce | Aday |
|---|---|---|
| Grup dışı, 390 px açık | [İki katılımcının puanı okunuyor](outside-old-390-light-100.png) | [Yalnız açık oyun](outside-after-390-light-100.png) |
| Kurucu, 390 px açık | [Eski sıralama](old-390-light-100.png) | [Özel sıralama ve sayaç](after-390-light-100.png) |
| 360 px koyu, %200 | [Menü dışarı taşıyor](old-360-dark-200.png) | [İki satırlı sıralama](after-360-dark-200.png) |
| 430 px açık, %200 | [Sağ kenar](old-430-light-200.png) | [Erişilebilir eylemler](after-430-light-200.png) |

Aynı yedi toplama sorusu ve iki yapay tur. Eski ekran son kayıtlara salt okunur bağlandı. İlk tek kayıtla yapılan hata tespiti ayrıca saklandı. %200 kök yazıda yatay taşma 360/390/430 px için her iki temada 93/63/23 px iken adayda sıfır. Normal yazıda da taşma yok. Adayda 12 koşulda görünen düğmelerin yüksekliği en az 44 px. Görsel referans veya eşik değişmedi. [Ölçüm satırları](olcum.json).

## Öğrenci adımları ve sınırlar

- Chromium, ayrı profiller, izole PostgreSQL 17. Gerçek [paylaşım sayfasının](../../../src/app/duello/%5Bcode%5D/page.tsx) sunucu fonksiyonu, [DuelPlay](../../../src/components/duel/duel-play.tsx), uygulamanın stil dosyaları, tur ve sayaç istek işleyicileri yerel derlemede çalıştı. Yerel HTTP köprüsü Next çerçevesini, kimliği, Supabase aktarımını ve çevre servislerini taklit etti. İki katılımcı ve dış hesap yapay. Yıldız ve istek sınırı hizmetleri taklit edildi. Veritabanı yalnız özel Unix soketiyle açıldı. Ağda yalnız geri döngü adresi açıktı. Üretim, dış kimlik, sağlayıcı, bildirim ve ödeme kullanılmadı.
- Başlangıçta üçüncü hesap bağlantıyı açınca katılımcının adını, sıra bilgisini ve puanını okudu. Boş cevap gönderimi 200 ile yedi doğru şık döndürdü. Düzeltme sonrası üçüncü hesapta sıralama boş, boş gönderim 400, başkasının tur kimliğini tekrar kullanma 409, özel sayaç ve kullanılmış davet 404. Oturumsuz sayfada cevap anahtarı, sıralama ve sayaç verisi yok. Dış hesabın satır güvenliği altında düello, tur ve çalışma olayı okumaları 0/0/0 satır döndürdü.
- Normal bağlantıdan hesapsız oyun sürer. Açık düelloda sonuçları kurucu ve oturum açıp tam tur oynayanlar görebilir. Özel çalışmayı kurucu başlatır. **Ortak çalışma daveti hazırla** ve **Ortak daveti kopyala** ardından ikinci hesap **Ortak çalışmaya katıl** seçimini yapar. Bağlantıdaki tek kullanımlık daveti ilk kabul eden oturumlu hesaba yer ayrılır. Bağlantıyı yalnız hedeflenen kişiyle paylaşmak gerekir. Bu düellonun özel sıralaması ve sayacı iki hesaba bağlıdır. Yeni oda, başkasına devir veya katılımcı değiştirme bu kapsamda yok.
- Sorular aynı sırada geldi. Yavaş profilin soru süresi tarayıcı saatiyle ilerletildi. [Yedi doğru, 80 puan](result.png) kazandı. [Altı doğru, 105 puan](reordered.png) ikinci oldu. İlk bitirenin önce açık kalan ekranı ancak yenilemede güncelleniyordu. Son ölçümde sayfa yenilenmeden ikinci sıraya geçti. İlk tur yazıldıktan sonra yanıt kesildi. [Aynı cevapları yeniden gönder](retry.png) eylemine çift dokunuşla aynı işlem iki kez ulaştı. Veritabanında katılımcı başına bir tur kaldı.
- İki profil aynı anda ve çift dokunarak başlattı ve durdurdu. Çevrimdışı değişiklik engellendi. Diğer profil molaya geçti. Bağlantı dönünce ikisi de 00:02 çalışma ve 00:00 mola gösterdi. Sekme dondurulup döndüğünde akışta bir saniyelik gösterim farkı ölçüldü (00:05 ve 00:04). Sayaç 3 saniye aralıkla sunucuya başvurur, arada yerel monoton saatle ilerler. Duruşta iki profilin de kesin kaydı 5.451 ms çalışma ve 2.838 ms mola. İkinci profil kapatıldı, aynı hesap bir gün ileri duvar saatli temiz profilde açıldı. İki değerin milisaniyesi ve sürüm 5 aynı kaldı. Kayıp başlatma yanıtı tekrar yazılmadan sürüm 6 okundu.
- [Olay kayıtları](../../../src/lib/learning/duel-group.ts) mevcut tekil kullanıcı ve işlem anahtarıyla, her geçişte yalnız bir sonraki sürüme eklenir. Süreleri sunucu hesaplar. İstemciye grup üyesinin hesap kimliği gönderilmez. Soru yanıtları ve süre olayları ayrı kalır. Şema değişmedi. Yeniden açılış kayıtlı durum içindir. Henüz sunucuya gönderilmemiş oyun cevapları sekme kapanışında kalıcılaştırılmaz.

## 10.7 · Sınırlı yerel yük ölçümü

Gerçek alan adı, uzak veri projesi, yanıltıcı adres ve yanlış soket yolu istekten önce reddedildi. Yerel sürücü yalnız 127.0.0.1 üzerinde sabit yol ve bağlantı noktası, tek kullanımlık veritabanı adı, veri dizini, kapalı TCP dinlemesi ve 3 yapay hesap koşullarıyla çalıştı. Her dalgada ayrı HTTP bağlantılarından ikisi aynı sürüme yazdı. Diğerleri okudu, beş ve üstünde bir okuma dış hesaptandı. Beklenmeyen durum, farklı ortak süre, çift olay, sonuç değişimi veya dış veri sızıntısında sonraki kademe çalışmaz.

| Bağlantı | p95 ms | En uzun ms | Sürüm | Beklenen dış ret | Eklenen olay |
|---:|---:|---:|---|---:|---:|
| 2 | 193 | 193 | 7 → 8 | 0 | 1 |
| 5 | 91 | 91 | 8 → 9 | 1 | 1 |
| 10 | 157 | 157 | 9 → 10 | 1 | 1 |
| 20 | 242 | 266 | 10 → 11 | 1 | 1 |
| 40 | 506 | 523 | 11 → 12 | 1 | 1 |

Her dalgada gecikmiş karşı komut eski sürümle reddedildi, iki hesabın son kayıtları eşleşti ve iki sınav sonucu aynı kaldı. Kapanış dahil 14 olay, 14 tekil anahtar. Bu küçük örnek yerel köprü ve SQL gecikmesini içerir. 40 bağlantı, 40 ayrı öğrenci anlamına gelmez. Ses, içerik üretimi, kuyruk yükü, fiziksel telefonlar, gerçek kullanıcı senkronizasyonu ve dış oturum sağlayıcısı açık.

## Tekrar denetimi

[İki saat ve aynı sürüm yarışı](../../../tests/unit/duel-study.test.ts), [sıralama ve ham veri sınırı](../../../tests/unit/duel-results-db.test.ts), [boş cevap ve hesap değişimi](../../../tests/unit/paket1-guvenlik-akis.test.ts). 12 dosyada 128 test geçti.

```sh
npx vitest run --maxWorkers=2 duel duello mobil-adim-1 paket1-guvenlik-akis lansman-zirhi isolated-load
```
