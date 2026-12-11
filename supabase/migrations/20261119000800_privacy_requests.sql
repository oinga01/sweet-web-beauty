-- =============================================================================
-- Sweet Web Beauty — personal information requests (PIPEDA / Québec Law 25,
-- US state laws): access, correction, deletion, portability, consent withdrawal.
--
-- * A request is verified (signed-in account, or link sent by email) before
--   anything is done, and must be answered within 30 days.
-- * Every step is written in a processing log; exports are audited.
-- * Deletion anonymises the person while keeping what the law requires:
--   orders, amounts and taxes (6 years, Canada Revenue Agency), and the proof
--   of marketing consent (CASL).
-- * Only the new permission "privacy.manage" (owner, MFA) can handle them.
-- =============================================================================

insert into public.permissions (key, description)
values ('privacy.manage', 'Handle personal information requests: export, correction, anonymisation');
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.key = 'admin' and p.key = 'privacy.manage';

-- ---------------------------------------------------------------------------
-- 1. Requests and their processing log
-- ---------------------------------------------------------------------------
create sequence public.privacy_reference_seq start 1001;
alter table public.privacy_requests
  add column reference text unique default ('PRIV-' || lpad(nextval('public.privacy_reference_seq')::text, 7, '0')),
  add column details text check (char_length(details) <= 2000),
  add column locale public.locale_code not null default 'fr',
  add column verified_at timestamptz,
  add column verification text check (verification in ('account', 'email_link', 'staff')),
  add column completed_at timestamptz,
  add column handled_by uuid references auth.users (id) on delete set null;
alter table public.privacy_requests alter column reference set not null;
create trigger audit_row_change after insert or update or delete on public.privacy_requests
  for each row execute function private.audit_row_change();

create table public.privacy_request_log (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.privacy_requests (id) on delete cascade,
  action text not null check (char_length(action) between 1 and 60),
  note text check (char_length(note) <= 2000),
  actor_user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index privacy_request_log_request_idx on public.privacy_request_log (request_id, created_at);
alter table public.privacy_request_log enable row level security;
grant select on public.privacy_request_log to authenticated;
create policy privacy_log_read on public.privacy_request_log
  for select to authenticated using ((select private.has_permission('privacy.manage')));
create trigger prevent_privacy_log_mutation before update or delete on public.privacy_request_log
  for each row execute function private.prevent_audit_mutation();

-- Requests change only through the functions below.
drop policy if exists privacy_requests_read on public.privacy_requests;
drop policy if exists privacy_requests_admin_update on public.privacy_requests;
revoke update on public.privacy_requests from authenticated;
create policy privacy_requests_read on public.privacy_requests
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('privacy.manage')));

create or replace function private.privacy_log(p_request_id uuid, p_action text, p_note text)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.privacy_request_log (request_id, action, note, actor_user_id)
  values (p_request_id, p_action, left(p_note, 2000), auth.uid());
$$;

create or replace function private.privacy_notify(p_request public.privacy_requests, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin text;
begin
  insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
  values ('privacy_update:' || p_request.id || ':' || p_request.status, 'privacy_update', p_request.email, p_request.locale,
          jsonb_build_object('request_id', p_request.id, 'kind', p_request.kind, 'status', p_request.status, 'note', p_note,
                             'reference', p_request.reference))
  on conflict (dedupe_key) do nothing;
  if p_request.status = 'received' then
    select admin_notification_email into v_admin from public.store_settings where id = 1;
    if v_admin is not null then
      insert into public.email_outbox (dedupe_key, template, to_email, locale, payload)
      values ('admin_privacy_request:' || p_request.id, 'admin_privacy_request', v_admin, 'fr',
              jsonb_build_object('request_id', p_request.id, 'kind', p_request.kind, 'reference', p_request.reference,
                                 'due_at', p_request.due_at))
      on conflict (dedupe_key) do nothing;
    end if;
  end if;
end;
$$;

-- Server only (rate limited). p_verified: the person is signed in with this email.
create or replace function public.create_privacy_request(
  p_user_id uuid, p_email text, p_kind text, p_details text, p_locale public.locale_code, p_verified boolean)
returns table (request_id uuid, reference text, status text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_request public.privacy_requests%rowtype;
begin
  if lower(btrim(p_email)) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid email' using errcode = 'check_violation';
  end if;
  insert into public.privacy_requests (user_id, email, kind, details, locale, status, verified_at, verification)
  values (case when p_verified then p_user_id end, lower(btrim(p_email)), p_kind, nullif(left(btrim(coalesce(p_details, '')), 2000), ''),
          p_locale, case when p_verified then 'received' else 'verifying' end,
          case when p_verified then now() end, case when p_verified then 'account' end)
  returning * into v_request;
  perform private.privacy_log(v_request.id, 'created', case when p_verified then 'Demande faite depuis le compte (identité vérifiée)' else 'En attente de vérification par courriel' end);
  perform private.privacy_notify(v_request, null);
  return query select v_request.id, v_request.reference, v_request.status;
end;
$$;

-- Server only, after checking the signed link. Returns 'verified' | 'already' | 'not_found'
create or replace function public.verify_privacy_request(p_request_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.privacy_requests%rowtype;
begin
  select * into v_request from public.privacy_requests where id = p_request_id for update;
  if not found then
    return 'not_found';
  end if;
  if v_request.status <> 'verifying' then
    return 'already';
  end if;
  update public.privacy_requests
  set status = 'received', verified_at = now(), verification = 'email_link', updated_at = now()
  where id = p_request_id
  returning * into v_request;
  perform private.privacy_log(p_request_id, 'verified', 'Identité vérifiée par le lien envoyé par courriel');
  perform private.privacy_notify(v_request, null);
  return 'verified';
end;
$$;

-- Owner: status and note (sent to the person).
create or replace function public.update_privacy_request(p_request_id uuid, p_status text, p_note text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.privacy_requests%rowtype;
begin
  if not (private.is_service_role() or private.has_permission('privacy.manage')) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into v_request from public.privacy_requests where id = p_request_id for update;
  if not found then
    return 'not_found';
  end if;
  if p_status not in ('in_progress', 'completed', 'rejected')
     or v_request.status in ('completed', 'rejected')
     or (p_status = 'completed' and v_request.status = 'verifying') then
    return 'not_allowed';
  end if;
  if p_status = 'rejected' and char_length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'a reason is required' using errcode = 'check_violation';
  end if;
  update public.privacy_requests
  set status = p_status,
      completed_at = case when p_status in ('completed', 'rejected') then now() end,
      handled_by = auth.uid(),
      notes = left(concat_ws(E'\n', notes, nullif(btrim(p_note), '')), 4000),
      updated_at = now()
  where id = p_request_id
  returning * into v_request;
  perform private.privacy_log(p_request_id, 'status:' || p_status, p_note);
  perform private.privacy_notify(v_request, nullif(btrim(p_note), ''));
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Export (access / portability)
-- ---------------------------------------------------------------------------
create or replace function public.export_customer_data(p_request_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.privacy_requests%rowtype;
  v_email text;
  v_user uuid;
  v_result jsonb;
begin
  if not (private.is_service_role() or private.has_permission('privacy.manage')) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into v_request from public.privacy_requests where id = p_request_id;
  if not found then
    raise exception 'request not found' using errcode = 'no_data_found';
  end if;
  if v_request.verified_at is null then
    raise exception 'identity not verified' using errcode = 'check_violation';
  end if;
  v_email := v_request.email;
  v_user := coalesce(v_request.user_id, (select id from public.profiles where email = v_email limit 1));

  select jsonb_build_object(
    'generated_at', now(),
    'request', jsonb_build_object('reference', v_request.reference, 'kind', v_request.kind),
    'profile', (select to_jsonb(p) - 'id' from (select email, full_name, phone, preferred_locale, preferred_market, created_at
                from public.profiles where id = v_user) p),
    'addresses', coalesce((select jsonb_agg(to_jsonb(a) - 'id' - 'user_id') from public.addresses a where a.user_id = v_user), '[]'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'number', o.order_number, 'placed_at', o.placed_at, 'currency', o.currency, 'total_cents', o.total_cents,
        'refunded_cents', o.refunded_cents, 'payment_status', o.payment_status, 'fulfillment_status', o.fulfillment_status,
        'shipping_address', o.shipping_address,
        'items', (select jsonb_agg(jsonb_build_object('product', i.product_name, 'format', i.variant_name, 'quantity', i.quantity,
                   'line_total_cents', i.line_total_cents)) from public.order_items i where i.order_id = o.id),
        'shipments', (select jsonb_agg(jsonb_build_object('carrier', s.carrier, 'tracking_number', s.tracking_number, 'shipped_at', s.shipped_at))
                      from public.shipments s where s.order_id = o.id and s.leg <> 'supplier_to_merchant'),
        'refunds', (select jsonb_agg(jsonb_build_object('amount_cents', r.amount_cents, 'status', r.status, 'created_at', r.created_at))
                    from public.refunds r where r.order_id = o.id)) order by o.placed_at)
      from public.orders o where o.email = v_email or (v_user is not null and o.user_id = v_user)), '[]'),
    'returns', coalesce((select jsonb_agg(jsonb_build_object('order_id', rr.order_id, 'reason', rr.reason, 'details', rr.details,
        'status', rr.status, 'created_at', rr.created_at))
      from public.return_requests rr where rr.email = v_email or (v_user is not null and rr.user_id = v_user)), '[]'),
    'support', coalesce((select jsonb_agg(jsonb_build_object('reference', sr.reference, 'subject', sr.subject, 'created_at', sr.created_at,
        'messages', (select jsonb_agg(jsonb_build_object('from', m.author, 'body', m.body, 'at', m.created_at) order by m.created_at)
                     from public.support_messages m where m.request_id = sr.id and not m.internal)))
      from public.support_requests sr where sr.email = v_email or (v_user is not null and sr.user_id = v_user)), '[]'),
    'newsletter', (select jsonb_build_object('status', n.status, 'subscribed_at', n.subscribed_at, 'unsubscribed_at', n.unsubscribed_at)
                   from public.newsletter_subscribers n where n.email = v_email),
    'marketing_consents', coalesce((select jsonb_agg(jsonb_build_object('granted', c.granted, 'text', c.consent_text, 'source', c.source,
        'at', c.created_at) order by c.created_at) from public.marketing_consents c where c.email = v_email), '[]'),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('rating', rv.rating, 'title', rv.title, 'body', rv.body, 'status', rv.status,
        'created_at', rv.created_at)) from public.reviews rv where rv.user_id = v_user), '[]'),
    'privacy_requests', coalesce((select jsonb_agg(jsonb_build_object('reference', pr.reference, 'kind', pr.kind, 'status', pr.status,
        'created_at', pr.created_at)) from public.privacy_requests pr where pr.email = v_email), '[]')
  ) into v_result;

  perform private.privacy_log(p_request_id, 'export', 'Copie des données générée');
  insert into public.audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, context)
  values (auth.uid(), coalesce(auth.jwt() ->> 'role', 'database'), 'EXPORT', 'customer_data', v_request.reference,
          jsonb_build_object('request_id', p_request_id));
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Correction and consent withdrawal
-- ---------------------------------------------------------------------------
create or replace function public.correct_customer_profile(p_request_id uuid, p_full_name text, p_phone text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.privacy_requests%rowtype;
begin
  if not (private.is_service_role() or private.has_permission('privacy.manage')) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into v_request from public.privacy_requests where id = p_request_id;
  if not found or v_request.verified_at is null then
    return 'not_verified';
  end if;
  if v_request.user_id is null then
    return 'no_account';
  end if;
  update public.profiles
  set full_name = nullif(left(btrim(coalesce(p_full_name, '')), 200), ''),
      phone = nullif(left(btrim(coalesce(p_phone, '')), 40), '')
  where id = v_request.user_id;
  perform private.privacy_log(p_request_id, 'corrected', 'Nom et téléphone du compte corrigés');
  return 'corrected';
end;
$$;

create or replace function public.withdraw_marketing_consent(p_request_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.privacy_requests%rowtype;
begin
  if not (private.is_service_role() or private.has_permission('privacy.manage')) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into v_request from public.privacy_requests where id = p_request_id;
  if not found or v_request.verified_at is null then
    return 'not_verified';
  end if;
  update public.newsletter_subscribers set status = 'unsubscribed', unsubscribed_at = now()
  where email = v_request.email and status <> 'unsubscribed';
  insert into public.marketing_consents (email, granted, consent_text, source, locale)
  values (v_request.email, false, 'Retrait du consentement (demande ' || v_request.reference || ')', 'admin', v_request.locale);
  update public.email_outbox set status = 'cancelled', last_error = 'consent withdrawn'
  where to_email = v_request.email and template like 'newsletter%' and status = 'pending';
  perform private.privacy_log(p_request_id, 'consent_withdrawn', 'Désinscrite de toute communication marketing');
  return 'withdrawn';
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Deletion = anonymisation of what is not legally required
-- Returns { "status": ..., "user_id": <account to delete by the server>, counts }
-- ---------------------------------------------------------------------------
create or replace function public.anonymize_customer(p_request_id uuid, p_confirm_email text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.privacy_requests%rowtype;
  v_email text;
  v_user uuid;
  v_alias text;
  v_orders integer;
  v_returns integer;
  v_support integer;
begin
  if not (private.is_service_role() or private.has_permission('privacy.manage')) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into v_request from public.privacy_requests where id = p_request_id for update;
  if not found then
    raise exception 'request not found' using errcode = 'no_data_found';
  end if;
  if v_request.kind <> 'deletion' or v_request.verified_at is null or v_request.status not in ('received', 'in_progress') then
    return jsonb_build_object('status', 'not_allowed');
  end if;
  if lower(btrim(coalesce(p_confirm_email, ''))) <> v_request.email then
    return jsonb_build_object('status', 'confirmation_mismatch');
  end if;
  v_email := v_request.email;
  v_user := coalesce(v_request.user_id, (select id from public.profiles where email = v_email limit 1));

  -- Nothing is erased while an order is still being handled (delivery, return, dispute).
  if exists (select 1 from public.orders o
             where (o.email = v_email or (v_user is not null and o.user_id = v_user))
               and o.cancelled_at is null
               and o.payment_status in ('paid', 'partially_refunded')
               and o.fulfillment_status not in ('delivered'))
     or exists (select 1 from public.return_requests rr
                where (rr.email = v_email or (v_user is not null and rr.user_id = v_user))
                  and rr.status in ('requested', 'under_review', 'approved', 'received'))
     or exists (select 1 from public.disputes d join public.orders o on o.id = d.order_id
                where (o.email = v_email or (v_user is not null and o.user_id = v_user)) and d.status in ('open', 'under_review')) then
    return jsonb_build_object('status', 'blocked_active_orders');
  end if;

  -- The confirmation email is queued BEFORE the address disappears.
  update public.privacy_requests
  set status = 'completed', completed_at = now(), handled_by = auth.uid(),
      notes = left(concat_ws(E'\n', notes, 'Données anonymisées ; commandes et preuves de consentement conservées (obligations légales).'), 4000),
      updated_at = now()
  where id = p_request_id
  returning * into v_request;
  perform private.privacy_notify(v_request, 'Vos données personnelles ont été supprimées. Les commandes passées restent conservées sous forme anonymisée pendant la durée exigée par la loi (comptabilité et taxes).');

  v_alias := 'anonymise-' || left(encode(sha256(convert_to(v_email, 'UTF8')), 'hex'), 12) || '@example.invalid';

  update public.orders
  set email = v_alias,
      user_id = null,
      shipping_address = jsonb_build_object('region', shipping_address ->> 'region', 'country', shipping_address ->> 'country', 'anonymized', true),
      billing_address = null,
      customer_note = null,
      guest_access_token_hash = null
  where email = v_email or (v_user is not null and user_id = v_user);
  get diagnostics v_orders = row_count;

  update public.return_requests set email = v_alias, user_id = null, details = null, photo_paths = '{}'
  where email = v_email or (v_user is not null and user_id = v_user);
  get diagnostics v_returns = row_count;

  update public.support_messages set body = '[supprimé]'
  where request_id in (select id from public.support_requests where email = v_email or (v_user is not null and user_id = v_user));
  update public.support_requests set name = 'Anonymisée', email = v_alias, user_id = null, subject = '[supprimé]', message = '[supprimé]'
  where email = v_email or (v_user is not null and user_id = v_user);
  get diagnostics v_support = row_count;

  delete from public.newsletter_subscribers where email = v_email;
  if v_user is not null then
    delete from public.addresses where user_id = v_user;
    delete from public.favorites where user_id = v_user;
    delete from public.carts where user_id = v_user;
    delete from public.reviews where user_id = v_user;
    update public.profiles set full_name = null, phone = null where id = v_user;
  end if;
  -- Past emails keep no address; the pending confirmation still goes out.
  update public.email_outbox set to_email = v_alias, payload = '{}'::jsonb
  where to_email = v_email and status <> 'pending';

  perform private.privacy_log(p_request_id, 'anonymized',
    format('%s commande(s), %s retour(s), %s demande(s) de support anonymisés ; compte à supprimer par le serveur.', v_orders, v_returns, v_support));
  return jsonb_build_object('status', 'anonymized', 'user_id', v_user, 'orders', v_orders, 'returns', v_returns, 'support', v_support);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Hardening found by the security gate test: pure helpers of earlier
--    migrations are no longer callable by API roles; the triggers that use
--    them run with the owner's rights instead.
-- ---------------------------------------------------------------------------
alter function private.enforce_purchase_order_rules() security definer set search_path = '';
alter function private.enforce_return_rules() security definer set search_path = '';
revoke execute on function private.is_allowed_po_transition(public.purchase_order_status, public.purchase_order_status) from public, anon, authenticated;
revoke execute on function private.is_allowed_return_transition(public.return_status, public.return_status) from public, anon, authenticated;
revoke execute on function private.support_priority(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Privileges
-- ---------------------------------------------------------------------------
revoke execute on function private.privacy_log(uuid, text, text) from public, anon, authenticated;
revoke execute on function private.privacy_notify(public.privacy_requests, text) from public, anon, authenticated;
revoke execute on function public.create_privacy_request(uuid, text, text, text, public.locale_code, boolean) from public, anon, authenticated;
revoke execute on function public.verify_privacy_request(uuid) from public, anon, authenticated;
revoke execute on function public.update_privacy_request(uuid, text, text) from public, anon;
revoke execute on function public.export_customer_data(uuid) from public, anon;
revoke execute on function public.correct_customer_profile(uuid, text, text) from public, anon;
revoke execute on function public.withdraw_marketing_consent(uuid) from public, anon;
revoke execute on function public.anonymize_customer(uuid, text) from public, anon;

grant execute on function public.create_privacy_request(uuid, text, text, text, public.locale_code, boolean) to service_role;
grant execute on function public.verify_privacy_request(uuid) to service_role;
grant execute on function public.update_privacy_request(uuid, text, text) to authenticated, service_role;
grant execute on function public.export_customer_data(uuid) to authenticated, service_role;
grant execute on function public.correct_customer_profile(uuid, text, text) to authenticated, service_role;
grant execute on function public.withdraw_marketing_consent(uuid) to authenticated, service_role;
grant execute on function public.anonymize_customer(uuid, text) to authenticated, service_role;
