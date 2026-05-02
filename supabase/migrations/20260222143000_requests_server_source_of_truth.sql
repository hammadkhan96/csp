-- Ensure requests/request_comments schema for server-driven API.

create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  created_by uuid not null,
  title text not null,
  request_type text not null,
  priority text not null,
  module text,
  product text not null,
  platform text not null,
  environment text not null,
  regions text[] null,
  description text not null,
  status text not null default 'Open',
  created_by_email text,
  created_by_name text,
  jira_issue_key text null,
  jira_issue_url text null,
  jira_status text null
);

alter table public.requests
  add column if not exists created_by uuid,
  add column if not exists title text,
  add column if not exists request_type text,
  add column if not exists priority text,
  add column if not exists module text,
  add column if not exists product text,
  add column if not exists platform text,
  add column if not exists environment text,
  add column if not exists regions text[],
  add column if not exists description text,
  add column if not exists status text,
  add column if not exists created_by_email text,
  add column if not exists created_by_name text,
  add column if not exists jira_issue_key text,
  add column if not exists jira_issue_url text,
  add column if not exists jira_status text,
  add column if not exists created_at timestamptz default now();

create table if not exists public.request_comments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  request_id uuid references public.requests(id) on delete cascade,
  author_id uuid not null,
  author_name text,
  message text,
  body text not null,
  source text not null default 'portal',
  jira_comment_id text
);

alter table public.request_comments
  add column if not exists request_id uuid,
  add column if not exists author_id uuid,
  add column if not exists author_name text,
  add column if not exists message text,
  add column if not exists body text,
  add column if not exists source text not null default 'portal',
  add column if not exists jira_comment_id text,
  add column if not exists created_at timestamptz default now();

alter table public.requests enable row level security;
alter table public.request_comments enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'requests' and policyname = 'Users can select own requests'
  ) then
    create policy "Users can select own requests"
      on public.requests
      for select
      to authenticated
      using (created_by = auth.uid());
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'requests' and policyname = 'Users can insert own requests'
  ) then
    create policy "Users can insert own requests"
      on public.requests
      for insert
      to authenticated
      with check (created_by = auth.uid());
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'requests' and policyname = 'Users can update own requests'
  ) then
    create policy "Users can update own requests"
      on public.requests
      for update
      to authenticated
      using (created_by = auth.uid())
      with check (created_by = auth.uid());
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'request_comments' and policyname = 'Users can select comments for own requests'
  ) then
    create policy "Users can select comments for own requests"
      on public.request_comments
      for select
      to authenticated
      using (
        exists (
          select 1 from public.requests r
          where r.id = request_comments.request_id
            and r.created_by = auth.uid()
        )
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'request_comments' and policyname = 'Users can insert comments for own requests'
  ) then
    create policy "Users can insert comments for own requests"
      on public.request_comments
      for insert
      to authenticated
      with check (
        author_id = auth.uid()
        and exists (
          select 1 from public.requests r
          where r.id = request_comments.request_id
            and r.created_by = auth.uid()
        )
      );
  end if;
end $$;
