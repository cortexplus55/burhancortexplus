-- K094 / 8.10. Salt okunur. Güvenilir search_path ile, işlem başına tek satır.
-- Önce tüm yaşam döngüsünü grupla. Bir işlemin kredisini iki döneme bölüp sayma.
-- Tahminler fatura, düşülen kredi de satış değil. Kimliği belirsiz satırlar birbirine bağlanmaz.
with events as (
  select user_id, reservation_id,
    case when reservation_id is not null then 'r:' || reservation_id::text
         when action_code = 'REALTIME_VOICE' and metering->>'operation' is not null
           then 'v:' || (metering->>'operation')
         when metering->>'operation' is not null then 'o:' || (metering->>'operation')
         else 'e:' || id::text end as op,
    created_at, action_code, metering->>'response' as response,
    coalesce(metering->>'basis', 'unverified') as basis,
    coalesce(metering->>'outcome', 'unknown') as outcome,
    case when metering->>'measurement' = 'unknown' or cost_usd_estimate < 0
      then null else cost_usd_estimate end as usd
  from ai_usage_events where action_code <> 'REALTIME_VOICE_TRIAL'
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
    bool_or(outcome = 'completed' and basis = 'reservation') as has_completion
  from events group by user_id, op, reservation_id
), refunds as (
  select user_id, reference_id, sum(amount) as amount,
    bool_and(amount >= 0 and delta = amount) as valid
  from credit_ledger where entry_type = 'refund' group by user_id, reference_id
), debits as (
  select d.user_id,
    case when r.id is not null then 'r:' || r.id::text
      when d.action_code = 'REALTIME_VOICE_MINUTE' and d.feature_key = 'live_voice_minute'
        then 'v:' || encode(sha256(convert_to(d.user_id::text || ':' || (d.metadata->>'session'),'UTF8')),'hex') end as op,
    case when d.metadata->>'exempt' = 'true' then
      case when d.metadata->>'nominal_cost' ~ '^[0-9]{1,10}$' then (d.metadata->>'nominal_cost')::bigint end
      else d.amount end as nominal,
    d.metadata->>'exempt' = 'true' as exempt,
    d.amount, d.deducted_from_period, d.deducted_from_bonus, coalesce(f.amount, 0) as returned,
    d.amount >= 0 and d.delta = -d.amount and d.deducted_from_period >= 0 and d.deducted_from_bonus >= 0
      and d.amount = d.deducted_from_period + d.deducted_from_bonus and coalesce(f.valid,true)
      and coalesce(f.amount,0) <= d.amount and (r.id is null or r.amount = d.amount) as valid
  from credit_ledger d
  left join credit_reservations r on r.user_id = d.user_id and r.id = d.reference_id
    and r.ledger_key = d.idempotency_key and r.action_code = d.action_code
  left join refunds f on f.user_id = d.user_id and f.reference_id = d.id
  where d.entry_type = 'debit'
), credits as (
  select user_id, op, bool_and(valid is true) as valid, bool_or(exempt) as exempt,
    case when count(nominal) = count(*) then sum(nominal) end as nominal,
    sum(amount) as debited, sum(deducted_from_period) as period_credits,
    sum(deducted_from_bonus) as bonus_credits, sum(returned) as returned
  from debits where op is not null group by user_id, op
)
select encode(sha256(convert_to(c.user_id::text || ':' || c.op,'UTF8')),'hex') as operation,
  c.first_event, c.last_event, c.actions, c.bases, c.components, c.traced_responses,
  c.unknown_components, c.known_usd, c.estimate_usd, c.failed_components, c.failed_known_usd,
  c.cancelled_components, c.cancelled_known_usd, c.unknown_outcome,
  r.status as reservation_status, l.nominal, l.debited, l.period_credits, l.bonus_credits, l.returned,
  case when l.valid then l.debited - l.returned end as net_credits,
  case when l.valid is false then 'review'
       when l.exempt then 'exempt'
       when l.debited > 0 and l.returned = l.debited then 'refunded'
       when l.debited > 0 then 'credit_debit'
       when l.debited = 0 then 'zero_unverified'
       when c.bases = array['gift'] then 'gift'
       when c.bases = array['free'] then 'free'
       else 'unverified' end as funding,
  -- Birleşik işlemin sayacı, üretilen her parçanın veya öğrenciye teslimin kanıtı değildir.
  coalesce(r.status = 'committed' and l.valid and l.debited > 0 and l.returned = 0
    and c.has_completion and c.unknown_components = 0, false) as budgeted_completion
from costs c
left join credits l on l.user_id = c.user_id and l.op = c.op
left join credit_reservations r on r.user_id = c.user_id and r.id = c.reservation_id;
