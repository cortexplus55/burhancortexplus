# 37 mobil ekran uyarısının yeniden ölçümü

28 Aralık 2026 · [180 karar](../../kabul-180.md) · [Onaylı A/B/C seçimleri](../../../src/lib/studio-screen.ts) · 10.2 kısmi

Önceki Bilge denetiminin 9. sayfasındaki altı uyarı türü korundu. Her satırda 360, 390 ve 430 CSS piksel, açık ve koyu tema, %100 ve %125 kök yazı boyutu kullanıldı. Chromium'da uygulamanın kendi ekran bileşenleri ve yerel örnek hesaplar çalıştı. 103, 104 ve 105 aynı kayıt formlarında ölçüldü. 105 her iki akışta da yer alıyor. Cihazın yazı ölçeği, VoiceOver ve TalkBack denenmedi.

Belge genişliği hiçbir ölçümde pencereyi aşmadı. Gizli taşma için metnin kaydırma boyutu ile görünen alan karşılaştırıldı. Merkez kontrolünde ekrandaki etkin öğenin orta noktasında hangi öğenin dokunmayı aldığı ölçüldü. İkinci taramada ekran dışındaki veya üstü örtülü düğmeler kaydırılıp tekrar ölçüldü. Sayı bulunan satırlarda pay erişilebilen, payda ölçülen merkez sayısıdır. Sayılar farklı görünümdeki tekrarları içerir. 64 numarada girişin bağlı etiketi ölçüldü. Dokuz nokta denemesinde merkezden her iki eksende −21, 0 ve +21 px kullanıldı.

| Ekran ve seçim | Önceki uyarı | İkinci merkez ölçümü | Yerel bulgu ve kalan kontrol |
|---|---|---|---|
| 005 A · Öğretmenle başlangıç | yazı kırpılması | 264/264 | Girişteki ders bağlantılarında kesilmiş görünür metin bulunmadı. |
| 009 A · Bilge • Ses ayarları | merkez | 84/84 | Ses ayarları açıldı. Kapalı ve görünmez kontroller ayrı sayıldı. |
| 012 A · Sohbet geçmişi | yazı kırpılması, örtüşme, merkez | — | Kırpılma sinyali ekran okuyucunun sınav tarihi metninde. Görünür kontrol merkezinde engel saptanmadı. |
| 016 C · Canlı Defter | yazı kırpılması, yazı boyutu | — | Defter ve Gece seçeneklerinin metinleri erişilebilir ad olarak gizli. Matematik dizgisindeki boş ayraç da küçük işaretleniyor. Görünür formülün cihazda okunabilirliği açık. |
| 017 C · Tahtada anlatım | yazı kırpılması | — | Tahta başlığı erişilebilir ad olarak gizli. Sahte mikrofonla açıldı. |
| 018 C · Bilge • Tahtada soru | yazı kırpılması | — | Sesli müdahalede gizli tahta başlığı aynı işareti veriyor. Ses gerçek sağlayıcıdan gelmedi. |
| 022 A · Ders özeti ve kaynak | yazı kırpılması | 72/72 | Yeni sekme açıklaması ekran okuyucu için gizli. Devam düğmesiyle özete ulaşıldı. |
| 024 C · Sınav hazırlıklarım | örtüşme | — | Sınav listesinde görünür merkez engeli yok. Ayrı kart katmanlarının tüm kenarları denetlenmedi. |
| 027 A · Yeni hazırlık | örtüşme | 180/180 | %125 yazıda son harf kesildi. [Materyal etiketi](asama-360.png) için esnek genişlik ve satır kırılması uygulandı. |
| 031 B · Hazırlık detayı | yazı kırpılması, merkez | 209/209 | [Konu adı](konu-360.png) büyük yazıda ikinci satıra sığıyor. Erişilebilir yol bilgisi görünür metin değil. |
| 040 B · Deneme kurulumu | örtüşme | — | Kurulumda görünür kontrol merkezinde engel saptanmadı. Menü açıkken fiziksel dokunma bekliyor. |
| 041 C · Deneme çözümü | yazı kırpılması | — | Deneme etiketi ekran okuyucuya ayrılmış. Görünür ad kırpılması bulunmadı. |
| 044 B · İlerlemem | yazı kırpılması | — | Gün ve sürelerin gizli açıklamaları grafikle birlikte duruyor. Ekran okuyucu sırası açık. |
| 050 C · Ders sonu özeti | merkez, kesişme | 24/24 | Kapalı ayrıntı içindeki 72 kontrol örneği dokunma hesabına girmedi. Ayrıntı açıkken kesişme kontrolü açık. |
| 056 C · Sınav Sabahı | yazı kırpılması | — | Yeni sekme açıklaması erişilebilir ad için gizli. Gün kartlarının görünür satırlarında kırpılma bulunmadı. |
| 058 C · Hazırlıklarda arama | örtüşme, merkez | 108/108 | Arama sonuçlarında kaydırmayla Biyoloji, Geometri ve Katıl denetimlerine ulaşıldı. |
| 060 C · Okulum • Paylaşılan çalışmalar | örtüşme | 108/108 | Katıl düğmesinin orta noktası kaydırmayla erişilebilir. |
| 061 A · Başlangıç düzeyi | kesişme | — | Seviye başlangıcında merkezler erişilebilir. Kart kenarları ve odak sırası ayrıca incelenecek. |
| 063 A · Düellolarım | örtüşme, merkez | 48/48 | Düello ekranında kaydırmadan sonra erişilemeyen merkez kalmadı. |
| 064 C · Kayıtlı testler | örtüşme, merkez | 192/192 etiket | Ekran okuyucuya ayrılan 192 girişin tümü bağlı etiketle tekrar ölçüldü. Etiketler en az 44 × 44 px, merkezleri erişilebilir. İlk etikete dokununca seçenek işaretlendi. |
| 068 A · Çalışma Stüdyosu | örtüşme | 288/288 | Kullanıcıya kapalı araçların Plus açıklaması gizli. Kart ve araç düğmelerine kaydırarak ulaşıldı. |
| 074 C · Belge ekleme | yazı kırpılması | — | Dosya ekleme panelinde görünür metin kırpılmadı. Gerçek sistem seçicisi cihazda denenmedi. |
| 091 C · Podcast metni | kesişme | — | Tam transkript açıkken merkez engeli yok. 15 saniye simgesinde küçük rakam görüldü. Kenar kesişimi ve okunurluk incelemesi açık. |
| 092 C · Sınav Radyosu | yazı kırpılması | — | Hazır bölüm açıklamaları erişilebilir metin. Görünür yazıda kırpılma bulunmadı. |
| 093 C · Çizimli video oynatıcı | yazı boyutu | — | [Video oynatıcının rakamları](oynatici-360.png) 8,8 px yerine en az 12 px. Ok boşlukları ve 44 px hedefler yeniden ölçüldü. |
| 103 A · Kayıt • Genel öğrenme | 44 px | — | Genel öğrenme kayıt yolunda 18 px yaş seçeneğinin etiket alanı en az 44 px. Dokuz noktada erişildi. |
| 104 A · Kayıt • Sınava hazırlık | 44 px | — | Sınava hazırlık kayıt yolunda yaş seçeneğinin etiket alanı aynı dokuz noktada erişilebilir. |
| 105 A · Kayıt metinleri | 44 px | — | İki kayıt yolunda da 22 px sözleşme kutusunun 44 px dokunma alanı dokuz noktada doğrulandı. Sözleşme onaylanmadı. |
| 117 C · Profil | yazı kırpılması, örtüşme | 180/180 | Profilde kırpılan görünür metin saptanmadı. Abonelik ve ayarlara kaydırmayla ulaşıldı. |
| 121 C · Başarı paylaşımı | 44 px | — | Adı göster seçeneğinin etiket alanı dokuz noktada erişilebilir. Paylaşım testlerinde 7/7 geçti. Harici gönderim yok. |
| 122 A · Ayarlar | örtüşme, 44 px | 252/252 | Silme açıklaması bağlantısı 19 px yüksekliğindeydi. 44 px hedef ve tam görünürlük testi geçti. Hesap silinmedi. |
| 123 C · Bildirimler | yazı kırpılması | 48/48 | Okunmamış bilgisi ekran okuyucu için gizli. Okundu düğmesine kaydırarak ulaşıldı. |
| 124 C · Bildirim tercihleri | merkez | 108/108 | Hepsini kapat düğmesine kaydırarak ulaşıldı. Gerçek bildirim tercihi yazılmadı. |
| 129 C · Kredi ve kullanım | yazı kırpılması, örtüşme | — | Kullanım dönemine ait gizli açıklama kırpılma sinyali veriyor. Görünür merkez engeli yok. |
| 131 C · Stüdyo • Son hazırlık | yazı kırpılması | — | Plus gerekli açıklaması ekran okuyucu metni. Görünür yazıda kırpılma bulunmadı. |
| 132 A · Kurucu hesabı • Kullanım | örtüşme | — | Kurucu hesap örneğinde görünür merkez engeli yok. Gerçek hesaba bağlanılmadı. |
| 144 C · Bölümler arasında geçiş | merkez, kesişme | 60/60 | Alt gezinme merkezlerinde engel saptanmadı. Tüm rota geçişlerinde animasyon sırasında kesişme hâlâ açık. |

## Tekrar koşulan düzeltmeler

[027 ve 031](../../../tests/e2e/mobil-sihirbaz-ders.spec.ts), [093](../../../tests/e2e/gorsel-sahne.spec.ts) ve [122](../../../tests/e2e/mobil-hesap.spec.ts) için hatayı yeniden üreten dört kalıcı tarayıcı testi geçti. 027 ve 031 için ayrıca 320 px denendi. Diğer satırlar yerel inceleme kaydıdır. Ekran eşikleri ve görsel referanslar değiştirilmedi.

Merkezine ulaşılabilen bir kontrolün kenarı başka bir öğeyle kesişebilir. Kaydırma gerektiren öğe ilk görünümde kapalı kalabilir. Tam odak sırası, geçişler, birebir görsel karşılaştırma ve fiziksel Android/iOS kabulü açık. Önceki 390 px ruh hâli düğmesinde 43,999985 px ölçümünün kaynağı henüz belirlenmedi.
