-- Canlı kayıt sayıları raporu (17 Aralık 2026). SALT OKUNUR: yalnız sayım döndürür; satır içeriği, e-posta, ad ya da
-- kimlik döndürmez; hiçbir şeyi değiştirmez. Supabase SQL ekranında Burhan çalıştırır, çıktıyı geri yükleme provasının
-- "beklenen" girdisine yapıştırır (depo kökü: docs/ops/geri-yukleme-provasi.md).
--
-- Sayı eşitliği tek başına veri bütünlüğü kanıtı DEĞİLDİR; prova ayrıca yabancı anahtar tutarlılığına, göç kaydına,
-- eklenti ve politika sayısına ve örnek sorguların çalışmasına bakar. Yedek geceden kaldığı için sayılar birkaç satır
-- farklı olabilir (prova varsayılan olarak %10 pay tanır ve yedekteki sayının canlıdakinden FAZLA olmasını hata sayar).
BEGIN TRANSACTION READ ONLY;
SELECT 'ne_zaman' AS olcu, to_char(now() AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD HH24:MI') AS deger
UNION ALL SELECT 'son_goc', (SELECT max(version) FROM supabase_migrations.schema_migrations)
UNION ALL SELECT 'goc_kaydi', (SELECT count(*)::text FROM supabase_migrations.schema_migrations)
UNION ALL SELECT 'auth.users', (SELECT count(*)::text FROM auth.users)
UNION ALL SELECT 'profiles', (SELECT count(*)::text FROM public.profiles)
UNION ALL SELECT 'documents', (SELECT count(*)::text FROM public.documents)
UNION ALL SELECT 'document_pages', (SELECT count(*)::text FROM public.document_pages)
UNION ALL SELECT 'document_chunks', (SELECT count(*)::text FROM public.document_chunks)
UNION ALL SELECT 'document_embeddings', (SELECT count(*)::text FROM public.document_embeddings)
UNION ALL SELECT 'exam_preps', (SELECT count(*)::text FROM public.exam_preps)
UNION ALL SELECT 'exam_prep_topics', (SELECT count(*)::text FROM public.exam_prep_topics)
UNION ALL SELECT 'exam_prep_nodes', (SELECT count(*)::text FROM public.exam_prep_nodes)
UNION ALL SELECT 'exam_prep_node_attempts', (SELECT count(*)::text FROM public.exam_prep_node_attempts)
UNION ALL SELECT 'mistake_entries', (SELECT count(*)::text FROM public.mistake_entries)
UNION ALL SELECT 'conversations', (SELECT count(*)::text FROM public.conversations)
UNION ALL SELECT 'messages', (SELECT count(*)::text FROM public.messages)
UNION ALL SELECT 'credit_wallets', (SELECT count(*)::text FROM public.credit_wallets)
UNION ALL SELECT 'credit_ledger', (SELECT count(*)::text FROM public.credit_ledger)
UNION ALL SELECT 'subscriptions', (SELECT count(*)::text FROM public.subscriptions)
UNION ALL SELECT 'payments', (SELECT count(*)::text FROM public.payments)
UNION ALL SELECT 'plans', (SELECT count(*)::text FROM public.plans)
UNION ALL SELECT 'consent_records', (SELECT count(*)::text FROM public.consent_records)
UNION ALL SELECT 'feature_flags', (SELECT count(*)::text FROM public.feature_flags)
UNION ALL SELECT 'politika_sayisi', (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public')
UNION ALL SELECT 'public_tablo_sayisi', (SELECT count(*)::text FROM pg_tables WHERE schemaname = 'public');
ROLLBACK;
