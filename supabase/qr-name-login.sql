begin;
create function public.qr_name_match(p_name text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('taken',count(*)>0,
    'email',case when count(*)=1 and bool_and(active) then min(email) end,
    'id',case when count(*)=1 and bool_and(active) then min(auth_id::text) end)
  from public.qr_members
  where auth_id is not null and deleted_at is null
    and lower(trim(regexp_replace(display_name,'[[:space:]]+',' ','g')))
      = lower(trim(regexp_replace(p_name,'[[:space:]]+',' ','g')));
$$;
revoke all on function public.qr_name_match(text) from public,anon,authenticated;
grant execute on function public.qr_name_match(text) to service_role;
commit;
