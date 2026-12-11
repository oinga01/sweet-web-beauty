-- =============================================================================
-- Sweet Web Beauty — privileges and Row Level Security
-- Principle: start from zero, grant the minimum, then filter rows with RLS.
-- `anon` = visitor, `authenticated` = signed-in user (customer or staff),
-- `service_role` = trusted server code only (bypasses RLS).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Baseline: revoke everything from API roles
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public;

grant usage on schema public to anon, authenticated, service_role;
grant usage on schema private to anon, authenticated, service_role;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant execute on all functions in schema private to service_role;

grant execute on function private.has_permission(text) to anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.is_service_role() to anon, authenticated;

-- Safe storefront helpers
grant execute on function public.get_popular_product_ids(integer) to anon, authenticated;
grant execute on function public.get_variant_sourcing(uuid[]) to anon, authenticated;
-- Refund reservation checks the caller's permission itself (refunds.manage + MFA)
grant execute on function public.request_refund(uuid, bigint, text, text, uuid) to authenticated;

-- RLS on every table in public
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Catalog: public read of published content, writes for catalog.manage
-- ---------------------------------------------------------------------------
grant select on
  public.brands, public.categories, public.products, public.product_categories,
  public.product_variants, public.product_prices, public.product_images,
  public.product_ingredients, public.product_relations, public.bundle_items,
  public.product_market_approvals
to anon, authenticated;

grant insert, update, delete on
  public.brands, public.categories, public.products, public.product_categories,
  public.product_variants, public.product_prices, public.product_images,
  public.product_ingredients, public.product_relations, public.bundle_items,
  public.product_market_approvals, public.product_compliance_documents
to authenticated;
grant select on public.product_compliance_documents to authenticated;

create policy brands_public_read on public.brands
  for select to anon, authenticated using (is_active);
create policy categories_public_read on public.categories
  for select to anon, authenticated using (is_active);
create policy products_public_read on public.products
  for select to anon, authenticated using (status = 'published');

create policy product_categories_public_read on public.product_categories
  for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy product_variants_public_read on public.product_variants
  for select to anon, authenticated
  using (is_active and exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy product_prices_public_read on public.product_prices
  for select to anon, authenticated
  using (exists (
    select 1 from public.product_variants v join public.products p on p.id = v.product_id
    where v.id = variant_id and v.is_active and p.status = 'published'));
create policy product_images_public_read on public.product_images
  for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy product_ingredients_public_read on public.product_ingredients
  for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy product_relations_public_read on public.product_relations
  for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = related_product_id and p.status = 'published'));
create policy bundle_items_public_read on public.bundle_items
  for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = bundle_product_id and p.status = 'published'));
create policy approvals_public_read on public.product_market_approvals
  for select to anon, authenticated
  using (status = 'approved' and exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));

do $$
declare
  t text;
begin
  foreach t in array array[
    'brands', 'categories', 'products', 'product_categories', 'product_variants', 'product_prices',
    'product_images', 'product_ingredients', 'product_relations', 'bundle_items',
    'product_market_approvals', 'product_compliance_documents'
  ]
  loop
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select private.has_permission(''catalog.manage''))) with check ((select private.has_permission(''catalog.manage'')))',
      t || '_catalog_manage', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Suppliers (internal only)
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on
  public.suppliers, public.supplier_products, public.supplier_purchase_orders,
  public.supplier_purchase_order_items
to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['suppliers', 'supplier_products', 'supplier_purchase_orders', 'supplier_purchase_order_items']
  loop
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select private.has_permission(''suppliers.manage''))) with check ((select private.has_permission(''suppliers.manage'')))',
      t || '_suppliers_manage', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------------
grant select on public.roles, public.permissions, public.role_permissions to authenticated;
grant select on public.user_roles to authenticated;
grant select, update on public.profiles to authenticated;

create policy roles_read on public.roles for select to authenticated using (true);
create policy permissions_read on public.permissions for select to authenticated using (true);
create policy role_permissions_read on public.role_permissions for select to authenticated using (true);
-- Users see their own roles; role grants are made in SQL by the owner, never through the API.
create policy user_roles_self_read on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy profiles_self_read on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.has_permission('customers.view')));
create policy profiles_self_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Customer-owned data
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.addresses, public.favorites, public.carts, public.cart_items to authenticated;

create policy addresses_owner on public.addresses
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy addresses_staff_read on public.addresses
  for select to authenticated
  using ((select private.has_permission('customers.view')));

create policy favorites_owner on public.favorites
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy carts_owner on public.carts
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy cart_items_owner on public.cart_items
  for all to authenticated
  using (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = (select auth.uid())))
  with check (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- Orders: customers read their own; staff update ONLY procurement and
-- fulfillment (payment status changes come from verified provider events).
-- ---------------------------------------------------------------------------
grant select on public.orders, public.order_items, public.order_status_history,
  public.refunds, public.shipments, public.shipment_items
to authenticated;
grant update (procurement_status, fulfillment_status) on public.orders to authenticated;
grant insert on public.order_status_history to authenticated;
grant insert, update on public.shipments, public.shipment_items to authenticated;
grant select on public.payments, public.disputes, public.payment_events to authenticated;

create policy orders_owner_read on public.orders
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('orders.manage')));
create policy orders_staff_update on public.orders
  for update to authenticated
  using ((select private.has_permission('orders.manage')))
  with check ((select private.has_permission('orders.manage')));

create policy order_items_owner_read on public.order_items
  for select to authenticated
  using (
    exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid()))
    or (select private.has_permission('orders.manage')));

create policy order_history_owner_read on public.order_status_history
  for select to authenticated
  using (
    (visible_to_customer and exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())))
    or (select private.has_permission('orders.manage')));
create policy order_history_staff_note on public.order_status_history
  for insert to authenticated
  with check (kind = 'note' and (select private.has_permission('orders.manage')));

create policy refunds_owner_read on public.refunds
  for select to authenticated
  using (
    exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid()))
    or (select private.has_permission('refunds.manage')));

create policy shipments_owner_read on public.shipments
  for select to authenticated
  using (
    exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid()))
    or (select private.has_permission('orders.manage')));
create policy shipments_staff_write on public.shipments
  for insert to authenticated
  with check ((select private.has_permission('orders.manage')));
create policy shipments_staff_update on public.shipments
  for update to authenticated
  using ((select private.has_permission('orders.manage')))
  with check ((select private.has_permission('orders.manage')));

create policy shipment_items_owner_read on public.shipment_items
  for select to authenticated
  using (
    exists (select 1 from public.shipments s join public.orders o on o.id = s.order_id
            where s.id = shipment_id and o.user_id = (select auth.uid()))
    or (select private.has_permission('orders.manage')));
create policy shipment_items_staff_write on public.shipment_items
  for insert to authenticated
  with check ((select private.has_permission('orders.manage')));
create policy shipment_items_staff_update on public.shipment_items
  for update to authenticated
  using ((select private.has_permission('orders.manage')))
  with check ((select private.has_permission('orders.manage')));

create policy payments_staff_read on public.payments
  for select to authenticated using ((select private.has_permission('orders.manage')));
create policy disputes_staff_read on public.disputes
  for select to authenticated using ((select private.has_permission('orders.manage')));
create policy payment_events_audit_read on public.payment_events
  for select to authenticated using ((select private.has_permission('audit.view')));

-- ---------------------------------------------------------------------------
-- Returns
-- ---------------------------------------------------------------------------
grant select, insert on public.return_requests, public.return_request_items to authenticated;
grant update (status, decision_note, decided_by, decided_at) on public.return_requests to authenticated;

create policy returns_owner_read on public.return_requests
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('orders.manage')));
create policy returns_owner_create on public.return_requests
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'requested'
    and exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
create policy returns_staff_update on public.return_requests
  for update to authenticated
  using ((select private.has_permission('orders.manage')))
  with check ((select private.has_permission('orders.manage')));

create policy return_items_owner_read on public.return_request_items
  for select to authenticated
  using (
    exists (select 1 from public.return_requests r where r.id = return_request_id and r.user_id = (select auth.uid()))
    or (select private.has_permission('orders.manage')));
create policy return_items_owner_create on public.return_request_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.return_requests r
      join public.order_items oi on oi.order_id = r.order_id
      where r.id = return_request_id and oi.id = order_item_id
        and r.user_id = (select auth.uid()) and r.status = 'requested'));

-- ---------------------------------------------------------------------------
-- Reviews: approved reviews are public; customers write their own; moderators
-- may change status only.
-- ---------------------------------------------------------------------------
grant select on public.reviews to anon, authenticated;
grant insert (product_id, user_id, order_item_id, rating, title, body, locale) on public.reviews to authenticated;
grant update (status, moderated_by, moderated_at) on public.reviews to authenticated;
grant delete on public.reviews to authenticated;

create policy reviews_public_read on public.reviews
  for select to anon, authenticated
  using (status = 'approved' or user_id = (select auth.uid()) or (select private.has_permission('reviews.moderate')));
create policy reviews_owner_create on public.reviews
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy reviews_owner_delete on public.reviews
  for delete to authenticated
  using (user_id = (select auth.uid()));
create policy reviews_moderate on public.reviews
  for update to authenticated
  using ((select private.has_permission('reviews.moderate')))
  with check ((select private.has_permission('reviews.moderate')));

-- ---------------------------------------------------------------------------
-- Support, newsletter, consents, privacy requests: created by the server
-- (rate-limited); staff read.
-- ---------------------------------------------------------------------------
grant select on public.support_requests to authenticated;
grant update (status) on public.support_requests to authenticated;
grant select on public.newsletter_subscribers, public.marketing_consents, public.privacy_requests to authenticated;
grant update (status, notes) on public.privacy_requests to authenticated;

create policy support_owner_read on public.support_requests
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('customers.view')));
create policy support_staff_update on public.support_requests
  for update to authenticated
  using ((select private.has_permission('customers.view')))
  with check ((select private.has_permission('customers.view')));

create policy newsletter_marketing_read on public.newsletter_subscribers
  for select to authenticated using ((select private.has_permission('marketing.manage')));
create policy consents_marketing_read on public.marketing_consents
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('marketing.manage')));
create policy privacy_requests_read on public.privacy_requests
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy privacy_requests_admin_update on public.privacy_requests
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Promotions (codes are secret: no public read; the server validates codes)
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.promotions, public.promotion_targets to authenticated;

create policy promotions_marketing on public.promotions
  for all to authenticated
  using ((select private.has_permission('marketing.manage')))
  with check ((select private.has_permission('marketing.manage')));
create policy promotion_targets_marketing on public.promotion_targets
  for all to authenticated
  using ((select private.has_permission('marketing.manage')))
  with check ((select private.has_permission('marketing.manage')));

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
grant select on public.store_settings, public.shipping_zones, public.shipping_rates to anon, authenticated;
grant update on public.store_settings to authenticated;
grant insert, update, delete on public.shipping_zones, public.shipping_rates to authenticated;
grant select, insert, update, delete on public.tax_settings to authenticated;

create policy store_settings_public_read on public.store_settings
  for select to anon, authenticated using (true);
create policy store_settings_admin_update on public.store_settings
  for update to authenticated
  using ((select private.has_permission('settings.manage')))
  with check ((select private.has_permission('settings.manage')));

create policy shipping_zones_public_read on public.shipping_zones
  for select to anon, authenticated using (is_active);
create policy shipping_rates_public_read on public.shipping_rates
  for select to anon, authenticated using (is_active);
create policy shipping_zones_admin on public.shipping_zones
  for all to authenticated
  using ((select private.has_permission('settings.manage')))
  with check ((select private.has_permission('settings.manage')));
create policy shipping_rates_admin on public.shipping_rates
  for all to authenticated
  using ((select private.has_permission('settings.manage')))
  with check ((select private.has_permission('settings.manage')));

create policy tax_settings_admin on public.tax_settings
  for all to authenticated
  using ((select private.has_permission('settings.manage')))
  with check ((select private.has_permission('settings.manage')));

-- ---------------------------------------------------------------------------
-- Infrastructure
-- ---------------------------------------------------------------------------
grant select on public.audit_logs, public.email_outbox to authenticated;

create policy audit_logs_read on public.audit_logs
  for select to authenticated using ((select private.has_permission('audit.view')));
create policy email_outbox_read on public.email_outbox
  for select to authenticated using ((select private.has_permission('settings.manage')));
