alter table public.requests
  add column if not exists jira_issue_key text,
  add column if not exists jira_issue_url text,
  add column if not exists jira_status text;

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_enum e on t.oid = e.enumtypid
    where t.typname = 'request_status'
      and e.enumlabel = 'Waiting for Customer'
  ) then
    alter type public.request_status add value 'Waiting for Customer';
  end if;
end $$;

create table if not exists public.request_comments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  author_name text not null,
  author_type text not null check (author_type in ('portal_user', 'jira_agent')),
  body text not null,
  jira_comment_id text null,
  created_at timestamptz not null default now()
);

create index if not exists request_comments_request_id_idx
  on public.request_comments (request_id, created_at);

