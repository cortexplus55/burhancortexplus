# Web ödeme ekranı · 31 Aralık 2026

Taban `f1a626409e0f2f92fd0a25662c4064b31ceafc49` (#945). Gerçek web bileşenleri ve sözleşme adımı kullanıldı. Kart, banka, gerçek SMS, PayTR oturumu ve canlı hesap kullanılmadı. Uygulamanın dışındaki ekranlar ve ödeme cevapları kapalı yerel test verisidir. Müşterinin bankasında hangi yönlendirmenin gerçekleştiği bilinmiyor.

| 390 × 812 | Önce, sayfanın sonu | Sonra, test alanına kaydırınca |
|---|---|---|
| Öğrenci | ![Önce öğrenci](student-before.png) | ![Sonra öğrenci](student-after.png) |
| Veli | ![Önce veli](parent-before.png) | ![Sonra veli](parent-after.png) |

## Ölçüm

- `SubscriptionCards` ve `ParentPayForm` ile `ParentPayShell` bileşenleri ayrı yerel derlemede çalıştı. Planlar, oturum ve durum uçları taklit edildi. Yerel yönlendirici ve yerel yazı tipi kullanıldı. PNG'ler bu Chromium bileşen provasından. İçteki test formunun kendi kaydırması kapalı. 3D adımında boy 1.002 px oluyor. 390 px Chromium görünümünde alanın altı 868 px'te, eski çerçeveler 568 ve 640 px. Alan sırasıyla 300 ve 228 px taşıyordu. Düzeltmeden sonra iki çerçevede de 134 px yer kaldı.
- 360, 390, 430 ve 1280 px genişliklerde iki giriş, iki tarayıcı. Başlangıçta 16/16 taşma, düzeltme sonrası 16/16 erişim. Klavye için kullanılabilir yükseklik 425 px'e indirildi. Chromium 156 gerçek DOM tıklaması ve odak, WebKitGTK 2.54.3 alan geometrisi ve betikle kontroldür. WebKit testinde üç ayrı yerel TLS portu için yalnız test derlemesindeki alan adları değiştirildi. WebKitGTK, iPhone Safari ve fiziksel klavye kabulünü karşılamaz.
- İlk Chromium geçişinde 430 px'te bir dokunuş başlangıç formunda kaldı. Tek başına bir neden ispatlamıyor. Dinleyici ve ilk kaydırma çizim öncesinde kuruluyor. Son ölçümde ilk boyut cevabı beklendi. Boyut mesajı hiç gelmediğinde Chromium'da iki girişte aynı çerçeve 1.600 px'e elle açıldı. Yeniden token istenmedi.
- 390 px iki giriş ve iki tarayıcıda ayrı başarısızlık, onay beklerken vazgeçme ve yeniden yüklemeden sonra geç doğrulama. Vazgeçme tek başına banka reddi sayılmadı. Dört durumda da bekleyen sipariş korundu. Önceki sekmenin belirteci saklanmadı. Yenileme mevcut siparişi kontrol eder, açık banka ekranını geri kurmaz.
- [Ölçüm satırları](prova.json) içinde posts sipariş isteği, proof iki satış onayı ve okuma kanıtı, frames yüklenen ödeme formu, bad yanlış sipariş sorgusu, reads durum sorgusu. Her senaryoda tam bir istek, bir onay seti, bir form, sıfır yanlış sipariş sorgusu. Yenileme senaryosunda sonucun kaynağı yerel durum ucu. Bunlar gerçek tahsilat veya SMS sayısı ölçmez.
- Ek olarak gerçek yerel Next.js `/e2e/paketler?ui=odeme` girişinde `tests/e2e/paytr-dogrulama.spec.ts` sözleşme sonuna kaydırma, iki kutu, plan, iki HTTPS çerçeve taklidi, yanlış kökenden gelen boyut ve sahte ödeme mesajı, daralan yükseklik, elle kontrol, yenileme, geri ve aynı siparişin doğrulanmasını sınar. Bu test dış istekleri keser. Sadece localhost üzerinde çalışır.

## Kapsam ve güvenlik

[PayTR iFrame 1. adım](https://dev.paytr.com/iframe-api/iframe-api-1-adim) ve [V2 geçişi](https://dev.paytr.com/iframe-api/iframe-api-yeni-tasarim) incelendi. Kod V1 istek gönderiyor. V2 veya 3DS ayar değişikliği yok. Uzak betik çalıştırmadan yalnız iframe-resizer 3.x boyut mesajı uygulandı. Yerel deneyde npm iframe-resizer 3.6.6 içerik betiği ve ayrıca elle tanımlanmış test mesajları kullanıldı. PayTR'nin güncel barındırılan betiğiyle ve gerçek bankayla uyum ayrıca doğrulanmalı.

Chromium'da uygulamanın zorunlu CSP, izinler ve çerçeve başlıklarıyla ayrı denemeler yapıldı. PayTR içindeki ayrı banka çerçevesi açıldı, izin ihlali gözlenmedi. Doğrudan banka çerçevesi ve PayTR çerçevesinin bankaya geçişi `frame-src` engeline takıldı. Uygulama dönüşünü alt çerçevede açmak `frame-ancestors 'none'` engeline takıldı. Denenen üst pencere yönlendirmesi gerçekleşti. Otomatik açılır pencere açılmadı, dokunmayla bir pencere açıldı. Bu sonuçlar tarayıcı ve gezinme koşuluna bağlıdır. İzin listesi genişletilmedi. Gerçek akış doğrudan banka yönlendirmesi gerektiriyorsa PayTR ile desteklenen akış ayrıca teyit edilmeli.

Ödeme sonucu yalnız mevcut sipariş ve sunucu doğrulamasıyla gösterilir. Veli için imzalı bağlantı, öğrenci, plan, zaman ve bağlantı işlem kaydı koşulları geçerlidir. Başarısız dönüş de sipariş durumunu kontrol eder. Bildirim imzası, tutar ve tek teslim kodu değişmedi. Veritabanı, mağaza, fiyatlandırma, haklar ve yayın ayarları değişmedi.

## Next.js paket ekranı

| 390 × 812 önce | 390 × 812 sonra | 390 × 425 daraltılmış yükseklik |
|---|---|---|
| ![Next önce](next-before.png) | ![Next sonra](next-after.png) | ![Kısaltılmış ekran](next-short-after.png) |

Ayrı derlenen yerel Next.js geliştirme sayfasında da 360/390/430/1280 px için aynı örnek tekrarlandı. 812 px ekran yüksekliğinde dört eski görünümde 300 px taşma, dört yeni görünümde 134 px pay ölçüldü. Test alanı odaklandı, kısa ekran ve yenilemeden sonra aynı sipariş tek formda kaldı. Görsellerdeki N geliştirme aracı simgesidir. 3D ekranı taklittir.

İki olumsuz dönüş yoluna yerel HTTP isteği yapıldı. Geçerli biçimli siparişte 307 ile tam aynı siparişin durumuna yönlendirdi. Yinelenen veya bozuk numarada iki ekran da onay göstermedi. 17 dosyada 244 birim testi, odaklı TypeScript ve ESLint kontrolleri ile yerel Playwright testi geçti.

Gitleaks 8.24.2 ilk kayıtta prova.json içindeki 32 tarayıcı senaryosu adını yanlış işaretledi. Alan adı scenario olarak düzeltildi. Yalnız eski commit, dosya, satır ve kuralı tek tek eşleşen bu 32 etiket tarihsel yanlış alarm olarak kaydedildi. Nihai değişiklik ayrıca hiçbir istisna dosyası olmadan tarandı.
