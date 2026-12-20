-- HerdBook cloud database. Paste this into Supabase → SQL Editor → Run (once).
-- One table holds every record (animals, visits, ticks, vaccinations, settings) as JSON.
-- Row level security: a signed-in farm account can only see and change its own rows.

create table if not exists public.records (
  id         uuid primary key,
  owner      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text not null,
  data       jsonb not null,
  updated_at bigint not null,          -- when the record was last edited on a device (ms)
  deleted    boolean not null default false,
  server_ts  timestamptz not null default now()  -- when the server last received it (sync cursor)
);

create index if not exists records_owner_server_ts on public.records (owner, server_ts);

alter table public.records enable row level security;

drop policy if exists "read own records"   on public.records;
drop policy if exists "insert own records" on public.records;
drop policy if exists "update own records" on public.records;

create policy "read own records"   on public.records for select to authenticated using (owner = auth.uid());
create policy "insert own records" on public.records for insert to authenticated with check (owner = auth.uid());
create policy "update own records" on public.records for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
-- No delete policy: deletions are soft (deleted = true) so other devices learn about them.

grant select, insert, update on public.records to authenticated;

-- Newest edit wins: ignore an upload that is older than what the server already has,
-- and stamp the server time so other devices download the change.
create or replace function public.records_newest_wins() returns trigger
language plpgsql as $$
begin
  if new.updated_at < old.updated_at then
    return null;               -- keep the newer server copy
  end if;
  new.owner := old.owner;
  new.server_ts := now();
  return new;
end $$;

drop trigger if exists records_newest_wins on public.records;
create trigger records_newest_wins before update on public.records
  for each row execute function public.records_newest_wins();
