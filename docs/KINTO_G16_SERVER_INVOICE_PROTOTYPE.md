# G16 server invoice prototype

Prototype only, based on checkpoint **e18313c1** and local rollback tag
**g16-before-isolated-invoice-prototype-e18313c1**. No production route,
adapter, configuration, database changes, or user interface integration.

## Source and trust boundaries

The byte-for-byte V94 renderer copy has SHA-256
**d4c015ff308233771ee9f851c321f30a3fcd69737933373d4267066c062ac8d9**.
The service verifies the hash before execution. The Node VM runs only those
pinned bytes. Its DOM and fetch facades are defined inside the VM, with no host
functions, external network, data writes, or generated code exposed. Fetch
serves only presentation settings and matching inventory rows from local
fixtures. Missing dependencies fail closed. The generated HTML is treated
as text, so inline scripts and resources are never run. A Node VM alone is
not a security boundary for untrusted scripts. This design executes a trusted
pinned file and does not accept scripts or renderer bytes through requests.

The local request accepts only a staff session token and order ID. The
fixture repository supplies the verified employee, authorized order/customer
binding, current invoice mode and revision, and one verified manual card.
Order, customer, revision, renderer hash and display mode are checked before
rendering. The order binding, data snapshot, and card selection are reread
before returning the server-prepared message. Probe evidence is synthetic.
The existing production approval flow does not supply equivalent trusted
proof of the final display path, so this prototype cannot establish such
proof on a live request. Authorization, emergency switches and budget RPC
contracts are reused with local fixtures. OTP, SQL and active endpoints
remain unchanged.

## Supported and rejected fixture cases

| Case | Result |
| --- | --- |
| Current approved prepaid order, trusted canonical view, single positive currency | Server copies the literal **الإجمالي** and composes the message with the verified account |
| USD, TRY, IQD, local store and independent local bundle, global external/local shipping, same-currency coupons and campaigns | Literal label and amount match the unmodified customer invoice in Chromium for all six supported fixtures |
| Mixed-currency shipping, foreign-currency reward, and amounts that cannot be expressed as one positive payable label | Refused. No conversion, rounding override, or selection of a component |
| Paid-goods/deferred collection or COD; coupon-rewritten views; historical, inventory-preview, or unknown views | Refused. These do not establish a canonical prepaid transfer total |
| Missing stock fixture, missing/mismatched evidence, changed order/customer/card, malformed authorization or exceeded quota | Refused before emitting any message |

Chromium runs the actual unmodified customer invoice entry function and
shared renderer in a synthetic dashboard fixture with every request
intercepted. It compares the literal heading and amount, checks that rejected
modes produce no server message, and confirms the displayed contrasts in
mixed currency, deferred payments and stock preview. The result is evidence
for these fixture branches and inputs. It does not establish equivalence
for a previously opened browser invoice or a future renderer version.
WhatsApp draft text can still be edited outside KINTO.

## Verification and rollback

- Run the Node suite with **node --test tests/kinto-*.test.cjs tests/admin-payment-mode-save.test.mjs**.
- Run the two local Chromium specs **kinto-g16-isolated-ui.spec.cjs** and
  **kinto-g16-server-invoice-prototype.spec.cjs** with the Chromium project.
- CI checks the test suites, verifies the renderer copy, and uses a strict
  diff from **e18313c1** to prove the delta is limited to the prototype,
  its tests, this report and the test workflow/gate. Checkout, pricing,
  customer and employee UIs, auth, stock, invoices, orders, payments, Edge
  functions and database files are byte-for-byte unchanged in the delta.
- No SQL suite was run for this stage because SQL execution was excluded.
  The prior PostgreSQL verification still applies to the unchanged OTP,
  budget and rollback files. No Supabase connection was made.
- Revert the isolated prototype commit or restore the draft checkpoint to
  remove this proof. Existing G16 emergency stop and earlier rollback refs
  are untouched. No data rollback is required.

Local results for this revision: **180 Node tests passed**, with the
SQL-dependent suite skipped, and **12 Chromium tests passed**. The new
Chromium differential test ran all six supported and five rejected display
fixtures.
