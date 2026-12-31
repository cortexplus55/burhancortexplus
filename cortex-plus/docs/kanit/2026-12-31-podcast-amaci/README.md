# K048 · Bilge’de amaca göre podcast teklifi

31 Aralık 2026 · #942 · [Önceki kaynak](https://github.com/cortexplus55/burhancortexplus/commit/07b6709e3b6f48bb08253463d25c922b2ab36730) · Kısmi

## Öğrencinin gördüğü

| Aynı girdi | Önce | Aday |
| --- | --- | --- |
| “Bu konuyu ilk kez öğreniyorum. Bu PDF’den podcast hazırla” · 360 px | [Tekrar PDF soruyor](once-360d.png) | [Seçili PDF ve Basit anlatım](sonra-360d.png) |
| Aynı istek · 390 px | [Teklif yok](once-390l.png) | [Süre, Ada, ücret ve ayarlar](sonra-390l.png) |
| “Bu PDF’den podcast hazırla” · 390 px | [Yalnızca Diyalog](ayar-once.png) | [Ayarlar açılıp Derinlemesine seçildi](ayar-sonra.png) |

[Stüdyo · 390 px](studyo.png) ilk beş hedefi başlangıç sürümünde de doğru seçti. İlk hata Bilge’de amaç ve açık üretim isteğini birlikte okurken oluştu. İki ayrı mesajda da “Kendimi sınamak istiyorum” cümlesi “Fotosentez” konusunun yerine geçebiliyordu. Artık amaç tek başına üretim emri oluşturmaz. Açık biçim seçimi öneriden önce gelir. Öğrencinin son mesajındaki amaç yalnız aynı konuşmada, konuya işaret eden komutta kullanılır. Başka konu veya PDF’ye taşınmaz.

| Öğrencinin amacı | Beklenen ve ölçülen aday önerisi |
| --- | --- |
| Bu konuyu ilk kez öğreniyorum | Basit anlatım |
| Bu konuyu ilk kez öğrenmek istiyorum | Basit anlatım |
| Bu konuya yeni başlıyorum | Basit anlatım |
| Kendimi sınamak istiyorum | Soru-Cevap |
| kendimi denemek istiyorum | Soru-Cevap |
| Hızlı tekrar yapmak istiyorum | Özet |
| Derinlemesine öğrenmek istiyorum | Derinlemesine |
| Sohbet dinlemek istiyorum | Diyalog |

## Yerel ölçüm

Chromium’da ürünün ChatPanel ve PodcastStudio bileşenleri, proje stilleri ve yerel yazı tipi kullanıldı. Yönlendirme, hesap, seçili Biyoloji.pdf kimliği, eksik konu ve sunucu yanıtları yapaydı. Tarayıcı istekleri yerelde karşılandı. PDF içeriği, gerçek kullanıcı, sağlayıcı ve kredi defteri kullanılmadı. Stüdyo’ya amaç metni yazıldı. Bilge’ye her amacın ardından “. Bu PDF’den podcast hazırla” eklendi.

| CSS genişliği | Tema tercihi | Yazı | Stüdyo doğru, önce → sonra | Bilge doğru teklif, önce → sonra | Biçim seçici yüksekliği |
| --- | --- | --- | --- | --- | --- |
| 360 | koyu | %100 | 8 → 8 | 0 → 8 | 44 px |
| 360 | açık | %200 | 8 → 8 | 0 → 8 | 88 px |
| 390 | açık | %100 | 8 → 8 | 0 → 8 | 44 px |
| 390 | koyu | %200 | 8 → 8 | 0 → 8 | 88 px |
| 430 | koyu | %100 | 8 → 8 | 0 → 8 | 44 px |
| 430 | açık | %200 | 8 → 8 | 0 → 8 | 88 px |

Sabit paletler korundu. İlk hedefteki altı Stüdyo PNG çifti bayt bayt aynıydı. Büyük yazıda kaydırma gerekiyor. Teklif ve içindeki düğmelerde yatay taşma ölçülmedi. Hiçbir görsel referans veya test eşiği güncellenmedi.

Her koşulda ayrıca amaçsız PDF teklifinin ayarları açıldı. Basit anlatım → Öneriye dön → Derinlemesine → ayarları kapat/aç sırası izlendi. Onay öncesi üretim ve sohbet POST sayısı sıfırdı. Tek ana düğmeye dokununca 6/6 koşulda aynı seçili belge, derin biçimi, işlem kimliği ve 15 kredi onayıyla birer üretim isteği yerel taklide gitti. Birim testinde yanıt kaybından sonra yalnız aynı gövde ve işlem kimliğiyle durum sorgulandı. Teklifi iptal eden öğrenci için yalnız ücret okundu. Gerçek ses, telaffuz, telefon ve ücret mutabakatı bu kapsama girmiyor.

## Tekrarlanabilir kontroller

- [Amaç, açık seçim, konu ve retler](../../../tests/unit/bilge-podcast-command.test.ts)
- [Bilge teklifinde iptal](../../../tests/unit/ogretmen-v3-ekran.test.tsx) ve [aynı oturumda biçim ile kayıp yanıt](../../../tests/unit/bilge-podcast-session.test.tsx)
- [Stüdyo hedefleri](../../../tests/unit/study-position-ui.test.tsx) ve [noktalamasız yapay ses dökümü](../../../tests/unit/sesli-ogretmen-yazi-motoru-sunucu.test.ts)

38 dosyada 682 test geçti. Değişen dosyalarda ESLint ve odaklı TypeScript kontrolü geçti.

```sh
node_modules/.bin/vitest run --maxWorkers=2 podcast deck-intent study-position-ui tests/unit/ogretmen-v3-ekran.test.tsx tests/unit/sesli-ogretmen-yazi-motoru-sunucu.test.ts tests/unit/bilge-onay-kaynak.test.tsx
```
