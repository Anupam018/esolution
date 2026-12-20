-- =====================================================================
--  E-Solution Point Tools  -  Supabase schema
--  Run once: Supabase Dashboard -> SQL Editor -> New query -> paste -> Run
--  Safe to re-run (uses IF NOT EXISTS / OR REPLACE / DROP POLICY IF EXISTS)
-- =====================================================================
--  The two tools save three JSON documents in the browser. Each one is
--  stored per signed-in user, as one row:
--     aop-agreement-generator-v1   PG Agreement form (group, dates, members...)
--     aop_poa_v1                   Power of Attorney details
--     rpset                        RP Remuneration settings
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- 1. current documents (one row per user per document) ------
create table if not exists public.app_documents (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null default auth.uid()
                          references auth.users (id) on delete cascade,
  doc_key     text        not null
              check (doc_key in ('aop-agreement-generator-v1', 'aop_poa_v1', 'rpset')),
  data        jsonb       not null check (jsonb_typeof(data) = 'object'),
  version     integer     not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, doc_key)
);

-- ---------- 2. automatic version history (last 30 per document) ------
create table if not exists public.app_documents_history (
  id          bigint generated always as identity primary key,
  user_id     uuid        not null references auth.users (id) on delete cascade,
  doc_key     text        not null,
  data        jsonb       not null,
  version     integer     not null,
  saved_at    timestamptz not null default now()
);

create index if not exists app_documents_history_lookup
  on public.app_documents_history (user_id, doc_key, saved_at desc);

-- ---------- 3. trigger: bump version, stamp time, keep old copy -------
create or replace function public.app_documents_before_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- nothing changed -> don't create a new version
  if new.data is not distinct from old.data then
    return old;
  end if;

  insert into public.app_documents_history (user_id, doc_key, data, version, saved_at)
  values (old.user_id, old.doc_key, old.data, old.version, old.updated_at);

  -- keep only the newest 30 old copies of this document
  delete from public.app_documents_history h
  where h.user_id = old.user_id
    and h.doc_key = old.doc_key
    and h.id not in (
      select id from public.app_documents_history
      where user_id = old.user_id and doc_key = old.doc_key
      order by saved_at desc, id desc
      limit 30
    );

  new.version    := old.version + 1;
  new.updated_at := now();
  new.user_id    := old.user_id;   -- owner can never be changed
  new.doc_key    := old.doc_key;
  return new;
end;
$$;

drop trigger if exists trg_app_documents_before_update on public.app_documents;
create trigger trg_app_documents_before_update
  before update on public.app_documents
  for each row execute function public.app_documents_before_update();

-- ---------- 4. Row Level Security: users only see their own rows ------
alter table public.app_documents         enable row level security;
alter table public.app_documents_history enable row level security;

drop policy if exists "own documents: select" on public.app_documents;
drop policy if exists "own documents: insert" on public.app_documents;
drop policy if exists "own documents: update" on public.app_documents;
drop policy if exists "own documents: delete" on public.app_documents;

create policy "own documents: select" on public.app_documents
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "own documents: insert" on public.app_documents
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own documents: update" on public.app_documents
  for update to authenticated using ((select auth.uid()) = user_id)
                              with check ((select auth.uid()) = user_id);
create policy "own documents: delete" on public.app_documents
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "own history: select" on public.app_documents_history;
create policy "own history: select" on public.app_documents_history
  for select to authenticated using ((select auth.uid()) = user_id);
-- (history rows are written only by the trigger above; users cannot edit them)

-- ---------- 5. permissions -------------------------------------------
revoke all on public.app_documents         from anon;
revoke all on public.app_documents_history from anon;
grant select, insert, update, delete on public.app_documents         to authenticated;
grant select                          on public.app_documents_history to authenticated;

-- ---------- 6. quick check (optional) --------------------------------
-- select * from public.app_documents;
