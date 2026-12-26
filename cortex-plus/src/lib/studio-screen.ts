/** Approved mobile compositions, indexed by the 1-based screen number in Studio V2.
 * The choice belongs to the view state, never the route or a student's account. */
export const studioChoices = {
  1: "A", // Ana ekran • Derse dönüş · Hücre odağı
  2: "C", // Ana ekran • İlk ders · Defterden örnek
  3: "A", // Ana ekran • Birden çok ders · Öncelik halkası
  4: "A", // Genel öğrenme · Merak nesnesi
  5: "A", // Öğretmenle başlangıç · Öğretmen imzası
  6: "A", // Dersler açılırken · Işık döngüsü
  7: "A", // Bilge • Yeni sohbet · Ses imzası
  8: "A", // Bilge • Konuşma · Tek cümle
  9: "A", // Bilge • Ses ayarları · Mikrofon durumu
  10: "A", // Bilge • Mikrofon erişimi · İzin uyarısı
  11: "C", // Öğretmen seçimi · Karakter üçlüsü
  12: "A", // Sohbet geçmişi · Son konuşma
  13: "A", // Ders hazırlanıyor · Kum saati
  14: "C", // Ders önsözü · Problem kapağı
  15: "A", // Özel ders · Gündelik soru
  16: "C", // Canlı Defter · Kenar notu
  17: "C", // Tahtada anlatım · Tam sayfa defter
  18: "C", // Bilge • Tahtada soru · Satır kenarı
  19: "C", // Görsel konu anlatımı · Doğa defteri
  20: "B", // Adım adım görsel · Zar kesiti
  21: "A", // Çözüm geri bildirimi · Kırmızı kalem
  22: "A", // Ders özeti ve kaynak · Hatırlama kartı
  23: "A", // Çalışma dengesi · Denge halkası
  24: "C", // Sınav hazırlıklarım · Sınav bileti
  25: "A", // İlk sınav hazırlığı · İlk rota
  26: "A", // Resmî sınav seçimi · Hızlı seçim
  27: "A", // Yeni hazırlık · Çift seçim
  28: "C", // Müfredattan ders seçimi · Konu önizlemesi
  29: "C", // Müfredat açılamadığında · Bilge ile geçiş
  30: "B", // Hazırlıkta konu seçimi · Karşılaştırma
  31: "B", // Hazırlık detayı · Adım çizgisi
  32: "A", // Günlük çalışma oturumu · Tek oturum
  33: "A", // Takvimim · Hafta şeridi
  34: "A", // Haftalık ders programı · Yaklaşan ders
  35: "A", // Üniteye giriş · Zaman simgesi
  36: "A", // Hızlı tarama · Dört sözcük
  37: "A", // Konu testi · Tek soru
  38: "C", // Soruda öğretmen desteği · Kenar notu
  39: "C", // Kavrama sorusu · Kare defteri
  40: "B", // Deneme kurulumu · Sınav ayarları
  41: "C", // Deneme çözümü · Kâğıt düzeni
  42: "A", // Deneme incelemesi · Sonuç halkası
  43: "B", // Konu hâkimiyeti · Konu düzeyi
  44: "B", // İlerlemem · Günlük süreler
  45: "C", // Yanlış defteri · Açık defter
  46: "A", // Planlı tekrarlar · İki konu
  47: "A", // Kartla tekrar · Ön yüz
  48: "C", // Zor sorular · Karalama alanı
  49: "A", // Düello daveti · Karşılaşma
  50: "C", // Ders sonu özeti · Sonraki örnek
  51: "A", // Konu testi tamamlandı · Tam puan
  52: "A", // Podcast tamamlandı · Son ses
  53: "C", // Eksik konuya dönüş · Yerine koyma
  54: "A", // Kavrama karnesi · Hedef halkası
  55: "A", // Kamp haftası · Geri sayım
  56: "C", // Sınav Sabahı · Formül kâğıdı
  57: "C", // Tüm hazırlıklar ve geçmiş · Arşiv kartı
  58: "C", // Hazırlıklarda arama · Konu kartları
  59: "B", // Okul seçimi · Şehirli liste
  60: "C", // Okulum • Paylaşılan çalışmalar · Konu özeti
  61: "A", // Başlangıç düzeyi · Başlangıç noktası
  62: "C", // Sınav hazırlığına özel sohbet · Öğretmen notu
  63: "A", // Düellolarım · Son karşılaşma
  64: "C", // Kayıtlı testler · İlk soru
  65: "A", // Kâğıtta deneme • Yazdırma · Baskı önizlemesi
  66: "A", // Kâğıtta deneme • Sayaç · Odak saati
  67: "A", // Kâğıtta deneme • Çözüm yükleme · Sayfa kontrolü
  68: "A", // Çalışma Stüdyosu · Araç seçkisi
  69: "A", // Hızlı başlangıç · Yeni çalışma
  70: "A", // Fotoğraftan soru · Tam kadraj
  71: "A", // Soru sayısı ve kredi · Seçili kadraj
  72: "B", // Adım adım çözüm · Satır takibi
  73: "A", // Belgelerim · Son okunan
  74: "C", // Belge ekleme · Not sayfası
  75: "B", // Belge ayrıntısı · İçindekiler
  76: "A", // Belge okunamadı · Hatalı alan
  77: "C", // Kartlar için kaynak · Deneme kartı
  78: "B", // Konu testi için kaynak · Örnek grafik
  79: "A", // Doğru veya yanlış için kaynak · Önerme öncesi
  80: "C", // Sözlü sınav için kaynak · Öğretmen sorusu
  81: "C", // Yazılı deneme için kaynak · Sınav fişi
  82: "C", // Anlatarak Öğren için kaynak · Defterden anlat
  83: "A", // Podcast için kaynak · Ders plağı
  84: "C", // Hazırlıksız ilk podcast · Meraktan bölüme
  85: "C", // Çizimli video için kaynak · Sahne taslağı
  86: "A", // Konu seçimi · Seçim halkası
  87: "A", // Podcast oluşturma onayı · Çift anlatıcı
  88: "C", // Çizimli video onayı · Üç çizim
  89: "C", // Kart destesi oluşturma · Ön yüz
  90: "C", // Podcast oynatıcı · Notlu dinleme
  91: "C", // Podcast metni · Alıntı ve işlem
  92: "C", // Sınav Radyosu · Yayın programı
  93: "C", // Çizimli video oynatıcı · Çizimli not
  94: "C", // Anlatarak Öğren · Açık defter
  95: "C", // Sözlü sınavda cevap · Ses notu
  96: "C", // Yazılı denemede cevap · İki konu
  97: "A", // Doğru veya yanlış yanıtı · Tek önerme
  98: "C", // Karşılama · Defterden sese
  99: "C", // İsim · İlk selam
  100: "C", // Öğrenme hedefi · İki niyet
  101: "C", // Sınav türü · Sınav dizini
  102: "C", // Sınav tarihi ve zor ders · Ajanda
  103: "A", // Kayıt • Genel öğrenme · Yaş grubu
  104: "A", // Kayıt • Sınava hazırlık · Ders dosyası
  105: "A", // Kayıt metinleri · Belge çifti
  106: "A", // Örnek ders • Anlatım · Tek cisim
  107: "A", // Örnek ders • Tahta · Beş eş kutu
  108: "A", // Örnek ders • Kavrama · İki kutu eksik
  109: "C", // Örnek ders • İpucu · Bilge’nin ipucu
  110: "C", // Örnek ders • Sonuç · Ders hatırası
  111: "A", // Giriş · Işıklı kilit
  112: "A", // Şifremi unuttum · Tek adres
  113: "A", // Yeni şifre · Yeni anahtar
  114: "A", // E-posta doğrulama · Gönderildi
  115: "C", // İlk çalışma · Defter sayfası
  116: "C", // Çalışma zorluğu · Soru ön izlemesi
  117: "C", // Profil · Kimlik kartı
  118: "C", // Profil düzenleme · Kart ön izlemesi
  119: "A", // Başarı ve geri bildirim · Kutlama
  120: "A", // Rozet duyurusu · Ay madalyonu
  121: "C", // Başarı paylaşımı · Günlük kartı
  122: "A", // Ayarlar · Ses odağı
  123: "C", // Bildirimler · Akşam notu
  124: "C", // Bildirim tercihleri · Akşam planı
  125: "C", // Gizlilik ve hesap · Belge klasörü
  126: "C", // Hesap silme talebi · Onay mektubu
  127: "C", // Kalıcı silme onayı · Silme bildirimi
  128: "A", // Destek · Kısa mesaj
  129: "C", // Kredi ve kullanım · Hesap özeti
  130: "A", // Kredi yetersiz · Bakiyen
  131: "C", // Stüdyo • Son hazırlık · Formül fişi
  132: "A", // Kurucu hesabı • Kullanım · Sınırsız hesap
  133: "C", // Paketler ve ek kredi · Fiyat fişi
  134: "B", // Mağaza aboneliği · Ücret ve süre
  135: "A", // Ücretsiz deneme teklifi · Deneme kartı
  136: "A", // Ödeme durumu · Bekleme anı
  137: "A", // Ödeme tamamlandı · Paket açıldı
  138: "C", // Ödeme tamamlanamadı · Kontrol listesi
  139: "B", // Ödeme geçmişi · İşlem satırı
  140: "A", // Çalışma grupları · Davet kodu
  141: "C", // Paylaşılan hazırlık · İlk ünite
  142: "A", // Ana ekrana ekleme · Tek dokunuş
  143: "C", // Öğrenci yorumları · Dergi alıntısı
  144: "C", // Bölümler arasında geçiş · Dört alan
  145: "C", // Bilge • Defter ve konuşma · Defter diyaloğu
  146: "C", // Bilge • Görüşme özeti · Hatıra notu
  147: "A", // Çalışma yolunu yeniden açma · Tekrar seçimi
  148: "A", // Öğrenci daveti · Uçak
  149: "A", // Veliden ödeme talebi · Veliyle paylaş
  150: "C", // Bağlantı kesildi · Kayıtlı not
} as const;

export type StudioScreenId = keyof typeof studioChoices;

export function studioScreen(id: StudioScreenId) {
  return { "data-cp-screen": id, "data-cp-design": studioChoices[id] } as const;
}
