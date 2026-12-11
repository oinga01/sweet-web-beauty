-- =============================================================================
-- Sweet Web Beauty — transactional emails (Resend) and newsletter double opt-in
--
-- * email_outbox is processed by the server in small batches (atomic claim,
--   retries with backoff). Nothing is ever sent in bulk.
-- * Template texts can be adjusted from the admin (subject, title, intro)
--   without touching the code: email_template_overrides.
-- * Newsletter: subscription requests come from the server only (rate limited),
--   confirmation and unsubscription are verified by signed links.
-- * A shipment with a tracking number notifies the customer.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Editable template texts
-- ---------------------------------------------------------------------------
create table public.email_template_overrides (
  template text not null check (template ~ '^[a-z_]{3,60}$'),
  locale public.locale_code not null,
  subject text check (char_length(subject) <= 200),
  heading text check (char_length(heading) <= 200),
  intro text check (char_length(intro) <= 2000),
  updated_at timestamptz not null default now(),
  primary key (template, locale)
);
alter table public.email_template_overrides enable row level security;
create trigger set_updated_at before update on public.email_template_overrides
  for each row execute function private.set_updated_at();
create trigger audit_row_change after insert or update or delete on public.email_template_overrides
  for each row execute function private.audit_row_change();

grant select, insert, update, delete on public.email_template_overrides to authenticated;
create policy email_templates_settings on public.email_template_overrides
  for all to authenticated
  using ((select private.has_permission('settings.manage')))
  with check ((select private.has_permission('settings.manage')));

-- The admin can follow what was sent (no message bodies are stored).
grant select on public.email_outbox to authenticated;
create policy email_outbox_settings_read on public.email_outbox
  for select to authenticated using ((select private.has_permission('settings.manage')));

-- ---------------------------------------------------------------------------
-- 2. Queue processing (server only)
-- ---------------------------------------------------------------------------
create or replace function public.claim_email_batch(p_limit integer)
returns setof public.email_outbox
language plpgsql security definer set search_path = ''
as $$
begin
  -- A worker that crashed mid-send leaves rows in "sending": they become pending again.
  update public.email_outbox
  set status = 'pending'
  where status = 'sending' and send_after < now() - interval '15 minutes';

  -- Stale messages (older than 3 days, e.g. while sending was off) are never sent late.
  update public.email_outbox
  set status = 'cancelled', last_error = 'expired before sending'
  where status = 'pending' and created_at < now() - interval '3 days';

  return query
  update public.email_outbox o
  set status = 'sending', attempts = o.attempts + 1, send_after = now()
  where o.id in (
    select id from public.email_outbox
    where status = 'pending' and send_after <= now()
    order by created_at
    limit least(greatest(p_limit, 1), 50)
    for update skip locked
  )
  returning o.*;
end;
$$;

-- p_status: 'sent' | 'retry' | 'failed' | 'cancelled'
create or replace function public.complete_email(p_id uuid, p_status text, p_error text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_attempts integer;
begin
  select attempts into v_attempts from public.email_outbox where id = p_id for update;
  if not found then
    return;
  end if;
  if p_status = 'sent' then
    update public.email_outbox set status = 'sent', sent_at = now(), last_error = null where id = p_id;
  elsif p_status = 'retry' and v_attempts < 5 then
    -- Backoff: 2, 4, 8, 16 minutes.
    update public.email_outbox
    set status = 'pending', last_error = left(p_error, 500), send_after = now() + make_interval(mins => power(2, v_attempts)::integer)
    where id = p_id;
  elsif p_status in ('retry', 'failed') then
    update public.email_outbox set status = 'failed', last_error = left(p_error, 500) where id = p_id;
  else
    update public.email_outbox set status = 'cancelled', last_error = left(p_error, 500) where id = p_id;
  end if;
end;
$$;

-- Lets the admin re-queue a failed message (e.g. after fixing the configuration).
create or replace function public.requeue_email(p_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if not (private.is_service_role() or private.has_permission('settings.manage')) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  update public.email_outbox
  set status = 'pending', send_after = now(), attempts = 0, last_error = null, created_at = now()
  where id = p_id and status in ('failed', 'cancelled');
  return case when found then 'requeued' else 'not_requeueable' end;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Newsletter: request (server only), confirmation, unsubscription
-- ---------------------------------------------------------------------------
create or replace function public.subscribe_newsletter(p_email text, p_locale public.locale_code, p_consent_text text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_subscriber public.newsletter_subscribers%rowtype;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 320 then
    raise exception 'invalid email' using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_consent_text, ''))) < 20 then
    raise exception 'consent text required' using errcode = 'check_violation';
  end if;

  select * into v_subscriber from public.newsletter_subscribers where email = v_email;
  if found and v_subscriber.status = 'subscribed' then
    return 'already_subscribed';
  end if;

  if found then
    update public.newsletter_subscribers
    set status = 'pending', locale = p_locale, unsubscribed_at = null
    where id = v_subscriber.id
    returning * into v_subscriber;
  else
    insert into public.newsletter_subscribers (email, locale, status, unsubscribe_token_hash)
    values (v_email, p_locale, 'pending', encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'))
    returning * into v_subscriber;
  end if;

  -- Proof of consent (CASL): exact wording, date, source.
  insert into public.marketing_consents (email, granted, consent_text, source, locale)
  values (v_email, true, left(btrim(p_consent_text), 1000), 'newsletter_form', p_locale);

  -- At most one confirmation email per address and per day.
  insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
  values ('newsletter_confirmation:' || v_subscriber.id || ':' || to_char(now(), 'YYYY-MM-DD'),
          'newsletter_confirmation', v_email, p_locale, jsonb_build_object('subscriber_id', v_subscriber.id))
  on conflict (dedupe_key) do nothing;

  return 'pending';
end;
$$;

-- Returns 'confirmed' | 'already_confirmed' | 'unsubscribed' | 'not_found'
create or replace function public.confirm_newsletter(p_subscriber_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_subscriber public.newsletter_subscribers%rowtype;
begin
  select * into v_subscriber from public.newsletter_subscribers where id = p_subscriber_id for update;
  if not found then
    return 'not_found';
  end if;
  if v_subscriber.status = 'subscribed' then
    return 'already_confirmed';
  end if;
  if v_subscriber.status = 'unsubscribed' then
    return 'unsubscribed';
  end if;
  update public.newsletter_subscribers set status = 'subscribed', subscribed_at = now() where id = p_subscriber_id;
  insert into public.marketing_consents (email, granted, consent_text, source, locale)
  values (v_subscriber.email, true, 'Confirmation par le lien reçu par courriel (double consentement)', 'newsletter_form', v_subscriber.locale);
  return 'confirmed';
end;
$$;

-- Returns 'unsubscribed' | 'already_unsubscribed' | 'not_found'
create or replace function public.unsubscribe_newsletter(p_subscriber_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_subscriber public.newsletter_subscribers%rowtype;
begin
  select * into v_subscriber from public.newsletter_subscribers where id = p_subscriber_id for update;
  if not found then
    return 'not_found';
  end if;
  if v_subscriber.status = 'unsubscribed' then
    return 'already_unsubscribed';
  end if;
  update public.newsletter_subscribers set status = 'unsubscribed', unsubscribed_at = now() where id = p_subscriber_id;
  insert into public.marketing_consents (email, granted, consent_text, source, locale)
  values (v_subscriber.email, false, 'Désinscription par le lien du courriel', 'unsubscribe_link', v_subscriber.locale);
  -- Nothing still waiting for this address is sent anymore.
  update public.email_outbox set status = 'cancelled', last_error = 'unsubscribed'
  where to_email = v_subscriber.email and template like 'newsletter%' and status = 'pending';
  return 'unsubscribed';
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Shipping notification: a tracking number tells the customer
-- ---------------------------------------------------------------------------
create or replace function private.notify_shipment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  if new.tracking_number is null or new.leg = 'supplier_to_merchant' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.tracking_number is not distinct from new.tracking_number then
    return new;
  end if;
  select * into v_order from public.orders where id = new.order_id;
  if found then
    insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
    values ('order_shipped:' || new.id || ':' || new.tracking_number, 'order_shipped', v_order.email, v_order.locale,
            jsonb_build_object('order_id', v_order.id, 'shipment_id', new.id))
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end;
$$;

create trigger notify_shipment after insert or update of tracking_number on public.shipments
  for each row execute function private.notify_shipment();

-- ---------------------------------------------------------------------------
-- 5. Privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.subscribe_newsletter(text, public.locale_code, text) from public, anon, authenticated;
revoke execute on function public.claim_email_batch(integer) from public, anon, authenticated;
revoke execute on function public.complete_email(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.requeue_email(uuid) from public, anon;
revoke execute on function public.confirm_newsletter(uuid) from public, anon, authenticated;
revoke execute on function public.unsubscribe_newsletter(uuid) from public, anon, authenticated;
revoke execute on function private.notify_shipment() from public, anon, authenticated;

grant execute on function public.subscribe_newsletter(text, public.locale_code, text) to service_role;
grant execute on function public.claim_email_batch(integer) to service_role;
grant execute on function public.complete_email(uuid, text, text) to service_role;
grant execute on function public.requeue_email(uuid) to authenticated, service_role;
grant execute on function public.confirm_newsletter(uuid) to service_role;
grant execute on function public.unsubscribe_newsletter(uuid) to service_role;
