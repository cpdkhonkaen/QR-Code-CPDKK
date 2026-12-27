-- Apply after qr-dynamic.sql. Only initial enrollment activates the account.
begin;
alter table public.qr_members add column job_title text, add column work_group text;
grant select(job_title,work_group) on public.qr_members to authenticated;
create or replace function qr_private.enroll() returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); mail text; mid uuid; meta jsonb;
begin
 select email,raw_user_meta_data into strict mail,meta from auth.users where id=u and email_confirmed_at is not null and email is not null and deleted_at is null;
 insert into public.qr_members(auth_id,email,display_name,job_title,work_group,key_hash,active)
 values(u,mail,left(coalesce(nullif(trim(meta->>'qr_name'),''),mail),80),
 left(nullif(trim(meta->>'qr_job'),''),120),left(nullif(trim(meta->>'qr_group'),''),120),
 encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),true)
 on conflict(auth_id) do update set email=excluded.email returning id into mid;
 return mid;
end $$;
commit;
