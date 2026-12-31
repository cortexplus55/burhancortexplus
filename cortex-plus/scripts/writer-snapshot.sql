-- K097 / 10.10. Read-only after fencing old ingress and draining old workers.
-- No names, questions, amounts or operation IDs leave this check. Any error is STOP.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL row_security = off;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
WITH required(rel, name, fn) AS (
  VALUES
    ('public.credit_reservations'::regclass, 'reject_legacy_studio_podcast', 'public.reject_legacy_studio_podcast()'::regprocedure),
    ('public.credit_reservations', 'reject_closed_studio_podcast', 'public.reject_closed_studio_podcast()'),
    ('public.practice_exams', 'check_first_exam_start', 'public.guard_first_exam_start()'),
    ('public.practice_exam_attempts', 'protect_exam_handoff', 'public.guard_legacy_exam_write()')
), old_jobs AS (
  SELECT id, user_id, status, amount, ledger_key
  FROM public.credit_reservations
  WHERE action_code='PODCAST_GENERATE' AND idempotency_key LIKE 'studio-podcast:%'
    AND idempotency_key NOT LIKE 'studio-podcast:request:%'
), debits AS (
  SELECT id, user_id, idempotency_key, reference_id, amount, delta
  FROM public.credit_ledger
  WHERE entry_type='debit' AND action_code='PODCAST_GENERATE'
    AND idempotency_key ~ '^(mk:|mk2:[^:]+:[0-9]+:)?studio-podcast:'
    AND idempotency_key !~ '^(mk:|mk2:[^:]+:[0-9]+:)?studio-podcast:request:'
), pairs AS (
  -- #945 used unrelated random IDs for debit and episode. Never infer a
  -- delivery from a similar title, amount, user or timestamp. Include orphans.
  SELECT r.status, r.amount, d.id AS debit, d.user_id, d.idempotency_key
  FROM old_jobs r FULL JOIN debits d ON d.user_id=r.user_id AND d.reference_id=r.id
    AND d.idempotency_key=r.ledger_key AND d.amount=r.amount AND d.delta=-r.amount
)
SELECT jsonb_build_object(
  'guards', NOT EXISTS (
    SELECT FROM required r WHERE NOT EXISTS (
      SELECT FROM pg_catalog.pg_trigger t WHERE t.tgrelid=r.rel AND t.tgname=r.name
        AND t.tgfoid=r.fn AND t.tgenabled IN ('O','A') AND NOT t.tgisinternal
    )
  ),
  'pendingLegacy', (SELECT count(*) FROM old_jobs WHERE status='pending'),
  'unresolvedLegacy', (
    SELECT count(*) FROM pairs p WHERE p.status IS DISTINCT FROM 'pending'
      AND NOT (p.status IS NOT DISTINCT FROM 'refunded' AND p.amount > 0 AND p.debit IS NOT NULL AND
        (SELECT count(*)=1 AND bool_and(f.idempotency_key IS NOT DISTINCT FROM 'refund:'||p.idempotency_key
          AND f.action_code IS NOT DISTINCT FROM 'PODCAST_GENERATE' AND f.delta=p.amount AND f.amount IS NOT DISTINCT FROM p.amount)
         FROM public.credit_ledger f WHERE f.entry_type='refund' AND f.user_id=p.user_id AND f.reference_id=p.debit))
  ),
  'openLegacyExams', (
    SELECT count(*) FROM public.practice_exams e WHERE e.started_at IS NOT NULL
      AND NOT EXISTS (SELECT FROM public.exam_handoffs h WHERE h.exam_id=e.id AND h.user_id=e.user_id)
      AND NOT EXISTS (SELECT FROM public.practice_exam_attempts a
        WHERE a.exam_id=e.id AND a.user_id=e.user_id AND a.completed_at IS NOT NULL)
  )
) AS writer_snapshot;
COMMIT;
