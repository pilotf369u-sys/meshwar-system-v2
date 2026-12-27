-- Run with the project publishable/legacy anon key supplied privately.
-- Do not substitute or store the APNs signing key or worker secret here.
-- The worker secret is read directly from Supabase Vault at runtime.
select cron.schedule('kinto-ios-push-global-v4','* * * * *',$job$
select net.http_post(
 url:='https://hsmmbloouskqdnptiiad.supabase.co/functions/v1/kinto-ios-push-v3',
 headers:=jsonb_build_object('Authorization','Bearer <ANON_KEY>','apikey','<ANON_KEY>','content-type','application/json','x-kinto-push-worker',decrypted_secret),
 body:='{}'::jsonb,timeout_milliseconds:=30000)
from vault.decrypted_secrets where name='kinto_ios_push_worker_v3'
and exists(select 1 from private.kinto_ios_push_control_v4 where singleton and mode in ('pilot','global'))
and (exists(select 1 from private.kinto_ios_devices_v3 d left join private.kinto_ios_scan_v3 s using(environment,device_token)
 where private.kinto_ios_push_allowed_v4(d)
 and (s.scanned_at is null or s.scanned_at<now()-interval '60 seconds' or s.registered_at<>d.registered_at))
 or exists(select 1 from private.kinto_ios_outbox_v3 where available_at<=now()));
$job$);
-- Only after tests pass:
update private.kinto_ios_push_control_v4 set mode='global' where singleton;
-- Emergency stop:
-- update private.kinto_ios_push_control_v4 set mode='off' where singleton;
-- select cron.unschedule(jobid) from cron.job where jobname='kinto-ios-push-global-v4';
-- Existing APNs handoffs cannot be recalled. No business data is changed.
