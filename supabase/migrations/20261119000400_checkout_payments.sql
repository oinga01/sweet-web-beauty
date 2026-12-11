-- =============================================================================
-- Sweet Web Beauty — checkout and payments (Stripe, test mode first)
--
-- * Orders are created by the server from its own quote (never from amounts
--   sent by the browser), together with their lines, in one transaction. One
--   checkout attempt can never create two orders (checkout_reference).
-- * Each Stripe Checkout session is registered as a pending payment and at most
--   one stays open per order. A second successful payment for an order that is
--   already paid (or cancelled) is reported so the server refunds it.
-- * Cancellations, refunds and disputes queue the matching emails and alerts.
-- Every function is for the trusted server (service_role) unless stated.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Order creation
-- ---------------------------------------------------------------------------
create or replace function public.create_checkout_order(p_order jsonb, p_items jsonb)
returns table (order_id uuid, order_number text, total_cents bigint, created boolean)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_ref text := p_order->>'checkout_reference';
  v_existing public.orders%rowtype;
  v_order public.orders%rowtype;
  v_item jsonb;
  v_quantity integer;
  v_unit bigint;
  v_line_discount bigint;
  v_sum bigint := 0;
  v_discount_sum bigint := 0;
  v_supplier_id uuid;
  v_unit_cost bigint;
  v_cost_currency char(3);
begin
  if v_ref is null or char_length(v_ref) < 16 or char_length(v_ref) > 200 then
    raise exception 'checkout reference required' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'order items required' using errcode = 'check_violation';
  end if;

  select * into v_existing from public.orders o where o.checkout_reference = v_ref;
  if found then
    return query select v_existing.id, v_existing.order_number, v_existing.total_cents, false;
    return;
  end if;

  begin
    insert into public.orders (user_id, email, locale, market, currency, subtotal_cents, discount_cents,
      shipping_cents, tax_cents, total_cents, shipping_address, billing_address, tax_breakdown, shipping_method,
      delivery_estimate, promotion_id, promotion_code, customs_terms, customer_note, checkout_reference, livemode)
    values (
      nullif(p_order->>'user_id', '')::uuid,
      lower(p_order->>'email'),
      (p_order->>'locale')::public.locale_code,
      (p_order->>'market')::public.market,
      (p_order->>'currency')::public.currency_code,
      (p_order->>'subtotal_cents')::bigint,
      (p_order->>'discount_cents')::bigint,
      (p_order->>'shipping_cents')::bigint,
      (p_order->>'tax_cents')::bigint,
      (p_order->>'total_cents')::bigint,
      p_order->'shipping_address',
      case when jsonb_typeof(p_order->'billing_address') = 'object' then p_order->'billing_address' end,
      coalesce(p_order->'tax_breakdown', '[]'::jsonb),
      case when jsonb_typeof(p_order->'shipping_method') = 'object' then p_order->'shipping_method' end,
      case when jsonb_typeof(p_order->'delivery_estimate') = 'object' then p_order->'delivery_estimate' end,
      nullif(p_order->>'promotion_id', '')::uuid,
      nullif(p_order->>'promotion_code', ''),
      nullif(p_order->>'customs_terms', ''),
      nullif(p_order->>'customer_note', ''),
      v_ref,
      coalesce((p_order->>'livemode')::boolean, false))
    returning * into v_order;
  exception when unique_violation then
    -- Same attempt submitted twice at the same instant: return the first order.
    select * into v_existing from public.orders o where o.checkout_reference = v_ref;
    return query select v_existing.id, v_existing.order_number, v_existing.total_cents, false;
    return;
  end;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_quantity := (v_item->>'quantity')::integer;
    v_unit := (v_item->>'unit_price_cents')::bigint;
    v_line_discount := coalesce((v_item->>'line_discount_cents')::bigint, 0);

    -- Purchase cost snapshot from the preferred active supplier (private data,
    -- never sent by the browser): it makes margins reliable later.
    v_supplier_id := null;
    v_unit_cost := null;
    v_cost_currency := null;
    select sp.supplier_id, sp.unit_cost_cents, sp.cost_currency
      into v_supplier_id, v_unit_cost, v_cost_currency
    from public.supplier_products sp
    join public.suppliers s on s.id = sp.supplier_id
    where sp.variant_id = (v_item->>'variant_id')::uuid and sp.is_active and s.status = 'active'
    order by sp.is_preferred desc, sp.unit_cost_cents
    limit 1;

    insert into public.order_items (order_id, product_id, variant_id, product_name, variant_name, sku, brand_name,
      image_url, unit_price_cents, quantity, line_subtotal_cents, line_discount_cents, line_total_cents,
      supplier_id, unit_cost_cents, cost_currency)
    values (v_order.id, (v_item->>'product_id')::uuid, (v_item->>'variant_id')::uuid, v_item->>'product_name',
      v_item->>'variant_name', v_item->>'sku', nullif(v_item->>'brand_name', ''), nullif(v_item->>'image_url', ''),
      v_unit, v_quantity, v_unit * v_quantity, v_line_discount, v_unit * v_quantity - v_line_discount,
      v_supplier_id, v_unit_cost, v_cost_currency);

    v_sum := v_sum + v_unit * v_quantity;
    v_discount_sum := v_discount_sum + v_line_discount;
  end loop;

  if v_sum <> v_order.subtotal_cents or v_discount_sum <> v_order.discount_cents then
    raise exception 'order lines do not match the order totals' using errcode = 'check_violation';
  end if;

  insert into public.order_status_history (order_id, kind, to_status, note, visible_to_customer, actor_kind)
  values (v_order.id, 'payment', 'pending', 'Commande créée, en attente de paiement', true, 'system');

  return query select v_order.id, v_order.order_number, v_order.total_cents, true;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Checkout sessions: one open session per order
-- ---------------------------------------------------------------------------
create or replace function public.register_checkout_session(
  p_order_id uuid, p_session_id text, p_amount_cents bigint, p_currency public.currency_code, p_livemode boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.payments
  set status = 'cancelled', updated_at = now()
  where order_id = p_order_id and status = 'pending' and provider_checkout_id is distinct from p_session_id;

  insert into public.payments (order_id, provider, provider_checkout_id, status, amount_cents, currency, livemode)
  values (p_order_id, 'stripe', p_session_id, 'pending', p_amount_cents, p_currency, p_livemode)
  on conflict (provider, provider_checkout_id) do nothing;
end;
$$;

create or replace function public.close_checkout_session(p_session_id text)
returns void
language sql security definer set search_path = ''
as $$
  update public.payments
  set status = 'cancelled', updated_at = now()
  where provider = 'stripe' and provider_checkout_id = p_session_id and status = 'pending';
$$;

-- ---------------------------------------------------------------------------
-- 3. Payment confirmation (replaces the first version). Idempotent.
-- Returns 'paid' | 'already_paid' | 'duplicate_payment' | 'order_cancelled'
--       | 'order_not_found' | 'amount_mismatch' | 'livemode_mismatch'
-- ---------------------------------------------------------------------------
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
    -- The same payment reported twice (webhook + confirmation page) is harmless;
    -- a DIFFERENT payment for a paid order is a double payment to refund.
    if exists (select 1 from public.payments
               where order_id = p_order_id and provider = p_provider
                 and provider_payment_id = p_provider_payment_id and status <> 'refunded') then
      return 'already_paid';
    end if;
    return 'duplicate_payment';
  end if;

  if v_order.cancelled_at is not null then
    return 'order_cancelled';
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

  update public.payments
  set provider_payment_id = p_provider_payment_id,
      status = 'succeeded',
      amount_cents = p_amount_cents,
      succeeded_at = coalesce(succeeded_at, now()),
      updated_at = now()
  where provider = p_provider and provider_checkout_id = p_provider_checkout_id and order_id = p_order_id;

  if not found then
    insert into public.payments (order_id, provider, provider_payment_id, provider_checkout_id, status,
                                 amount_cents, currency, livemode, succeeded_at)
    values (p_order_id, p_provider, p_provider_payment_id, p_provider_checkout_id, 'succeeded',
            p_amount_cents, p_currency, p_livemode, now())
    on conflict (provider, provider_payment_id) do update
      set status = 'succeeded', succeeded_at = coalesce(public.payments.succeeded_at, now());
  end if;

  -- Any other session still open for this order can no longer be paid.
  update public.payments
  set status = 'cancelled', updated_at = now()
  where order_id = p_order_id and status = 'pending';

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

-- A payment that must not be kept (double payment, or payment for a cancelled
-- order) once the server has refunded it at the provider: kept for the record.
create or replace function public.record_extra_payment(
  p_order_id uuid,
  p_provider_payment_id text,
  p_provider_checkout_id text,
  p_amount_cents bigint,
  p_currency public.currency_code,
  p_livemode boolean,
  p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin_email text;
begin
  update public.payments
  set provider_payment_id = p_provider_payment_id, status = 'refunded', amount_cents = p_amount_cents,
      refunded_cents = p_amount_cents, succeeded_at = coalesce(succeeded_at, now()), updated_at = now()
  where provider = 'stripe' and provider_checkout_id = p_provider_checkout_id and order_id = p_order_id;

  if not found then
    insert into public.payments (order_id, provider, provider_payment_id, provider_checkout_id, status,
                                 amount_cents, currency, refunded_cents, livemode, succeeded_at)
    values (p_order_id, 'stripe', p_provider_payment_id, null, 'refunded',
            p_amount_cents, p_currency, p_amount_cents, p_livemode, now())
    on conflict (provider, provider_payment_id) do nothing;
  end if;

  insert into public.order_status_history (order_id, kind, note, visible_to_customer, actor_kind)
  values (p_order_id, 'note',
          left(format('Paiement supplémentaire %s remboursé automatiquement (%s).', p_provider_payment_id, p_reason), 2000),
          false, 'webhook');

  select admin_notification_email into v_admin_email from public.store_settings where id = 1;
  if v_admin_email is not null then
    insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
    values ('admin_extra_payment:' || p_provider_payment_id, 'admin_extra_payment', v_admin_email, 'fr',
            jsonb_build_object('order_id', p_order_id, 'amount_cents', p_amount_cents, 'currency', p_currency,
                               'reason', p_reason))
    on conflict (dedupe_key) do nothing;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Cancellation (server, or staff with orders.manage + MFA)
-- Returns 'cancelled' | 'already_cancelled' | 'already_shipped' | 'order_not_found'
-- Refunds are separate: a paid order is refunded from the order page.
-- ---------------------------------------------------------------------------
create or replace function public.cancel_order(p_order_id uuid, p_reason text, p_notify boolean default true)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  if not (private.is_service_role() or private.has_permission('orders.manage')) then
    raise exception 'not allowed to cancel orders' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then
    raise exception 'cancellation reason required' using errcode = 'check_violation';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return 'order_not_found';
  end if;
  if v_order.cancelled_at is not null then
    return 'already_cancelled';
  end if;
  if v_order.fulfillment_status not in ('not_shipped', 'preparing') then
    return 'already_shipped';
  end if;

  update public.orders set cancelled_at = now() where id = p_order_id;
  update public.payments set status = 'cancelled', updated_at = now()
  where order_id = p_order_id and status = 'pending';
  update public.supplier_purchase_orders set status = 'cancelled', updated_at = now()
  where order_id = p_order_id and status in ('draft', 'sent');

  insert into public.order_status_history (order_id, kind, note, visible_to_customer, actor_user_id, actor_kind)
  values (p_order_id, 'note', left('Commande annulée : ' || btrim(p_reason), 2000), true, auth.uid(),
          case when private.is_service_role() then 'system' else 'admin' end);

  if p_notify then
    insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
    values ('order_cancelled:' || p_order_id, 'order_cancelled', v_order.email, v_order.locale,
            jsonb_build_object('order_id', p_order_id, 'reason', left(btrim(p_reason), 500)))
    on conflict (dedupe_key) do nothing;
  end if;

  return 'cancelled';
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Refund results (replaces the first version): emails the customer when a
--    refund succeeds, alerts the owner when it fails. Idempotent.
-- ---------------------------------------------------------------------------
create or replace function public.apply_refund_result(
  p_refund_id uuid, p_status public.refund_status, p_provider_refund_id text default null)
returns public.refunds
language plpgsql security definer set search_path = ''
as $$
declare
  v_refund public.refunds%rowtype;
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
  v_admin_email text;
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

  select * into v_order from public.orders where id = v_refund.order_id for update;

  if p_status = 'succeeded' then
    select * into v_payment from public.payments where id = v_refund.payment_id for update;
    update public.payments
    set refunded_cents = v_payment.refunded_cents + v_refund.amount_cents,
        status = case when v_payment.refunded_cents + v_refund.amount_cents >= v_payment.amount_cents
                      then 'refunded'::public.payment_record_status
                      else 'partially_refunded'::public.payment_record_status end
    where id = v_payment.id;

    update public.orders
    set refunded_cents = v_order.refunded_cents + v_refund.amount_cents,
        payment_status = case when v_order.refunded_cents + v_refund.amount_cents >= v_order.total_cents
                              then 'refunded'::public.payment_status
                              else 'partially_refunded'::public.payment_status end
    where id = v_order.id;

    insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
    values ('refund_processed:' || v_refund.id, 'refund_processed', v_order.email, v_order.locale,
            jsonb_build_object('order_id', v_order.id, 'refund_id', v_refund.id,
                               'amount_cents', v_refund.amount_cents, 'currency', v_refund.currency))
    on conflict (dedupe_key) do nothing;
  elsif p_status = 'failed' then
    select admin_notification_email into v_admin_email from public.store_settings where id = 1;
    if v_admin_email is not null then
      insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
      values ('admin_refund_failed:' || v_refund.id, 'admin_refund_failed', v_admin_email, 'fr',
              jsonb_build_object('order_id', v_order.id, 'refund_id', v_refund.id,
                                 'amount_cents', v_refund.amount_cents, 'currency', v_refund.currency))
      on conflict (dedupe_key) do nothing;
    end if;
  end if;

  return v_refund;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Disputes (chargebacks) reported by the provider
-- Returns 'created' | 'updated' | 'payment_not_found'
-- ---------------------------------------------------------------------------
create or replace function public.upsert_dispute(
  p_provider_dispute_id text,
  p_provider_payment_id text,
  p_amount_cents bigint,
  p_currency public.currency_code,
  p_reason text,
  p_status public.dispute_status,
  p_evidence_due_by timestamptz)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_admin_email text;
begin
  select * into v_payment from public.payments
  where provider = 'stripe' and provider_payment_id = p_provider_payment_id;
  if not found then
    return 'payment_not_found';
  end if;

  if exists (select 1 from public.disputes where provider_dispute_id = p_provider_dispute_id) then
    update public.disputes
    set status = p_status, amount_cents = p_amount_cents, reason = left(p_reason, 200),
        evidence_due_by = p_evidence_due_by, updated_at = now()
    where provider_dispute_id = p_provider_dispute_id;
    return 'updated';
  end if;

  insert into public.disputes (payment_id, order_id, provider_dispute_id, amount_cents, currency, reason, status, evidence_due_by)
  values (v_payment.id, v_payment.order_id, p_provider_dispute_id, p_amount_cents, p_currency, left(p_reason, 200),
          p_status, p_evidence_due_by);

  insert into public.order_status_history (order_id, kind, note, visible_to_customer, actor_kind)
  values (v_payment.order_id, 'note', left(format('Litige ouvert par la banque de la cliente (%s).', p_reason), 2000),
          false, 'webhook');

  select admin_notification_email into v_admin_email from public.store_settings where id = 1;
  if v_admin_email is not null then
    insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
    values ('admin_dispute:' || p_provider_dispute_id, 'admin_dispute', v_admin_email, 'fr',
            jsonb_build_object('order_id', v_payment.order_id, 'amount_cents', p_amount_cents,
                               'currency', p_currency, 'reason', p_reason, 'evidence_due_by', p_evidence_due_by))
    on conflict (dedupe_key) do nothing;
  end if;
  return 'created';
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Privileges: new functions are for the server only, except cancel_order
--    which checks the staff permission itself.
-- ---------------------------------------------------------------------------
revoke execute on function public.create_checkout_order(jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.register_checkout_session(uuid, text, bigint, public.currency_code, boolean) from public, anon, authenticated;
revoke execute on function public.close_checkout_session(text) from public, anon, authenticated;
revoke execute on function public.mark_order_paid(uuid, text, text, text, bigint, public.currency_code, boolean) from public, anon, authenticated;
revoke execute on function public.record_extra_payment(uuid, text, text, bigint, public.currency_code, boolean, text) from public, anon, authenticated;
revoke execute on function public.cancel_order(uuid, text, boolean) from public, anon;
revoke execute on function public.apply_refund_result(uuid, public.refund_status, text) from public, anon, authenticated;
revoke execute on function public.upsert_dispute(text, text, bigint, public.currency_code, text, public.dispute_status, timestamptz) from public, anon, authenticated;

grant execute on function public.create_checkout_order(jsonb, jsonb) to service_role;
grant execute on function public.register_checkout_session(uuid, text, bigint, public.currency_code, boolean) to service_role;
grant execute on function public.close_checkout_session(text) to service_role;
grant execute on function public.mark_order_paid(uuid, text, text, text, bigint, public.currency_code, boolean) to service_role;
grant execute on function public.record_extra_payment(uuid, text, text, bigint, public.currency_code, boolean, text) to service_role;
grant execute on function public.cancel_order(uuid, text, boolean) to authenticated, service_role;
grant execute on function public.apply_refund_result(uuid, public.refund_status, text) to service_role;
grant execute on function public.upsert_dispute(text, text, bigint, public.currency_code, text, public.dispute_status, timestamptz) to service_role;

-- Payments and refunds are now listed in the audit log too.
create trigger audit_row_change after insert or update or delete on public.payments
  for each row execute function private.audit_row_change();
