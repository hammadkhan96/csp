-- Ensure request_comments/comments can be read/inserted by authenticated users
-- when the related request belongs to them.

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'request_comments'
  ) then
    execute 'alter table public.request_comments enable row level security';

    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'request_comments'
        and policyname = ''Authenticated users can view own request comments''
    ) then
      execute $policy$
        create policy "Authenticated users can view own request comments"
          on public.request_comments
          for select
          to authenticated
          using (
            exists (
              select 1
              from public.requests r
              where r.id = request_comments.request_id
                and (r.created_by = auth.uid() or r.created_by_user_id = auth.uid())
            )
          )
      $policy$;
    end if;

    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'request_comments'
        and policyname = ''Authenticated users can insert own request comments''
    ) then
      execute $policy$
        create policy "Authenticated users can insert own request comments"
          on public.request_comments
          for insert
          to authenticated
          with check (
            exists (
              select 1
              from public.requests r
              where r.id = request_comments.request_id
                and (r.created_by = auth.uid() or r.created_by_user_id = auth.uid())
            )
          )
      $policy$;
    end if;
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'comments'
  ) then
    execute 'alter table public.comments enable row level security';

    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'comments'
        and policyname = ''Authenticated users can view own comments''
    ) then
      execute $policy$
        create policy "Authenticated users can view own comments"
          on public.comments
          for select
          to authenticated
          using (
            exists (
              select 1
              from public.requests r
              where r.id = comments.request_id
                and (r.created_by = auth.uid() or r.created_by_user_id = auth.uid())
            )
          )
      $policy$;
    end if;

    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'comments'
        and policyname = ''Authenticated users can insert own comments''
    ) then
      execute $policy$
        create policy "Authenticated users can insert own comments"
          on public.comments
          for insert
          to authenticated
          with check (
            exists (
              select 1
              from public.requests r
              where r.id = comments.request_id
                and (r.created_by = auth.uid() or r.created_by_user_id = auth.uid())
            )
          )
      $policy$;
    end if;
  end if;
end $$;
