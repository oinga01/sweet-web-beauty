-- =============================================================================
-- Sweet Web Beauty — record the real supplier cost of each ordered line
-- (needed for the estimated margin). Only the cost columns can change; prices,
-- quantities and frozen snapshots stay read-only for everyone.
-- =============================================================================

grant update (supplier_id, unit_cost_cents, cost_currency) on public.order_items to authenticated;

create policy order_items_staff_cost on public.order_items
  for update to authenticated
  using ((select private.has_permission('suppliers.manage')))
  with check ((select private.has_permission('suppliers.manage')));
