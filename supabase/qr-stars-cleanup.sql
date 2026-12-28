begin;
alter table public.qr_history add column star_slot smallint check (star_slot between 1 and 20);
create unique index qr_history_star_slot on public.qr_history(member_id,star_slot) where star_slot is not null;
create index qr_history_period on public.qr_history(created_at);
grant select(star_slot),update(star_slot) on public.qr_history to authenticated;
create policy qr_preserve_stars on public.qr_history as restrictive for delete to authenticated using(star_slot is null);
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
 from public.qr_history where created_at>=t0 and created_at<t1;
 signature:=md5(yr::text||':'||mo::text||':'||array_to_string(ids,','));
 if preview_key is not null then
  if preview_key<>signature then raise exception 'Preview changed' using errcode='PT409'; end if;
  delete from public.qr_history where id=any(ids) and created_at>=t0 and created_at<t1 and star_slot is null;
  get diagnostics removed=row_count;
  if removed<>cardinality(ids) then raise exception 'Preview changed' using errcode='PT409'; end if;
 end if;
 return jsonb_build_object('eligible',cardinality(ids),'protected',kept,'removed',removed,'preview_key',signature);
end $$;
create or replace function public.qr_history_cleanup(yr int,mo int,preview_key text)
returns jsonb language sql security invoker set search_path='' as $$
 select qr_private.history_cleanup(yr,mo,preview_key)
$$;
revoke all on function qr_private.history_cleanup(int,int,text),public.qr_history_cleanup(int,int,text) from public,anon,authenticated;
grant execute on function qr_private.history_cleanup(int,int,text),public.qr_history_cleanup(int,int,text) to authenticated;
commit;
