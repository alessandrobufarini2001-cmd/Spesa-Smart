-- SpesaSmart: tabelle per login, dati privati e correzioni della community.
-- Come usarlo: in Supabase vai su "SQL Editor" -> "New query", incolla TUTTO questo file e premi "Run".

-- 1) I dati privati di ogni utente (lista, preferiti, carte, auto, citta). Ognuno vede SOLO la sua riga.
create table if not exists public.user_data (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;

drop policy if exists "user_data select own" on public.user_data;
drop policy if exists "user_data insert own" on public.user_data;
drop policy if exists "user_data update own" on public.user_data;
drop policy if exists "user_data delete own" on public.user_data;
create policy "user_data select own" on public.user_data for select to authenticated using (auth.uid() = user_id);
create policy "user_data insert own" on public.user_data for insert to authenticated with check (auth.uid() = user_id);
create policy "user_data update own" on public.user_data for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "user_data delete own" on public.user_data for delete to authenticated using (auth.uid() = user_id);

-- 2) Correzioni di prezzo fatte dagli utenti (visibili a tutti, scrivibili solo da chi ha fatto login)
create table if not exists public.corrections (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pkey         text not null check (char_length(pkey) between 1 and 200),
  chain        text not null check (char_length(chain) between 1 and 40),
  product_name text check (char_length(product_name) <= 200),
  price        numeric(8,2) not null check (price > 0 and price < 500),
  qty          numeric,
  unit         text check (unit in ('g','kg','ml','l','pz')),
  valid_to     date,
  note         text check (char_length(note) <= 200),
  created_at   timestamptz not null default now()
);
create index if not exists corrections_recent on public.corrections (created_at desc);
alter table public.corrections enable row level security;

drop policy if exists "corrections read" on public.corrections;
drop policy if exists "corrections insert own" on public.corrections;
drop policy if exists "corrections delete own" on public.corrections;
create policy "corrections read" on public.corrections for select to anon, authenticated using (true);
create policy "corrections insert own" on public.corrections for insert to authenticated with check (auth.uid() = user_id);
create policy "corrections delete own" on public.corrections for delete to authenticated using (auth.uid() = user_id);

-- 3) Conferme: altri utenti confermano che una correzione e' giusta (una sola conferma a testa)
create table if not exists public.correction_votes (
  correction_id bigint not null references public.corrections(id) on delete cascade,
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (correction_id, user_id)
);
alter table public.correction_votes enable row level security;
drop policy if exists "votes read" on public.correction_votes;
drop policy if exists "votes insert own" on public.correction_votes;
drop policy if exists "votes delete own" on public.correction_votes;
create policy "votes read" on public.correction_votes for select to anon, authenticated using (true);
-- non si puo confermare una propria correzione
create policy "votes insert own" on public.correction_votes for insert to authenticated
  with check (auth.uid() = user_id and not exists (select 1 from public.corrections c where c.id = correction_id and c.user_id = auth.uid()));
create policy "votes delete own" on public.correction_votes for delete to authenticated using (auth.uid() = user_id);

-- 4) Anti-abuso: al massimo 40 correzioni al giorno per utente
create or replace function public.limit_corrections() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.corrections where user_id = new.user_id and created_at > now() - interval '1 day') >= 40 then
    raise exception 'Troppe correzioni oggi: riprova domani';
  end if;
  return new;
end $$;
drop trigger if exists corrections_limit on public.corrections;
create trigger corrections_limit before insert on public.corrections for each row execute function public.limit_corrections();
