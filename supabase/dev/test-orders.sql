-- =============================================================================
-- TEST ORDERS — development database (swb-dev) ONLY. NEVER in production.
-- Three fictional orders (livemode = false, @example.com addresses) to try the
-- admin screens: one to process, one shipped (USD), one awaiting payment.
-- Safe to run twice: nothing happens if the first test order already exists.
-- Apply: npx supabase db query --remote --yes --file supabase/dev/test-orders.sql
-- =============================================================================
do $$
declare
  o1 constant uuid := '5eb0a7e5-0000-4000-8000-000000000001';
  o2 constant uuid := '5eb0a7e5-0000-4000-8000-000000000002';
  o3 constant uuid := '5eb0a7e5-0000-4000-8000-000000000003';
  shipment uuid;
  note constant text := 'COMMANDE DE TEST — données fictives (swb-dev)';
begin
  if exists (select 1 from public.orders where id = o1) then
    raise notice 'Test orders already present: nothing to do.';
    return;
  end if;

  -- 1. Canada (Ontario), paid, to order from the supplier.
  insert into public.orders (id, email, locale, market, currency, subtotal_cents, shipping_cents, tax_cents, total_cents,
                             shipping_address, tax_breakdown, customer_note, livemode, placed_at)
  values (o1, 'commande-test-1@example.com', 'fr', 'CA', 'CAD', 7200, 995, 1065, 9260,
          '{"fullName":"Cliente Test","line1":"123 rue Exemple","city":"Ottawa","region":"ON","postalCode":"K1A 0B1","country":"CA"}',
          '[{"type":"HST","label":{"fr":"TVH","en":"HST"},"ratePpm":130000,"amountCents":1065}]', note, false, now() - interval '2 days');

  -- 2. United States (New York), paid, confirmed by the supplier and shipped.
  insert into public.orders (id, email, locale, market, currency, subtotal_cents, shipping_cents, tax_cents, total_cents,
                             shipping_address, tax_breakdown, customer_note, livemode, placed_at)
  values (o2, 'commande-test-2@example.com', 'en', 'US', 'USD', 4000, 995, 0, 4995,
          '{"fullName":"Test Customer","line1":"1 Example Street","city":"New York","region":"NY","postalCode":"10001","country":"US"}',
          '[]', note, false, now() - interval '6 days');

  -- 3. Canada (Québec), payment still pending.
  insert into public.orders (id, email, locale, market, currency, subtotal_cents, shipping_cents, tax_cents, total_cents,
                             shipping_address, tax_breakdown, customer_note, livemode, placed_at)
  values (o3, 'commande-test-3@example.com', 'fr', 'CA', 'CAD', 2400, 995, 509, 3904,
          '{"fullName":"Cliente Test","line1":"45 rue Exemple","city":"Montréal","region":"QC","postalCode":"H2X 1Y4","country":"CA"}',
          '[{"type":"GST","label":{"fr":"TPS","en":"GST"},"ratePpm":50000,"amountCents":170},{"type":"QST","label":{"fr":"TVQ","en":"QST"},"ratePpm":99750,"amountCents":339}]',
          note, false, now() - interval '3 hours');

  -- Lines (frozen copies of names, SKUs and prices).
  insert into public.order_items (order_id, product_id, variant_id, product_name, variant_name, sku, brand_name,
                                  unit_price_cents, quantity, line_subtotal_cents, line_total_cents)
  select x.order_id, p.id, v.id, p.name_fr, v.name_fr, v.sku, b.name, x.price, x.qty, x.price * x.qty, x.price * x.qty
  from (values
    (o1, 'DEMO-SERUM-ROSEE-HYDRAT-30', 3800, 1),
    (o1, 'DEMO-CREME-NUAGE-50', 3400, 1),
    (o2, 'DEMO-LAIT-CORPS-ROSE-PO-250', 2000, 2),
    (o3, 'DEMO-NETTOYANT-CREME-DO-150', 2400, 1)
  ) as x(order_id, sku, price, qty)
  join public.product_variants v on v.sku = x.sku
  join public.products p on p.id = v.product_id
  join public.brands b on b.id = p.brand_id;

  -- Statuses move through the same controlled transitions as real orders.
  update public.orders set payment_status = 'paid' where id in (o1, o2);
  update public.orders set procurement_status = 'ordered' where id = o2;
  update public.orders set procurement_status = 'confirmed' where id = o2;

  insert into public.shipments (order_id, leg, carrier, tracking_number, status, shipped_at)
  values (o2, 'supplier_to_customer', 'UPS (test)', '1Z-TEST-0001', 'shipped', now() - interval '4 days')
  returning id into shipment;
  insert into public.shipment_items (shipment_id, order_item_id, quantity)
  select shipment, oi.id, oi.quantity from public.order_items oi where oi.order_id = o2;
  update public.orders set fulfillment_status = 'shipped' where id = o2;
end;
$$;
