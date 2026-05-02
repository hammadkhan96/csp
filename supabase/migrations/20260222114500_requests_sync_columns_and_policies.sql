alter table public.requests
  add column if not exists created_by_user_id uuid,
  add column if not exists created_by_email text,
  add column if not exists regions text[],
  add column if not exists jira_sync_status text default 'PENDING',
  add column if not exists jira_error_message text;

update public.requests
set created_by_user_id = coalesce(created_by_user_id, created_by)
where created_by_user_id is null and created_by is not null;

update public.requests
set created_by_email = coalesce(created_by_email, p.email)
from public.profiles p
where public.requests.created_by = p.id
  and public.requests.created_by_email is null;

update public.requests
set regions = string_to_array(region, ',')
where regions is null
  and region is not null
  and length(trim(region)) > 0;

alter table public.requests enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'requests'
      and policyname = 'Authenticated users can insert own requests'
  ) then
    create policy "Authenticated users can insert own requests"
      on public.requests
      for insert
      to authenticated
      with check (
        created_by = auth.uid() or created_by_user_id = auth.uid()
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'requests'
      and policyname = 'Authenticated users can read own requests'
  ) then
    create policy "Authenticated users can read own requests"
      on public.requests
      for select
      to authenticated
      using (
        created_by = auth.uid() or created_by_user_id = auth.uid()
      );
  end if;
end $$;
