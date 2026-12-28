begin;
create or replace function qr_private.delete_qr_account(member uuid, expected_email text)
returns boolean language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if auth.uid() is null or public.can_manage_qr_logos() is not true then raise exception 'Forbidden'; end if;
 select u.id into strict target from public.qr_members m join auth.users u on m.auth_id=u.id
 where m.id=member and m.email=expected_email and u.email=m.email and u.id<>auth.uid()
 and u.raw_user_meta_data ? 'qr_name' and u.deleted_at is null for update of u,m;
 update public.qr_dynamic set active=false where member_id=member;
 update public.qr_members set active=false,deleted_at=now(),auth_id=null,email=null,
 display_name='Deleted member',job_title=null,work_group=null where id=member;
 delete from auth.users where id=target;
 if not found then raise exception 'Account not deleted'; end if;
 return true;
end $$;
create or replace function public.qr_delete_account(member uuid,expected_email text)
returns boolean language sql security invoker set search_path='' as $$
 select qr_private.delete_qr_account(member,expected_email)
$$;
revoke all on function qr_private.delete_qr_account(uuid,text),public.qr_delete_account(uuid,text) from public,anon,authenticated;
grant execute on function qr_private.delete_qr_account(uuid,text),public.qr_delete_account(uuid,text) to authenticated;
commit;
