-- Fleet register database. Run once in the Supabase SQL editor.

-- Who may sign in. Add a row for each staff email, or allow a whole domain.
create table if not exists public.allowed_domains (domain text primary key);
create table if not exists public.allowed_emails (email text primary key, is_admin boolean not null default false, name text);
insert into public.allowed_domains(domain) values ('completeconstruction.co.nz') on conflict do nothing;

-- Every record the app keeps: one row per document, addressed by path like 'jobs/abc'.
create table if not exists public.docs (
  path text primary key,
  coll text not null,
  data jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index if not exists docs_coll on public.docs(coll);

-- Uploaded files (photos, signatures, sheets). The files themselves live in the private 'assets' bucket.
create table if not exists public.assets (
  id text primary key,
  content_type text,
  name text,
  created_at timestamptz not null default now(),
  created_by uuid
);

-- Who may use the app.
create or replace function public.fleet_allowed() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((auth.jwt()->>'email') is not null and (
    exists(select 1 from allowed_emails where lower(email) = lower(auth.jwt()->>'email'))
    or exists(select 1 from allowed_domains where lower(domain) = lower(split_part(auth.jwt()->>'email','@',2)))
  ), false)
$$;
create or replace function public.fleet_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(exists(select 1 from allowed_emails where lower(email) = lower(auth.jwt()->>'email') and is_admin), false)
$$;

-- Keep version and timestamps honest whatever the browser sends.
create or replace function public.docs_stamp() returns trigger language plpgsql as $$
begin
  new.coll := regexp_replace(new.path, '/[^/]+$', '');
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then new.version := old.version + 1; else new.version := 1; end if;
  return new;
end $$;
drop trigger if exists docs_stamp on public.docs;
create trigger docs_stamp before insert or update on public.docs for each row execute function public.docs_stamp();

alter table public.docs enable row level security;
alter table public.assets enable row level security;
alter table public.allowed_emails enable row level security;
alter table public.allowed_domains enable row level security;

drop policy if exists docs_read on public.docs;
create policy docs_read on public.docs for select to authenticated using (fleet_allowed());

-- Anyone allowed can write ordinary records. Users, access, invites and settings are admin only,
-- except a person's own members/<id> row and their own data/users/<id>/... rows.
drop policy if exists docs_write on public.docs;
create policy docs_write on public.docs for all to authenticated
  using (fleet_allowed() and (
    fleet_admin()
    or split_part(path,'/',1) not in ('members','access','invites','settings','data')
    or path = 'members/' || auth.uid()::text
    or path like 'data/users/' || auth.uid()::text || '/%'))
  with check (fleet_allowed() and (
    fleet_admin()
    or split_part(path,'/',1) not in ('members','access','invites','settings','data')
    or path = 'members/' || auth.uid()::text
    or path like 'data/users/' || auth.uid()::text || '/%'));

drop policy if exists assets_rw on public.assets;
create policy assets_rw on public.assets for all to authenticated using (fleet_allowed()) with check (fleet_allowed());

drop policy if exists allowed_read on public.allowed_emails;
create policy allowed_read on public.allowed_emails for select to authenticated using (fleet_allowed());
drop policy if exists allowed_admin on public.allowed_emails;
create policy allowed_admin on public.allowed_emails for all to authenticated using (fleet_admin()) with check (fleet_admin());

-- Names and emails of people who have signed in, for the Users tab.
create table if not exists public.profiles (id uuid primary key, email text, name text, last_seen timestamptz default now());
alter table public.profiles enable row level security;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (fleet_allowed());
drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Live updates.
alter publication supabase_realtime add table public.docs;

-- Private file storage.
insert into storage.buckets (id, name, public, file_size_limit) values ('assets','assets', false, 26214400) on conflict (id) do nothing;
drop policy if exists assets_obj_read on storage.objects;
create policy assets_obj_read on storage.objects for select to authenticated using (bucket_id = 'assets' and public.fleet_allowed());
drop policy if exists assets_obj_write on storage.objects;
create policy assets_obj_write on storage.objects for insert to authenticated with check (bucket_id = 'assets' and public.fleet_allowed());
