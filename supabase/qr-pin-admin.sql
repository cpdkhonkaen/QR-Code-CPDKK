-- Run once before enabling immediate signup. Never rebind a pinned account.
do $migration$
declare
  office constant text := 'cpd.khonkaen@gmail.com';
  owner_id uuid;
begin
  select id into strict owner_id from auth.users
  where lower(email)=office and email_confirmed_at is not null
    and deleted_at is null and not is_anonymous;
  if position('::uuid' in pg_get_functiondef('public.can_manage_qr_logos()'::regprocedure)) > 0 then
    raise exception 'Review existing admin binding first';
  end if;
  execute format($definition$
    create or replace function public.can_manage_qr_logos()
    returns boolean language sql stable set search_path='' as $body$
      select coalesce((select auth.uid()) = %L::uuid,false)
        and coalesce((select auth.jwt())->>'is_anonymous','true') = 'false'
        and lower(coalesce((select auth.jwt())->>'email','')) = %L;
    $body$
  $definition$,owner_id,office);
end $migration$;
