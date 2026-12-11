-- =============================================================================
-- Sweet Web Beauty — tax rates are public information (they appear on every
-- invoice). The storefront computes cart taxes with the public (anon) key, so
-- it needs read access. Writes stay restricted to settings.manage (+ MFA).
-- =============================================================================

grant select on public.tax_settings to anon;

create policy tax_settings_public_read on public.tax_settings
  for select to anon, authenticated
  using (true);
