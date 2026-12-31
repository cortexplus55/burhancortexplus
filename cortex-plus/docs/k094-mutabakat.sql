-- K094 / 8.10. Salt okunur. Güvenilir search_path ile, işlem başına tek satır.
-- Önce tüm yaşam döngüsünü grupla. Bir işlemin kredisini iki döneme bölüp sayma.
-- Tahminler fatura, düşülen kredi de satış değil. Kimliği belirsiz satırlar birbirine bağlanmaz.
-- Eski şemada isteğe bağlı ölçüm alanı yoksa bağlantıyı tahmin etme.
with raw as (
  select e.id,e.user_id,e.reservation_id,e.action_code,e.model,e.created_at,
    e.tokens_in,e.tokens_out,e.cost_usd_estimate,to_jsonb(e)->'metering' as m
  from ai_usage_events e where action_code <> 'REALTIME_VOICE_TRIAL'
), tagged as (
  select *, coalesce(m->>'basis','unverified') as basis,
    case when m->>'scope' = 'qa' then 'qa' when m->>'scope' = 'application' then 'application' else 'unknown' end as scope,
    coalesce(m->>'outcome','unknown') as outcome
  from raw
), events as (
  select user_id, id, model, tokens_in, tokens_out, basis, scope, outcome, m,
    case when scope <> 'qa' and basis not in ('free','gift','preparation','technical') then reservation_id end as reservation_id,
    case when scope = 'qa' or basis in ('free','gift','preparation','technical')
           then scope || ':' || basis || ':' || coalesce(m->>'operation',id::text)
         when reservation_id is not null then 'r:' || reservation_id::text
         when action_code = 'REALTIME_VOICE' and basis = 'voice_meter' and m->>'operation' is not null
           then 'v:' || (m->>'operation')
         when m->>'operation' is not null then 'o:' || (m->>'operation')
         else 'e:' || id::text end as op,
    created_at, action_code, m->>'response' as response,
    case when m->>'measurement' = 'unknown' or m->>'price' = 'unknown' or cost_usd_estimate < 0
      or (coalesce(tokens_in,0) = 0 and coalesce(tokens_out,0) = 0)
      then null else cost_usd_estimate end as usd
  from tagged
), costs as (
  select user_id, op, reservation_id, min(created_at) as first_event, max(created_at) as last_event,
    array_agg(distinct action_code order by action_code) as actions,
    array_agg(distinct basis order by basis) as bases,
    count(*) as components, count(distinct response) as traced_responses,
    count(*) filter (where usd is null) as unknown_components,
    sum(usd) as known_usd, case when count(usd) = count(*) then sum(usd) end as estimate_usd,
    count(*) filter (where outcome = 'failed') as failed_components,
    sum(usd) filter (where outcome = 'failed') as failed_known_usd,
    count(*) filter (where outcome = 'cancelled') as cancelled_components,
    sum(usd) filter (where outcome = 'cancelled') as cancelled_known_usd,
    count(*) filter (where outcome = 'unknown') as unknown_outcome,
    bool_or(outcome = 'completed' and basis = 'reservation') as has_completion,
    -- Mahremiyetsiz satırlar. Aylık gideri olay zamanından, krediyi işlemden bir kez topla.
    jsonb_agg(jsonb_build_object(
      'utc',created_at at time zone 'UTC','scope',scope,'basis',basis,'action',action_code,
      'provider',coalesce(m->>'provider','unknown'),'model',model,'unit',coalesce(m->>'unit','unknown'),
      'stage',coalesce(m->>'stage','unknown'),'measurement',coalesce(m->>'measurement','unknown'),
      'input',tokens_in,'output',tokens_out,'outcome',outcome,'estimate_usd',usd,
      'identity',coalesce(m->>'identity','unknown'),'attempt',m->'attempt',
      'minute_at_start',m->'minuteAtStart','cached_input_subset',m->'cachedInput',
      'price',coalesce(m->>'price','unknown'),
      'context',case when m->>'operation' ~ '^[0-9a-f]{64}$' then m->>'operation' end,
      'turn',case when m->>'turn' ~ '^[0-9a-f]{64}$' then m->>'turn' end,
      'response',case when response ~ '^[0-9a-f]{64}$' then response end,
      'request',case when m->>'request' ~ '^[0-9a-f]{64}$' then m->>'request' end
    ) order by created_at,id) as items,
    bool_or(scope='qa') as qa
  from events group by user_id, op, reservation_id
), refunds as (
  select f.user_id, f.reference_id, sum(f.amount) as amount,
    -- Podcast için tek ve tam ters kayıt gerekir. Diğer işlemlerde (örn. soru
    -- iptali) aynı kesintinin birden fazla meşru kısmi iadesi olabilir.
    bool_and((f.amount >= 0 and f.delta = f.amount and
      (d.action_code is distinct from 'PODCAST_GENERATE' or
       (f.action_code = d.action_code and f.idempotency_key = 'refund:' || d.idempotency_key and f.amount = d.amount))
    ) is true) and (count(*) = 1 or bool_and(d.action_code is distinct from 'PODCAST_GENERATE')) as valid
  from credit_ledger f join credit_ledger d on d.id = f.reference_id and d.user_id = f.user_id
    and d.entry_type = 'debit'
  where f.entry_type = 'refund' group by f.user_id, f.reference_id
), debits as (
  select d.user_id, d.action_code, d.created_at, r.id as reservation_id,
    case when r.id is not null then 'r:' || r.id::text
      when d.action_code = 'REALTIME_VOICE_MINUTE' and d.feature_key = 'live_voice_minute'
        and d.metadata->>'minute' ~ '^[1-9][0-9]*$'
        and d.idempotency_key = 'live_voice:' || (d.metadata->>'session') || ':min:' || (d.metadata->>'minute')
        then 'v:' || encode(sha256(convert_to(d.user_id::text || ':' || (d.metadata->>'session'),'UTF8')),'hex')
      -- Hatalı kimliği başka bir rezervasyon veya ses oturumu ile birleştirme.
      else 'd:' || d.id::text end as op,
    case when d.action_code='REALTIME_VOICE_MINUTE' then d.metadata->>'minute' end as voice_minute,
    case when d.metadata->>'exempt' = 'true' then
      case when d.metadata->>'nominal_cost' ~ '^[0-9]{1,10}$' then (d.metadata->>'nominal_cost')::bigint end
      else d.amount end as nominal,
    d.metadata->>'exempt' = 'true' as exempt,
    d.amount, d.deducted_from_period, d.deducted_from_bonus, case when f.valid is not false then coalesce(f.amount, 0) end as returned,
    (d.action_code is distinct from 'PODCAST_GENERATE' or
      case when r.status = 'refunded' then coalesce(f.amount,0) = d.amount else f.amount is null end)
      and d.amount >= 0 and d.delta = -d.amount and d.deducted_from_period >= 0 and d.deducted_from_bonus >= 0
      and d.amount = d.deducted_from_period + d.deducted_from_bonus and coalesce(f.valid,true)
      and coalesce(f.amount,0) <= d.amount and (r.id is null or r.amount = d.amount) as valid
  from credit_ledger d
  left join credit_reservations r on r.user_id = d.user_id and r.id = d.reference_id
    and r.ledger_key = d.idempotency_key and r.action_code = d.action_code
  left join refunds f on f.user_id = d.user_id and f.reference_id = d.id
  where d.entry_type = 'debit'
), credits as (
  select user_id, op, reservation_id, min(created_at) as first_debit,
    array_agg(distinct action_code order by action_code) as actions,
    bool_and(valid is true) and op not like 'd:%' and (reservation_id is null or count(*) = 1)
      and count(voice_minute)=count(distinct voice_minute) as valid,
    count(distinct voice_minute) as voice_minutes, bool_or(exempt) as exempt,
    case when count(nominal) = count(*) then sum(nominal) end as nominal,
    sum(amount) as debited, sum(deducted_from_period) as period_credits,
    sum(deducted_from_bonus) as bonus_credits, case when count(returned) = count(*) then sum(returned) end as returned
  from debits group by user_id, op, reservation_id
)
select encode(sha256(convert_to(coalesce(c.user_id,l.user_id)::text || ':' || coalesce(c.op,l.op),'UTF8')),'hex') as operation,
  c.first_event, c.last_event, coalesce(c.actions,l.actions) as actions, coalesce(c.bases,'{}') as bases,
  coalesce(c.components,0) as components, coalesce(c.traced_responses,0) as traced_responses,
  coalesce(c.unknown_components,0) as unknown_components, c.known_usd, c.estimate_usd,
  coalesce(c.failed_components,0) as failed_components, c.failed_known_usd,
  coalesce(c.cancelled_components,0) as cancelled_components, c.cancelled_known_usd,
  coalesce(c.unknown_outcome,0) as unknown_outcome,
  r.status as reservation_status, l.nominal, l.debited, l.period_credits, l.bonus_credits, l.returned,
  case when l.valid then l.debited - l.returned end as net_credits,
  case when c.op is not null then l.voice_minutes end as voice_minutes,
  coalesce(c.items,'[]'::jsonb) as items, null::numeric as provider_invoice_usd,
  case when c.qa then 'qa'
       when l.valid is false then 'review'
       when l.exempt then 'exempt'
       when l.debited > 0 and l.returned = l.debited then 'refunded'
       when l.debited > 0 then 'credit_debit'
       when l.debited = 0 then 'zero_unverified'
       when c.bases = array['preparation'] then 'preparation'
       when c.bases = array['technical'] then 'technical'
       when c.bases = array['gift'] then 'gift'
       when c.bases = array['exempt'] then 'exempt'
       when c.bases = array['free'] then 'free'
       else 'unverified' end as funding,
  -- Birleşik işlemin sayacı, üretilen her parçanın veya öğrenciye teslimin kanıtı değildir.
  coalesce(r.status = 'committed' and l.valid and l.debited > 0 and l.returned = 0
    and c.has_completion and c.unknown_components = 0, false) as budgeted_completion,
  l.first_debit,
  case when l.op like 'd:%' then 'unlinked_debit'
       when c.op is null then 'credit_only'
       when l.op is null then 'usage_only'
       else 'matched' end as reconciliation,
  -- Teslim belgesi bu kaynaklarda bulunmaz. Tüketim de iade de teslimi ispatlamaz.
  'unverified'::text as delivery_status
from costs c
full join credits l on l.user_id = c.user_id and l.op = c.op
left join credit_reservations r on r.user_id = coalesce(c.user_id,l.user_id)
  and r.id = coalesce(c.reservation_id,l.reservation_id);
