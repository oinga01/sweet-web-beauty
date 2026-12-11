-- =============================================================================
-- TEST PRODUCT — development database (swb-dev) ONLY. NEVER in production.
-- One fictitious, clearly labelled product that can be paid for with Stripe TEST
-- cards (demo products never can): fictitious authorized brand, approval for
-- Canada and the United States, CAD and USD prices, and a fictitious supplier
-- (@example.com address: no email can ever reach it) as preferred supplier, so
-- purchase orders can be tried too.
-- Safe to run twice (refreshes the same rows). Refused if the store is open to sales.
-- Apply: npx supabase db query --remote --yes --file supabase/dev/test-product.sql
-- =============================================================================
do $$
declare
  v_brand    constant uuid := '5eb0a7e5-0000-4000-8000-000000000101';
  v_supplier constant uuid := '5eb0a7e5-0000-4000-8000-000000000102';
  v_product  constant uuid := '5eb0a7e5-0000-4000-8000-000000000103';
  v_variant  constant uuid := '5eb0a7e5-0000-4000-8000-000000000104';
  v_type uuid;
begin
  if exists (select 1 from public.store_settings where sales_enabled) then
    raise exception 'The store is open to sales: no fictitious product is added.';
  end if;

  select id into v_type from public.product_types where key = 'other';
  if v_type is null then
    raise exception 'Product type "other" is missing.';
  end if;

  insert into public.brands (id, slug, name, description_fr, description_en, authorization_status,
                             authorization_verified_at, is_active)
  values (v_brand, 'test-marque-fictive', 'TEST — Marque fictive',
          'Marque fictive utilisée uniquement pour les paiements de test en développement.',
          'Fictitious brand used only for test payments in development.',
          'authorized', now(), true)
  on conflict (id) do update
    set name = excluded.name,
        description_fr = excluded.description_fr,
        description_en = excluded.description_en,
        authorization_status = excluded.authorization_status,
        authorization_verified_at = coalesce(public.brands.authorization_verified_at, excluded.authorization_verified_at),
        is_active = true;

  insert into public.suppliers (id, name, country, email, billing_currency, served_countries,
                                processing_days_min, processing_days_max, shipping_days_min, shipping_days_max,
                                ordering_method, status, notes)
  values (v_supplier, 'TEST — Fournisseur fictif (ne jamais commander)', 'CA', 'fournisseur-test@example.com', 'CAD',
          '{CA,US}', 1, 2, 3, 7, 'manual_email', 'active',
          'Fournisseur fictif pour les tests en développement. Adresse @example.com : aucun courriel ne peut lui parvenir.')
  on conflict (id) do update
    set name = excluded.name,
        email = excluded.email,
        served_countries = excluded.served_countries,
        processing_days_min = excluded.processing_days_min,
        processing_days_max = excluded.processing_days_max,
        shipping_days_min = excluded.shipping_days_min,
        shipping_days_max = excluded.shipping_days_max,
        ordering_method = excluded.ordering_method,
        status = excluded.status,
        notes = excluded.notes;

  insert into public.products (id, slug, kind, brand_id, product_type_id, name_fr, name_en,
                               short_description_fr, short_description_en, description_fr, description_en,
                               regulatory_class, status, published_at, is_demo)
  values (v_product, 'test-paiement-stripe', 'single', v_brand, v_type,
          'TEST — Produit fictif pour paiements de test',
          'TEST — Fictitious product for test payments',
          'Produit fictif réservé aux essais de paiement Stripe en mode test. Il n''existe pas et ne sera jamais expédié.',
          'Fictitious product reserved for Stripe test-mode payments. It does not exist and will never ship.',
          'Utilisé en développement pour vérifier le paiement, les remboursements, les bons de commande et les courriels. Aucune vraie commande n''est passée.',
          'Used in development to check payments, refunds, purchase orders and emails. No real order is ever placed.',
          'cosmetic', 'published', now(), false)
  on conflict (id) do update
    set name_fr = excluded.name_fr,
        name_en = excluded.name_en,
        short_description_fr = excluded.short_description_fr,
        short_description_en = excluded.short_description_en,
        description_fr = excluded.description_fr,
        description_en = excluded.description_en,
        status = 'published',
        published_at = coalesce(public.products.published_at, excluded.published_at),
        is_demo = false;

  insert into public.product_variants (id, product_id, sku, name_fr, name_en, weight_grams, availability, position, is_active)
  values (v_variant, v_product, 'TEST-SWB-0001', 'Format unique', 'Single size', 100, 'available', 0, true)
  on conflict (id) do update
    set availability = 'available',
        is_active = true;

  insert into public.product_prices (variant_id, market, currency, amount_cents)
  values (v_variant, 'CA', 'CAD', 2400), (v_variant, 'US', 'USD', 1800)
  on conflict (variant_id, market) do update
    set currency = excluded.currency,
        amount_cents = excluded.amount_cents;

  insert into public.product_market_approvals (product_id, market, status)
  values (v_product, 'CA', 'approved'), (v_product, 'US', 'approved')
  on conflict (product_id, market) do update
    set status = excluded.status;

  insert into public.supplier_products (supplier_id, variant_id, supplier_sku, unit_cost_cents, cost_currency,
                                        min_order_quantity, is_preferred, is_active)
  values (v_supplier, v_variant, 'FICTIF-0001', 900, 'CAD', 1, true, true)
  on conflict (supplier_id, variant_id) do update
    set unit_cost_cents = excluded.unit_cost_cents,
        is_preferred = true,
        is_active = true;

  raise notice 'Test product ready: TEST-SWB-0001 (24.00 CAD / 18.00 USD), fictitious supplier linked.';
end;
$$;
