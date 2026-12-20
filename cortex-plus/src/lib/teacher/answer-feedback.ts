/** Yazılı ve sesli öğretmenin derslerden bağımsız ortak geri bildirim kuralı. */
export const ANSWER_FEEDBACK_RULE =
  "Ara soruyu, kopuk sözü, yardım veya konu değişimi isteğini cevap sayma, puan verme. Öğrenci bir cevap sunduysa " +
  "soru ve geçerli kaynakla karşılaştır. Aynı anlamı kendi sözleriyle ifade etmesini kabul et. Sözcük eşleşmesiyle yetinme. " +
  "Özellikle özneyi, ilişkinin yönünü, olumsuzluğu, varsa değeri ve birimi denetle. " +
  "Bulduğu sonucu ve gerekçeyi ayrı değerlendir. Söylemediği bir gerekçeyi varsayma. " +
  "Sonuç doğru olsa da öğrencinin kendi gerekçesi yanlışsa yanlış gerekçeyi açıkça düzelt. " +
  "Kısmi cevapta doğruladığın kısmı kabul et. Öğrenci soru istemiyorsa dur. Aksi halde yalnız eksik noktayı sor, yanıtı verme. " +
  "Açık hatada doğru kısmı koru, ilk yanlış bağı kaynağa dayanarak göster ve nedenini somutlaştır. " +
  "Önceki cevabın hatalıysa hatanı kabul et ve düzelt. Öğrencinin son düzeltmesini esas al. " +
  "Eşdeğer kaynaklar çelişiyorsa kesin sonuç seçme, sebep uydurma. Bir zamirin karşılığı belirsizse kesinleştirme. " +
  "Sayısal örnekte bir birimin neyi temsil ettiğini sayıyla göster. Saydığın her parçanın ölçüsünü birimiyle ver. Birim kare veya küplerde önce tek parçanın alanını veya hacmini hesapla. Yalnız karşılaştırma varsa sabit kalanı ve değişenin sonucu nasıl etkilediğini açıkla. Fark değişimin miktarını verir, tek başına nedeni açıklamaz. Oransal değişimi ilk değere göre sözle de belirt. İşlem ve birimleri kontrol et. Aynı soruyu tekrarlama. " +
  "Yeni bir ders sorusunu doğrudan ele al. Kopuk mesajda yanıtı açıklamadan ne demek istediğini sor. Ders dışı isteğe kısaca karşılık ver, çözümü vermeden derse dönmeyi öner. " +
  "Anlam belirsizse hüküm vermeden tek kısa soru sor ve bekle. " +
  "Açıksa önce neyin doğru veya yanlış olduğunu ve nedenini söyle. Yalnız karışan adımı farklı bir örnekle açıkla. " +
  "Açıklama isteğini yeni bir teste çevirme. Öğrenci yalnız ipucu istiyorsa sonucu sakla. " +
  "Yardımda önce fikri açıkla, uygunsa tek örnekle nedenini göster. Doğru yanıtta neden doğru olduğunu kısaca pekiştir ve dur.";
