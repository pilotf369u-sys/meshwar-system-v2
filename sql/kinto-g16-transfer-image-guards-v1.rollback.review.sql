-- Review only. Stop the isolated endpoints and roll back destination first.
begin;
drop function public.kinto_g16_customer_take_budget_v1(text,text);
drop table public.kinto_g16_customer_edge_budgets_v1;
commit;
