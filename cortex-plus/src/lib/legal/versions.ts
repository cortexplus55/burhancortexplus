/**
 * Onaylanan metinlerin sürümü: metnin içeriğinin en son değiştiği gün. `consent_records` öğrencinin HANGİ metne
 * onay verdiğini bu değerle saklıyor; bir itirazda "o gün metinde ne yazıyordu" sorusunun cevabı git geçmişinde
 * bu tarihteki metin.
 *
 * Metin değişince tarih de değişmeli. Değişmezse yeni metne verilen onay eski sürüm adıyla kaydedilir ve kayıt
 * kanıt değerini yitirir. Bekçi: `tests/unit/uyum-paketi.test.ts` metnin özetini sürümle birlikte tutar; metin
 * değişip sürüm değişmezse test düşer.
 *
 * Sürüm değişince öğrenci bir sonraki girişinde yeni metni görür ve yeniden onaylar (onay kapısı,
 * `consent-gate.tsx`); aynı sürümü onaylamış öğrenciye bir daha sorulmaz.
 *
 * kvkk_aydinlatma    src/lib/legal/kvkk-text.ts   — 11 Aralık 2026 (G-4 hesap güvenliği: giriş yöntemi değişikliklerinin
 *                    kaydı, e-posta doğrulama kodunun özeti, "Bu ben değilim"); 10 Aralık 2026 (Apple ile giriş: Apple kimlik sağlayıcı ve alıcı, giriş
 *                    belirtecinin şifreli saklanıp silmede iptali, Apple hesap bildirimleri); 26 Kasım 2026 (mobil uygulama:
 *                    bildirim anahtarı, Apple/Google, RevenueCat,
 *                    giriş yapmadan silme); 8 Kasım (IP); 7 Kasım (çocuk özeti, tedarikçiler, saklama, başvuru);
 *                    15 Kasım 2026 metin açıklamasıydı, onay sürümü değişmemişti (`KVKK_NON_MATERIAL_REVISIONS`)
 * kullanim_kosullari src/lib/legal/terms-text.ts  — 17 Aralık 2026 (G7: Sınıfla Paylaş yalnız konu başlıkları, belgeden
 *                    üretilen ders kopyalanmaz; telif bildirimi; 13 yaş altında hesabı veli açar); 11 Aralık 2026 (mağazada Plus aylık ücretsiz deneme; canlı sesli
 *                    öğretmenin ilk dakikaları hediye); 3 Aralık 2026 (Merkezi Kredi: iki havuz, Ek Kredi, hoş geldin hediyesi,
 *                    paket kilidi yok); 26 Kasım (mağaza aboneliği, Bildir, silme yolu); 21 Kasım (ücretsiz hesabın
 *                    kapsamı); 7 Kasım (yaş ve veli izni, yüklenen içerik, sıralama)
 */
export const LEGAL_VERSIONS = {
  // 26 Kasım 2026 (mağaza uyumluluğu): yeni alıcılar (Apple, Google bildirim ve mağaza, RevenueCat) ve yeni veri
  // (bildirim cihaz anahtarı): KVKK'ya göre esaslı değişiklik, yeniden onay istenir.
  // 11 Aralık 2026 (G-4, Burhan'ın kararı: "KVKK'ya ekle ve herkes tekrar onaylasın"): yeni veri (giriş yöntemi
  // değişikliklerinin kaydı, doğrulama kodunun özeti) ve amacı; yeniden onay istenir.
  // 17 Aralık 2026 (Burhan: "onay alınması gereken her şey eksiksiz"): yeni veri (cihaz tanımlayıcısının özeti, güvenlik
  // denetimi ve isteğe bağlı açık rızayla kaydedilen işaret, davet kayıtları), yeni amaç ve hukuki sebep (m.6 açık rıza).
  kvkk_aydinlatma: "2026-12-17",
  // 3 Aralık 2026 (Merkezi Kredi, Burhan'ın kararı): hizmet krediyle; iki havuz (Paket Kredisi dönemle sıfırlanır, Ek
  // Kredi süresiz), harcama önce Paket Kredisi, doğrulanmış hesaba bir kez hoş geldin hediyesi, açılmış içerik 0 Kredi,
  // düşen üretimde iade, paket bazlı özellik kilidi yok. 26 Kasım: web satışı ile mağaza aboneliği ayrı yazıldı.
  // 11 Aralık 2026 (L-2): mağaza aboneliğinde ücretsiz deneme (süre, deneme kredisi, 24 saat önce iptal, hesap başına bir
  // kez) ve canlı sesli öğretmenin ilk dakikalarının bir kez hediye olması (T-3).
  // 17 Aralık 2026 (G7): paylaşımda belgeden üretilen ders kopyalanmaz, telif bildirimi yolu, 13 yaş altında hesabı veli
  // açar. Paylaşanın hakları ve yaş kuralı değişti: yeniden onay istenir. Aynı gün: paket adları Ücretsiz, Go, Pro, Elite
  // (Go tek seferlik, yenilenmez), kredi bedeli ve fiyat değişikliğinin 7 gün önceden duyurulması, ücretsiz günlük kredi
  // devretmez, hediyeler kişi/hesap/cihaz başına bir kez, davet ödülleri, güvenlik ve acil durumlar.
  kullanim_kosullari: "2026-12-17",
} as const;

export type ConsentType = keyof typeof LEGAL_VERSIONS;

/**
 * Aydınlatma metninin içeriğinin en son değiştiği gün (sayfada "son güncelleme"). Onay sürümünden yeni olabilir: yeni
 * bir veri, amaç, alıcı ya da hukuki sebep EKLEMEYEN, yalnız var olan bir işlemeyi açıkça yazan değişiklik yeniden onay
 * istemez (aydınlatma bir onay değil, bilgilendirmedir). Böyle her değişiklik `KVKK_NON_MATERIAL_REVISIONS`'ta
 * gerekçesiyle durur; bekçi (`uyum-paketi.test.ts`) metnin özetini bu tarihle tutar, gerekçesiz değişiklikte düşer.
 * Onay kaydı öğrencinin onay zamanını da taşır: "o gün ne yazıyordu" sorusu tarihle git geçmişinden cevaplanır.
 */
export const KVKK_TEXT_DATE: string = "2026-12-17";

// 26 Kasım 2026: onay sürümü 2026-11-26'ya yükseldi; 15 Kasım'ın gerekçeli açıklaması (kişiye özel anlatım ve eksik
// analizi, m.5/2-c) artık onaylanan metnin parçası, liste boşaldı (git geçmişinde duruyor).
export const KVKK_NON_MATERIAL_REVISIONS: Record<string, string> = {};

/** Kayıtta istenen yaş beyanı (18 altı / üstü) ve 18 altındaysa velinin izin beyanı. */
export const AGE_DECLARATION = { type: "yas_beyani", version: "2026-11-07" } as const;

/**
 * Ödeme sözleşmeleri (Ön Bilgilendirme Formu + Mesafeli Satış Sözleşmesi) için "okudum" kaydı. Her satın almada
 * kutu yine işaretlenir (her satın alma ayrı sözleşme); bu sürümü daha önce sonuna kadar okumuş öğrenciye metin
 * zorla yeniden açtırılmaz. Metin `src/lib/legal/texts.ts`.
 */
// 3 Aralık 2026 (Merkezi Kredi): paket Paket Kredisi tanımlar, dönem sonunda kullanılmayanı sıfırlanır; Ek Kredi paketi
// tek seferlik ve süresiz, anında teslim edilen dijital içerik; düşen üretimde kredi harcandığı havuza iade edilir.
// 19 Kasım 2026 (Faz 5 §4): "Hizmetin konusu" maddesinin kullanım cümlesi tek merkezden (`plan-copy.ts`).
export const SALES_DOCS = { type: "satis_sozlesmeleri", version: "2026-12-03" } as const;

/** Çerez politikası (`cookie-text.ts`). Değişince tercih yeniden sorulur. */
// 17 Aralık 2026: cp_did (hediyelerin cihaz başına bir kez verilmesi; zorunlu, güvenlik).
export const COOKIE_POLICY_VERSION = "2026-12-17";

/** Onay kapısında gösterilen "ne değişti" notu. Sürüm değişince bu cümle de değişir. */
export const LEGAL_CHANGE_NOTES: Record<ConsentType, string> = {
  kvkk_aydinlatma:
    "Üç yeni işleme eklendi: hediyelerin (hoş geldin kredisi, günlük kredi, davet ödülü) her kişiye bir kez verilmesi için cihaz tanımlayıcısının yalnız geri çevrilemez özeti saklanır; mesajların otomatik güvenlik denetimi anlatıldı ve kendine zarar verme işaretinin kaydı artık yalnız ayrıca vereceğin isteğe bağlı açık rızayla, 24 saatliğine tutulur; davet programının kayıtları. Önceki güncelleme: hesap güvenliği kayıtları.",
  kullanim_kosullari:
    "Paket adları Ücretsiz, Go, Pro ve Elite oldu (Go tek seferlik, kendiliğinden yenilenmez); kredi bedelleri ve fiyatlar değişecekse en az 7 gün önce haber veririz; ücretsiz günlük kredi ertesi güne devretmez; hediyeler kişi, hesap ve cihaz başına bir kezdir; davet ödüllerinin koşulları ve geri alınması yazıldı; Cortex Plus bir kriz hizmeti değildir, acil durumda 112. «Sınıfla Paylaş» ile paylaştığın hazırlıkta arkadaşın yalnız konu başlıklarını alır; yüklediğin belgeden üretilen dersler kopyalanmaz. Paylaşılan içerik için telif bildirimi yolu eklendi. 13 yaşından küçüksen hesabı velin açar. Önceki güncelleme: mobil uygulamada Plus aylık abonelik, mağaza sunuyorsa ücretsiz denemeyle başlayabilir: deneme boyunca Paket Kredisi tanımlanır, deneme bitmeden en az 24 saat önce iptal edersen ücret alınmaz. Canlı sesli öğretmenin ilk dakikaları e-postası doğrulanmış hesaba bir kez hediyedir.",
};

export function consentKey(type: string, version: string): string {
  return `${type}@${version}`;
}

/** Bugün istenen onayların kimliği: önbellek ve onay kapısı bununla karşılaştırır. */
export const REQUIRED_CONSENT_KEY = [
  ...Object.entries(LEGAL_VERSIONS).map(([type, version]) => consentKey(type, version)),
  consentKey(AGE_DECLARATION.type, AGE_DECLARATION.version),
].join("|");
