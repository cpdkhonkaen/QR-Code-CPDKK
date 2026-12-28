begin;
revoke all privileges on public.qr_history,public.qr_members from anon;
revoke insert(display_name,key_hash),update(key_hash) on public.qr_members from authenticated;
revoke execute on function public.qr_member_login(text),qr_private.login(text),qr_private.self_id() from anon,authenticated,public;
revoke execute on function public.qr_migrate_member(uuid,uuid),qr_private.migrate_member(uuid,uuid) from authenticated,anon,public;
commit;
