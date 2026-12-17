# Paket kartları 9A-2+ (Kahraman Kartı) — uygulama devri

Onay: Burhan, 15 Aralık 2026 ("17'sinde uygulansın"). Bu belge 17 Aralık 2026'da başka bir oturumdan olduğu gibi
aktarıldı; ham HTML ve tam CSS yok, aşağıdaki renk ve ölçülerle projenin kendi bileşen yapısında kurulur. Kapalı
özellik bayrağı arkasında yapılır; `tests/unit/marketing-claims.test.ts` yeni metne göre güncellenir; 390 px ve
1440 px'te gözle kontrol edilir.

## 1. Kurallar (pazarlık yok)
- Fiyat dışında adet/miktar rakamı yok (kredi sayısı, dakika, "≈ N ders" yazılmaz). Yalnız ₺0, ₺349 / hafta, ₺599 / ay, ₺1.999 / ay.
- Pro önerilen paket ("★ Önerilen" rozeti, hafif yukarıda, altın çerçeve).
- Paket adları: Ücretsiz, Go (haftalık, eski "Sınav Haftası"), Pro (aylık, eski "Plus"), Elite (eski "Sigma"). Fiyat ve kredi değerleri `src/lib/credits/config.ts`'ten okunur, koda gömülmez.
- Yalnız doğrulanmış iddialar: Elite'in kredi başına en ucuz olması config'teki değerlerden doğru (Go 350/₺349, Pro 600/₺599, Elite 2200/₺1.999). "Pro dört hafta Go'dan ucuz" ve "Öğrenme DNA'n Pro'da birikir" iddiaları bilerek çıkarıldı; geri eklenmesin.
- Ücretsizde kilitli gösterilen özellikler (sesli öğretmen, deneme ve sözlü, dinlenebilir ders ve video, sınav sabahı kağıdı) yalnızca kod gerçekten kilitliyorsa kilitli gösterilir. 13 Aralık tarifesi (Ücretsiz plan) birleşmeden bu kartlar yayına girmemeli; kilit listesi koddaki tek kaynaktan okunmalı (bugün `src/lib/entitlements/plan-locks.ts`).
- `tests/unit/marketing-claims.test.ts` güncellenmeli: şu an "paket bazlı kilit yok" ve "karşılaştırma tablosunda kilit satırı yok" diyor, `NO_FEATURE_LOCK_SENTENCE` (`src/lib/billing/free-tier-copy.ts`) da öyle. Yeni tarifeyle bu iddialar "ücretli paketlerde kilit yok, Ücretsizde şu özellikler Go ile açılır" olacak; test buna göre yazılsın (adet vaadi yasağı, otomatik yenileme yasağı aynen kalsın).
- `AUTO_RENEW_SUPPORTED = false` iken "Tek ödeme · Otomatik yenileme yok" doğru; değişirse metin de değişmeli.
- Görsel kontrol gerekli: tasarım hiç tarayıcıda açılıp bakılmadı. Uygulamadan sonra 390 px mobil ve 1440 px masaüstünde ekran görüntüsüyle taşma/kayma kontrol edilmeli.

## 2. Kart düzeni (yukarıdan aşağı)
1. Arma (paket başına ayrı SVG, bkz. §6) 2. Nadirlik etiketi + 4 yıldız (dolu yıldız = kademe 1/2/3/4) 3. Paket adı 4. "KİMİN İÇİN" + tek cümle 5. Fiyat 6. Güç paneli: Süre · Kredi gücü (dolum çubuğu) · Özellikler (7 segment) 7. Yetenekler (Ücretsiz/Go: 7 satır; Pro/Elite: miras çipleri + 3 altın "özel güç") 8. Alt not 9. Düğme

## 3. Son metinler
### Ücretsiz — etiket "Sıradan", renk #CBD5E1
- Kimin için: Cortex Plus'ı denemek isteyen herkes için.
- Fiyat: ₺0 / sonsuza dek
- Süre: Süresiz, kredi her gün yenilenir · Kredi gücü: Tanışma (çubuk %20) · Özellikler: Başlangıç seti (7'den 3 dolu)
- Yetenekler:
  - Konu anlatımı, kartlar ve test — İlk hazırlığının ilk dersi baştan sona ücretsiz.
  - Hocanın kuralına sadık — Notunda hangi kural yazıyorsa ders de test de onu kullanır.
  - Fotoğraftan soru çözümü — Her gün yenilenen kredinle takıldığın soruyu çözdür.
  - 🔒 Sesli öğretmen — Konuşarak sor; konuyu tahtada çizerek anlatsın. [Go ile açılır]
  - 🔒 Hocanın tarzında deneme ve sözlü — Çıkmış sorularından ikiz sınav; sözlüye hoca sorar gibi hazırlan. [Go ile açılır]
  - 🔒 Dinlenebilir ders ve kısa video — Dersini yolda dinle, kısa videoyla tekrar et. [Go ile açılır]
  - 🔒 Sınav sabahı kağıdı — Formüller, tuzaklar ve senin yanlışların tek sayfada. [Go ile açılır]
- Alt not: Kart istemez, hemen başlarsın · Düğme: Ücretsiz başla

### Go — etiket "Nadir", renk #38BDF8
- Kimin için: Sınavı bu hafta olan, hızlı hazırlanmak isteyen için.
- Fiyat: ₺349 / hafta
- Süre: Bir hafta · Kredi gücü: Yoğun bir hafta (%48) · Özellikler: Hepsi açık (7/7)
- Yetenekler (hepsi açık):
  - Konu anlatımı, kartlar ve test — Notunu yükle; konuyu adım adım anlatsın, kartlar ve testle pekiştir.
  - Hocanın kuralına sadık — Notunda hangi kural yazıyorsa ders de test de onu kullanır.
  - Fotoğraftan soru çözümü — Takıldığın sorunun fotoğrafını çek, adım adım çözsün.
  - Sesli öğretmen — Konuşarak sor; konuyu tahtada çizerek anlatsın.
  - Hocanın tarzında deneme ve sözlü — Çıkmış sorularından ikiz sınav; sözlüye hoca sorar gibi hazırlan.
  - Dinlenebilir ders ve kısa video — Dersini yolda dinle, kısa videoyla tekrar et.
  - Sınav sabahı kağıdı — Formüller, tuzaklar ve senin yanlışların tek sayfada.
- Alt not: Tek ödeme · Otomatik yenileme yok · Düğme: Go ile hazırlan

### Pro — etiket "Efsanevi", renk #FBBF24, ★ Önerilen
- Kimin için: Dönem boyu her gün düzenli çalışan için.
- Fiyat: ₺599 / ay
- Süre: Bir ay · Kredi gücü: Düzenli bir ay (%74) · Özellikler: Hepsi açık (7/7)
- Yetenekler: "✓ Go'daki bütün yetenekler dahil" + 7 küçük çip (başlıklar)
- Özel güçler (altın):
  - Bütün ay boyunca — Vize, final ya da yazılı; dönem boyunca ara vermeden çalış.
  - Daha fazla kredi — Sesli öğretmeni ve denemeleri hesap yapmadan kullan.
  - Ayı tek ödemeyle geç — Her hafta yeniden paket almadan bütün ay çalış.
- Alt not: Tek ödeme · Otomatik yenileme yok · Düğme: Pro'ya geç

### Elite — etiket "Mitik", renk #FB7185 (yakut → mor)
- Kimin için: Tıp, hukuk, YKS kampı gibi çok yoğun çalışan için.
- Fiyat: ₺1.999 / ay
- Süre: Bir ay · Kredi gücü: Durmayan bir ay (%100) · Özellikler: Hepsi açık (7/7)
- Yetenekler: "✓ Pro'daki bütün yetenekler dahil" + 7 çip
- Özel güçler:
  - En yüksek kredi gücü — Aynı gün birden çok ders, aynı ay birden çok sınav.
  - Ağır notlar için — Uzun tıp ve hukuk slaytlarını kredi düşünmeden derse çevir.
  - Kredi başına en ucuz — Aynı paraya Pro'dan daha fazla çalışma.
- Alt not: Tek ödeme · Otomatik yenileme yok · Düğme: Elite'e geç

### Kredi şeridi (kartların altında)
Kredi, çalışma gücün. Ders, test, sesli öğretmen; her işlem biraz kredi kullanır. Ücretli paketlerin hepsinde her şey açık; paket büyüdükçe süre uzar ve kredi artar. Kredi biterse ek kredi alıp devam edersin.

### Karşılaştırma tablosu ("Yan yana")
| | Ücretsiz ₺0 | Go ₺349 / hafta | Pro ₺599 / ay | Elite ₺1.999 / ay |
|---|---|---|---|---|
| Kimin için | Denemek isteyen | Sınavı bu hafta olan | Dönem boyu çalışan | Çok yoğun çalışan |
| Süre | Süresiz | Bir hafta | Bir ay | Bir ay |
| Kredi gücü | çubuk %20 | %48 | %74 | %100 |
| Konu anlatımı, kartlar ve test | İlk ders | ✓ | ✓ | ✓ |
| Hocanın kuralına sadık | ✓ | ✓ | ✓ | ✓ |
| Fotoğraftan soru çözümü | Günlük krediyle | ✓ | ✓ | ✓ |
| Sesli öğretmen | 🔒 Go ile açılır | ✓ | ✓ | ✓ |
| Hocanın tarzında deneme ve sözlü | 🔒 Go ile açılır | ✓ | ✓ | ✓ |
| Dinlenebilir ders ve kısa video | 🔒 Go ile açılır | ✓ | ✓ | ✓ |
| Sınav sabahı kağıdı | 🔒 Go ile açılır | ✓ | ✓ | ✓ |
| Kredi başına fiyat | — | Standart | Standart | En ucuz |
| Ödeme | Kart gerekmez | Tek ödeme | Tek ödeme | Tek ödeme |
| Otomatik yenileme | — | Yok | Yok | Yok |

Tablo mobilde yatay kayar (min-width 720px, sarmalayıcı overflow-x:auto). Pro sütunu hafif altın zeminli (#F59E0B12, yazı #FDE68A); Go sütun yazısı #7DD3FC, Elite #FDA4AF, Ücretsiz #CBD5E1; ✓ rengi #34D399 (Pro'da #FBBF24).

## 4. "Go ile açılır" kilit kalıbı
- Satır: kilit ikonu (gri #94A3B8), başlık ve açıklama %50 opaklık, altında hap etiket.
- Etiket: "Go ile açılır", 11.5px kalın, renk #7DD3FC, zemin #0EA5E926, iç çizgi #38BDF844, border-radius 999px, padding 3px 9px.
- Kilitli satır gizlenmez. İstenirse etiket Go'ya yükseltme kapısına bağlanır.
- Tabloda: küçük kilit + "Go ile açılır", #7DD3FC.

## 5. Görsel sistem
- Bölüm zemini: `radial-gradient(80% 60% at 50% 110%,#3B0764,transparent 70%), radial-gradient(60% 50% at 50% -10%,#1E3A8A,transparent 70%), #0B0D16`
- Yazı tipleri: başlık/etiket/fiyat Chakra Petch 600–700 (paket adı 30px, fiyat 40px, etiket 12px harf aralığı .16em büyük harf); gövde Plus Jakarta Sans 400–800.
- Kart çerçevesi: köşeleri 16px kesik sekizgen (`clip-path: polygon(16px 0,calc(100% - 16px) 0,100% 16px,100% calc(100% - 16px),calc(100% - 16px) 100%,16px 100%,0 calc(100% - 16px),0 16px)`); çerçeve kalınlığı (dış dolgu): Ücretsiz 1.5px, Go 2px, Pro 3px, Elite 3.5px. Kart iç dolgusu 22px 20px 20px, öğeler arası 13px. Düğme 48px yükseklik, eğik paralelkenar (`clip-path: polygon(10px 0,100% 0,calc(100% - 10px) 100%,0 100%)`). Önerilen rozeti: altın degrade #FDE68A→#F59E0B, yazı #1C1405, eğik kenarlı, kartın üst ortasında -14px.
- Paket değişkenleri:
  - Ücretsiz: vurgu #CBD5E1, çerçeve `linear-gradient(160deg,#CBD5E1,#475569)`, zemin #12141C + üstten radial #94A3B830, ışıma yok, düğme #ffffff14.
  - Go: vurgu #38BDF8, çerçeve #BAE6FD → #0284C7 → #38BDF8, zemin #0A1424 + üstten radial #0EA5E955, ışıma #0EA5E944, düğme #0EA5E9.
  - Pro: vurgu #FBBF24, çerçeve #FEF3C7 → #F59E0B → #92400E → #FDE68A → #F59E0B, zemin #1C1405 + konik altın ışınlar, ışıma #F59E0B66, düğme #FDE68A → #F59E0B (yazı #1C1405), parlama animasyonu 4.2 sn.
  - Elite: vurgu #FB7185, çerçeve konik #FDA4AF,#E11D48,#7C3AED,#F472B6,#FDE68A, zemin #1A0712 + alttan mor, geniş ışıma (#E11D4877 → #7C3AED33), düğme #E11D48 → #7C3AED, parlama 5.4 sn.
- Işıma: kartın arkasında inset -18px, radial(closest-side) vurgu rengi → saydam.
- Parlama: kart üzerinde eğik (skewX -12deg) beyaz şerit `linear-gradient(100deg,transparent,#ffffff4d 50%,transparent)`, translateX(0→420%), `prefers-reduced-motion` altında kapalı.
- Kredi gücü çubuğu: 8px yükseklik, dolu kısım vurgu rengi + `box-shadow: 0 0 12px` vurgu; genişlik %20/%48/%74/%100.
- Özellikler segmenti: 7 parça, dolular vurgu rengi + hafif ışıma.
- Özel güç ikonları: Pro altın degrade kutu (#FEF3C7 → #F59E0B, ikon koyu), Elite #FB7185 → #7C3AED (ikon beyaz).
- Kırılımlar: ≥1181px 4 sütun ızgara (aralık 20px, Pro -10px yukarı); 901–1180px yatay kaydırmalı şerit (kart minmax(290px,34%)); ≤900px kart minmax(284px,84%), scroll-snap, Pro yukarı kaydırması kalkar, "Kartları yana kaydır" ipucu görünür.
- Kredi şeridi: zemin `linear-gradient(90deg,#6366F11f,#06B6D41a)`, iç çizgi #6366F144, radius 18px, başlık beyaz 16px, metin #CBD5E1 14px.

## 6. Armalar (SVG, 120×120 viewBox)
Ücretsiz: kalkan + açık kitap · Go: kalkan + şimşek · Pro: kalkan + yıldız + taç + noktalı defne · Elite: altıgen + alev + kanatlar + kesikli hale. Elite arması daha geniş (112×104).

free:
```svg
<svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="k2free" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E2E8F0"/><stop offset="1" stop-color="#64748B"/></linearGradient><linearGradient id="k2freeb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#64748B" stop-opacity=".55"/><stop offset="1" stop-color="#0B0D16" stop-opacity=".9"/></linearGradient></defs><path d="M60 14 98 28v32c0 26-17 44-38 52C39 104 22 86 22 60V28z" fill="url(#k2freeb)" stroke="url(#k2free)" stroke-width="4" stroke-linejoin="round"/><path d="M60 26 88 37v23c0 19-12 33-28 39-16-6-28-20-28-39V37z" fill="none" stroke="url(#k2free)" stroke-opacity=".5" stroke-width="1.5" stroke-linejoin="round"/><path d="M42 50h16c3 0 2 2 2 2v24s-1-3-4-3H42zM78 50H62s-2 0-2 2v24s1-3 4-3h14z" fill="none" stroke="#F1F5F9" stroke-width="3" stroke-linejoin="round"/></svg>
```

go:
```svg
<svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="k2go" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#BAE6FD"/><stop offset="1" stop-color="#0284C7"/></linearGradient><linearGradient id="k2gob" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0284C7" stop-opacity=".55"/><stop offset="1" stop-color="#0B0D16" stop-opacity=".9"/></linearGradient></defs><path d="M60 14 98 28v32c0 26-17 44-38 52C39 104 22 86 22 60V28z" fill="url(#k2gob)" stroke="url(#k2go)" stroke-width="4" stroke-linejoin="round"/><path d="M60 26 88 37v23c0 19-12 33-28 39-16-6-28-20-28-39V37z" fill="none" stroke="url(#k2go)" stroke-opacity=".5" stroke-width="1.5" stroke-linejoin="round"/><path d="M66 34 46 64h14l-4 22 20-30H62z" fill="#E0F2FE"/></svg>
```

pro:
```svg
<svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="k2pro" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FEF3C7"/><stop offset="1" stop-color="#D97706"/></linearGradient><linearGradient id="k2prob" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D97706" stop-opacity=".55"/><stop offset="1" stop-color="#0B0D16" stop-opacity=".9"/></linearGradient></defs><path d="M38 18l8 9 14-13 14 13 8-9 3 16H35z" fill="#FBBF24" stroke="#FEF3C7" stroke-width="1.5" stroke-linejoin="round"/><path d="M14 64c4 18 14 30 28 36M106 64c-4 18-14 30-28 36" fill="none" stroke="#FBBF24" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 7"/><path d="M60 14 98 28v32c0 26-17 44-38 52C39 104 22 86 22 60V28z" fill="url(#k2prob)" stroke="url(#k2pro)" stroke-width="4" stroke-linejoin="round"/><path d="M60 26 88 37v23c0 19-12 33-28 39-16-6-28-20-28-39V37z" fill="none" stroke="url(#k2pro)" stroke-opacity=".5" stroke-width="1.5" stroke-linejoin="round"/><path d="M60 40l6 13 14 2-10 10 2 14-12-7-12 7 2-14-10-10 14-2z" fill="#FFFBEB"/></svg>
```

elite:
```svg
<svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="k2elite" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FDA4AF"/><stop offset="1" stop-color="#7C3AED"/></linearGradient><linearGradient id="k2eliteb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7C3AED" stop-opacity=".55"/><stop offset="1" stop-color="#0B0D16" stop-opacity=".9"/></linearGradient></defs><circle cx="60" cy="62" r="54" fill="none" stroke="#FB7185" stroke-opacity=".45" stroke-width="1.5" stroke-dasharray="3 6"/><path d="M24 46C10 44 4 56 2 66c8-6 14-6 22-4-6 4-9 9-10 16 7-6 12-8 18-8zM96 46c14-2 20 10 22 20-8-6-14-6-22-4 6 4 9 9 10 16-7-6-12-8-18-8z" fill="#E11D48" stroke="#FDA4AF" stroke-width="1"/><path d="M60 8 98 30v40L60 112 22 70V30z" fill="url(#k2eliteb)" stroke="url(#k2elite)" stroke-width="4" stroke-linejoin="round"/><path d="M60 22 86 37v28L60 96 34 65V37z" fill="none" stroke="url(#k2elite)" stroke-opacity=".5" stroke-width="1.5" stroke-linejoin="round"/><path d="M60 34c10 14-3 18 6 32-17-3-21-15-10-25-2 8 3 11 4 11 0-7-6-10 0-18z" fill="#FDE68A"/><path d="M60 52c5 8-1 11 3 18-8-2-10-8-3-18z" fill="#FB7185"/></svg>
```

## 7. İkon yolları (24×24, stroke, stroke-width 2, yuvarlak uç)
- book (Konu anlatımı): `M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h6`
- shield (Hocanın kuralı): `M12 3l7 3v6c0 4.4-3 7.9-7 9-4-1.1-7-4.6-7-9V6zM9 12l2 2 4-4`
- camera (Fotoğraftan soru): `M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z`
- mic (Sesli öğretmen): `M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3`
- clip (Deneme ve sözlü): `M9 4h6v3H9zM7 5H5v16h14V5h-2M8 12l2 2 4-4`
- head (Dinlenebilir ders): `M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z`
- page (Sınav sabahı kağıdı): `M6 3h9l4 4v14H6zM9 12h7M9 16h5`
- lock: `M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z`
- cal (Süre / Bütün ay boyunca): `M4 6h16v15H4zM4 10h16M8 3v5M16 3v5`
- bolt (Kredi gücü / Daha fazla kredi): `M13 2 4 14h7l-1 8 9-12h-7z`
- chart: `M4 20V10M10 20V4M16 20v-8M22 20H2`
- layers (Özellikler): `M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5`
- wallet (Ayı tek ödemeyle geç / Kredi başına en ucuz): `M3 7h16v13H3zM3 7l12-4v4M15 13h4`
- check: `M20 6 9 17l-5-5`
- star (yıldızlar; boş yıldız #ffffff26): `M12 2l2.9 6.9L22 10l-5.5 4.8L18 22l-6-3.6L6 22l1.5-7.2L2 10l7.1-1.1z`
