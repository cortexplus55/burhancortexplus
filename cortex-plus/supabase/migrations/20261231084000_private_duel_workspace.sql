-- Özel düello çiftinin çalışma izinleri. Belge metni, kart içeriği ve yanıtlar kopyalanmaz.
-- Üyelik, iki yönlü engel ve kaynak sahipliği sunucuda her istekte tekrar doğrulanır.
create table if not exists public.duel_group_work (
  duel_id uuid not null references public.prep_duels(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  partner_tag text not null check (length(partner_tag) = 64),
  kind text not null check (kind in ('card','document','goal','practice')),
  revision uuid not null,
  source_version text check (length(source_version) = 64),
  card_id uuid references public.flashcards(id) on delete set null,
  document_id uuid references public.documents(id) on delete set null,
  amount integer,
  primary key (duel_id, member_id, kind),
  check ((card_id is null or (kind = 'card' and source_version is not null))
     and (document_id is null or (kind = 'document' and source_version is not null))),
  check (case kind
    when 'goal' then amount is not null and amount between 1 and 180 and source_version is null
    when 'practice' then amount is not null and amount between 0 and 7 and source_version is not null
    else amount is null end)
);
create index if not exists duel_group_work_member_idx on public.duel_group_work(member_id);
create index if not exists duel_group_work_card_idx on public.duel_group_work(card_id) where card_id is not null;
create index if not exists duel_group_work_document_idx on public.duel_group_work(document_id) where document_id is not null;
alter table public.duel_group_work enable row level security;
revoke all on public.duel_group_work from public, anon, authenticated;
grant select, insert, update on public.duel_group_work to service_role;
