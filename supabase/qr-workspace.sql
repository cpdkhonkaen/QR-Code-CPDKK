begin;
create table qr_private.archived_opens(day text primary key, total bigint not null);
alter table qr_private.archived_opens enable row level security;
revoke all on qr_private.archived_opens from public,anon,authenticated;
create function qr_private.archive_opens() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into qr_private.archived_opens as a(day,total)
 select key,value::bigint from jsonb_each_text(old.daily) order by key
 on conflict(day) do update set total=a.total+excluded.total;
 return old;
end $$;
revoke all on function qr_private.archive_opens() from public,anon,authenticated;
create trigger qr_keep_opens after delete on public.qr_dynamic for each row execute function qr_private.archive_opens();
alter table public.qr_history alter column image_data drop not null,
 add column image_key uuid unique, add column folder_id uuid, add column trash_at timestamptz,
 add constraint qr_image_source check(num_nonnulls(image_key,image_data)=1),
 add constraint qr_live_star check(trash_at is null or star_slot is null);
alter table public.qr_dynamic add column trash_at timestamptz, add column was_active boolean,
 add constraint qr_disabled_trash check(trash_at is null or not active);
create table public.qr_folders(
 id uuid primary key default gen_random_uuid(), member_id uuid not null references public.qr_members(id),
 title text not null check(length(trim(title)) between 1 and 60),unique(member_id,title),unique(member_id,id));
alter table public.qr_folders enable row level security;
revoke all on public.qr_folders from public,anon,authenticated;
grant select,insert(member_id,title),update(title) on public.qr_folders to authenticated;
create policy qr_folders_own on public.qr_folders for all to authenticated using(
 member_id in (select id from public.qr_members where auth_id=(select auth.uid()) and active and deleted_at is null));
alter table public.qr_history add foreign key(member_id,folder_id) references public.qr_folders(member_id,id);
create index qr_history_folder on public.qr_history(member_id,folder_id,created_at desc);
grant insert(image_key,folder_id),update(folder_id) on public.qr_history to authenticated;
revoke delete on public.qr_history from authenticated;
create policy qr_visible_history on public.qr_history as restrictive for all to authenticated using (trash_at is null);
create policy qr_visible_link on public.qr_dynamic as restrictive for all to authenticated using (trash_at is null);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('qr-private-images','qr-private-images',false,4194304,array['image/png']);
create policy qr_png_add on storage.objects for insert to authenticated with check (
 bucket_id='qr-private-images' and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.]png$'
 and split_part(name,'/',1) in (select id::text from public.qr_members where auth_id=(select auth.uid()) and active and deleted_at is null));
create policy qr_png_read on storage.objects for select to authenticated using (
 bucket_id='qr-private-images' and exists(select 1 from public.qr_history h
 where storage.objects.name=h.member_id::text||'/'||h.image_key::text||'.png'));
create function qr_private.disposable(obj text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (public.can_manage_qr_logos() or exists(select 1 from public.qr_members where auth_id=auth.uid() and id::text=split_part(obj,'/',1)))
 and not exists(select 1 from public.qr_history h where h.image_key::text=split_part(split_part(obj,'/',2),'.',1)
 and (h.trash_at is null or h.trash_at>now()-interval '30 days'))
$$;
revoke all on function qr_private.disposable(text) from public,anon;
grant execute on function qr_private.disposable(text) to authenticated;
create policy qr_png_stale on storage.objects for select to authenticated using
 (bucket_id='qr-private-images' and created_at<now()-interval '1 day' and qr_private.disposable(name));
create policy qr_png_remove on storage.objects for delete to authenticated using
 (bucket_id='qr-private-images' and created_at<now()-interval '1 day' and qr_private.disposable(name));
create function qr_private.valid_destination() returns trigger language plpgsql set search_path='' as $$
declare host text:=lower(substring(new.target from '^https?://([^/:?#]+)'));
begin
 if host is null or host !~ '^[a-z0-9.-]+[.][a-z]{2,63}$' or host ~ '(^|[.])(localhost|local|internal|invalid|test|onion)$'
 or host in ('cpdkk.pages.dev','bit.ly','tinyurl.com','t.co','is.gd','shorturl.at','cutt.ly')
 or new.target ~* '^https?://cpdkhonkaen[.]github[.]io(:[0-9]+)?/QR-Code-CPDKK/(go[.]html|s)([/#?]|$)'
 or new.target ~* '[.](exe|scr|msi|bat|cmd|apk|ps1)([?#]|$)' then raise exception 'Unsafe destination' using errcode='PT422'; end if;
 return new;
end $$;
revoke all on function qr_private.valid_destination() from public,anon,authenticated;
create trigger qr_target_check before insert or update of target on public.qr_dynamic for each row execute function qr_private.valid_destination();
create or replace function qr_private.delete_short(link uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare code text;
begin
 select slug into code from public.qr_dynamic q where q.id=link and q.slug is not null and q.trash_at is null
 and auth.uid() is not null and (public.can_manage_qr_logos() or exists(select 1 from public.qr_members m where m.id=q.member_id and m.auth_id=auth.uid() and m.active and m.deleted_at is null)) for update;
 if not found then return false; end if;
 if exists(select 1 from public.qr_history h where h.star_slot is not null and (
 lower(split_part(split_part(h.destination_url,'#',1),'?',1)) in ('https://cpdkk.pages.dev/'||code,'https://cpdkk.pages.dev/'||code||'/')
 or lower(h.destination_url) in ('https://cpdkhonkaen.github.io/qr-code-cpdkk/s/?'||code,'https://cpdkhonkaen.github.io/qr-code-cpdkk/go.html#'||link::text))) then raise exception 'Starred' using errcode='PT409'; end if;
 update public.qr_dynamic set trash_at=now(),was_active=active,active=false where id=link;
 return true;
end $$;
create function qr_private.tools(op text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid; admin boolean; cutoff timestamptz:=now()-interval '30 days'; result jsonb;
begin
 select id into strict me from public.qr_members where auth_id=auth.uid() and active and deleted_at is null;
 admin:=coalesce(public.can_manage_qr_logos(),false);
 if op='profile' then
  if length(trim(coalesce(p->>'name',''))) not between 1 and 80 or length(trim(coalesce(p->>'job',''))) not between 1 and 120 or length(trim(coalesce(p->>'team',''))) not between 1 and 120 then raise exception 'Invalid profile'; end if;
  update public.qr_members set display_name=trim(p->>'name'),job_title=trim(p->>'job'),work_group=trim(p->>'team') where id=me;
 elsif op='trash' then
  update public.qr_history set trash_at=now() where member_id=me and id=(p->>'id')::uuid and trash_at is null and star_slot is null;
  return to_jsonb(found);
 elsif op='restore-history' then
  update public.qr_history set trash_at=null where member_id=me and id=(p->>'id')::uuid and trash_at>cutoff;
  return to_jsonb(found);
 elsif op='restore-link' then
  update public.qr_dynamic set trash_at=null, active=coalesce(was_active,false), was_active=null
  where (member_id=me or admin) and id=(p->>'id')::uuid and trash_at>cutoff and slug is not null;
  return to_jsonb(found);
 elsif op='bin' then
  select coalesce(jsonb_agg(items order by trash_at desc),'[]') into result from (
   select id,title,trash_at,trash_at+interval '30 days' as expires,null::text as slug from public.qr_history where member_id=me and trash_at>cutoff
   union all select id,title,trash_at,trash_at+interval '30 days',slug from public.qr_dynamic where (member_id=me or admin) and trash_at>cutoff
  ) items;
  return result;
 elsif op='maintenance' then
  delete from public.qr_history where trash_at<=cutoff and star_slot is null and (admin or member_id=me);
  delete from public.qr_dynamic where trash_at<=cutoff and slug is not null and (admin or member_id=me);
  return (select coalesce(jsonb_agg(name),'[]') from (select name from storage.objects where bucket_id='qr-private-images' and created_at<now()-interval '1 day' and qr_private.disposable(name) limit 100) x);
 elsif op='dashboard' and admin then
  return jsonb_build_object(
   'short',(select count(*) from public.qr_dynamic where slug is not null and trash_at is null),
   'dynamic',(select count(*) from public.qr_dynamic where slug is null and trash_at is null),
   'daily',(select coalesce(jsonb_object_agg(day,n),'{}') from (select day,sum(total) n from (
       select d.key as day,d.value::bigint as total from public.qr_dynamic q cross join lateral jsonb_each_text(q.daily) d
       union all select day,total from qr_private.archived_opens
   ) combined group by day) days),
   'top',(select coalesce(jsonb_agg(r),'[]') from (select title,slug,scans from public.qr_dynamic where trash_at is null order by scans desc,created_at desc limit 10) r));
 else raise exception 'Forbidden' using errcode='42501'; end if;
 return 'true'::jsonb;
end $$;
create function public.qr_tools(op text,p jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$ select qr_private.tools($1,$2) $$;
revoke all on function qr_private.tools(text,jsonb),public.qr_tools(text,jsonb) from public,anon;
grant execute on function qr_private.tools(text,jsonb),public.qr_tools(text,jsonb) to authenticated;
create or replace function qr_private.history_cleanup(yr int, mo int, preview_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 t0 timestamptz; t1 timestamptz; ids uuid[]; kept bigint; removed bigint:=0; signature text;
begin
 if auth.uid() is null or public.can_manage_qr_logos() is not true then raise exception 'Forbidden' using errcode='42501'; end if;
 if yr is null or mo is null or yr not between 2000 and 9998 or mo not between 0 and 12 then raise exception 'Invalid period'; end if;
 t0:=make_timestamptz(yr,greatest(mo,1),1,0,0,0,'Asia/Bangkok');
 t1:=((t0 at time zone 'Asia/Bangkok')+case when mo=0 then interval '1 year' else interval '1 month' end) at time zone 'Asia/Bangkok';
 select coalesce(array_agg(id order by id) filter(where star_slot is null),'{}'::uuid[]),
 count(*) filter(where star_slot is not null) into ids,kept
 from public.qr_history where trash_at is null and created_at>=t0 and created_at<t1;
 signature:=md5(yr::text||':'||mo::text||':'||array_to_string(ids,','));
 if preview_key is not null then
  if preview_key<>signature then raise exception 'Preview changed' using errcode='PT409'; end if;
  update public.qr_history set trash_at=now() where trash_at is null and id=any(ids) and created_at>=t0 and created_at<t1 and star_slot is null;
  get diagnostics removed=row_count;
  if removed<>cardinality(ids) then raise exception 'Preview changed' using errcode='PT409'; end if;
 end if;
 return jsonb_build_object('eligible',cardinality(ids),'protected',kept,'removed',removed,'preview_key',signature);
end $$;
notify pgrst,'reload schema';
commit;
select exists(select 1 from storage.buckets where id='qr-private-images' and not public) as private_bucket, has_function_privilege('anon','public.qr_tools(text,jsonb)','EXECUTE') as guest,has_function_privilege('authenticated','public.qr_tools(text,jsonb)','EXECUTE') as member;
