# COD finance direction — 2026-12-29

Base: `0860e78fe891d2a16d796dc23db9cbbc93919a0a` (00-hostinger-release). Rollback branch: `backup/before-cod-finance-20261229`. SQL rollback restores exact function definitions captured on production before changes.

## Scope
- Actual `cod_full` (no matching successful P5 cart payment) is excluded from admin-to-vendor payout lists, payout save and archive selection. Electronic payment proof overrides a COD label.
- Its snapshotted commission is shown separately by store, in the existing admin finance section; it is not a payout, and the existing vendor payout status is not repurposed as a commission receipt.
- Merchant pending payout totals exclude actual COD. Historical immutable archives and recorded archival payouts stay intact.
- No data migration, schema/table rewrite, order status change, stock, price, login, tracking, payment flow, shipping, or changes to sales/profit formulas.
- This is **read-only commission reporting**; receipt/settlement tracking for COD commissions is not added. Any future KINTO-funded coupon on actual COD requires separate subsidy reconciliation (displayed for review, not paid out under the ordinary payout flow).

## Checks before release
- Production read-only simulation: KN-000204 => admin liability 0 IQD, commission 712.50 IQD; 45 active actual COD segments; 2 electronic-paid COD segments preserved in payout list. 2 historic actual COD archived statements remain unchanged.
- Read-only fixture classification: 8 of 8 expected cases passed.
- Run `node ci/cod-admin-liability.test.cjs` for isolated UI/guard checks.
- Before deployment, run migration/rollback on an isolated PostgreSQL/Supabase environment with representative schema and test authenticated RPCs, save/archive denial, and vendor summary. Production verification SQL: `supabase/verification/kinto-cod-finance-direction-v1.sql`.
- No production deployment or merge is authorized by this branch alone.
