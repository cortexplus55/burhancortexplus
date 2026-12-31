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
  SELECT id, user_id, status, amount, free_spent, ledger_key, idempotency_key, action_code
  FROM public.credit_reservations
  WHERE idempotency_key LIKE 'studio-podcast:%'
    AND idempotency_key NOT LIKE 'studio-podcast:request:%'
), linked AS (
  -- Do not prefilter by owner, action or prefix alone. A broken link or a
  -- differently named debit pointing at a legacy reservation is also evidence.
  SELECT id, user_id, entry_type, action_code, idempotency_key, reference_id, amount, delta,
    regexp_replace(idempotency_key, '^(refund:)?(mk:|mk2:[^:]+:[0-9]+:)?', '') AS source_key
  FROM public.credit_ledger
  WHERE reference_id IN (SELECT id FROM old_jobs)
    OR idempotency_key IN (SELECT ledger_key FROM old_jobs)
    OR (idempotency_key ~ '^(refund:)?(mk:|mk2:[^:]+:[0-9]+:)?studio-podcast:'
      AND idempotency_key !~ '^(refund:)?(mk:|mk2:[^:]+:[0-9]+:)?studio-podcast:request:')
), zero_jobs AS (
  -- Pre-ledger_key zero reservations may have zero-delta reserve/commit
  -- markers. A dangling pointer, any debit or an unexpected entry is unsafe.
  SELECT r.id FROM old_jobs r
  WHERE r.status='committed' AND r.amount=0 AND r.free_spent=0
    AND r.action_code='PODCAST_GENERATE' AND r.ledger_key IS NULL
    AND NOT EXISTS (
      SELECT FROM linked l WHERE
        (l.reference_id=r.id OR l.source_key=r.idempotency_key)
        AND (l.entry_type NOT IN ('reserve','commit') OR l.delta IS DISTINCT FROM 0
          OR coalesce(l.amount,0)<>0 OR l.reference_id IS DISTINCT FROM r.id
          OR (l.source_key IS NOT NULL AND l.source_key<>r.idempotency_key)
          OR l.user_id IS DISTINCT FROM r.user_id OR l.action_code IS DISTINCT FROM r.action_code)
    )
), debits AS (
  SELECT * FROM linked WHERE entry_type='debit'
), orphan_refunds AS (
  -- A refund not referenced by any debit must not disappear from the report.
  SELECT f.id FROM linked f WHERE f.entry_type='refund'
    AND NOT EXISTS (SELECT FROM debits d WHERE f.reference_id=d.id OR f.idempotency_key='refund:'||d.idempotency_key)
), pairs AS (
  -- #945 used unrelated random IDs for debit and episode. Never infer a
  -- delivery from a similar title, amount, user or timestamp. Include orphans.
  SELECT r.id AS reservation, r.status, r.amount, d.id AS debit, d.user_id, d.idempotency_key
  FROM old_jobs r FULL JOIN debits d ON d.user_id=r.user_id AND d.reference_id=r.id
    AND d.action_code=r.action_code AND r.action_code='PODCAST_GENERATE'
    AND d.idempotency_key=r.ledger_key AND d.amount=r.amount AND d.delta=-r.amount
), legacy_exams AS (
  -- Deadline is not a presence signal. #945 can save for DEADLINE_GRACE_SEC
  -- after the deadline. All categories use the same transaction timestamp.
  SELECT CASE
    WHEN e.deadline_at IS NULL OR NOT isfinite(e.deadline_at) OR NOT isfinite(e.started_at)
      OR e.deadline_at<=e.started_at OR e.started_at>now() OR e.duration_minutes=0 THEN 'unknown'
    WHEN e.deadline_at>now() THEN 'open'
    WHEN e.deadline_at>=now()-interval '120 seconds' THEN 'grace'
    ELSE 'expired' END AS phase
  FROM public.practice_exams e WHERE e.started_at IS NOT NULL
    AND NOT EXISTS (SELECT FROM public.exam_handoffs h WHERE h.exam_id=e.id AND h.user_id=e.user_id)
    AND NOT EXISTS (SELECT FROM public.practice_exam_attempts a
      WHERE a.exam_id=e.id AND a.user_id=e.user_id AND a.completed_at IS NOT NULL)
)
SELECT jsonb_build_object(
  'guards', NOT EXISTS (
    SELECT FROM required r WHERE NOT EXISTS (
      SELECT FROM pg_catalog.pg_trigger t WHERE t.tgrelid=r.rel AND t.tgname=r.name
        AND t.tgfoid=r.fn AND t.tgenabled IN ('O','A') AND NOT t.tgisinternal
    )
  ),
  'pendingLegacy', (SELECT count(*) FROM old_jobs WHERE status='pending'),
  'zeroCreditUnconfirmed', (SELECT count(*) FROM zero_jobs),
  'unresolvedLegacy', (
    SELECT count(*) + (SELECT count(*) FROM orphan_refunds)
    FROM pairs p WHERE p.status IS DISTINCT FROM 'pending'
      AND NOT EXISTS (SELECT FROM zero_jobs z WHERE z.id=p.reservation)
      AND (p.status='refunded' AND p.amount>0 AND p.debit IS NOT NULL AND
        (SELECT count(*)=1 AND bool_and(f.idempotency_key IS NOT DISTINCT FROM 'refund:'||p.idempotency_key
          AND f.reference_id IS NOT DISTINCT FROM p.debit AND f.user_id IS NOT DISTINCT FROM p.user_id
          AND f.action_code IS NOT DISTINCT FROM 'PODCAST_GENERATE'
          AND f.delta IS NOT DISTINCT FROM p.amount AND f.amount IS NOT DISTINCT FROM p.amount)
         FROM public.credit_ledger f WHERE f.entry_type='refund'
           AND (f.reference_id=p.debit OR f.idempotency_key='refund:'||p.idempotency_key))) IS NOT TRUE
  ),
  'unhandedLegacyExams', (SELECT count(*) FROM legacy_exams),
  'openLegacyExams', (SELECT count(*) FROM legacy_exams WHERE phase='open'),
  'graceLegacyExams', (SELECT count(*) FROM legacy_exams WHERE phase='grace'),
  'expiredLegacyExams', (SELECT count(*) FROM legacy_exams WHERE phase='expired'),
  'unknownLegacyDeadlines', (SELECT count(*) FROM legacy_exams WHERE phase='unknown')
) AS writer_snapshot;
COMMIT;
