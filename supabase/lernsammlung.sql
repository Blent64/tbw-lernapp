-- Lernsammlung: PDFs und vorgemerkte Themen, nur für Mitglieder der App.
-- Einmal komplett im Supabase-SQL-Editor ausführen. Mehrfaches Ausführen schadet nicht.
-- Mitglied wird jedes Konto, das beim Ausführen schon besteht.

create table if not exists public.app_mitglieder (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.app_mitglieder enable row level security;
revoke all on public.app_mitglieder from anon, authenticated;

insert into public.app_mitglieder (user_id)
select id from auth.users
on conflict do nothing;

create or replace function public.app_ist_mitglied() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.app_mitglieder m where m.user_id = auth.uid()) $$;

create or replace function public.app_ist_verwalter() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.app_admins a where a.user_id = auth.uid()) $$;

revoke all on function public.app_ist_mitglied() from public, anon;
revoke all on function public.app_ist_verwalter() from public, anon;
grant execute on function public.app_ist_mitglied() to authenticated;
grant execute on function public.app_ist_verwalter() to authenticated;

-- Verzeichnis der PDFs (die erste ist die Mutter-PDF)
create table if not exists public.lern_pdfs (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 120),
  pfad text not null unique,
  seiten int not null check (seiten > 0),
  mutter boolean not null default false,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt timestamptz not null default now()
);
create unique index if not exists lern_pdfs_eine_mutter on public.lern_pdfs (mutter) where mutter;

-- Vorgemerkte Themen
create table if not exists public.lernthemen (
  id bigint generated always as identity primary key,
  thema text not null check (char_length(thema) between 1 and 200),
  bereich text not null default 'Noch zuordnen' check (char_length(bereich) <= 60),
  notiz text not null default '' check (char_length(notiz) <= 4000),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt timestamptz not null default now()
);

alter table public.lern_pdfs enable row level security;
alter table public.lernthemen enable row level security;
revoke all on public.lern_pdfs, public.lernthemen from anon, authenticated;
grant select, insert, delete on public.lern_pdfs, public.lernthemen to authenticated;

drop policy if exists "mitglieder lesen" on public.lern_pdfs;
create policy "mitglieder lesen" on public.lern_pdfs
  for select to authenticated using (public.app_ist_mitglied());
drop policy if exists "mitglieder ergaenzen" on public.lern_pdfs;
create policy "mitglieder ergaenzen" on public.lern_pdfs
  for insert to authenticated
  with check (public.app_ist_mitglied() and user_id = auth.uid() and (not mutter or public.app_ist_verwalter()));
drop policy if exists "eigene loeschen" on public.lern_pdfs;
create policy "eigene loeschen" on public.lern_pdfs
  for delete to authenticated
  using (public.app_ist_verwalter() or (public.app_ist_mitglied() and user_id = auth.uid()));

drop policy if exists "mitglieder lesen" on public.lernthemen;
create policy "mitglieder lesen" on public.lernthemen
  for select to authenticated using (public.app_ist_mitglied());
drop policy if exists "mitglieder ergaenzen" on public.lernthemen;
create policy "mitglieder ergaenzen" on public.lernthemen
  for insert to authenticated with check (public.app_ist_mitglied() and user_id = auth.uid());
drop policy if exists "eigene loeschen" on public.lernthemen;
create policy "eigene loeschen" on public.lernthemen
  for delete to authenticated
  using (public.app_ist_verwalter() or (public.app_ist_mitglied() and user_id = auth.uid()));

-- Privater Dateispeicher: nur PDF, höchstens 50 MB je Datei
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lernsammlung', 'lernsammlung', false, 52428800, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = 52428800, allowed_mime_types = array['application/pdf'];

drop policy if exists "lernsammlung lesen" on storage.objects;
create policy "lernsammlung lesen" on storage.objects
  for select to authenticated
  using (bucket_id = 'lernsammlung' and public.app_ist_mitglied());
drop policy if exists "lernsammlung hochladen" on storage.objects;
create policy "lernsammlung hochladen" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'lernsammlung' and public.app_ist_mitglied());
drop policy if exists "lernsammlung loeschen" on storage.objects;
create policy "lernsammlung loeschen" on storage.objects
  for delete to authenticated
  using (bucket_id = 'lernsammlung'
    and (public.app_ist_verwalter() or (public.app_ist_mitglied() and owner_id = auth.uid()::text)));

-- Kontrolle: Diese Konten haben Zugriff auf die Lernsammlung
select u.email as mitglied, (a.user_id is not null) as verwalter
from public.app_mitglieder m
join auth.users u on u.id = m.user_id
left join public.app_admins a on a.user_id = m.user_id
order by u.email;
