# Karar motorunun gölge modda ölçümü (plan)

**Durum (17 Aralık 2026):** yalnız plan. Kod değişmedi, göç uygulanmadı, bayrak açılmadı.

## Gölge mod ne demek

Motor hesaplar ve kaydeder; öğrencinin ekranı ve yolu **hiç değişmez**. İki parça zaten yazılı:

| Parça | Bayrak | Yazdığı tablo | Ne zaman çalışır |
|---|---|---|---|
| Tek hazırlık puanı | `prep_engine_state` | `prep_topic_state` (göç 10) | Bir adım ya da deneme bitince |
| Sıradaki adım kararı | `prep_engine_decide` | `prep_decisions` (göç 11) | Aynı anda; kayıt `shadow = true` |

Günlük bakım turu iki özet satırı yazar (yalnız sayı): `prep_topic_state_shadow_report`,
`prep_decisions_shadow_report`. Hiçbir ekran bu tabloları okumaz.

## Ön koşullar (sırayla)

1. Geri yükleme provası gerçek yedekle yeşil.
2. Göç 10 ve 11 canlıda ("uygula" onayı), doğrulama dosyası `tamam`.
3. Önce `prep_engine_state`; en az üç gün sonra `prep_engine_decide`. İkisi ayrı onay.
4. Çalışma Stüdyosu ölçümü hazırlığa yazılmadan da başlanabilir, ama Stüdyo'da çalışan öğrencinin puanı eksik çıkar;
   sonuçlar buna göre okunur.

## Ölçüler

Hepsi var olan kayıtlardan, salt okunur sorguyla; öğrenci kimliği ve içerik raporlanmaz.

| Ölçü | Nasıl hesaplanır | Ne söyler | Başlangıç eşiği (veriyle yeniden bakılır) |
|---|---|---|---|
| Kapsam | Son 7 günde adım bitiren hazırlıklardan `prep_topic_state` satırı olanların payı | Motor herkes için çalışıyor mu | ≥ %95 |
| Puan farkı | `score − legacy_pct` farkının ortancası ve 10 puanı aşanların payı | Yeni puan ekrandakinden ne kadar ayrışıyor | Ortanca ≤ 5; 10 puanı aşan ≤ %20 |
| Hazır kararı | `status` ile `legacy_ready` uyuşmayan ünite payı | "Öğrenildi" kararı değişiyor mu | Her uyuşmazlık elle incelenir |
| Karar uyumu | `chosen_node_id = legacy_node_id` payı, kurala göre | Motor bugünkü yoldan ne kadar sapıyor | Bilgi; sapma beklenir |
| Sapmanın yönü | Sapan kararlarda kural dağılımı (`exam_close`, `prerequisite_gap`, `reviews_due`, `low_unit`) | Neden sapıyor | Tek kural sapmaların %70'ini geçmemeli |
| İsabet | `low_unit` ya da `prerequisite_gap` kararından sonraki 7 günde o konuda çözülen puanlı adımın %50 altında kalma payı; aynı ölçü sapmayan kararlar için | Motorun "zayıf" dediği konu gerçekten zayıf mı | Sapanlarda belirgin yüksek olmalı |
| Kararlılık | Aynı hazırlıkta art arda iki karar arasında yeni cevap yokken kararın değişme payı | Karar zıplıyor mu | ≤ %2 |
| Hata | `prep_decisions_failed`, `prep_topic_state_failed` günlük satırları | Motor sessizce düşüyor mu | 0 |
| Yük | Adım bitirme isteğinin süresi, bayraktan önce ve sonra | Öğrenciyi yavaşlatıyor mu | Ortanca artışı ≤ 100 ms |

## Süre ve örneklem

- En az 7 gün ve en az 200 karar; hangisi geç dolarsa.
- Öğrenci sayısı azsa yüzde yerine sayı raporlanır; 30'dan az kararla hüküm verilmez.

## Karar noktası

Gölge dönemi bitince tek sayfalık rapor: yukarıdaki tablo, sayılarla. Üç sonuçtan biri önerilir:

1. Motor ekranı yönetmeye hazır (ayrı PR, ayrı bayrak, önce kurucu hesabında pilot).
2. Kural ayarı gerekiyor (hangi kural, neden); gölge bir tur daha.
3. Veri yetersiz; süre uzar.

Kararın ekranı yönetmesi bu planın kapsamında değil.

## Geri alma

İki bayrak kapatılır; yazım durur. Tablolar kalır (veri zararsız). Göç 11'in işlev değişikliği bayraktan bağımsızdır;
geri alması `supabase/rollback/20261217_bekleyen_gocler_geri_al.sql` bölüm 11.
