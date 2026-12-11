-- =============================================================================
-- Sweet Web Beauty — supplier purchase orders (dropshipping) and delivery issues
--
-- * Purchase orders are generated from a PAID order, one per supplier (the
--   supplier recorded at checkout, else the preferred active supplier).
-- * A purchase order follows a controlled life cycle; the order's supplier
--   status follows automatically. Nothing is ever sent to a supplier here:
--   sending is a separate, explicit action of the owner.
-- * Delivery problems are recorded per order (lost, damaged, delayed…).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Purchase order life cycle
-- ---------------------------------------------------------------------------
create or replace function private.is_allowed_po_transition(p_from public.purchase_order_status, p_to public.purchase_order_status)
returns boolean
language sql immutable
as $$
  select (p_from, p_to) in (
    ('draft'::public.purchase_order_status, 'sent'::public.purchase_order_status),
    ('draft', 'cancelled'),
    ('sent', 'confirmed'),
    ('sent', 'problem'),
    ('sent', 'shipped'),
    ('sent', 'cancelled'),
    ('confirmed', 'shipped'),
    ('confirmed', 'problem'),
    ('confirmed', 'cancelled'),
    ('problem', 'sent'),
    ('problem', 'confirmed'),
    ('problem', 'shipped'),
    ('problem', 'cancelled'),
    ('shipped', 'problem')
  );
$$;

create or replace function private.enforce_purchase_order_rules()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status then
    if not private.is_allowed_po_transition(old.status, new.status) then
      raise exception 'invalid purchase order status transition: % -> %', old.status, new.status
        using errcode = 'check_violation';
    end if;
    if new.status = 'sent' and new.sent_at is null then
      new.sent_at := now();
    end if;
    if new.status = 'confirmed' and new.confirmed_at is null then
      new.confirmed_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger enforce_purchase_order_rules before update on public.supplier_purchase_orders
  for each row execute function private.enforce_purchase_order_rules();

-- The order's supplier status mirrors its purchase orders.
create or replace function private.sync_procurement_status(p_order_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_current public.procurement_status;
  v_payment public.payment_status;
  v_statuses public.purchase_order_status[];
  v_target public.procurement_status;
begin
  select procurement_status, payment_status into v_current, v_payment from public.orders where id = p_order_id;
  if not found or v_payment not in ('paid', 'partially_refunded') then
    return;
  end if;
  select array_agg(status) into v_statuses
  from public.supplier_purchase_orders
  where order_id = p_order_id and status <> 'cancelled';
  if v_statuses is null then
    return;
  end if;

  v_target := case
    when 'problem' = any (v_statuses) then 'supplier_issue'
    when v_statuses <@ array['confirmed', 'shipped']::public.purchase_order_status[] then 'confirmed'
    when v_statuses <@ array['sent', 'confirmed', 'shipped']::public.purchase_order_status[] then 'ordered'
    else 'awaiting_supplier'
  end;

  if v_target = v_current then
    return;
  end if;
  -- Step through "ordered" when the direct move is not an allowed transition.
  if not private.is_allowed_transition('procurement', v_current::text, v_target::text)
     and v_target = 'confirmed'
     and private.is_allowed_transition('procurement', v_current::text, 'ordered') then
    update public.orders set procurement_status = 'ordered' where id = p_order_id;
    v_current := 'ordered';
  end if;
  if private.is_allowed_transition('procurement', v_current::text, v_target::text) then
    update public.orders set procurement_status = v_target where id = p_order_id;
  end if;
end;
$$;

create or replace function private.after_purchase_order_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    insert into public.order_status_history (order_id, kind, from_status, to_status, note, visible_to_customer, actor_user_id, actor_kind)
    values (new.order_id, 'procurement', old.status::text, new.status::text,
            left(format('Bon de commande %s : %s → %s', new.po_number, old.status, new.status), 2000),
            false, auth.uid(), case when private.is_service_role() then 'system' else 'admin' end);
  end if;
  perform private.sync_procurement_status(new.order_id);
  return null;
end;
$$;

create trigger after_purchase_order_change after insert or update of status on public.supplier_purchase_orders
  for each row execute function private.after_purchase_order_change();

-- ---------------------------------------------------------------------------
-- 2. Generation from a paid order (owner with suppliers.manage + MFA, or server)
-- Returns { "created": n, "missing": ["product — format", ...] }
-- ---------------------------------------------------------------------------
create or replace function public.generate_purchase_orders(p_order_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_po_id uuid;
  v_created integer := 0;
  v_missing text[] := '{}';
  v_supplier uuid;
begin
  if not (private.is_service_role() or private.has_permission('suppliers.manage')) then
    raise exception 'not allowed to create purchase orders' using errcode = 'insufficient_privilege';
  end if;
  select * into v_order from public.orders where id = p_order_id;
  if not found then
    raise exception 'order not found' using errcode = 'no_data_found';
  end if;
  if v_order.payment_status not in ('paid', 'partially_refunded') or v_order.cancelled_at is not null then
    raise exception 'purchase orders require a paid, active order' using errcode = 'check_violation';
  end if;

  create temporary table if not exists pg_temp.po_lines (
    order_item_id uuid, supplier_id uuid, quantity integer, unit_cost_cents bigint, cost_currency char(3), label text
  ) on commit drop;
  truncate pg_temp.po_lines;

  for v_item in
    select oi.id, oi.variant_id, oi.product_name, oi.variant_name, oi.quantity, oi.supplier_id,
           oi.unit_cost_cents, oi.cost_currency,
           oi.quantity - coalesce((
             select sum(poi.quantity) from public.supplier_purchase_order_items poi
             join public.supplier_purchase_orders po on po.id = poi.purchase_order_id
             where poi.order_item_id = oi.id and po.status <> 'cancelled'), 0) as remaining
    from public.order_items oi
    where oi.order_id = p_order_id
  loop
    continue when v_item.remaining <= 0;
    -- The supplier recorded at checkout if still active, else the preferred active one.
    v_supplier := null;
    if v_item.supplier_id is not null and exists (select 1 from public.suppliers s where s.id = v_item.supplier_id and s.status = 'active') then
      v_supplier := v_item.supplier_id;
      insert into pg_temp.po_lines values (v_item.id, v_supplier, v_item.remaining, v_item.unit_cost_cents, v_item.cost_currency,
                                           v_item.product_name || ' — ' || v_item.variant_name);
    else
      insert into pg_temp.po_lines
      select v_item.id, sp.supplier_id, v_item.remaining, sp.unit_cost_cents, sp.cost_currency, v_item.product_name || ' — ' || v_item.variant_name
      from public.supplier_products sp join public.suppliers s on s.id = sp.supplier_id
      where sp.variant_id = v_item.variant_id and sp.is_active and s.status = 'active'
      order by sp.is_preferred desc, sp.unit_cost_cents
      limit 1;
      if not found then
        v_missing := v_missing || (v_item.product_name || ' — ' || v_item.variant_name);
      end if;
    end if;
  end loop;

  for v_supplier in select distinct supplier_id from pg_temp.po_lines loop
    insert into public.supplier_purchase_orders (supplier_id, order_id, status, delivery_mode, total_cost_cents, cost_currency, created_by)
    select v_supplier, p_order_id, 'draft', 'direct_to_customer',
           case when count(distinct cost_currency) = 1 and bool_and(unit_cost_cents is not null) then sum(unit_cost_cents * quantity) end,
           case when count(distinct cost_currency) = 1 and bool_and(unit_cost_cents is not null) then min(cost_currency) end,
           auth.uid()
    from pg_temp.po_lines where supplier_id = v_supplier
    returning id into v_po_id;

    insert into public.supplier_purchase_order_items (purchase_order_id, order_item_id, quantity, unit_cost_cents)
    select v_po_id, order_item_id, quantity, unit_cost_cents from pg_temp.po_lines where supplier_id = v_supplier;
    v_created := v_created + 1;
  end loop;

  return jsonb_build_object('created', v_created, 'missing', to_jsonb(v_missing));
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Delivery issues (lost, damaged, delayed parcels…)
-- ---------------------------------------------------------------------------
create table public.delivery_issues (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  shipment_id uuid references public.shipments (id) on delete set null,
  purchase_order_id uuid references public.supplier_purchase_orders (id) on delete set null,
  kind text not null check (kind in ('lost', 'damaged', 'delayed', 'wrong_address', 'wrong_item', 'returned_to_sender', 'customs', 'other')),
  description text not null check (char_length(description) between 3 and 2000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution text check (char_length(resolution) <= 2000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  updated_at timestamptz not null default now()
);
create index delivery_issues_order_idx on public.delivery_issues (order_id, created_at desc);
alter table public.delivery_issues enable row level security;
create trigger set_updated_at before update on public.delivery_issues
  for each row execute function private.set_updated_at();
create trigger audit_row_change after insert or update or delete on public.delivery_issues
  for each row execute function private.audit_row_change();

grant select, insert, update on public.delivery_issues to authenticated;
create policy delivery_issues_staff on public.delivery_issues
  for all to authenticated
  using ((select private.has_permission('orders.manage')))
  with check ((select private.has_permission('orders.manage')));

create or replace function private.after_delivery_issue()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.fulfillment_status;
begin
  if tg_op = 'INSERT' then
    select fulfillment_status into v_status from public.orders where id = new.order_id;
    if private.is_allowed_transition('fulfillment', v_status::text, 'delivery_exception') then
      update public.orders set fulfillment_status = 'delivery_exception' where id = new.order_id;
    end if;
    insert into public.order_status_history (order_id, kind, note, visible_to_customer, actor_user_id, actor_kind)
    values (new.order_id, 'note', left('Problème de livraison signalé (' || new.kind || ') : ' || new.description, 2000), false, auth.uid(), 'admin');
  elsif new.status = 'resolved' and old.status = 'open' then
    insert into public.order_status_history (order_id, kind, note, visible_to_customer, actor_user_id, actor_kind)
    values (new.order_id, 'note', left('Problème de livraison résolu : ' || coalesce(new.resolution, ''), 2000), false, auth.uid(), 'admin');
  end if;
  return null;
end;
$$;

create trigger after_delivery_issue after insert or update of status on public.delivery_issues
  for each row execute function private.after_delivery_issue();

create or replace function private.stamp_delivery_issue()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'resolved' and old.status = 'open' then
    new.resolved_at := now();
  end if;
  return new;
end;
$$;

create trigger stamp_delivery_issue before update on public.delivery_issues
  for each row execute function private.stamp_delivery_issue();

-- ---------------------------------------------------------------------------
-- 4. Privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.generate_purchase_orders(uuid) from public, anon;
grant execute on function public.generate_purchase_orders(uuid) to authenticated, service_role;
revoke execute on function private.sync_procurement_status(uuid) from public, anon, authenticated;
revoke execute on function private.after_purchase_order_change() from public, anon, authenticated;
revoke execute on function private.after_delivery_issue() from public, anon, authenticated;
