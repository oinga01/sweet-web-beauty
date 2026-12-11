-- =============================================================================
-- Sweet Web Beauty — the owner's internal notification address stays private.
--
-- store_settings is readable by everyone (the storefront needs its name, logo,
-- announcement, sales switch…). Since the admin can now fill in
-- "admin_notification_email" from the settings screen, that one column must
-- not be readable through the public API. Everything else stays public
-- information (support/security contacts and legal identity are shown to
-- customers anyway).
-- =============================================================================

revoke select on public.store_settings from anon, authenticated;
grant select (
  id, store_name, logo_url, logo_compact_url, favicon_url, brand_colors,
  default_locale, enabled_locales, enabled_markets, sales_enabled, maintenance_mode,
  primary_domain, support_email, security_contact_email, legal_entity_name,
  legal_address, business_number, customs_policy_fr, customs_policy_en,
  announcement_fr, announcement_en, updated_at
) on public.store_settings to anon, authenticated;

-- Settings managers (MFA session) read it through this function.
create or replace function public.get_admin_notification_email()
returns text
language sql stable security definer set search_path = ''
as $$
  select s.admin_notification_email
  from public.store_settings s
  where s.id = 1 and private.has_permission('settings.manage');
$$;

revoke execute on function public.get_admin_notification_email() from public, anon;
grant execute on function public.get_admin_notification_email() to authenticated;
