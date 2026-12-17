-- Geri yükleme provasının SENTETİK verisi (17 Aralık 2026). Gerçek kişi, belge ya da ödeme içermez; adresler
-- "ornek.invalid" alanında. Yalnız yerel test veritabanına yazılır (scripts/prova-sentetik.sh).
BEGIN;
INSERT INTO auth.users (id, email, created_at, raw_user_meta_data)
SELECT ('00000000-0000-4000-8000-00000000000' || g)::uuid, 'sentetik-' || g || '@ornek.invalid',
       now() - (g || ' days')::interval, jsonb_build_object('full_name', 'Sentetik ' || g)
  FROM generate_series(1, 4) g;

-- Biri yönetici: erişim ölçümü yönetici dalını da görsün.
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.credit_wallets (user_id) SELECT id FROM auth.users ON CONFLICT DO NOTHING;
INSERT INTO public.credit_ledger (user_id, delta, balance_after, entry_type)
SELECT id, 25, 25, 'welcome_grant' FROM auth.users;
INSERT INTO public.consent_records (user_id, consent_type, version) SELECT id, 'kvkk', '2026-12-17' FROM auth.users;

INSERT INTO public.documents (id, user_id, file_name, mime_type, size_bytes, storage_path, status)
SELECT ('10000000-0000-4000-8000-0000000000' || u || d)::uuid, ('00000000-0000-4000-8000-00000000000' || u)::uuid,
       'sentetik-' || d || '.pdf', 'application/pdf', 1000,
       '00000000-0000-4000-8000-00000000000' || u || '/sentetik-' || d || '.pdf', 'completed'
  FROM generate_series(1, 3) u, generate_series(1, 2) d;
INSERT INTO public.document_pages (document_id, page_number, text_content)
SELECT d.id, p, 'Sentetik sayfa ' || p FROM public.documents d, generate_series(1, 2) p;
INSERT INTO public.document_chunks (document_id, chunk_index, content)
SELECT d.id, c, 'Sentetik parça ' || c FROM public.documents d, generate_series(0, 2) c;
INSERT INTO public.document_embeddings (chunk_id, embedding)
SELECT c.id, v.e
  FROM public.document_chunks c
 CROSS JOIN LATERAL (SELECT array_agg(random())::vector(1536) AS e FROM generate_series(1, 1536) WHERE c.id IS NOT NULL) v;

INSERT INTO public.exam_preps (id, user_id, exam_type, title)
SELECT ('20000000-0000-4000-8000-00000000000' || u)::uuid, ('00000000-0000-4000-8000-00000000000' || u)::uuid, 'TYT', 'Sentetik hazırlık ' || u
  FROM generate_series(1, 3) u;
INSERT INTO public.exam_prep_topics (exam_prep_id, label, sort_order)
SELECT p.id, 'Sentetik konu ' || t, t FROM public.exam_preps p, generate_series(1, 2) t;
INSERT INTO public.exam_prep_nodes (exam_prep_id, kind, title, day_index, sort_order, status)
SELECT p.id, CASE WHEN n % 2 = 1 THEN 'lesson' ELSE 'quiz' END, 'Sentetik adım ' || n, 1, n, CASE WHEN n = 1 THEN 'ready' ELSE 'locked' END
  FROM public.exam_preps p, generate_series(1, 6) n;
INSERT INTO public.mistake_entries (user_id, source, source_ref, question_text)
SELECT id, 'quiz', 'sentetik:' || row_number() OVER (), 'Sentetik soru' FROM auth.users LIMIT 2;

INSERT INTO public.conversations (id, user_id) VALUES ('30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002');
INSERT INTO public.messages (conversation_id, role, content) VALUES ('30000000-0000-4000-8000-000000000001', 'user', 'Sentetik mesaj');

-- Satışta olmayan bir planın sahibi: plans tablosunun "elindeki plan" dalı ölçülsün.
INSERT INTO public.subscriptions (user_id, plan_id, status, current_period_end)
SELECT '00000000-0000-4000-8000-000000000003', (SELECT id FROM public.plans WHERE active = false ORDER BY id LIMIT 1), 'active', now() + interval '20 days'
 WHERE EXISTS (SELECT 1 FROM public.plans WHERE active = false);
INSERT INTO public.payments (user_id, beneficiary_user_id, merchant_oid, amount_try, plan_id, status)
SELECT '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'SENTETIK1', 59900,
       (SELECT id FROM public.plans WHERE active = true ORDER BY id LIMIT 1), 'paid';
COMMIT;
