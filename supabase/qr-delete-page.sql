begin;

create or replace function qr_private.delete_page(link uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.qr_dynamic q
  where q.id=link and q.slug is null and q.trash_at is null
    and starts_with(q.target,'https://cpdkhonkaen.github.io/QR-Code-CPDKK/#smart-page-v1.')
    and auth.uid() is not null
    and (public.can_manage_qr_logos() or exists (
      select 1 from public.qr_members m where m.id=q.member_id
        and m.auth_id=auth.uid() and m.active and m.deleted_at is null
    ))
  for update;
  if not found then return 'false'::jsonb; end if;

  if exists (
    select 1 from public.qr_history h
    where h.star_slot is not null
      and h.destination_url in (
        'https://cpdkhonkaen.github.io/QR-Code-CPDKK/go.html#' || link::text,
        'https://cpdkk-smart-tools.pages.dev/go#' || link::text,
        'https://cpdkk-smart-tools.pages.dev/go.html#' || link::text
      )
  ) then return '"starred"'::jsonb; end if;

  delete from public.qr_dynamic where id=link;
  return 'true'::jsonb;
end
$$;

create or replace function public.qr_delete_page(link uuid)
returns jsonb language sql security invoker set search_path='' as $$
  select qr_private.delete_page($1)
$$;

revoke all on function qr_private.delete_page(uuid), public.qr_delete_page(uuid)
  from public, anon, authenticated;
grant execute on function qr_private.delete_page(uuid), public.qr_delete_page(uuid)
  to authenticated;
notify pgrst, 'reload schema';
commit;
