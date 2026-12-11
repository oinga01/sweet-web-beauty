-- =============================================================================
-- Sweet Web Beauty — hardening flagged by the Supabase security advisor
-- (lint "function_search_path_mutable"): pin an empty search_path on the
-- remaining functions so no caller-controlled schema can shadow an object.
-- pg_catalog is always searched implicitly; every other reference in these
-- functions is already schema-qualified.
-- =============================================================================

alter function private.set_updated_at() set search_path = '';
alter function private.is_allowed_transition(text, text, text) set search_path = '';
alter function private.enforce_order_insert_rules() set search_path = '';
alter function private.prevent_audit_mutation() set search_path = '';
alter function private.is_service_role() set search_path = '';
