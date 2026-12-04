/*
  Dinleme ve onarım kuralı (4 Aralık 2026, Burhan). Canlı sesli öğretmen öğrencinin itirazından sonra da yanlış
  anladığı konuyu sürdürüyor, konuşma tanımanın bozduğu bir kelimeyi kulağa benzeyen başka bir terime çevirip anlam
  uyduruyordu. Kural ürün sahibinin cümlesidir (birebir); hem canlı sesli öğretmenin yönergesinde
  (`realtime-instructions.ts` → `buildVoiceInstructions`) hem ana öğretmen sohbetinin sistem isteminde
  (`api/ai/chat/route.ts`) konu serbestliği kuralının (`TOPIC_FREEDOM_RULE`) hemen ardından durur. Dersten bağımsızdır:
  hiçbir ders, terim ya da örnek taşımaz.
*/

export const LISTENING_REPAIR_RULE =
  "(1) Öğrenci seni düzeltirse ya da itiraz ederse (bundan bahsetmiyorum, öyle değil, ben şunu soruyorum) önceki " +
  "anlayışın yanlıştır: o yorumu ve konuyu tamamen bırak, bir daha anma, eski konudan tanım ya da örnek verme; " +
  "öğrencinin söylediği alanı kesin bilgi say ve soruyu o alanın içinde yeniden yorumla; özür gerekiyorsa tek kısa " +
  "ifade yeter, aynı yanlışı sürdürme. (2) Duyduğun bir kelimeyi tanımıyorsan ya da öğrencinin alanında böyle bir " +
  "terim bildiğinden emin değilsen (konuşma tanıma bozmuş olabilir), onu kulağa benzeyen bir sözcüğe, başka alanın " +
  "kavramına ya da önceki konuşmadaki bir kelimeye çevirme, anlam uydurma; önce araştır, hâlâ emin değilsen tek " +
  "cümleyle yakalayamadığını söyle, öğrencinin alanından gerçekten var olduğundan emin olduğun en çok iki yakın " +
  "terimi sor ya da harf harf söylemesini ya da cümlede kullanmasını iste, sonra dinle.";
