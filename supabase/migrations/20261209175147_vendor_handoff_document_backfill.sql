begin;

-- Older confirmations predate the document snapshot. Recover their print details
-- from the recorded orders and store, while preserving all existing snapshots.
insert into private.vendor_shipping_handoff_documents (handoff_id, document)
select handoff.id, private.vendor_shipping_handoff_document(handoff.store_id, handoff.id)
from private.vendor_shipping_handoffs handoff
where handoff.confirmed_at is not null
  and not exists (
    select 1
    from private.vendor_shipping_handoff_documents saved
    where saved.handoff_id = handoff.id
  )
on conflict (handoff_id) do nothing;

commit;
