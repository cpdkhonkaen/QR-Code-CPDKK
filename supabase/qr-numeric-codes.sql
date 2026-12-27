begin;
create schema qr_private;
revoke all on schema qr_private from public, anon, authenticated;
grant usage on schema qr_private to anon;
create table qr_private.sessions (
 digest text primary key, member_id uuid not null, version text not null, expires timestamptz not null
);
create table qr_private.attempts (slot bigint primary key, hits int not null);
revoke all on qr_private.sessions, qr_private.attempts from public,anon,authenticated;
create function qr_private.login(pin text) returns text language plpgsql security definer set search_path='' as $$
declare
 slot_id bigint := floor(extract(epoch from clock_timestamp())/60);
 total int;
 acct public.qr_members;
 secret text;
begin
 if auth.uid() is not null or pin is null or pin !~ '^[0-9]{5,12}$' then return 'invalid'; end if;
 insert into qr_private.attempts as a values(slot_id,1)
 on conflict(slot) do update set hits=a.hits+1 returning hits into total;
 if total>5 then return 'wait'; end if;
 delete from qr_private.attempts where slot<slot_id-1;
 select * into acct from public.qr_members where active and key_hash=encode(sha256(convert_to(pin,'UTF8')),'hex');
 if not found then return 'invalid'; end if;
 update qr_private.attempts set hits=hits-1 where slot=slot_id;
 delete from qr_private.sessions where expires<=now();
 secret:=gen_random_uuid()::text || gen_random_uuid()::text;
 insert into qr_private.sessions values(encode(sha256(convert_to(secret,'UTF8')),'hex'),acct.id,acct.key_hash,now()+interval '8 hours');
 return secret;
end $$;
create function public.qr_member_login(pin text) returns text language sql volatile security invoker set search_path='' as $$
 select qr_private.login(pin)
$$;
create function qr_private.self_id() returns uuid language sql stable security definer set search_path='' as $$
 select m.id from qr_private.sessions s join public.qr_members m on m.id=s.member_id and s.version=m.key_hash
 where auth.uid() is null and m.active and s.expires>now()
 and s.digest=encode(sha256(convert_to(current_setting('request.headers',true)::json->>'x-qr-member','UTF8')),'hex')
$$;
revoke execute on function qr_private.login(text),public.qr_member_login(text),qr_private.self_id() from public,anon,authenticated;
grant execute on function qr_private.login(text),public.qr_member_login(text),qr_private.self_id() to anon;
alter policy qr_member_read_self on public.qr_members using (
 active and (id=(select qr_private.self_id()) or key_hash=(select case when k ~ '^QR-[A-Za-z0-9_-]{32}$' then encode(sha256(convert_to(k,'UTF8')),'hex') end from (select current_setting('request.headers',true)::json->>'x-qr-member' as k) h))
);
alter table qr_private.sessions enable row level security;
alter table qr_private.attempts enable row level security;
commit;
