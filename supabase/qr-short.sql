begin;
alter table public.qr_dynamic add column slug text unique
  check (slug ~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$');
grant insert(slug) on public.qr_dynamic to authenticated;
create function qr_private.short_destination(slug text) returns text
language sql security definer set search_path='' as $$
  select qr_private.resolve_dynamic(q.id) from public.qr_dynamic q where q.slug=$1
$$;
create function public.qr_short_resolve(slug text) returns text
language sql security invoker set search_path='' as $$
  select qr_private.short_destination($1)
$$;
revoke all on function qr_private.short_destination(text), public.qr_short_resolve(text) from public;
grant execute on function qr_private.short_destination(text), public.qr_short_resolve(text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
select public.qr_short_resolve('') is null as missing_link,
  has_column_privilege('authenticated','public.qr_dynamic','slug','INSERT') as member_insert,
  has_column_privilege('anon','public.qr_dynamic','slug','INSERT') as guest_insert;
