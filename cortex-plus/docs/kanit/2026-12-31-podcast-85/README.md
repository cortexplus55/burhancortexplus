# Podcast işlemi, teslim ve maliyet • 31 Aralık 2026

**Yayın duruyor.** Eski #945 yazıcısındaki 15 kredi kesintisinin karşılığında teslim kanıtı yok. Öğrenci artık bu durumu görebiliyor. Eski kesintiyi iade etmedik, sonradan bir bölümle eşleştirmedik ve yeniden üretmedik. [Önceki geçiş provası](../2026-12-31-guvenli-gecis/README.md) ve eski iOS canlı adresiyle açılış sorunu açık. Tahta iadesinin önceki sonucu ayrı tutuldu.

## Öğrencinin gördüğü

| Yerel uygulama | Önce, e7f27a95 | Aday |
| --- | --- | --- |
| Son işlemler, aynı yapay hesap ve aynı kesinti | [Yalnız Podcast, −15](before-390-dark-100-wallet.png) | [Teslim doğrulanamadı](after-390-dark-100-wallet.png) → [İşlemin durumu](after-390-dark-100-studio.png) |
| Stüdyoda 503 yanıt taklidi | [Geçici uyarı](before-503.png) | [Kalıcı açıklama ve kredi hareketleri](after-503.png) |
| Hazırlıkta işi kontrol etme | [İade uyarısı](before-prep.png) | [Teslim ve iade ayrı, işlem geçmişine erişim](after-prep.png) |
| Doğrulanmış iade | | [Ters kayıt](after-refund-wallet.png) → [İade](after-refund-studio.png) veya [kayıt da varsa inceleme](after-review-studio.png) |
| Doğrulanmış bölüm | | [Hareket](after-saved-wallet.png) → [Ücretsiz açma](after-saved-studio.png) → [Oynatma](playing.png) |

Cüzdan ve Stüdyo için Chromium'da 360, 390, 430 × açık/koyu sistem tercihi × %100/%200 kök yazı boyutu denendi. Önce 12/12 koşulda işlemde yalnız “Podcast” yazıyordu. Sonrasında 12/12 koşulda hareket bağlantısı açıldı, genişlik aşılmadı, bağlantı yüksekliği en az 44 CSS pikseliydi. [360, %200](after-360-light-200-wallet.png) görünümünde uzun sözcükler satıra bölünüyor. Sabit ekran paletleri korunuyor. İki sistem tercihi, her ekranın farklı renge dönüştüğü anlamına gelmiyor.

Gerçek Next sayfaları ve ürün bileşenleri yerel derlemede açıldı. Hesap ve çevre menüsü için sadeleştirilmiş kabuk, yerel PostgreSQL'e sahiplik denetimli salt okunur bağdaştırıcı, taklit ağ yanıtları ve üç saniyelik sessiz WAV kullanıldı. Üretim hesabı, OAuth, gerçek podcast üretimi, fiziksel cihaz ve ekran okuyucu denenmedi. 503 için ayrı bir istek taklit edildi. Eski anahtar bu isteğe bağlanmadı. Öğrenci hareketler listesinden doğru kesintiyi kendi seçiyor. Yeni işlem ayrıntısı önceden yoktu.

## Kesintiler ve kayıtlı bölümler

Önceki yalıtılmış PostgreSQL 17 provasının beş ayrı kopyası. Her birinde A için başlangıç 80, B için 13 krediydi. Bir satırdaki işlemin kimlikleri yalnız o kopyaya ait. Aşağıdaki kimliklerin hepsi yapaydır.

| Durum | Kesinti kimliği | Rezervasyon | Bakiye ve kanıt |
| --- | --- | --- | --- |
| Eski, kayıttan önce durdu | `b1092c81-316d-48d1-ab95-176a336a8f38` | `3c7c568f-f95c-4c2a-ba36-2bd8b7fdce00` | 65, bir kesinti, bölüm ve iade yok. Yalnız durum kontrolü. |
| Eski, bir bölüm var, bağ yok | `5556dc4f-639c-4620-a0fa-dd4ef3d8af8f` | `d9f14170-54df-4405-bf60-e5e1b9fcecab` | 65, başlık ve zaman benzerliğinden teslim çıkarılmadı. |
| İade | `9a1df0a7-0d95-457c-af28-2142a39a46fa` | `510761ab-e1ae-4abb-a957-55e0c5a80095` | 80, −15 ve +15. İade `7b460559-e54e-4696-bc4c-7e4aa01d6020`. |
| İade ve kayıt birlikte | `130d7aeb-8144-44ff-a255-46152c0f6919` | `344d8a06-10e9-4267-86ab-aaf75fe661ed` | 80, iade `2dbfa70e-a8b0-47f5-ab47-898e4e4787cb`. Kayıt silinmedi, oynatma verilmedi. |
| Kesinleşmiş ve kayıtlı | `cb3fd2e2-86c5-4223-9db9-a7092bc367f8` | `d11e4733-8e4c-4071-a88b-73f5392b1519` | 65, bir kesinti, tek bölüm `5b64579f-d14f-5e67-aaf9-813a1659000c`. |

Aynı öğrenci iki sekmede eşzamanlı açtı, kapatıp hareketten geri döndü. B ayrı tarayıcı bağlamında beş bağlantıda da ayrıntı göremedi, bakiyesi 13 kaldı. Bölümü iki kez açıp “Oynat”a dokununca gerçek HTML ses öğesinde sırasıyla 0,408 ve 0,462 saniyeye ilerleme gözlendi. İki konum ve iki kayıtlı ses isteği taklit edildi. Hareketten başlayan sınamalarda yeni üretim POST sayısı 0. SQL'de hiçbir hesapta yeni kesinti, bölüm veya iade yoktu. Bu salt okuma provası sağlayıcı ses giderini ölçmez.

Rezervasyon, bölüm ve defter okumaları ayrı ayrı kesildi. Ekrandaki “Durumu kontrol et” ile aynı kimlik yeniden okundu. İlk ikisinde sırasıyla doğrulanmış iade ve kayıt göründü. Eski teslim hâlâ belirsizdi. Hazırlıkta bir başlangıç ve aynı iş için iki durum okuması ile bekleme → iade yanıtları taklit edildi. İkinci başlangıç olmadı. Gerçek gecikmiş yazım yerine erişimin geri gelmesi ve kontrollü durum yanıtları ölçüldü.

```sql
-- Yalnız yerel test kopyalarındaki bağları incelemek için kullanılan okuma
select d.id, r.id, r.status, d.delta, f.id, f.delta, p.id, p.chapters -> 0 ->> 'studioReceipt'
from credit_ledger d
join credit_reservations r on r.id=d.reference_id and d.user_id=r.user_id
 and r.ledger_key=d.idempotency_key and d.amount=r.amount and d.delta=-r.amount
left join credit_ledger f on f.user_id=d.user_id and f.entry_type='refund'
 and f.reference_id=d.id and f.idempotency_key='refund:'||d.idempotency_key
 and f.delta=d.amount and f.amount=d.amount
left join podcasts p on p.user_id=d.user_id and p.id::text=d.metadata->>'podcast_attempt'
where d.entry_type='debit' and d.action_code='PODCAST_GENERATE'
```

[Hareket okuması](../../../src/lib/credits/ledger-status.ts) ayrıca eylem, tekil bağ, sahip, kayıt işareti ve boş olmayan senaryoyu denetler. Ayrıntı hiçbir koşulda üretim başlatmaz. [Hazırlık rotasında](../../../src/app/api/learning/exam-prep/podcast/route.ts) bekleyen ücretli kaydın sorulu ve sorusuz sürümü önce yanlışlıkla 200 döndü. [Aynı yerel rota testinde](../../../tests/unit/podcast-history-route.test.ts) ikisi de 409 döndü. Hazırlığın mevcut konu, tür ve kontrol seçeneğine bağlı [kayıt denetimi](../../../src/lib/learning/prep-recording-access.ts) kullanıldı. Doğrulanmış ve ücretsiz ortak kayıt açıldı. Belirsiz teslimde tekrar yalnız var olan kaydı arıyor. Eski hazırlık kayıtları tek bir kesintiye kesin bağlanamıyorsa cüzdandan otomatik oynatma bağlantısı verilmez.

## Maliyet raporu

Bu ayrı deneme, eski yazıcının kullanım olayı olmadığı anlamına gelmez. [Geçici SQL tablolarında](../../../tests/local/k094-reconciliation.sql) `p15` işlemi 15 kredilik tek kesintiyle ve kullanım satırı olmadan oluşturuldu. [Önceki sorgu](https://github.com/cortexplus55/burhancortexplus/blob/e7f27a95df6ba34ea95eb738716c5ccbf283b9c8/cortex-plus/docs/k094-mutabakat.sql) podcast alt kümesinde 4 satır ve brüt 30 kredi verdi. [Düzeltilmiş sorgu](../../k094-mutabakat.sql) 5 satır, 3 kesinti, brüt 45 kredi, 15 iade ve net 30 kredi verdi.

| Yapay örnek | Bileşen | Tahmin USD | Net kredi | Bütçeli tamamlanma |
| --- | ---: | ---: | ---: | --- |
| p15, yalnız kesinti | 0 | NULL | 15 | Hayır |
| Aynı işlem, metin ve ses | 2 | 0,05 | 15 | Evet |
| Sağlayıcı tüketimi ve iade | 1 | 0,04 | 0 | Hayır |
| Diğer hesap / farklı kimlik | 1’er | 0,11 / 0,13 | NULL | Hayır |

Teslim ve fatura bu rapordan doğrulanmıyor. Hatalı iade anahtarında net kredi bilinmiyor. Ücretsiz, hediye, teknik ve QA kullanımı ayrı kaldı. Geçici tablolar geri alındı. [Cüzdan testi](../../../tests/unit/podcast-settlement.test.ts) aynı p15 örneğinde tek belirsiz kesinti gösterdi. Tekrar çağrısı yalnız okudu. Gerçek maliyet ve marj için [K094 dış kanıtları](../../k094-olcum.md) gerekiyor.
