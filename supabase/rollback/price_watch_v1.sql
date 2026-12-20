-- After reverting the website to safety/price-watch-0949a904.
-- Pause processing and retain private subscriptions for recovery.
select cron.unschedule('kinto-price-watch-v1');
revoke execute on function public.customer_price_watch_v1(text,text,uuid) from anon,authenticated,public;
