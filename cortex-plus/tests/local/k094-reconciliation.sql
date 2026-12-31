-- Yalnız boş, geçici PostgreSQL. Yerel ham örnek: psql -X -v query="$(cat docs/k094-mutabakat.sql)" -f tests/local/k094-reconciliation.sql
\set ON_ERROR_STOP on
begin;
set local search_path = pg_temp, pg_catalog;
create temp table ai_usage_events (
  id uuid default gen_random_uuid(), user_id text, reservation_id text, action_code text, metering jsonb,
  model text default 'synthetic', tokens_in integer default 1, tokens_out integer default 0,
  cost_usd_estimate numeric, created_at timestamptz default now()
);
create temp table credit_reservations (
  id text, user_id text, action_code text, amount integer, ledger_key text, status text
);
create temp table credit_ledger (
  id text, user_id text, entry_type text, action_code text, feature_key text, idempotency_key text,
  reference_id text, amount integer, delta integer, deducted_from_period integer, deducted_from_bonus integer, metadata jsonb
);
insert into credit_reservations values
  ('r1','a','PDF',5,'k1','committed'),('r2','a','AUDIO',7,'k2','refunded'),
  ('r3','a','LESSON',0,'k3','committed'),('r4','a','PDF',5,'k4','pending');
insert into credit_ledger values
  ('d1','a','debit','PDF','file','k1','r1',5,-5,2,3,'{}'),
  ('d2','a','debit','AUDIO','audio','k2','r2',7,-7,7,0,'{}'),
  ('f','a','refund','AUDIO','audio','f2','d2',7,7,7,0,'{}'),
  ('d3','a','debit','LESSON','course','k3','r3',0,0,0,0,'{"exempt":true,"nominal_cost":8}'),
  ('d4','a','debit','PDF','file','k4','r4',5,-5,5,0,'{}'),
  ('m1','a','debit','REALTIME_VOICE_MINUTE','live_voice_minute','live_voice:s:min:1',null,15,-15,15,0,'{"session":"s","minute":1}'),
  ('m2','a','debit','REALTIME_VOICE_MINUTE','live_voice_minute','live_voice:s:min:2',null,15,-15,0,15,'{"session":"s","minute":2}');
insert into ai_usage_events(user_id,reservation_id,action_code,metering,cost_usd_estimate) values
  ('a','r1','OCR','{"outcome":"failed","basis":"reservation","response":"a1"}',0.05),
  ('a','r1','OCR','{"outcome":"completed","basis":"reservation","response":"a2"}',0.15),
  ('a','r1','EMBED','{"outcome":"completed","basis":"reservation","response":"a3"}',0.01),
  ('b','r1','OTHER','{"outcome":"completed","basis":"reservation"}',0.10),
  ('a','r2','AUDIO','{"outcome":"cancelled","basis":"reservation"}',0.12),
  ('a','r3','LESSON','{"outcome":"completed","basis":"reservation"}',0.09),
  ('a','r4','PENDING','{"outcome":"completed","basis":"reservation"}',0.07),
  ('a',null,'OLD',null,null),
  ('a',null,'PREP','{"basis":"preparation","operation":"prep"}',0.01),
  ('a',null,'PREP','{"basis":"preparation","operation":"prep","measurement":"unknown"}',null),
  ('a',null,'REALTIME_VOICE_TRIAL',null,0);
insert into ai_usage_events(user_id,action_code,model,metering,cost_usd_estimate)
select u,'REALTIME_VOICE','gpt-realtime-2.1-mini'||suffix,jsonb_build_object('unit',unit,'basis',case when u='a' then 'voice_meter' else 'gift' end,
  'operation',encode(sha256(convert_to(u || ':s','UTF8')),'hex'),'outcome','completed','response','pair'),cost
from (values ('a'),('b')) users(u) cross join (values ('','tokens',0.02),('-audio','audio_tokens',0.08)) costs(suffix,unit,cost);
-- Aynı hesap ve oturum benzeri etiketle bile hediye ve QA ücretli dakikaya yazılmasın.
insert into ai_usage_events(user_id,reservation_id,action_code,metering,cost_usd_estimate)
select 'a','r1','REALTIME_VOICE',jsonb_build_object('basis',basis,'scope',scope,
  'operation',encode(sha256(convert_to('a:s','UTF8')),'hex'),'outcome','completed'),.03
from (values ('gift','application'),('reservation','qa'),('technical','application'),('free','application')) x(basis,scope);
insert into ai_usage_events(user_id,action_code,tokens_in,cost_usd_estimate) values ('a','ZERO_UNKNOWN',0,0);
insert into credit_ledger values
  ('m3','a','debit','REALTIME_VOICE_MINUTE','live_voice_minute','live_voice:other:min:3',null,15,-15,15,0,'{"session":"s","minute":3}');
alter table credit_ledger add column created_at timestamptz default now();
create temp table actual as
:query
do $$
begin
  assert (select count(*) = 14 and sum(components) = 19 and sum(unknown_components) = 3 from actual where components > 0);
  assert (select count(*)=15 and count(distinct operation)=15 from actual);
  assert (select count(*)=1 from actual where reconciliation='unlinked_debit' and funding='review'
    and estimate_usd is null and net_credits is null and not budgeted_completion);
  assert (select count(*) = 1 and sum(debited) = 5 and sum(period_credits) = 2 and sum(bonus_credits) = 3
    and sum(estimate_usd) = .21 and sum(failed_known_usd) = .05 from actual where budgeted_completion);
  assert exists(select from actual where funding='refunded' and net_credits=0 and cancelled_known_usd=.12);
  assert exists(select from actual where funding='exempt' and nominal=8 and debited=0 and not budgeted_completion);
  assert exists(select from actual where actions=array['PENDING'] and reservation_status='pending' and not budgeted_completion);
  assert exists(select from actual where actions=array['OTHER'] and net_credits is null and not budgeted_completion);
  assert exists(select from actual where actions=array['PREP'] and known_usd=.01 and estimate_usd is null);
  assert exists(select from actual where actions=array['OLD'] and estimate_usd is null);
  assert exists(select from actual where funding='gift' and estimate_usd=.1 and net_credits is null);
  assert exists(select from actual where actions=array['REALTIME_VOICE'] and net_credits=30 and voice_minutes=2
    and estimate_usd=.10 and traced_responses=1 and components=2
    and items @> '[{"unit":"tokens"},{"unit":"audio_tokens"}]'::jsonb);
  assert (select count(*)=4 from actual where funding in ('gift','free','technical','qa')
    and estimate_usd=.03 and net_credits is null and not budgeted_completion);
  assert (select bool_and(provider_invoice_usd is null and jsonb_array_length(items)=components) from actual);
  assert exists(select from actual where actions=array['ZERO_UNKNOWN'] and estimate_usd is null);
end $$;
select actions, funding, components, known_usd, estimate_usd, nominal, net_credits, budgeted_completion from actual order by actions;
savepoint only_podcast;
-- Bu kesinti eski yazıcı provasından bağımsız. Başka hesapta aynı başvuru
-- ve aynı hesapta farklı başvuru olsa da bu işlemin kullanım olayı yok.
insert into credit_reservations values
  ('p15','a','PODCAST_GENERATE',15,'episode15','committed'),
  ('p-ok','a','PODCAST_GENERATE',15,'played','committed'),
  ('p-back','a','PODCAST_GENERATE',15,'back','refunded');
insert into credit_ledger values
  ('episode-debit','a','debit','PODCAST_GENERATE','podcast','episode15','p15',15,-15,15,0,'{}'),
  ('played-debit','a','debit','PODCAST_GENERATE','podcast','played','p-ok',15,-15,10,5,'{}'),
  ('back-debit','a','debit','PODCAST_GENERATE','podcast','back','p-back',15,-15,15,0,'{}'),
  ('back-refund','a','refund','PODCAST_GENERATE','podcast','refund:back','back-debit',15,15,15,0,'{}'),
  ('other-refund','b','refund','PODCAST_GENERATE','podcast','refund:episode15','episode-debit',15,15,15,0,'{}');
insert into ai_usage_events(user_id,reservation_id,action_code,metering,cost_usd_estimate) values
  ('b','p15','PODCAST_GENERATE','{"outcome":"completed","basis":"reservation"}',.11),
  ('a','p-other','PODCAST_GENERATE','{"outcome":"completed","basis":"reservation"}',.13),
  ('a','p-ok','PODCAST_GENERATE','{"outcome":"completed","basis":"reservation"}',.02),
  ('a','p-ok','TTS','{"outcome":"completed","basis":"reservation"}',.03),
  ('a','p-back','PODCAST_GENERATE','{"outcome":"completed","basis":"reservation"}',.04);
create temp table podcast_report as
:query
do $$
begin
  assert (select count(*)=20 and count(distinct operation)=20 and sum(components)=24 from podcast_report);
  assert (select count(*)=1 from podcast_report where operation=encode(sha256(convert_to('a:r:p15','UTF8')),'hex')
    and reconciliation='credit_only' and reservation_status='committed' and funding='credit_debit'
    and first_debit is not null and first_event is null and last_event is null
    and nominal=15 and debited=15 and returned=0 and net_credits=15 and components=0 and items='[]'::jsonb
    and known_usd is null and estimate_usd is null and provider_invoice_usd is null and not budgeted_completion);
  assert (select count(*)=2 and sum(estimate_usd)=.24 and count(debited)=0
    from podcast_report where actions=array['PODCAST_GENERATE'] and reconciliation='usage_only');
  assert (select count(*)=1 from podcast_report where actions=array['PODCAST_GENERATE','TTS']
    and reconciliation='matched' and net_credits=15 and components=2 and estimate_usd=.05 and budgeted_completion);
  assert (select count(*)=1 from podcast_report where actions=array['PODCAST_GENERATE']
    and funding='refunded' and reconciliation='matched' and net_credits=0 and returned=15
    and estimate_usd=.04 and not budgeted_completion);
  assert (select count(*)=5 and sum(debited)=45 and sum(returned)=15 and sum(net_credits)=30
    and bool_and(delivery_status='unverified') from podcast_report where 'PODCAST_GENERATE'=any(actions));
  assert (select count(*)=4 from podcast_report where funding in ('gift','free','technical','qa')
    and reconciliation='usage_only' and estimate_usd=.03 and net_credits is null);
end $$;
select reconciliation, funding, components, estimate_usd, debited, returned, net_credits, budgeted_completion,
  delivery_status from podcast_report where 'PODCAST_GENERATE'=any(actions) order by reconciliation,funding,estimate_usd;
-- Aynı hesap, tutar ve kesinti kimliği yeterli değil. İade anahtarı da eşleşmeli.
update credit_ledger set idempotency_key='refund:other' where id='back-refund';
create temp table broken as
:query
do $$
begin
  assert exists(select from broken where reservation_status='refunded' and funding='review'
    and actions=array['PODCAST_GENERATE'] and estimate_usd=.04 and returned is null
    and net_credits is null and not budgeted_completion);
end $$;
rollback to only_podcast;
-- Önceki şemada iz yok. Kredi bağını, başarıyı veya sesi uydurma.
alter table ai_usage_events drop column metering;
create temp table legacy as
:query
do $$
begin
  assert (select sum(components)=19 and not bool_or(budgeted_completion) and bool_and(provider_invoice_usd is null) from legacy);
  assert not exists(select from legacy where voice_minutes > 0);
end $$;
rollback;
