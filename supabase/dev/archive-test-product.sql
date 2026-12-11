-- =============================================================================
-- Sweet Web Beauty — hides the fictitious TEST product before a public preview.
-- DEVELOPMENT DATA ONLY (swb-dev). Nothing is deleted: the test orders, payments,
-- refunds and purchase orders that mention it stay intact.
--
-- Apply:  npx supabase db query --remote --yes --file supabase/dev/archive-test-product.sql
-- Undo:   npx supabase db query --remote --yes --file supabase/dev/test-product.sql
-- =============================================================================
do $$
declare
  v_brand    constant uuid := '5eb0a7e5-0000-4000-8000-000000000101';
  v_supplier constant uuid := '5eb0a7e5-0000-4000-8000-000000000102';
  v_product  constant uuid := '5eb0a7e5-0000-4000-8000-000000000103';
begin
  -- Product: no longer published (the storefront and the API only show published products).
  update public.products set status = 'archived' where id = v_product and status <> 'archived';
  -- Fictitious brand: hidden from the brand pages.
  update public.brands set is_active = false where id = v_brand and is_active;
  -- Fictitious supplier: cannot be chosen for a new purchase order.
  update public.suppliers set status = 'inactive' where id = v_supplier and status <> 'inactive';
  raise notice 'TEST product archived, fictitious brand hidden, fictitious supplier inactive. Nothing deleted.';
end;
$$;
