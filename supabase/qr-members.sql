begin;
create table public.qr_members (
 id uuid primary key default gen_random_uuid(),
 display_name text not null check (length(trim(display_name)) between 1 and 80),
 key_hash text not null unique check (key_hash ~ '^[a-f0-9]{64}$'),
 active boolean not null default true,
 created_at timestamptz not null default now()
);
alter table public.qr_members enable row level security;
revoke all on public.qr_members from public,anon,authenticated;
grant select(id,display_name,active,created_at) on public.qr_members to anon,authenticated;
grant insert(display_name,key_hash),update(display_name,key_hash,active) on public.qr_members to authenticated;
create policy qr_owner_manage_members on public.qr_members for all to authenticated
 using ((select public.can_manage_qr_logos())) with check ((select public.can_manage_qr_logos()));
create policy qr_member_read_self on public.qr_members for select to anon using (
 active and key_hash=(select encode(sha256(convert_to(nullif(current_setting('request.headers',true)::json->>'x-qr-member',''),'UTF8')),'hex'))
);
create table public.qr_history (
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.qr_members(id),
 created_at timestamptz not null default now(),
 title text not null check (length(title) between 1 and 100),
 kind text not null check (kind in ('url','text','phone','wifi','promptpay','email')),
 format text not null check (format in ('png','svg')),
 image_data text not null check (octet_length(image_data) between 16 and 4194304 and left(image_data,22)='data:image/png;base64,')
);
create index qr_history_by_member on public.qr_history(member_id,created_at desc,id desc);
alter table public.qr_history enable row level security;
revoke all on public.qr_history from public,anon,authenticated;
grant select,delete,insert(member_id,title,kind,format,image_data) on public.qr_history to anon;
create policy qr_member_own_history on public.qr_history for all to anon using (
 member_id in (select id from public.qr_members where active)
) with check (member_id in (select id from public.qr_members where active));
commit;
