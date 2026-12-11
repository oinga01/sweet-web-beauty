-- =============================================================================
-- Sweet Web Beauty — functions and triggers
-- Helpers live in the `private` schema (not exposed through the Data API).
-- Every SECURITY DEFINER function pins an empty search_path.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Authorization helpers. Admin work requires a role permission AND an MFA
-- session (JWT claim aal = 'aal2').
-- ---------------------------------------------------------------------------
create or replace function private.has_permission(p_permission text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    and exists (
      select 1
      from public.user_roles ur
      join public.role_permissions rp on rp.role_id = ur.role_id
      join public.permissions p on p.id = rp.permission_id
      where ur.user_id = auth.uid() and p.key = p_permission
    );
$$;

create or replace function private.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    and exists (
      select 1 from public.user_roles ur
      join public.roles r on r.id = ur.role_id
      where ur.user_id = auth.uid() and r.key = 'admin'
    );
$$;

create or replace function private.is_service_role()
returns boolean
language sql stable
as $$
  select coalesce(auth.jwt() ->> 'role', '') = 'service_role';
$$;

-- ---------------------------------------------------------------------------
-- updated_at maintenance on every table that has the column
-- ---------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  t record;
begin
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb
      on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'updated_at' and tb.table_type = 'BASE TABLE'
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()',
      t.table_name);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- New auth user -> profile
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Order status machines. Keep in sync with src/lib/domain/order-status.ts
-- (a unit test compares both lists).
-- ---------------------------------------------------------------------------
create or replace function private.is_allowed_transition(p_kind text, p_from text, p_to text)
returns boolean
language sql immutable
as $$
  select p_from = p_to or (p_kind, p_from, p_to) in (
    ('payment', 'pending', 'paid'),
    ('payment', 'pending', 'failed'),
    ('payment', 'failed', 'pending'),
    ('payment', 'failed', 'paid'),
    ('payment', 'paid', 'partially_refunded'),
    ('payment', 'paid', 'refunded'),
    ('payment', 'partially_refunded', 'refunded'),
    ('procurement', 'not_started', 'awaiting_supplier'),
    ('procurement', 'not_started', 'ordered'),
    ('procurement', 'not_started', 'supplier_issue'),
    ('procurement', 'awaiting_supplier', 'ordered'),
    ('procurement', 'awaiting_supplier', 'supplier_issue'),
    ('procurement', 'ordered', 'confirmed'),
    ('procurement', 'ordered', 'supplier_issue'),
    ('procurement', 'confirmed', 'supplier_issue'),
    ('procurement', 'supplier_issue', 'awaiting_supplier'),
    ('procurement', 'supplier_issue', 'ordered'),
    ('procurement', 'supplier_issue', 'confirmed'),
    ('fulfillment', 'not_shipped', 'preparing'),
    ('fulfillment', 'not_shipped', 'shipped'),
    ('fulfillment', 'preparing', 'shipped'),
    ('fulfillment', 'shipped', 'in_transit'),
    ('fulfillment', 'shipped', 'delivered'),
    ('fulfillment', 'shipped', 'delivery_exception'),
    ('fulfillment', 'in_transit', 'delivered'),
    ('fulfillment', 'in_transit', 'delivery_exception'),
    ('fulfillment', 'delivery_exception', 'in_transit'),
    ('fulfillment', 'delivery_exception', 'delivered')
  );
$$;

create or replace function private.enforce_order_insert_rules()
returns trigger
language plpgsql
as $$
begin
  if new.payment_status <> 'pending'
     or new.procurement_status <> 'not_started'
     or new.fulfillment_status <> 'not_shipped'
     or new.refunded_cents <> 0 then
    raise exception 'new orders must start as pending / not_started / not_shipped'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger enforce_order_insert_rules
  before insert on public.orders
  for each row execute function private.enforce_order_insert_rules();

create or replace function private.enforce_order_update_rules()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_actor_kind text := case when private.is_service_role() then 'webhook'
                            when auth.uid() is null then 'system'
                            else 'admin' end;
begin
  -- Amounts are frozen once the order leaves the pending payment state.
  if (new.subtotal_cents, new.discount_cents, new.shipping_cents, new.tax_cents, new.total_cents, new.currency, new.market)
     is distinct from
     (old.subtotal_cents, old.discount_cents, old.shipping_cents, old.tax_cents, old.total_cents, old.currency, old.market)
     and old.payment_status <> 'pending' then
    raise exception 'order amounts are frozen once payment is no longer pending'
      using errcode = 'check_violation';
  end if;

  if new.payment_status is distinct from old.payment_status then
    if not private.is_allowed_transition('payment', old.payment_status::text, new.payment_status::text) then
      raise exception 'invalid payment status transition: % -> %', old.payment_status, new.payment_status
        using errcode = 'check_violation';
    end if;
    if new.payment_status = 'paid' and new.paid_at is null then
      new.paid_at := now();
    end if;
    insert into public.order_status_history (order_id, kind, from_status, to_status, actor_user_id, actor_kind)
    values (new.id, 'payment', old.payment_status::text, new.payment_status::text, v_actor, v_actor_kind);
  end if;

  if new.procurement_status is distinct from old.procurement_status then
    if not private.is_allowed_transition('procurement', old.procurement_status::text, new.procurement_status::text) then
      raise exception 'invalid procurement status transition: % -> %', old.procurement_status, new.procurement_status
        using errcode = 'check_violation';
    end if;
    if new.payment_status not in ('paid', 'partially_refunded') then
      raise exception 'procurement can only start on a paid order'
        using errcode = 'check_violation';
    end if;
    insert into public.order_status_history (order_id, kind, from_status, to_status, visible_to_customer, actor_user_id, actor_kind)
    values (new.id, 'procurement', old.procurement_status::text, new.procurement_status::text, false, v_actor, v_actor_kind);
  end if;

  if new.fulfillment_status is distinct from old.fulfillment_status then
    if not private.is_allowed_transition('fulfillment', old.fulfillment_status::text, new.fulfillment_status::text) then
      raise exception 'invalid fulfillment status transition: % -> %', old.fulfillment_status, new.fulfillment_status
        using errcode = 'check_violation';
    end if;
    if new.payment_status in ('pending', 'failed') then
      raise exception 'fulfillment requires a paid order'
        using errcode = 'check_violation';
    end if;
    insert into public.order_status_history (order_id, kind, from_status, to_status, actor_user_id, actor_kind)
    values (new.id, 'fulfillment', old.fulfillment_status::text, new.fulfillment_status::text, v_actor, v_actor_kind);
  end if;

  return new;
end;
$$;

create trigger enforce_order_update_rules
  before update on public.orders
  for each row execute function private.enforce_order_update_rules();

-- ---------------------------------------------------------------------------
-- Compliance: an approval requires a non-demo product and, for sensitive
-- categories, a documented special regulatory review.
-- ---------------------------------------------------------------------------
create or replace function private.enforce_approval_rules()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_requires_review boolean;
begin
  if new.status <> 'approved' then
    return new;
  end if;

  select * into v_product from public.products where id = new.product_id;

  if v_product.is_demo then
    raise exception 'demo products can never be approved for sale'
      using errcode = 'check_violation';
  end if;

  select v_product.regulatory_class = 'requires_special_review'
      or exists (
        select 1 from public.categories c
        where c.requires_special_review
          and (c.id = v_product.primary_category_id
               or c.id in (select pc.category_id from public.product_categories pc where pc.product_id = new.product_id))
      )
    into v_requires_review;

  if v_requires_review and v_product.special_review_completed_at is null then
    raise exception 'a special regulatory review must be completed before approval'
      using errcode = 'check_violation';
  end if;

  new.reviewed_at := coalesce(new.reviewed_at, now());
  return new;
end;
$$;

create trigger enforce_approval_rules
  before insert or update on public.product_market_approvals
  for each row execute function private.enforce_approval_rules();

-- ---------------------------------------------------------------------------
-- Reviews: verified purchases only (delivered order of the same customer).
-- New reviews always start as pending.
-- ---------------------------------------------------------------------------
create or replace function private.enforce_verified_review()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.id = new.order_item_id
      and oi.product_id = new.product_id
      and o.user_id = new.user_id
      and o.payment_status in ('paid', 'partially_refunded', 'refunded')
      and o.fulfillment_status = 'delivered'
  ) then
    raise exception 'reviews are limited to delivered purchases of this product'
      using errcode = 'check_violation';
  end if;
  new.status := 'pending';
  new.moderated_by := null;
  new.moderated_at := null;
  return new;
end;
$$;

create trigger enforce_verified_review
  before insert on public.reviews
  for each row execute function private.enforce_verified_review();

-- ---------------------------------------------------------------------------
-- Shipments: never ship more units to the customer than were ordered.
-- ---------------------------------------------------------------------------
create or replace function private.enforce_shipment_item_quantity()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_leg public.shipment_leg;
  v_ordered integer;
  v_shipped integer;
begin
  select s.leg into v_leg
  from public.shipments s
  join public.order_items oi on oi.order_id = s.order_id
  where s.id = new.shipment_id and oi.id = new.order_item_id;

  if not found then
    raise exception 'order item does not belong to the shipment''s order'
      using errcode = 'check_violation';
  end if;

  if v_leg = 'supplier_to_merchant' then
    return new;
  end if;

  -- Lock the order item so concurrent shipments are serialized.
  select quantity into v_ordered from public.order_items where id = new.order_item_id for update;

  select coalesce(sum(si.quantity), 0) into v_shipped
  from public.shipment_items si
  join public.shipments s on s.id = si.shipment_id
  where si.order_item_id = new.order_item_id
    and s.leg <> 'supplier_to_merchant';

  if tg_op = 'UPDATE' then
    v_shipped := v_shipped - old.quantity;
  end if;

  if v_shipped + new.quantity > v_ordered then
    raise exception 'shipped quantity (%) would exceed ordered quantity (%)', v_shipped + new.quantity, v_ordered
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger enforce_shipment_item_quantity
  before insert or update on public.shipment_items
  for each row execute function private.enforce_shipment_item_quantity();

-- ---------------------------------------------------------------------------
-- Audit log (insert-only, written by triggers)
-- ---------------------------------------------------------------------------
create or replace function private.audit_row_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, old_data, new_data)
  values (
    auth.uid(),
    coalesce(auth.jwt() ->> 'role', 'database'),
    tg_op,
    tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'variant_id', v_row ->> 'product_id', v_row ->> 'user_id', v_row ->> 'promotion_id'),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'brands', 'categories', 'products', 'product_variants', 'product_prices', 'product_market_approvals',
    'product_compliance_documents', 'suppliers', 'supplier_products', 'supplier_purchase_orders',
    'promotions', 'promotion_targets', 'tax_settings', 'shipping_zones', 'shipping_rates', 'store_settings',
    'user_roles', 'role_permissions', 'refunds', 'return_requests', 'reviews', 'shipments', 'disputes'
  ]
  loop
    execute format(
      'create trigger audit_row_change after insert or update or delete on public.%I for each row execute function private.audit_row_change()',
      t);
  end loop;
end;
$$;

create or replace function private.prevent_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_logs is append-only' using errcode = 'insufficient_privilege';
end;
$$;

create trigger prevent_audit_mutation
  before update or delete on public.audit_logs
  for each row execute function private.prevent_audit_mutation();

-- ---------------------------------------------------------------------------
-- Payment processing (called by the server with the service role only)
-- ---------------------------------------------------------------------------

-- Returns 'new' (first delivery), 'retry' (seen before but not processed) or
-- 'duplicate' (already processed: do nothing).
create or replace function public.record_payment_event(
  p_provider text, p_event_id text, p_event_type text, p_livemode boolean, p_payload jsonb)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.event_processing_status;
begin
  insert into public.payment_events (provider, provider_event_id, event_type, livemode, payload)
  values (p_provider, p_event_id, p_event_type, p_livemode, p_payload)
  on conflict (provider, provider_event_id) do nothing;

  if found then
    return 'new';
  end if;

  select status into v_status
  from public.payment_events
  where provider = p_provider and provider_event_id = p_event_id;

  if v_status in ('processed', 'ignored') then
    return 'duplicate';
  end if;
  return 'retry';
end;
$$;

create or replace function public.complete_payment_event(
  p_provider text, p_event_id text, p_status public.event_processing_status, p_error text default null)
returns void
language sql security definer set search_path = ''
as $$
  update public.payment_events
  set status = p_status, error = p_error, processed_at = now()
  where provider = p_provider and provider_event_id = p_event_id;
$$;

-- Marks an order as paid after a VERIFIED provider event. Idempotent.
-- Returns: 'paid' | 'already_paid' | 'order_not_found' | 'amount_mismatch' | 'livemode_mismatch'
create or replace function public.mark_order_paid(
  p_order_id uuid,
  p_provider text,
  p_provider_payment_id text,
  p_provider_checkout_id text,
  p_amount_cents bigint,
  p_currency public.currency_code,
  p_livemode boolean)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_admin_email text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return 'order_not_found';
  end if;

  if v_order.payment_status in ('paid', 'partially_refunded', 'refunded') then
    return 'already_paid';
  end if;

  if v_order.livemode <> p_livemode then
    return 'livemode_mismatch';
  end if;

  if v_order.total_cents <> p_amount_cents or v_order.currency <> p_currency then
    insert into public.order_status_history (order_id, kind, note, visible_to_customer, actor_kind)
    values (p_order_id, 'note',
            format('Payment amount mismatch: expected %s %s, received %s %s',
                   v_order.total_cents, v_order.currency, p_amount_cents, p_currency),
            false, 'webhook');
    return 'amount_mismatch';
  end if;

  insert into public.payments (order_id, provider, provider_payment_id, provider_checkout_id, status,
                               amount_cents, currency, livemode, succeeded_at)
  values (p_order_id, p_provider, p_provider_payment_id, p_provider_checkout_id, 'succeeded',
          p_amount_cents, p_currency, p_livemode, now())
  on conflict (provider, provider_payment_id) do update
    set status = 'succeeded', succeeded_at = coalesce(public.payments.succeeded_at, now());

  update public.orders set payment_status = 'paid' where id = p_order_id;

  insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
  values ('order_confirmation:' || p_order_id, 'order_confirmation', v_order.email, v_order.locale,
          jsonb_build_object('order_id', p_order_id))
  on conflict (dedupe_key) do nothing;

  select admin_notification_email into v_admin_email from public.store_settings where id = 1;
  if v_admin_email is not null then
    insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
    values ('admin_new_order:' || p_order_id, 'admin_new_order', v_admin_email, 'fr',
            jsonb_build_object('order_id', p_order_id))
    on conflict (dedupe_key) do nothing;
  end if;

  return 'paid';
end;
$$;

create or replace function public.mark_order_payment_failed(p_order_id uuid, p_failure_code text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.payment_status;
begin
  select payment_status into v_status from public.orders where id = p_order_id for update;
  if not found then
    return 'order_not_found';
  end if;
  if v_status <> 'pending' then
    return 'ignored';
  end if;
  update public.orders set payment_status = 'failed' where id = p_order_id;
  if p_failure_code is not null then
    insert into public.order_status_history (order_id, kind, note, visible_to_customer, actor_kind)
    values (p_order_id, 'note', 'Payment failure code: ' || left(p_failure_code, 100), false, 'webhook');
  end if;
  return 'failed';
end;
$$;

-- Reserves a refund before calling the provider. Never exceeds what was paid,
-- and the idempotency key makes a repeated request return the same refund.
create or replace function public.request_refund(
  p_order_id uuid,
  p_amount_cents bigint,
  p_reason text,
  p_idempotency_key text,
  p_return_request_id uuid default null)
returns public.refunds
language plpgsql security definer set search_path = ''
as $$
declare
  v_existing public.refunds%rowtype;
  v_payment public.payments%rowtype;
  v_committed bigint;
  v_refund public.refunds%rowtype;
begin
  if not (private.is_service_role() or private.has_permission('refunds.manage')) then
    raise exception 'not allowed to issue refunds' using errcode = 'insufficient_privilege';
  end if;

  select * into v_existing from public.refunds where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.order_id <> p_order_id or v_existing.amount_cents <> p_amount_cents then
      raise exception 'idempotency key already used with different parameters'
        using errcode = 'unique_violation';
    end if;
    return v_existing;
  end if;

  select * into v_payment
  from public.payments
  where order_id = p_order_id and status in ('succeeded', 'partially_refunded')
  order by created_at
  limit 1
  for update;

  if not found then
    raise exception 'no captured payment for this order' using errcode = 'check_violation';
  end if;

  select coalesce(sum(amount_cents), 0) into v_committed
  from public.refunds
  where payment_id = v_payment.id and status in ('pending', 'succeeded');

  if p_amount_cents <= 0 or v_committed + p_amount_cents > v_payment.amount_cents then
    raise exception 'refund exceeds the refundable amount (remaining: % cents)', v_payment.amount_cents - v_committed
      using errcode = 'check_violation';
  end if;

  insert into public.refunds (order_id, payment_id, return_request_id, idempotency_key, amount_cents,
                              currency, reason, requested_by)
  values (p_order_id, v_payment.id, p_return_request_id, p_idempotency_key, p_amount_cents,
          v_payment.currency, p_reason, auth.uid())
  returning * into v_refund;

  return v_refund;
end;
$$;

-- Applies the provider's answer to a reserved refund. Idempotent.
create or replace function public.apply_refund_result(
  p_refund_id uuid, p_status public.refund_status, p_provider_refund_id text default null)
returns public.refunds
language plpgsql security definer set search_path = ''
as $$
declare
  v_refund public.refunds%rowtype;
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
begin
  select * into v_refund from public.refunds where id = p_refund_id for update;
  if not found then
    raise exception 'refund not found' using errcode = 'no_data_found';
  end if;

  if v_refund.status = p_status then
    return v_refund;
  end if;
  if v_refund.status <> 'pending' then
    raise exception 'refund already finalized as %', v_refund.status using errcode = 'check_violation';
  end if;

  update public.refunds
  set status = p_status,
      provider_refund_id = coalesce(p_provider_refund_id, provider_refund_id),
      completed_at = case when p_status = 'pending' then null else now() end
  where id = p_refund_id
  returning * into v_refund;

  if p_status = 'succeeded' then
    select * into v_payment from public.payments where id = v_refund.payment_id for update;
    update public.payments
    set refunded_cents = v_payment.refunded_cents + v_refund.amount_cents,
        status = case when v_payment.refunded_cents + v_refund.amount_cents >= v_payment.amount_cents
                      then 'refunded'::public.payment_record_status
                      else 'partially_refunded'::public.payment_record_status end
    where id = v_payment.id;

    select * into v_order from public.orders where id = v_refund.order_id for update;
    update public.orders
    set refunded_cents = v_order.refunded_cents + v_refund.amount_cents,
        payment_status = case when v_order.refunded_cents + v_refund.amount_cents >= v_order.total_cents
                              then 'refunded'::public.payment_status
                              else 'partially_refunded'::public.payment_status end
    where id = v_order.id;
  end if;

  return v_refund;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storefront helpers (read-only, safe to expose)
-- ---------------------------------------------------------------------------

-- Real popularity: ranked by units sold in live, paid orders. Never invented.
create or replace function public.get_popular_product_ids(p_limit integer default 24)
returns table (product_id uuid, rank bigint)
language sql stable security definer set search_path = ''
as $$
  select ranked.product_id, ranked.rank
  from (
    select oi.product_id, row_number() over (order by sum(oi.quantity) desc, oi.product_id) as rank
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    join public.products p on p.id = oi.product_id and p.status = 'published'
    where o.livemode and o.payment_status in ('paid', 'partially_refunded')
    group by oi.product_id
  ) ranked
  order by ranked.rank
  limit least(greatest(p_limit, 1), 100);
$$;

-- Whether each variant has an active preferred supplier serving each market,
-- without exposing supplier identities or costs.
create or replace function public.get_variant_sourcing(p_variant_ids uuid[])
returns table (
  variant_id uuid,
  ships_to_ca boolean,
  ships_to_us boolean,
  processing_days_min smallint,
  processing_days_max smallint,
  shipping_days_min smallint,
  shipping_days_max smallint)
language sql stable security definer set search_path = ''
as $$
  select v.id,
         coalesce(bool_or(s.status = 'active' and sp.is_active and 'CA' = any (s.served_countries)), false),
         coalesce(bool_or(s.status = 'active' and sp.is_active and 'US' = any (s.served_countries)), false),
         min(s.processing_days_min) filter (where sp.is_preferred),
         max(s.processing_days_max) filter (where sp.is_preferred),
         min(s.shipping_days_min) filter (where sp.is_preferred),
         max(s.shipping_days_max) filter (where sp.is_preferred)
  from public.product_variants v
  join public.products p on p.id = v.product_id and p.status = 'published'
  left join public.supplier_products sp on sp.variant_id = v.id
  left join public.suppliers s on s.id = sp.supplier_id
  where v.id = any (p_variant_ids)
  group by v.id;
$$;
