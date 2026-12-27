do $migration$
declare
 src text := pg_get_functiondef('qr_private.login(text)'::regprocedure);
begin
 if strpos(src,'^[0-9]{5,12}$')=0 then raise exception 'Unexpected login rule'; end if;
 execute replace(src,'^[0-9]{5,12}$','^[A-Za-z0-9]{5,12}$');
end $migration$;
