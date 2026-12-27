begin;
alter table public.qr_members add column deleted_at timestamptz,
 add constraint qr_trashed_members_inactive check (deleted_at is null or not active);
grant select(deleted_at), update(deleted_at) on public.qr_members to authenticated;
commit;
