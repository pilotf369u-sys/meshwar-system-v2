# Fixed price addition — staging candidate (not deployed)

Base: `00-hostinger-release` commit `159e15cd51e4a48f6dfd3daec0f5284af3dba261`. Do not merge this release-derived branch into main wholesale: the two branches diverged.

- Each vendor has one independent, nonnegative whole-number amount in the current final display currency. Default 0, after existing rounding, once per unit.
- Product base/discount/cost and existing product pricing snapshots remain unchanged. An amount is not a separate fee: the existing invoice and accounting consume the new final subtotal.
- SQL adds only one store setting, one vendor-session-scoped setter and the public pricing projection. Existing checkout/payment/gift price expressions and price-watch projection receive the amount; all other logic is preserved. Cart rechecks only a change to the addition before submission and requests review.
- A value can be reset to 0. The rollback SQL disables all additions and revokes the setter; the harmless additive column remains for old/new clients. Then revert frontend to the base revision.
- Never apply to live before a production-like database test (zero, two independent vendors, bad session, unauthorized direct UPDATE, quantity, discount, payment quote, manual checkout and invoice, coupon/gift, old order snapshot and cart). Check non-IQD target currencies separately; existing storefront/cart labels IQD and this feature does not change their currency-routing behavior. All active stores had IQD target at inspection. Keep all values zero during coordinated deployment, verify new cached assets, then allow vendor configuration.
- Run `node ci/kinto-vendor-fixed-price-addition.test.mjs`. Local JS syntax and pure formula tests were run; no database migration or real order was executed.
