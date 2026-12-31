-- Göç sonrası doğrulama (17 Aralık 2026). SALT OKUNUR: yalnız katalog ve sayım okur, hiçbir satır içeriği döndürmez.
-- İzlenen göçlerin her biri için "uygulandı ve doğru mu" sorusunu cevaplar. Supabase SQL ekranında, her göçten hemen
-- sonra bütünüyle çalıştırılır; o göçün satırları `tamam` olmalı. Henüz uygulanmamış göçün satırı `EKSIK` görünür.
-- Aynı dosya her PR'da sentetik provada koşar: göçlerden sonra bütün satırlar `tamam` değilse CI düşer.
-- Sonuç sütunları: goc | kontrol | durum | deger (deger yalnız sayı ya da nesne adı).
BEGIN TRANSACTION READ ONLY;
WITH
tablo(ad) AS (
  SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity
),
islev(ad, govde, ayar) AS (
  SELECT p.proname, p.prosrc, coalesce(array_to_string(p.proconfig, ','), '')
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
),
kural AS (
  SELECT tablename, policyname, roles, cmd, coalesce(qual, '') || ' ' || coalesce(with_check, '') AS metin
    FROM pg_policies WHERE schemaname = 'public'
),
eklenti(ad, sema) AS (
  SELECT e.extname, n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
   WHERE e.extname IN ('vector', 'pg_trgm', 'pg_net')
),
satir(sira, goc, kontrol, tamam, deger) AS (
  VALUES
  (0, '00 kayıt', 'bekleyen göçlerden kayıtlı olan',
     true, (SELECT count(*)::text FROM supabase_migrations.schema_migrations WHERE version > '20261211180000')),
  (1, '01 prep_jobs', 'tablo var, satır güvenliği açık',
     EXISTS (SELECT 1 FROM tablo WHERE ad = 'prep_jobs'), NULL),
  (2, '01 prep_jobs', 'dört işlev var',
     (SELECT count(DISTINCT ad) FROM islev WHERE ad IN ('claim_prep_jobs', 'finish_prep_job', 'prep_job_backoff', 'release_expired_prep_jobs')) = 4, NULL),
  (3, '02 step_keys', 'exam_prep_nodes.step_key sütunu var',
     EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'exam_prep_nodes' AND column_name = 'step_key'), NULL),
  (4, '02 step_keys', 'arşiv tablosu ve takvim işlevi var',
     EXISTS (SELECT 1 FROM tablo WHERE ad = 'exam_prep_nodes_archive') AND EXISTS (SELECT 1 FROM islev WHERE ad = 'upsert_exam_prep_schedule'), NULL),
  (5, '03 prep_spine', 'iki tablo var, satır güvenliği açık',
     (SELECT count(*) FROM tablo WHERE ad IN ('prep_lesson_spine', 'prep_teaching_memory')) = 2, NULL),
  (6, '04 device_rewards', 'tablo ve işlev var',
     EXISTS (SELECT 1 FROM tablo WHERE ad = 'device_rewards') AND EXISTS (SELECT 1 FROM islev WHERE ad = 'claim_device_reward'), NULL),
  (7, '05 free_daily_credits', 'işlev var',
     EXISTS (SELECT 1 FROM islev WHERE ad = 'grant_free_daily_credits'), NULL),
  (8, '06 referral_v2', 'tablo ve dört işlev var',
     EXISTS (SELECT 1 FROM tablo WHERE ad = 'referral_rewards_v2')
     AND (SELECT count(DISTINCT ad) FROM islev WHERE ad IN ('grant_referral_v2_lesson', 'grant_referral_v2_payment', 'referral_v2_inviter', 'revert_referral_v2_payment')) = 4, NULL),
  (9, '07 v2_rls', 'eski kuralların yedek tablosu var',
     to_regclass('public.rls_policy_backup_v2') IS NOT NULL, NULL),
  (10, '07 v2_rls', 'ziyaretçinin fiyat kuralı ayrı (plans_public_anon)',
     EXISTS (SELECT 1 FROM kural WHERE tablename = 'plans' AND policyname = 'plans_public_anon' AND roles = '{anon}'), NULL),
  (11, '07 v2_rls', 'ziyaretçiye uygulanan hiçbir fiyat kuralı abonelik ya da ödeme tablosuna bakmıyor',
     NOT EXISTS (SELECT 1 FROM kural WHERE tablename = 'plans' AND cmd IN ('SELECT', 'ALL')
                  AND (roles @> '{anon}' OR roles @> '{public}') AND metin ~ '(subscriptions|payments)'), NULL),
  (12, '07 v2_rls', 'sarılmamış auth çağrısı kalan kural yok',
     (SELECT count(*) FROM kural WHERE metin ~ '(?<!SELECT )auth\.(uid|jwt|role)\(\)') = 0,
     (SELECT count(*)::text FROM kural WHERE metin ~ '(?<!SELECT )auth\.(uid|jwt|role)\(\)')),
  (13, '07 v2_rls', 'kural sayısı (bilgi)', true, (SELECT count(*)::text FROM kural)),
  (14, '08 solve_question_starts', 'tablo var, satır güvenliği açık',
     EXISTS (SELECT 1 FROM tablo WHERE ad = 'solve_question_starts'), NULL),
  (15, '09 extensions_schema', 'vector ve pg_trgm extensions şemasında; public şemasında eklenti kalmadı',
     (SELECT count(*) FROM eklenti WHERE ad IN ('vector', 'pg_trgm') AND sema = 'extensions') = 2
     AND NOT EXISTS (SELECT 1 FROM eklenti WHERE sema = 'public'),
     (SELECT string_agg(ad || '=' || sema, ', ' ORDER BY ad) FROM eklenti)),
  (16, '09 extensions_schema', 'belge arama işlevinin arama yolunda extensions var',
     EXISTS (SELECT 1 FROM islev WHERE ad = 'match_document_chunks' AND ayar LIKE '%extensions%'), NULL),
  (17, '09 extensions_schema', 'vektör sayısı (göçten önceki sayıyla aynı olmalı)',
     true, (SELECT count(*)::text FROM public.document_embeddings)),
  (18, '10 prep_topic_state', 'tablo var, satır güvenliği açık, sahip kuralı sarılı',
     EXISTS (SELECT 1 FROM tablo WHERE ad = 'prep_topic_state')
     AND EXISTS (SELECT 1 FROM kural WHERE tablename = 'prep_topic_state' AND metin ~* 'select auth\.uid\(\)'), NULL),
  (19, '11 prep_decisions', 'tablo var, satır güvenliği açık',
     EXISTS (SELECT 1 FROM tablo WHERE ad = 'prep_decisions'), NULL),
  (20, '11 prep_decisions', 'yol ekleme işlevi hazırlığı kilitliyor (yeni gövde)',
     EXISTS (SELECT 1 FROM islev WHERE ad = 'exam_path_insert_after' AND govde ~* 'for update'), NULL),
  (21, '11 prep_decisions', 'iki Yanlışlar Defteri işlevi var',
     (SELECT count(DISTINCT ad) FROM islev WHERE ad IN ('bump_mistake_wrong_count', 'record_mistake_review')) = 2, NULL),
  (22, '12 first_run_metric_web', 'platform kısıtında web var',
     EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'first_run_metric_daily_platform_check' AND pg_get_constraintdef(oid) LIKE '%web%'), NULL),
  (23, '13 payments_net_amount', 'payments.net_amount_try sütunu var',
     EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'net_amount_try'), NULL),
  (24, '14 kismi_iade_kredi', 'iade birikimli hesaplanıyor ve harcanmış pay yeniden düşülmüyor',
     EXISTS (SELECT 1 FROM islev WHERE ad = 'apply_payment_refund'
       AND strpos(govde, 'v_purchased::numeric * (v_already_refunded + v_refund_kurus)') > 0
       AND strpos(govde, 'v_already_reversed + v_already_unrecovered') > 0), NULL),
  (25, '15 veli_odeme_istegi', 'yalnız bir uygun doğrudan veli talebi sonuçlanıyor',
     EXISTS (SELECT 1 FROM islev WHERE ad = 'finalize_paytr_payment'
       AND strpos(govde, 'r.parent_id = v_payment.user_id') > 0
       AND strpos(govde, 'r.plan_id = v_payment.plan_id') > 0
       AND strpos(govde, 'r.created_at <= v_payment.created_at') > 0
       AND strpos(govde, '(SELECT count(*) FROM candidates) = 1') > 0), NULL),
  (26, '16 kredi_donem_anahtarlari', 'dönem bitiş anahtarı hesap ve bitiş zamanını içeriyor',
     EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure('public.credit_expire_period(uuid)')
       AND strpos(p.prosrc, '''period_expire:'' || p_user_id::text || '':'' || to_char(w.period_expires_at') > 0), NULL),
  (27, '16 kredi_donem_anahtarlari', 'günlük kredi hesap ve güne özgü, eski hak tekrar verilmiyor',
     EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure('public.grant_free_daily_credits(uuid,text,integer,timestamptz)')
       AND strpos(p.prosrc, '''free_daily:'' || p_user_id::text || '':'' || COALESCE(p_day,') > 0
       AND strpos(p.prosrc, 'v_legacy_key text := ''free_daily:'' || COALESCE(p_day,') > 0
       AND strpos(p.prosrc, 'user_id = p_user_id AND idempotency_key IN (v_legacy_key, v_key)') > 0), NULL),
  (28, '16 kredi_donem_anahtarlari', 'iki işlev hizmet rolüne açık, tarayıcı rollerine kapalı',
     (SELECT count(*) FROM pg_proc p
       WHERE p.oid IN (to_regprocedure('public.credit_expire_period(uuid)'),
                       to_regprocedure('public.grant_free_daily_credits(uuid,text,integer,timestamptz)'))
         AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
         AND has_function_privilege('service_role', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')) = 2, NULL),
  (29, '17 canli_yazi_maliyeti', 'canlı yazıya dökümün giriş fiyatı tanımlı',
     (SELECT count(*) FROM public.ai_model_prices
        WHERE model = 'gpt-live-transcribe' AND input_per_1k > 0 AND output_per_1k >= 0) = 1, NULL),
  (30, '18 document_trash', 'çöp kutusu yalnız servis üzerinden erişilebilir ve eski işlem kapalı',
     EXISTS (SELECT 1 FROM pg_class WHERE oid=to_regclass('public.document_trash') AND relrowsecurity
       AND has_table_privilege('service_role',oid,'SELECT')
       AND NOT has_table_privilege('authenticated',oid,'SELECT')
       AND NOT has_table_privilege('anon',oid,'SELECT'))
     AND (SELECT count(*) FROM pg_proc p
       WHERE p.oid IN (to_regprocedure('public.document_trash_impact(uuid,uuid)'),
                       to_regprocedure('public.trash_document(uuid,uuid,uuid[])'),
                       to_regprocedure('public.resolve_document_trash(uuid,uuid,uuid,text)'),
                       to_regprocedure('public.queue_document_purge_admin(uuid,uuid)'))
         AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
         AND has_function_privilege('service_role', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')) = 4
     AND NOT has_function_privilege('service_role',to_regprocedure('public.soft_delete_document(uuid,uuid)'),'EXECUTE'), NULL),
  (31, '19 student_devices', 'cihaz işlemleri yalnız servise açık, bildirim etkin',
     EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass('public.user_device_sessions')
       AND tgname='student_device_notice_on_insert' AND tgenabled='O') AND
     (SELECT count(*) FROM pg_proc p
       WHERE p.oid IN (to_regprocedure('public.student_devices(uuid,uuid)'),
                       to_regprocedure('public.manage_student_device(uuid,uuid,uuid,text)'))
         AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
         AND has_function_privilege('service_role', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')) = 2, NULL),
  (32, '20 topic_quotes', 'alıntılar doğrudan erişime kapalı, yalnız defter sayfası taşınabilir',
     EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.topic_quotes') AND c.relrowsecurity
       AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
       AND NOT has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
       AND has_column_privilege('service_role', c.oid, 'notebook_page', 'UPDATE')
       AND NOT has_column_privilege('service_role', c.oid, 'source_page', 'UPDATE')
       AND NOT has_column_privilege('service_role', c.oid, 'quote', 'UPDATE')), NULL),
  (33, '21 exam_handoff', 'sınav oturumu ve atomik notlandırma yalnız servise açık',
     EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.exam_handoffs') AND c.relrowsecurity
       AND NOT has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE')) AND
     (SELECT count(*) FROM pg_proc p
       WHERE p.oid IN (to_regprocedure('public.exam_session_transition(uuid,uuid,text,jsonb)'),
                       to_regprocedure('public.commit_exam_submission(uuid,uuid,uuid,jsonb,jsonb)'))
         AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
         AND has_function_privilege('service_role', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')) = 2, NULL),
  (34, '22 voice_history_write', 'ses geçmişi izin doğrulaması ve tekil kayıt yalnız servise açık',
     EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.voice_history_writes') AND c.relrowsecurity
       AND NOT has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE')) AND
     EXISTS (SELECT 1 FROM pg_proc p
       WHERE p.oid=to_regprocedure('public.store_voice_history(uuid,uuid,uuid,jsonb,text,jsonb)')
         AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
         AND has_function_privilege('service_role', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')), NULL),
  (35, '23 credit_reservation_scope', 'kredi kaydı öğrenci ve denemeye özel, yalnız servise açık',
     EXISTS (SELECT 1 FROM pg_proc p
       WHERE p.oid=to_regprocedure('public.credit_reserve_amount(uuid,text,integer,text,jsonb)')
         AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
         AND strpos(p.prosrc, '''mk2:'' || p_user_id::text || '':'' || v_attempt::text') > 0
         AND strpos(p.prosrc, 'board_update_required') > 0
         AND strpos(p.prosrc, 'board_request_closed') > 0
         AND has_function_privilege('service_role', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')) AND
     EXISTS (SELECT 1 FROM pg_proc p
       WHERE p.oid=to_regprocedure('public.credit_reserve_board_v2(uuid,integer,text)')
         AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
         AND has_function_privilege('service_role', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')), NULL),
  (36, '24 unique_exam_review', 'açık deneme tekrarı aynı plan ve soru için tekil',
     EXISTS (SELECT 1 FROM pg_index i
       WHERE i.indexrelid = to_regclass('public.exam_nodes_open_mock_review_key')
         AND i.indrelid = to_regclass('public.exam_prep_nodes')
         AND i.indisvalid AND i.indisunique AND i.indpred IS NOT NULL), NULL),
  (50, 'payment_delivery', 'mağaza fişini ayırma ve tek teslim yalnız hizmet rolüne açık',
     (SELECT count(*) FROM pg_proc p
       WHERE p.oid IN (to_regprocedure('public.reserve_store_purchase(uuid,uuid,text,text,jsonb)'),
                       to_regprocedure('public.finalize_paytr_payment(text,text,text,jsonb)'))
         AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
         AND has_function_privilege('service_role', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
         AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')) = 2
     AND EXISTS (SELECT 1 FROM islev WHERE ad='finalize_paytr_payment'
          AND strpos(govde,'payment_grant_unconfirmed') > 0), NULL),
  (51, 'referral_payment_guard', 'davet ödemesinde ilk ders ve cihaz denetimi hizmet rolüyle sınırlı',
     EXISTS (SELECT 1 FROM pg_proc p
       WHERE p.oid=to_regprocedure('public.grant_referral_v2_payment(uuid,text,integer,integer)')
         AND strpos(p.prosrc,'unverified_device') > 0 AND strpos(p.prosrc,'same_device') > 0
         AND has_function_privilege('service_role',p.oid,'EXECUTE')
         AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
         AND NOT has_function_privilege('anon',p.oid,'EXECUTE')), NULL),
  (52, 'education_notice_limit', 'eğitim bildirimi sınırı ekleme sırasında etkin',
     EXISTS (SELECT 1 FROM pg_trigger t
       WHERE t.tgrelid=to_regclass('public.in_app_notifications')
         AND t.tgname='guard_education_notice' AND t.tgenabled IN ('O','A')
         AND t.tgfoid=to_regprocedure('public.guard_education_notice()')
         AND t.tgtype=7 AND NOT t.tgisinternal), NULL),
  (53, 'weekly_daily_plan', 'haftalık çizelge değişimi günlük planı yeniler, yazma hizmet rolüne ait',
     EXISTS (SELECT 1 FROM pg_trigger t
       WHERE t.tgrelid=to_regclass('public.exam_preps')
         AND t.tgname='invalidate_study_day' AND t.tgenabled IN ('O','A')
         AND t.tgfoid=to_regprocedure('public.invalidate_study_day()')
         AND t.tgtype=17 AND NOT t.tgisinternal)
     AND EXISTS (SELECT 1 FROM pg_proc p
       WHERE p.oid=to_regprocedure('public.refresh_study_day(uuid,uuid,uuid,date,jsonb,integer,text,jsonb)')
         AND has_function_privilege('service_role',p.oid,'EXECUTE')
         AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
         AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')), NULL),
  (54, 'daily_digest_claim', 'günlük özet için tek gönderim hakkını yalnız hizmet rolü alır',
     EXISTS (SELECT 1 FROM pg_index i
       WHERE i.indexrelid=to_regclass('public.audit_daily_digest_claim_day')
         AND i.indrelid=to_regclass('public.audit_logs') AND i.indisunique AND i.indisvalid
         AND strpos(pg_get_expr(i.indpred,i.indrelid),'ops.daily_digest.claim') > 0)
     AND EXISTS (SELECT 1 FROM pg_proc p
       WHERE p.oid=to_regprocedure('public.claim_daily_digest(date)')
         AND has_function_privilege('service_role',p.oid,'EXECUTE')
         AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
         AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')), NULL),
  (55, 'question_report_reward', 'itiraz ödülü yalnız hizmet rolü tarafından kesinleştirilir',
     EXISTS (SELECT 1 FROM pg_proc p
       WHERE p.oid=to_regprocedure('public.settle_question_report_reward(uuid,uuid,integer,integer,integer)')
         AND p.prosecdef AND p.prorettype = 'text'::regtype
         AND has_function_privilege('service_role',p.oid,'EXECUTE')
         AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
         AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')), NULL),
  (56, 'question_void', 'bağımsız iptal, kesin ücret payı ve geç teslim koruması',
     EXISTS (SELECT 1 FROM pg_proc p
       WHERE p.oid=to_regprocedure('public.review_question_void(uuid,uuid,text,text)')
         AND p.prosecdef AND p.prorettype='text'::regtype
         AND has_function_privilege('service_role',p.oid,'EXECUTE')
         AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
         AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE'))
     AND (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgenabled='O'
       AND tgfoid=to_regprocedure('public.guard_void_evidence()')
       AND tgname IN ('exam_review_void_guard','exam_mistake_void_guard','item_response_void_guard'))=3
     AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='exam_question_charge'
         AND tgrelid=to_regclass('public.credit_reservations') AND tgenabled='O')
     AND (SELECT count(*) FROM pg_class WHERE relrowsecurity AND relnamespace='public'::regnamespace
       AND relname IN ('exam_question_charges','question_void_settlements','question_void_audits'))=3, NULL),
  (57, 'stale_board_refund', 'süresi dolan tahtanın iadesini yalnız hizmet rolü çağırabilir',
     EXISTS (SELECT 1 FROM pg_proc p
       WHERE p.oid=to_regprocedure('public.refund_stale_board_reservation(uuid,uuid)')
         AND p.prosecdef AND p.prorettype='boolean'::regtype
         AND has_function_privilege('service_role',p.oid,'EXECUTE')
         AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
         AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')), NULL),
  (58, 'store_pending_amount', 'mağaza tutarı kesinleştirmeden önce satır bazında denetlenir',
     EXISTS (SELECT 1 FROM pg_trigger t
       WHERE t.tgrelid=to_regclass('public.payments') AND t.tgname='check_pending_store_amount'
         AND t.tgfoid=to_regprocedure('public.check_pending_store_amount()')
         AND t.tgtype=19 AND t.tgenabled IN ('O','A') AND NOT t.tgisinternal), NULL),
  (59, 'realtime_fallback_prices', 'yedek seslendirmede metin ve ses ücretlerinin ikisi de tanımlı',
     (SELECT count(*) FROM public.ai_model_prices
      WHERE model IN ('gpt-realtime-2.1','gpt-realtime-2.1-audio')
        AND input_per_1k > 0 AND output_per_1k > 0) = 2, NULL),
  (60, 'board_retry_guard', 'eski ve iade edilmiş tahta istekleri kapalı, yeni işlev yalnız sunucuya açık',
     EXISTS (SELECT 1 FROM pg_proc p
        WHERE p.oid = to_regprocedure('public.credit_reserve_amount(uuid,text,integer,text,jsonb)')
          AND strpos(p.prosrc, 'board_update_required') > 0 AND strpos(p.prosrc, 'board_request_closed') > 0)
     AND EXISTS (SELECT 1 FROM pg_proc p
        WHERE p.oid = to_regprocedure('public.credit_reserve_board_v2(uuid,integer,text)')
          AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
          AND has_function_privilege('service_role', p.oid, 'EXECUTE')
          AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
          AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')), NULL),
  (61, 'podcast_closed_request', 'iade sonrası aynı podcast anahtarıyla ikinci kesinti kapalı',
     EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
       WHERE t.tgrelid = to_regclass('public.credit_reservations')
         AND t.tgname = 'reject_closed_studio_podcast' AND NOT t.tgisinternal
         AND t.tgenabled IN ('O','A') AND t.tgtype = 7
         AND p.oid = to_regprocedure('public.reject_closed_studio_podcast()')
         AND strpos(p.prosrc, 'podcast_request_closed') > 0
         AND strpos(pg_get_triggerdef(t.oid), 'PODCAST_GENERATE') > 0
         AND strpos(pg_get_triggerdef(t.oid), 'studio-podcast:request:%') > 0
         AND strpos(pg_get_triggerdef(t.oid), 'attempt > 1') > 0), NULL),
  (62, 'podcast_legacy_writer', 'eski stüdyo sorgusu yeni podcast kredisi ayıramaz',
     EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
       WHERE t.tgrelid = to_regclass('public.credit_reservations')
         AND t.tgname = 'reject_legacy_studio_podcast' AND NOT t.tgisinternal
         AND t.tgenabled IN ('O','A') AND t.tgtype = 7
         AND p.oid = to_regprocedure('public.reject_legacy_studio_podcast()')
         AND strpos(p.prosrc, 'podcast_update_required') > 0
         AND strpos(pg_get_triggerdef(t.oid), 'PODCAST_GENERATE') > 0
         AND strpos(pg_get_triggerdef(t.oid), '~~ ''studio-podcast:%''') > 0
         AND strpos(pg_get_triggerdef(t.oid), '!~~ ''studio-podcast:request:%''') > 0), NULL),
  (63, 'study_position', 'iki konum alanı isteğe bağlı, defter içeriği yalnız sunucuya açık',
     (SELECT count(*) FROM tablo WHERE ad IN ('board_lessons','podcasts')) = 2
       AND (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
         AND table_name IN ('board_lessons','podcasts') AND column_name = 'study_position'
         AND data_type = 'jsonb' AND is_nullable = 'YES' AND column_default IS NULL) = 2
       AND has_table_privilege('service_role',to_regclass('public.board_lessons'),'SELECT')
       AND NOT has_table_privilege('authenticated',to_regclass('public.board_lessons'),'SELECT')
       AND NOT has_table_privilege('anon',to_regclass('public.board_lessons'),'SELECT'), NULL),
  (64, 'prep_podcast_position', 'hazırlık podcast konumu isteğe bağlı ve boş başlar',
     EXISTS (SELECT FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'exam_prep_podcasts'
       AND column_name = 'study_position' AND data_type = 'jsonb' AND is_nullable = 'YES' AND column_default IS NULL), NULL),
  (65, 'exam_first_start', 'ilk saat ve eski sınav yazıcısı korumaları etkin',
     (SELECT count(*) = 2 FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
       WHERE NOT t.tgisinternal AND t.tgenabled IN ('O','A') AND p.prosecdef
         AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
         AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
         AND ((t.tgname='check_first_exam_start' AND t.tgtype=19
           AND t.tgrelid=to_regclass('public.practice_exams')
           AND p.oid=to_regprocedure('public.guard_first_exam_start()')
           AND strpos(p.prosrc,'FOR SHARE')>0 AND strpos(p.prosrc,'P0420')>0)
          OR (t.tgname='protect_exam_handoff' AND t.tgtype=23
           AND t.tgrelid=to_regclass('public.practice_exam_attempts')
           AND p.oid=to_regprocedure('public.guard_legacy_exam_write()')
           AND strpos(pg_get_triggerdef(t.oid),'service_role')>0
           AND strpos(p.prosrc,'P0421')>0))), NULL),
  (66, 'voice_device_consent', 'oturum izni, silme ve sohbet okuma koruması',
    (EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.user_device_sessions')
        AND attname='voice_history_consent' AND NOT attisdropped)
     AND (SELECT count(*)=2 FROM pg_proc p WHERE p.prosecdef
       AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
       AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
       AND has_function_privilege('service_role',p.oid,'EXECUTE')
       AND strpos(p.prosrc,'voice_history_consent')>0 AND strpos(p.prosrc,'auth.sessions')>0
       AND p.oid IN (to_regprocedure('public.voice_history_policy(uuid,uuid,text,uuid,jsonb)'),
                     to_regprocedure('public.store_voice_history(uuid,uuid,uuid,jsonb,text,jsonb)')))
     AND (SELECT count(*)=2 FROM pg_policy WHERE polname='active_lesson_reader' AND NOT polpermissive
       AND polrelid IN (to_regclass('public.conversations'),to_regclass('public.messages'))
       AND strpos(pg_get_expr(polqual,polrelid),'lesson_session_active')>0)), NULL),
  (67, 'private_duel_workspace', 'yalnız sunucu erişimi, tekil grup kaydı ve silinen kaynağın bağlantısı',
    EXISTS (SELECT 1 FROM pg_class c
      WHERE c.oid=to_regclass('public.duel_group_work') AND c.relrowsecurity
        AND NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=c.oid)
        AND NOT has_any_column_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
        AND NOT has_any_column_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
        AND NOT has_table_privilege('anon',c.oid,'DELETE,TRUNCATE,TRIGGER')
        AND NOT has_table_privilege('authenticated',c.oid,'DELETE,TRUNCATE,TRIGGER')
        AND has_table_privilege('service_role',c.oid,'SELECT')
        AND has_table_privilege('service_role',c.oid,'INSERT')
        AND has_table_privilege('service_role',c.oid,'UPDATE')
        AND EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=c.oid AND contype='p'
          AND pg_get_constraintdef(oid)='PRIMARY KEY (duel_id, member_id, kind)')
        AND (SELECT count(DISTINCT confrelid)=2 FROM pg_constraint WHERE conrelid=c.oid
          AND contype='f' AND convalidated AND confdeltype='n'
          AND confrelid IN (to_regclass('public.flashcards'),to_regclass('public.documents')))), NULL)
)
SELECT goc, kontrol, CASE WHEN tamam THEN 'tamam' ELSE 'EKSIK' END AS durum, coalesce(deger, '') AS deger
  FROM satir ORDER BY sira;
ROLLBACK;

-- 7. göçten sonra AYRICA (ayrı çalıştırılır; ziyaretçinin gerçekten okuyabildiğini gösterir, etkin plan sayısı dönmeli):
--   BEGIN; SET LOCAL ROLE anon; SELECT count(*) FROM public.plans WHERE active = true; ROLLBACK;
-- ve oturumsuz bir tarayıcıda fiyat sayfası açılır.
-- 9. göçten sonra AYRICA: uygulamada bir belgeyle sohbet edilir (belge araması); ilk denemede hata görülürse bir kez daha.
