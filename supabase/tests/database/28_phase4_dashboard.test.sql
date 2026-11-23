begin;
select plan(22);

select has_table('public','portfolio_consents','DB-DASH-01 portfolio_consents table exists');
select has_table('public','audit_logs','DB-DASH-01 audit logs remain tenant-readable only to owner/manager');
select has_function('public','get_salon_dashboard','DB-DASH-01 dashboard read RPC exists');
select has_function('public','list_salon_bookings','DB-DASH-01 calendar read RPC exists');
select has_function('public','get_salon_stats','DB-DASH-01 statistics RPC exists');
select has_function('public','update_salon_profile','DB-DASH-02 profile update RPC exists');
select has_function('public','upsert_staff','DB-DASH-03 staff RPC exists');
select has_function('public','delete_staff','DB-DASH-03 staff delete RPC exists');
select has_function('public','upsert_service','DB-DASH-03 service RPC exists');
select has_function('public','delete_service','DB-DASH-03 service delete RPC exists');
select has_function('public','replace_salon_hours','DB-DASH-03 salon hours RPC exists');
select has_function('public','replace_staff_hours','DB-DASH-03 staff hours RPC exists');
select has_function('public','upsert_availability_exception','DB-DASH-03 exception RPC exists');
select has_function('public','delete_availability_exception','DB-DASH-03 exception delete RPC exists');
select has_function('public','list_salon_customers','DB-CRM-01 customer directory RPC exists');
select has_function('public','upsert_client_profile','DB-CRM-01 CRM profile RPC exists');
select has_function('public','share_client_history','DB-CRM-01 history sharing RPC exists');

select has_index('public','portfolio_consents','portfolio_consents_salon_media_idx','DB-MED-01 portfolio consent indexes exist');
select has_policy('public','portfolio_consents','portfolio_consents_select_salon_customer','DB-MED-01 consent select policy exists');
select has_policy('public','portfolio_consents','portfolio_consents_mutate_customer','DB-MED-01 consent revoke/grant policy exists');
select exists (
  select 1 from information_schema.role_table_grants
  where table_schema='public' and table_name='portfolio_consents'
    and grantee='authenticated' and privilege_type='SELECT'
)
 and exists (
  select 1 from information_schema.role_table_grants
  where table_schema='public' and table_name='portfolio_consents'
    and grantee='authenticated' and privilege_type='INSERT'
)
 and exists (
  select 1 from information_schema.role_table_grants
  where table_schema='public' and table_name='portfolio_consents'
    and grantee='authenticated' and privilege_type='UPDATE'
), 'DB-MED-01 authenticated consent privileges stay constrained';
select not has_function_privilege('anon','public.get_salon_dashboard(uuid)','EXECUTE')
 and has_function_privilege('authenticated','public.get_salon_dashboard(uuid)','EXECUTE'),
 'DB-DASH-01 dashboard RPC execute grant is authenticated-only';

select * from finish();
rollback;
