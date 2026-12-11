-- =============================================================================
-- Sweet Web Beauty — support for the admin modules: customers, promotions,
-- newsletter and store logo.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Customers: keep the account email on the profile (the Data API never
--    exposes auth.users). Customers may only edit their name, phone and
--    preferences — never the copied email.
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists email text check (email = lower(email));

update public.profiles p
set email = lower(u.email), full_name = coalesce(p.full_name, nullif(u.raw_user_meta_data ->> 'full_name', ''))
from auth.users u
where u.id = p.id;

create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email), nullif(left(new.raw_user_meta_data ->> 'full_name', 200), ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

create or replace function private.sync_profile_email()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.sync_profile_email();

revoke update on public.profiles from authenticated;
grant update (full_name, phone, preferred_locale, preferred_market) on public.profiles to authenticated;

create index if not exists profiles_email_idx on public.profiles (email);

-- ---------------------------------------------------------------------------
-- 2. Promotions for the storefront. Automatic promotions are public; a code
--    is only returned when the visitor types that exact code.
-- ---------------------------------------------------------------------------
create or replace function public.get_storefront_promotions(p_code text default null)
returns table (
  id uuid,
  code text,
  name text,
  description_fr text,
  description_en text,
  kind public.promotion_kind,
  percent_off_bps integer,
  amount_off_cents bigint,
  amount_currency public.currency_code,
  markets public.market[],
  scope public.promotion_scope,
  min_subtotal_cents bigint,
  starts_at timestamptz,
  ends_at timestamptz,
  usage_limit integer,
  usage_count integer,
  target_product_ids uuid[],
  target_category_ids uuid[])
language sql stable security definer set search_path = ''
as $$
  select p.id, p.code, p.name, p.description_fr, p.description_en, p.kind, p.percent_off_bps, p.amount_off_cents,
         p.amount_currency, p.markets, p.scope, p.min_subtotal_cents, p.starts_at, p.ends_at, p.usage_limit,
         p.usage_count,
         coalesce(array_agg(t.product_id) filter (where t.product_id is not null), '{}'),
         coalesce(array_agg(t.category_id) filter (where t.category_id is not null), '{}')
  from public.promotions p
  left join public.promotion_targets t on t.promotion_id = p.id
  where p.is_active
    and p.starts_at <= now()
    and (p.ends_at is null or p.ends_at > now())
    and (p.code is null or (p_code is not null and p.code = upper(btrim(p_code))))
  group by p.id;
$$;

grant execute on function public.get_storefront_promotions(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Newsletter (CASL): the form records express consent with its exact
--    wording. Status stays "pending" until the address is confirmed by email,
--    so nobody can be subscribed by a third party.
-- ---------------------------------------------------------------------------
create or replace function public.subscribe_newsletter(p_email text, p_locale public.locale_code, p_consent_text text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_status public.subscription_status;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 320 then
    raise exception 'invalid email' using errcode = 'check_violation';
  end if;
  if length(btrim(coalesce(p_consent_text, ''))) < 20 then
    raise exception 'consent text required' using errcode = 'check_violation';
  end if;

  select status into v_status from public.newsletter_subscribers where email = v_email;
  if v_status = 'subscribed' then
    return 'already_subscribed';
  end if;

  insert into public.newsletter_subscribers (email, locale, status, unsubscribe_token_hash, unsubscribed_at)
  values (v_email, p_locale, 'pending', encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'), null)
  on conflict (email) do update set status = 'pending', locale = excluded.locale, unsubscribed_at = null;

  insert into public.marketing_consents (email, granted, consent_text, source, locale)
  values (v_email, true, left(p_consent_text, 1000), 'newsletter_form', p_locale);
  return 'pending';
end;
$$;

grant execute on function public.subscribe_newsletter(text, public.locale_code, text) to anon, authenticated;

grant update (status, unsubscribed_at) on public.newsletter_subscribers to authenticated;
create policy newsletter_marketing_update on public.newsletter_subscribers
  for update to authenticated
  using ((select private.has_permission('marketing.manage')))
  with check ((select private.has_permission('marketing.manage')));

grant insert on public.marketing_consents to authenticated;
create policy consents_marketing_insert on public.marketing_consents
  for insert to authenticated
  with check ((select private.has_permission('marketing.manage')) and source = 'admin');

-- ---------------------------------------------------------------------------
-- 4. Store logo: public bucket, writable by settings managers (+ MFA).
--    SVG is excluded on purpose (it can carry scripts).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand-assets', 'brand-assets', true, 2097152, array['image/png', 'image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy brand_assets_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'brand-assets');

create policy brand_assets_settings_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'brand-assets' and (select private.has_permission('settings.manage')));

create policy brand_assets_settings_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'brand-assets' and (select private.has_permission('settings.manage')));
