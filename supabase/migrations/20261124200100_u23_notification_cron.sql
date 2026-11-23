create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

-- The queued HTTP request holds the header until pg_net sends it.
revoke all on table net.http_request_queue, net._http_response from public, anon, authenticated;

create function reflow_private.run_notification_cron() returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  destination text;
  secret text;
begin
  select decrypted_secret into destination from vault.decrypted_secrets where name = 'reflow_notification_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'reflow_notification_cron_secret';
  if destination like 'https://%/api/notifications/cron' and length(secret) >= 32 then
    perform net.http_post(
      url := destination,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-reflow-cron-secret', secret),
      body := '{}'::jsonb
    );
  end if;
end;
$$;
revoke execute on function reflow_private.run_notification_cron() from public, anon, authenticated, service_role;

select cron.schedule('reflow-notifications', '* * * * *', 'select reflow_private.run_notification_cron()');
