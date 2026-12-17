-- Optional in WEB-06C only. No data access or privileged role required by the monitor.
begin;
create or replace function public.fintrace_health() returns integer
language sql stable security invoker set search_path='' as $$ select 1 $$;
revoke all on function public.fintrace_health() from public, authenticated;
grant execute on function public.fintrace_health() to anon;
notify pgrst, 'reload schema';
commit;
