begin;
create table qr_private.used_slugs(slug text primary key);
alter table qr_private.used_slugs enable row level security;
revoke all on qr_private.used_slugs from public, anon, authenticated;
create function qr_private.reserve_slug() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into qr_private.used_slugs values (new.slug);
  return new;
end $$;
revoke all on function qr_private.reserve_slug() from public, anon, authenticated;
create trigger qr_reserve_slug after insert on public.qr_dynamic
  for each row when (new.slug is not null) execute function qr_private.reserve_slug();
insert into qr_private.used_slugs select slug from public.qr_dynamic where slug is not null;
create function qr_private.delete_short(link uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
  delete from public.qr_dynamic q where q.id=link and q.slug is not null
    and auth.uid() is not null and (public.can_manage_qr_logos() or exists (
      select 1 from public.qr_members m where m.id=q.member_id and m.auth_id=auth.uid() and m.active and m.deleted_at is null));
  return found;
end $$;
create function public.qr_delete_short(link uuid) returns boolean language sql security invoker set search_path='' as $$
  select qr_private.delete_short($1)
$$;
revoke all on function qr_private.delete_short(uuid), public.qr_delete_short(uuid) from public, anon;
grant execute on function qr_private.delete_short(uuid), public.qr_delete_short(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
select has_function_privilege('anon','public.qr_delete_short(uuid)','execute') as guest,
  has_function_privilege('authenticated','public.qr_delete_short(uuid)','execute') as member;
