alter table public.requests
  add column if not exists closed_at timestamptz;

update public.requests
set closed_at = coalesce(closed_at, updated_at, created_at)
where status = 'Closed' and closed_at is null;

create or replace function public.set_requests_closed_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'Closed' then
    if new.closed_at is null then
      new.closed_at = now();
    end if;
  else
    new.closed_at = null;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_requests_closed_at on public.requests;

create trigger trg_requests_closed_at
before insert or update of status on public.requests
for each row
execute function public.set_requests_closed_at();
