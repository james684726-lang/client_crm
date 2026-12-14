-- Client desk database. Run this once in Supabase: SQL Editor -> New query -> paste -> Run.

-- One table holds every record: clients, history, projects, change requests,
-- daily updates, settings and synced calendar meetings.
create table if not exists public.docs (
  col        text        not null,               -- clients, calls, projects, changes, daily, settings, calevents
  id         text        not null,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);

-- Send full rows with delete events so every open screen updates live.
alter table public.docs replica identity full;

-- Only signed-in team members can read or change data.
grant select, insert, update, delete on table public.docs to authenticated;
revoke all on table public.docs from anon;
alter table public.docs enable row level security;

drop policy if exists "team read"   on public.docs;
drop policy if exists "team insert" on public.docs;
drop policy if exists "team update" on public.docs;
drop policy if exists "team delete" on public.docs;

create policy "team read"   on public.docs for select to authenticated using (true);
create policy "team insert" on public.docs for insert to authenticated with check (true);
create policy "team update" on public.docs for update to authenticated using (true) with check (true);
create policy "team delete" on public.docs for delete to authenticated using (true);

-- Live updates between teammates.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs'
  ) then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;
