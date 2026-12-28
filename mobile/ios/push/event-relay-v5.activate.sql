BEGIN;
UPDATE private.kinto_ios_event_control_v5 SET active=true WHERE singleton;
SELECT cron.alter_job(job_id:=(SELECT jobid FROM cron.job WHERE jobname='kinto-ios-push-global-v4'),command:='select private.kinto_ios_retry_tick_v5();');
COMMIT;
