-- Rollback of isolated KINTO iOS push v3 only.
-- Before use: set KINTO_APNS_ENABLED=false and stop any pilot scheduler.
-- Only new push registration, queue and enrollment data are removed. No CASCADE.
begin;
drop function if exists public.kinto_ios_finish_v3(uuid,uuid,text);
drop function if exists public.kinto_ios_authorize_v3(uuid,uuid);
drop function if exists public.kinto_ios_claim_v3();
drop function if exists public.kinto_stop_ios_v2(text);
drop function if exists public.kinto_register_ios_v2(text,text,text,boolean);
drop function if exists public.kinto_stop_ios_v3(text,text);
drop function if exists public.kinto_register_ios_v3(text,text,text,text,boolean);
drop function if exists private.kinto_ios_snapshot_v3(private.kinto_ios_devices_v3);
drop function if exists private.kinto_ios_session_live_v3(private.kinto_ios_devices_v3);
drop function if exists private.kinto_ios_owner_v3(text,text);
drop table if exists private.kinto_ios_outbox_v3;
drop table if exists private.kinto_ios_scan_v3;
drop table if exists private.kinto_ios_rollout_v3;
drop table if exists private.kinto_ios_devices_v3;
commit;
