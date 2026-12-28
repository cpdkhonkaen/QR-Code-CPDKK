begin;
create table qr_private.exports (
 event_id uuid primary key,
 created_at timestamptz not null default now(),
 signed_in boolean not null,
 kind text not null check(kind in ('url','text','wifi','phone','email','promptpay')),
 format text not null check(format in ('png','svg'))
);
create index qr_exports_time on qr_private.exports(created_at desc,event_id desc);
alter table qr_private.exports enable row level security;
revoke all on qr_private.exports from public,anon,authenticated;

alter table public.qr_history add column export_key uuid;
grant insert(export_key) on public.qr_history to authenticated;
create function qr_private.track_saved() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into qr_private.exports values(coalesce(new.export_key,new.id),new.created_at,true,new.kind,new.format)
 on conflict do nothing;
 return new;
end $$;
revoke all on function qr_private.track_saved() from public,anon,authenticated;
create trigger qr_save_stat after insert on public.qr_history for each row execute function qr_private.track_saved();
insert into qr_private.exports select id,created_at,true,kind,format from public.qr_history;

create function qr_private.record_export(event_key uuid,qr_kind text,file_type text) returns void
language sql security definer set search_path='' as $$
 insert into qr_private.exports(event_id,signed_in,kind,format)
 values(event_key,auth.uid() is not null,qr_kind,file_type) on conflict do nothing
$$;
create function public.qr_record_export(event_key uuid,qr_kind text,file_type text) returns void
language sql security invoker set search_path='' as $$
 select qr_private.record_export(event_key,qr_kind,file_type)
$$;
revoke all on function qr_private.record_export(uuid,text,text),public.qr_record_export(uuid,text,text) from public,anon,authenticated;
grant execute on function qr_private.record_export(uuid,text,text),public.qr_record_export(uuid,text,text) to anon,authenticated;

create function qr_private.export_report(yr int,mo int,skip_rows int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t0 timestamptz; t1 timestamptz; result jsonb;
-- Two verified legacy member exports were removed before tracking. Their dates are unknown.
 prior_members int:=2;
begin
 if auth.uid() is null or public.can_manage_qr_logos() is not true then raise exception 'Forbidden' using errcode='42501'; end if;
 if yr>0 then
  prior_members:=0;
  t0:=make_timestamptz(yr,greatest(mo,1),1,0,0,0,'Asia/Bangkok');
  t1:=((t0 at time zone 'Asia/Bangkok')+case when mo=0 then interval '1 year' else interval '1 month' end) at time zone 'Asia/Bangkok';
 end if;
 with events as (
  select created_at,signed_in,kind,format,event_id from qr_private.exports
  where t0 is null or (created_at>=t0 and created_at<t1)
 )
 select jsonb_build_object('members',count(*) filter(where signed_in)+prior_members,
 'guests',count(*) filter(where not signed_in),'prior',prior_members,
 'records',(select coalesce(jsonb_agg(page),'[]'::jsonb) from (
 select created_at,signed_in,kind,format from events order by created_at desc,event_id desc limit 20 offset greatest(skip_rows,0)
 ) page)) into result from events;
 return result;
end $$;
create function public.qr_export_report(yr int,mo int,skip_rows int) returns jsonb
language sql stable security invoker set search_path='' as $$
 select qr_private.export_report(yr,mo,skip_rows)
$$;
revoke all on function qr_private.export_report(int,int,int),public.qr_export_report(int,int,int) from public,anon,authenticated;
grant execute on function qr_private.export_report(int,int,int),public.qr_export_report(int,int,int) to authenticated;
commit;
