-- =============================================================================
-- Sweet Web Beauty — customer support and returns
--
-- * Support requests get a reference, a category, a priority (urgent when a
--   skin reaction, a complaint or a payment problem is mentioned) and a
--   conversation thread. Customers only ever see their own requests, and never
--   the staff's internal notes.
-- * Returns are requested by the customer from her account (or recorded by the
--   staff). The database checks ownership, the return window and quantities,
--   and enforces the return life cycle whatever the path.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Support requests and their conversation
-- ---------------------------------------------------------------------------
create sequence public.support_reference_seq start 1001;

alter table public.support_requests
  add column reference text unique default ('SUP-' || lpad(nextval('public.support_reference_seq')::text, 7, '0')),
  add column category text not null default 'other'
    check (category in ('order', 'delivery', 'product', 'return', 'payment', 'account', 'complaint', 'privacy', 'other')),
  add column priority text not null default 'normal' check (priority in ('normal', 'urgent')),
  add column last_message_at timestamptz not null default now();
alter table public.support_requests alter column reference set not null;
create index support_requests_open_idx on public.support_requests (status, priority, last_message_at desc);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.support_requests (id) on delete cascade,
  author text not null check (author in ('customer', 'staff')),
  author_user_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 5000),
  internal boolean not null default false,
  created_at timestamptz not null default now(),
  constraint support_messages_internal_staff check (not internal or author = 'staff')
);
create index support_messages_request_idx on public.support_messages (request_id, created_at);
alter table public.support_messages enable row level security;
create trigger audit_row_change after insert or update or delete on public.support_messages
  for each row execute function private.audit_row_change();

-- Existing requests keep their first message in the thread.
insert into public.support_messages (request_id, author, author_user_id, body, created_at)
select id, 'customer', user_id, message, created_at from public.support_requests;

grant select on public.support_messages to authenticated;
create policy support_messages_read on public.support_messages
  for select to authenticated
  using (
    (select private.has_permission('customers.view'))
    or (not internal and exists (
      select 1 from public.support_requests r where r.id = request_id and r.user_id = (select auth.uid())))
  );

create or replace function private.support_priority(p_category text, p_text text)
returns text
language sql immutable
as $$
  select case
    when p_category in ('complaint', 'payment')
      or p_text ~* '(r[ée]action|allerg|br[ûu]lure|irritation|urgent|fraud|rash|reaction|burn|stolen|vol[ée] )'
    then 'urgent' else 'normal' end;
$$;

-- Server only (the public form is rate limited by the server).
create or replace function public.create_support_request(
  p_user_id uuid,
  p_name text,
  p_email text,
  p_subject text,
  p_message text,
  p_category text,
  p_order_number text,
  p_locale public.locale_code)
returns table (request_id uuid, reference text, priority text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_order_id uuid;
  v_request public.support_requests%rowtype;
  v_admin text;
begin
  if p_order_number is not null and btrim(p_order_number) <> '' then
    -- The order is only linked when it belongs to the person writing.
    select o.id into v_order_id from public.orders o
    where o.order_number = upper(btrim(p_order_number))
      and (o.email = lower(btrim(p_email)) or (p_user_id is not null and o.user_id = p_user_id));
  end if;

  insert into public.support_requests (user_id, order_id, name, email, subject, message, locale, category, priority)
  values (p_user_id, v_order_id, btrim(p_name), lower(btrim(p_email)), btrim(p_subject), btrim(p_message), p_locale,
          p_category, private.support_priority(p_category, p_subject || ' ' || p_message))
  returning * into v_request;

  insert into public.support_messages (request_id, author, author_user_id, body)
  values (v_request.id, 'customer', p_user_id, btrim(p_message));

  insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
  values ('support_received:' || v_request.id, 'support_received', v_request.email, p_locale,
          jsonb_build_object('reference', v_request.reference, 'message', left(v_request.message, 1000)))
  on conflict (dedupe_key) do nothing;

  if v_request.priority = 'urgent' then
    select admin_notification_email into v_admin from public.store_settings where id = 1;
    if v_admin is not null then
      insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
      values ('admin_support_urgent:' || v_request.id, 'admin_support_urgent', v_admin, 'fr',
              jsonb_build_object('reference', v_request.reference, 'subject', v_request.subject,
                                 'excerpt', left(v_request.message, 300), 'request_id', v_request.id, 'kind', 'support'))
      on conflict (dedupe_key) do nothing;
    end if;
  end if;

  return query select v_request.id, v_request.reference, v_request.priority;
end;
$$;

-- A signed-in customer answers in her own thread.
create or replace function public.add_support_message(p_request_id uuid, p_body text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.support_requests%rowtype;
  v_message_id uuid;
  v_admin text;
begin
  select * into v_request from public.support_requests where id = p_request_id for update;
  if not found or v_request.user_id is null or v_request.user_id is distinct from auth.uid() then
    raise exception 'request not found' using errcode = 'insufficient_privilege';
  end if;
  if v_request.status = 'closed' then
    return 'closed';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 5000 then
    raise exception 'message required' using errcode = 'check_violation';
  end if;

  insert into public.support_messages (request_id, author, author_user_id, body)
  values (p_request_id, 'customer', auth.uid(), btrim(p_body))
  returning id into v_message_id;

  update public.support_requests
  set status = 'open', last_message_at = now(),
      priority = case when private.support_priority(category, p_body) = 'urgent' then 'urgent' else priority end
  where id = p_request_id
  returning * into v_request;

  if v_request.priority = 'urgent' then
    select admin_notification_email into v_admin from public.store_settings where id = 1;
    if v_admin is not null then
      insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
      values ('admin_support_urgent:' || v_message_id, 'admin_support_urgent', v_admin, 'fr',
              jsonb_build_object('reference', v_request.reference, 'subject', v_request.subject,
                                 'excerpt', left(p_body, 300), 'request_id', v_request.id, 'kind', 'support'))
      on conflict (dedupe_key) do nothing;
    end if;
  end if;
  return 'added';
end;
$$;

-- Staff answer (emailed to the customer) or internal note, plus status/priority.
create or replace function public.reply_support_request(
  p_request_id uuid, p_body text, p_internal boolean, p_status public.support_status, p_priority text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.support_requests%rowtype;
  v_message_id uuid;
begin
  if not (private.is_service_role() or private.has_permission('customers.view')) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into v_request from public.support_requests where id = p_request_id for update;
  if not found then
    return 'not_found';
  end if;

  if p_body is not null and btrim(p_body) <> '' then
    if char_length(btrim(p_body)) > 5000 then
      raise exception 'message too long' using errcode = 'check_violation';
    end if;
    insert into public.support_messages (request_id, author, author_user_id, body, internal)
    values (p_request_id, 'staff', auth.uid(), btrim(p_body), coalesce(p_internal, false))
    returning id into v_message_id;
    if not coalesce(p_internal, false) then
      insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
      values ('support_reply:' || v_message_id, 'support_reply', v_request.email, v_request.locale,
              jsonb_build_object('reference', v_request.reference, 'reply', btrim(p_body)))
      on conflict (dedupe_key) do nothing;
    end if;
  end if;

  update public.support_requests
  set status = coalesce(p_status, status),
      priority = case when p_priority in ('normal', 'urgent') then p_priority else priority end,
      last_message_at = case when v_message_id is not null then now() else last_message_at end
  where id = p_request_id;
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Returns
-- ---------------------------------------------------------------------------
alter table public.store_settings
  add column return_window_days integer not null default 30 check (return_window_days between 0 and 365);
grant select (return_window_days) on public.store_settings to anon, authenticated;

-- Customers no longer insert returns directly: the function below checks everything.
drop policy if exists returns_owner_create on public.return_requests;
revoke insert on public.return_requests, public.return_request_items from authenticated;
do $$
declare
  p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'return_request_items' and cmd = 'INSERT' loop
    execute format('drop policy %I on public.return_request_items', p.policyname);
  end loop;
end;
$$;

create or replace function private.is_allowed_return_transition(p_from public.return_status, p_to public.return_status)
returns boolean
language sql immutable
as $$
  select (p_from, p_to) in (
    ('requested'::public.return_status, 'under_review'::public.return_status),
    ('requested', 'approved'),
    ('requested', 'rejected'),
    ('under_review', 'approved'),
    ('under_review', 'rejected'),
    ('approved', 'received'),
    ('approved', 'refunded'),
    ('approved', 'closed'),
    ('received', 'refunded'),
    ('received', 'closed'),
    ('rejected', 'closed'),
    ('refunded', 'closed')
  );
$$;

create or replace function private.enforce_return_rules()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status then
    if not private.is_allowed_return_transition(old.status, new.status) then
      raise exception 'invalid return status transition: % -> %', old.status, new.status using errcode = 'check_violation';
    end if;
    if new.status in ('approved', 'rejected') then
      new.decided_at := coalesce(new.decided_at, now());
      new.decided_by := coalesce(new.decided_by, auth.uid());
    end if;
  end if;
  return new;
end;
$$;

create trigger enforce_return_rules before update on public.return_requests
  for each row execute function private.enforce_return_rules();

-- Every status change is emailed to the customer (one email per status).
create or replace function private.after_return_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_admin text;
begin
  select * into v_order from public.orders where id = new.order_id;
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    -- "refunded" is announced by the refund email itself.
    if new.status <> 'refunded' then
      insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
      values ('return_update:' || new.id || ':' || new.status, 'return_update', new.email, coalesce(v_order.locale, 'fr'),
              jsonb_build_object('order_id', new.order_id, 'status', new.status, 'note', new.decision_note))
      on conflict (dedupe_key) do nothing;
    end if;
    insert into public.order_status_history (order_id, kind, note, visible_to_customer, actor_user_id, actor_kind)
    values (new.order_id, 'note', left('Retour : ' || new.status::text || coalesce(' — ' || new.decision_note, ''), 2000), false,
            auth.uid(), case when auth.uid() is null then 'system' when new.user_id = auth.uid() then 'customer' else 'admin' end);
  end if;
  if tg_op = 'INSERT' and new.reason = 'skin_reaction' then
    select admin_notification_email into v_admin from public.store_settings where id = 1;
    if v_admin is not null then
      insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
      values ('admin_support_urgent:return:' || new.id, 'admin_support_urgent', v_admin, 'fr',
              jsonb_build_object('reference', 'Retour ' || coalesce(v_order.order_number, ''), 'subject', 'Réaction cutanée signalée',
                                 'excerpt', left(coalesce(new.details, ''), 300), 'request_id', new.id, 'kind', 'return'))
      on conflict (dedupe_key) do nothing;
    end if;
  end if;
  return null;
end;
$$;

create trigger after_return_change after insert or update of status on public.return_requests
  for each row execute function private.after_return_change();

-- Shared checks for a return of order lines. Returns the new return id.
create or replace function private.create_return(
  p_order public.orders, p_user_id uuid, p_items jsonb, p_reason public.return_reason, p_details text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_return_id uuid;
  v_item jsonb;
  v_quantity integer;
  v_ordered integer;
  v_already integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'choose at least one item' using errcode = 'check_violation';
  end if;
  insert into public.return_requests (order_id, user_id, email, reason, details, status)
  values (p_order.id, p_user_id, p_order.email, p_reason, nullif(left(btrim(coalesce(p_details, '')), 2000), ''), 'requested')
  returning id into v_return_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_quantity := (v_item->>'quantity')::integer;
    select quantity into v_ordered from public.order_items
    where id = (v_item->>'order_item_id')::uuid and order_id = p_order.id;
    if not found then
      raise exception 'item not in this order' using errcode = 'check_violation';
    end if;
    select coalesce(sum(rri.quantity), 0) into v_already
    from public.return_request_items rri
    join public.return_requests rr on rr.id = rri.return_request_id
    where rri.order_item_id = (v_item->>'order_item_id')::uuid
      and rr.status not in ('rejected', 'closed') and rr.id <> v_return_id;
    if v_quantity is null or v_quantity < 1 or v_quantity + v_already > v_ordered then
      raise exception 'return quantity exceeds what can still be returned' using errcode = 'check_violation';
    end if;
    insert into public.return_request_items (return_request_id, order_item_id, quantity, is_opened)
    values (v_return_id, (v_item->>'order_item_id')::uuid, v_quantity, (v_item->>'is_opened')::boolean);
  end loop;
  return v_return_id;
end;
$$;

-- The customer, from her account, within the return window.
create or replace function public.request_return(p_order_id uuid, p_items jsonb, p_reason public.return_reason, p_details text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_window integer;
  v_from timestamptz;
begin
  select * into v_order from public.orders where id = p_order_id;
  if not found or v_order.user_id is null or v_order.user_id is distinct from auth.uid() then
    raise exception 'order not found' using errcode = 'insufficient_privilege';
  end if;
  if v_order.payment_status not in ('paid', 'partially_refunded') or v_order.cancelled_at is not null then
    raise exception 'this order cannot be returned' using errcode = 'check_violation';
  end if;
  if v_order.fulfillment_status not in ('shipped', 'in_transit', 'delivered', 'delivery_exception') then
    raise exception 'the order has not shipped yet' using errcode = 'check_violation';
  end if;
  select return_window_days into v_window from public.store_settings where id = 1;
  select coalesce(max(delivered_at), max(shipped_at)) into v_from from public.shipments where order_id = p_order_id;
  if coalesce(v_from, v_order.paid_at, v_order.placed_at) < now() - make_interval(days => v_window) then
    raise exception 'the return window is closed' using errcode = 'check_violation';
  end if;
  return private.create_return(v_order, auth.uid(), p_items, p_reason, p_details);
end;
$$;

-- The staff records a return asked by phone or email (no window check: staff decides).
create or replace function public.record_return(p_order_id uuid, p_items jsonb, p_reason public.return_reason, p_details text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  if not (private.is_service_role() or private.has_permission('orders.manage')) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into v_order from public.orders where id = p_order_id;
  if not found then
    raise exception 'order not found' using errcode = 'no_data_found';
  end if;
  return private.create_return(v_order, v_order.user_id, p_items, p_reason, p_details);
end;
$$;

-- A refund linked to a return marks it refunded.
create or replace function private.after_refund_for_return()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.return_request_id is not null and new.status = 'succeeded' and old.status is distinct from 'succeeded' then
    update public.return_requests set status = 'refunded'
    where id = new.return_request_id and status in ('approved', 'received');
  end if;
  return null;
end;
$$;

create trigger after_refund_for_return after update of status on public.refunds
  for each row execute function private.after_refund_for_return();

-- ---------------------------------------------------------------------------
-- 3. Privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.create_support_request(uuid, text, text, text, text, text, text, public.locale_code) from public, anon, authenticated;
revoke execute on function public.add_support_message(uuid, text) from public, anon;
revoke execute on function public.reply_support_request(uuid, text, boolean, public.support_status, text) from public, anon;
revoke execute on function public.request_return(uuid, jsonb, public.return_reason, text) from public, anon;
revoke execute on function public.record_return(uuid, jsonb, public.return_reason, text) from public, anon;
revoke execute on function private.create_return(public.orders, uuid, jsonb, public.return_reason, text) from public, anon, authenticated;
revoke execute on function private.after_return_change() from public, anon, authenticated;
revoke execute on function private.after_refund_for_return() from public, anon, authenticated;

grant execute on function public.create_support_request(uuid, text, text, text, text, text, text, public.locale_code) to service_role;
grant execute on function public.add_support_message(uuid, text) to authenticated, service_role;
grant execute on function public.reply_support_request(uuid, text, boolean, public.support_status, text) to authenticated, service_role;
grant execute on function public.request_return(uuid, jsonb, public.return_reason, text) to authenticated, service_role;
grant execute on function public.record_return(uuid, jsonb, public.return_reason, text) to authenticated, service_role;
