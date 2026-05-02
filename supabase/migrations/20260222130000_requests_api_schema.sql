alter table public.requests
  add column if not exists product text,
  add column if not exists type text,
  add column if not exists module text,
  add column if not exists created_by_user_id uuid,
  add column if not exists created_by_email text,
  add column if not exists regions text[],
  add column if not exists jira_issue_key text,
  add column if not exists jira_issue_url text,
  add column if not exists jira_status text;

update public.requests
set type = coalesce(type, request_type::text)
where type is null;

update public.requests
set module = coalesce(module, product_module::text)
where module is null;

update public.requests
set product = coalesce(product, module, product_module::text)
where product is null;

update public.requests
set created_by_user_id = coalesce(created_by_user_id, created_by)
where created_by_user_id is null and created_by is not null;

update public.requests
set regions = string_to_array(region::text, ',')
where regions is null and region is not null;

create table if not exists public.request_comments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.requests(id) on delete cascade not null,
  author_id uuid,
  author_user_id uuid,
  author_email text,
  author_name text,
  author_type text,
  body text not null,
  source text not null default 'portal',
  jira_comment_id text,
  created_at timestamptz default now()
);

alter table public.request_comments
  add column if not exists author_id uuid,
  add column if not exists author_user_id uuid,
  add column if not exists author_email text,
  add column if not exists source text not null default 'portal';
