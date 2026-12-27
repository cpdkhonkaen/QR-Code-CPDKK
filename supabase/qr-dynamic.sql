begin;
alter table public.qr_members add column auth_id uuid unique references auth.users(id) on delete set null,
 add column email text;
grant select(auth_id,email) on public.qr_members to authenticated;
create policy qr_email_self on public.qr_members for select to authenticated using(auth_id=(select auth.uid()));
create policy qr_no_email_pin on public.qr_members as restrictive for select to anon using(email is null);

grant usage on schema qr_private to authenticated;
create function qr_private.enroll() returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); mail text; mid uuid;
begin
 select email into strict mail from auth.users where id=u and email_confirmed_at is not null and email is not null and deleted_at is null;
 insert into public.qr_members(auth_id,email,display_name,key_hash,active)
 values(u,mail,left(mail,80),encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),coalesce(public.can_manage_qr_logos(),false))
 on conflict(auth_id) do update set email=excluded.email,
 active=case when qr_members.email<>excluded.email then false else qr_members.active end returning id into mid;
 return mid;
end $$;
create function public.qr_enroll() returns uuid language sql security invoker set search_path='' as $$ select qr_private.enroll() $$;

create function qr_private.migrate_member(legacy uuid,recipient uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.can_manage_qr_logos() is not true then raise exception 'Forbidden'; end if;
 update public.qr_members set active=false,deleted_at=now() where id=legacy and email is null and deleted_at is null;
 if not found then raise exception 'Invalid legacy account'; end if;
 update public.qr_members set active=true where id=recipient and auth_id is not null and deleted_at is null;
 if not found then raise exception 'Invalid recipient'; end if;
 update public.qr_history set member_id=recipient where member_id=legacy;
end $$;
create function public.qr_migrate_member(legacy uuid,recipient uuid) returns void language sql security invoker set search_path='' as $$ select qr_private.migrate_member(legacy,recipient) $$;
revoke all on function qr_private.enroll(),public.qr_enroll(),qr_private.migrate_member(uuid,uuid),public.qr_migrate_member(uuid,uuid) from public,anon,authenticated;
grant execute on function qr_private.enroll(),public.qr_enroll(),qr_private.migrate_member(uuid,uuid),public.qr_migrate_member(uuid,uuid) to authenticated;

grant select,delete,insert(member_id,title,kind,format,image_data,destination_url) on public.qr_history to authenticated;
create policy qr_email_history on public.qr_history for all to authenticated using(
 member_id in (select id from public.qr_members where auth_id=(select auth.uid()) and active and deleted_at is null));

create table public.qr_dynamic(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.qr_members(id),
 title text not null check(length(trim(title)) between 1 and 120),
 target text not null check(length(target)<=8192 and target ~ '^https?://[a-zA-Z0-9.-]+(:[0-9]+)?([/?#][^[:space:]]*)?$'),
 active boolean not null default true, starts_at timestamptz, ends_at timestamptz,
 created_at timestamptz not null default now(), scans bigint not null default 0,
 daily jsonb not null default '{}', edits jsonb not null default '[]',
 check(ends_at>starts_at)
);
create index qr_dynamic_member_idx on public.qr_dynamic(member_id);
alter table public.qr_dynamic enable row level security;
revoke all on public.qr_dynamic from public,anon,authenticated;
grant select,insert(member_id,title,target,starts_at,ends_at),update(title,target,starts_at,ends_at,active) on public.qr_dynamic to authenticated;
create policy qr_dynamic_owner on public.qr_dynamic for all to authenticated using(
 member_id in (select id from public.qr_members where auth_id=(select auth.uid()) and active and deleted_at is null));
create policy qr_dynamic_admin_read on public.qr_dynamic for select to authenticated using((select public.can_manage_qr_logos()));
create policy qr_dynamic_admin_edit on public.qr_dynamic for update to authenticated using((select public.can_manage_qr_logos()));
create function qr_private.log_target() returns trigger language plpgsql set search_path='' as $$
begin
 if new.target<>old.target then new.edits=jsonb_build_array(jsonb_build_object('at',now(),'from',old.target,'to',new.target))||old.edits; end if;
 return new;
end $$;
revoke all on function qr_private.log_target() from public,anon,authenticated;
create trigger qr_target_log before update of target on public.qr_dynamic for each row execute function qr_private.log_target();

create function qr_private.resolve_dynamic(link uuid) returns text language plpgsql security definer set search_path='' as $$
declare d text:=to_char(now() at time zone 'Asia/Bangkok','YYYY-MM-DD'); dest text;
begin
 update public.qr_dynamic q set scans=scans+1,daily=jsonb_set(daily,array[d],to_jsonb(coalesce((daily->>d)::bigint,0)+1))
 where q.id=link and q.active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now())
 and exists(select 1 from public.qr_members m where m.id=q.member_id and m.auth_id is not null and m.active and m.deleted_at is null)
 returning target into dest;
 return dest;
end $$;
create function public.qr_resolve(link uuid) returns text language sql security invoker set search_path='' as $$ select qr_private.resolve_dynamic(link) $$;
revoke all on function qr_private.resolve_dynamic(uuid),public.qr_resolve(uuid) from public,anon,authenticated;
grant execute on function qr_private.resolve_dynamic(uuid),public.qr_resolve(uuid) to anon;
commit;
