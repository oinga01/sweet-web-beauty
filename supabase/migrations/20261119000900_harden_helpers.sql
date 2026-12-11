-- =============================================================================
-- Sweet Web Beauty — security advisor follow-up: helper functions get a fixed,
-- empty search_path (no name can be shadowed by another schema).
-- =============================================================================
alter function private.is_allowed_po_transition(public.purchase_order_status, public.purchase_order_status) set search_path = '';
alter function private.is_allowed_return_transition(public.return_status, public.return_status) set search_path = '';
alter function private.support_priority(text, text) set search_path = '';
alter function private.stamp_delivery_issue() set search_path = '';
