begin;

select plan(1);

create table public.u01_rls_fixture (id integer primary key);
insert into public.u01_rls_fixture values (1);
alter table public.u01_rls_fixture enable row level security;
grant select on public.u01_rls_fixture to anon;

set local role anon;
select is((select count(*) from public.u01_rls_fixture), 0::bigint,
  'anon cannot see rows on a table with RLS and no policy');
reset role;

select * from finish();
rollback;
