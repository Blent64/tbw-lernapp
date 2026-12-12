-- Prüfungsergebnisse: lesen nur angemeldete Nutzer der App, schreiben nur Verwalter (app_admins).
-- Einmal im Supabase-SQL-Editor ausführen. Vorher unten DEINE@EMAIL.DE durch die eigene Login-E-Mail ersetzen.

create table if not exists public.pruefungsergebnisse (
  id bigint generated always as identity primary key,
  vorname text not null,
  jahr text not null,
  fach text not null,
  punkte numeric,
  erstellt timestamptz not null default now()
);

create table if not exists public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

alter table public.pruefungsergebnisse enable row level security;
alter table public.app_admins enable row level security;

revoke all on public.pruefungsergebnisse from anon;
revoke all on public.app_admins from anon;
grant select, insert, update, delete on public.pruefungsergebnisse to authenticated;
grant select on public.app_admins to authenticated;

drop policy if exists "verwalter sieht sich" on public.app_admins;
create policy "verwalter sieht sich" on public.app_admins
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "angemeldete lesen" on public.pruefungsergebnisse;
create policy "angemeldete lesen" on public.pruefungsergebnisse
  for select to authenticated using (true);

drop policy if exists "verwalter schreibt" on public.pruefungsergebnisse;
create policy "verwalter schreibt" on public.pruefungsergebnisse
  for all to authenticated
  using (exists (select 1 from public.app_admins a where a.user_id = auth.uid()))
  with check (exists (select 1 from public.app_admins a where a.user_id = auth.uid()));

-- Dich selbst als Verwalter eintragen:
insert into public.app_admins (user_id)
select id from auth.users where email = 'DEINE@EMAIL.DE'
on conflict do nothing;

-- Ergänzung (Dez. 2026): frühere Punktzahlen merken, wenn eine Prüfung wiederholt wurde
alter table public.pruefungsergebnisse add column if not exists verlauf jsonb not null default '[]'::jsonb;
