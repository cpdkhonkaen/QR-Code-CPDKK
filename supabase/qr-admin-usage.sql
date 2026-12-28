begin;
create or replace function qr_private.usage_summary() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.can_manage_qr_logos() is not true then raise exception 'Forbidden' using errcode='42501'; end if;
 return (select jsonb_build_object(
 'as_of',now(),'database',(select sum(pg_database_size(datname)) from pg_catalog.pg_database),
 'storage',coalesce(sum(bytes),0),'logos',coalesce(sum(bytes) filter(where bucket_id='qr-brand-logos'),0),
 'logo_count',count(*) filter(where bucket_id='qr-brand-logos'),
 'history',pg_total_relation_size('public.qr_history'),
 'history_count',(select count(*) from public.qr_history),
 'dynamic_count',(select count(*) from public.qr_dynamic),
 'members',(select count(*) from public.qr_members where auth_id is not null and deleted_at is null))
 from (select bucket_id,(metadata->>'size')::bigint as bytes from storage.objects) files);
end $$;
create or replace function public.qr_admin_usage() returns jsonb language sql stable security invoker set search_path='' as $$ select qr_private.usage_summary() $$;
revoke all on function qr_private.usage_summary(),public.qr_admin_usage() from public,anon,authenticated;
grant execute on function qr_private.usage_summary(),public.qr_admin_usage() to authenticated;
commit;
