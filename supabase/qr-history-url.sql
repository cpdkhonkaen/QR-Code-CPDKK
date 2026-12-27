begin;
alter table public.qr_history add column destination_url text check (destination_url is null or (kind='url' and octet_length(destination_url) between 1 and 8192));
grant insert(destination_url) on public.qr_history to anon;
commit;
