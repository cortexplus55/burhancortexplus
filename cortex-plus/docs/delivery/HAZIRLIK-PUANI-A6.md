# Tek hazırlık puanı (Hazırlık Motoru Aşama 6, 17 Aralık 2026)

Bayrak `prep_engine_state` (varsayılan kapalı). Gölge mod: ekranlar bugünkü ölçüyü gösterir; puan yalnız kaydedilir.
Kod: `src/lib/learning/topic-state.ts` (saf hesap), `topic-state-store.ts` (yazım ve günlük rapor).
Göç: `supabase/migrations/20261217170000_prep_topic_state.sql` (yalnız ekler; ürün sahibi "uygula" deyince).

## Hesap

- Taban: ipucusuz doğruluk (`mastery-policy.ts`: kaynak ağırlıkları, 14 günlük yarılanma, son yanlış cezası) × kanıt payı
  (`policyConfidence`: kanıt yeterliyse 1, değilse ipucusuz cevap / 10).
- Ceza: açık yanılgı başına 10 puan, en çok 30.
- Durum: kanıt yoksa Başlanmadı; puan ≥ 75 ve açık yanılgı yoksa Hazır; değilse Çalışılıyor.
- Tek eşik: 75 (`READY_SCORE`).
- Ne zaman: her adım bitince (yanılgı kapanışı da bu yolda) ve yazılı deneme notlanınca, yanıttan sonra; bütün
  hazırlık birlikte. Okuma düşerse yazılmaz.
- Rapor: günlük bakım turu son 24 saatte yazılan satırlarda yeni puan ile eski ölçünün (konu hâkimiyeti yüzdesi ve
  "Öğrendin" rozeti) farkını günlüğe yazar: `prep_topic_state_shadow_report` (yalnız sayılar).

## 55 ve 70 kullanan yerler (değiştirilmedi)

A7 ve ekranlar puana geçerken bunlar tek eşiğe bağlanacak; bu aşamada dokunulmadı.

| Eşik | Yer | Ne için |
|---|---|---|
| 55 | `mastery-policy.ts` `DEVELOPING_MIN_SCORE` → `learning-tracking.ts` `topicBadge` | "Gelişiyor" ile "Zayıf" ayrımı |
| 0,55 | `adaptive/mastery-engine.ts` (`at_risk`, `developing`) | uyarlamalı motorun durumu |
| 0,55 | `adaptive/exam-phase.ts`, `adaptive/policy-engine.ts`, `adaptive/priority.ts`, `adaptive/exam-graph.ts` | yeni konu önceliği ve ağırlıklar |
| 70 | `mastery-policy.ts` `DEFAULT_TARGET_SCORE` → `learning-tracking.ts` `effectiveTarget`, `topicBadge` | hedef puan girilmemişse varsayılan hedef ("Öğrendin", "Hazırsın") |
| 70 | `readiness-screen.ts` | "Hazırsın" ekranının varsayılan hedef cümlesi |
| 70 | `mock-exam/grade-exam.ts` (`weakTopics`, `weakOnly`), `mock-exam/next-steps.ts` | yazılı denemede zayıf konu |
| 70 | `adaptive/readiness.ts` | sınava 3 gün kala hazırlık uyarısı |
| 70 | `target-plan.ts` | hedef türü ("geçme" sınırı) |
| 70 | `oral-exam-chrome.ts`, `api/learning/oral/grade/route.ts`, `result-mood.ts` | sözlü ve sonuç ekranının cümlesi |
| 70 | `components/parity/exam-quiz-play.tsx` | test sonucu rengi |
