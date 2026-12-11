-- =============================================================================
-- Sweet Web Beauty — product types: from multi-brand beauty to a general store
-- without rebuilding the site.
--
-- * A product type (skincare, makeup, men's care, haircare, fragrance,
--   accessories, other…) says which sections a product sheet uses (skin
--   profile, INCI, how to use, warnings, size), which attributes it has (shade,
--   hair type, material…), and its return rules.
-- * Attributes marked "filterable" become shop filters automatically.
-- * Everything is managed in the admin; existing products become "skincare":
--   nothing specific to cosmetics is removed.
-- =============================================================================

create table public.product_types (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9]+(_[a-z0-9]+)*$' and char_length(key) <= 60),
  name_fr text not null check (char_length(name_fr) between 1 and 120),
  name_en text not null check (char_length(name_en) between 1 and 120),
  description_fr text,
  description_en text,
  has_skin_profile boolean not null default false,
  has_ingredients boolean not null default false,
  has_usage boolean not null default true,
  has_warnings boolean not null default true,
  has_size boolean not null default true,
  regulatory_profile text not null default 'general'
    check (regulatory_profile in ('cosmetic', 'general', 'electrical', 'textile', 'food', 'other')),
  -- null = the store's default return window (Paramètres).
  return_window_days integer check (return_window_days between 0 and 365),
  -- Hygiene: an opened item is only taken back if defective or after a reaction.
  returns_opened_allowed boolean not null default true,
  position integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.attribute_definitions (
  id uuid primary key default gen_random_uuid(),
  product_type_id uuid not null references public.product_types (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9]+(_[a-z0-9]+)*$' and char_length(key) <= 60),
  label_fr text not null check (char_length(label_fr) between 1 and 120),
  label_en text not null check (char_length(label_en) between 1 and 120),
  kind text not null check (kind in ('text', 'number', 'boolean', 'select', 'multiselect')),
  -- [{ "value": "matte", "label_fr": "Mat", "label_en": "Matte" }, …] for select kinds
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array'),
  unit text check (char_length(unit) <= 20),
  filterable boolean not null default false,
  required boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_type_id, key)
);
create index attribute_definitions_type_idx on public.attribute_definitions (product_type_id, position);

create table public.product_attribute_values (
  product_id uuid not null references public.products (id) on delete cascade,
  attribute_id uuid not null references public.attribute_definitions (id) on delete cascade,
  value_text_fr text check (char_length(value_text_fr) <= 500),
  value_text_en text check (char_length(value_text_en) <= 500),
  value_number numeric(12, 3),
  value_boolean boolean,
  value_options text[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (product_id, attribute_id)
);
create index product_attribute_values_attribute_idx on public.product_attribute_values (attribute_id);

alter table public.products add column product_type_id uuid references public.product_types (id) on delete restrict;
alter table public.categories add column default_product_type_id uuid references public.product_types (id) on delete set null;
create index products_type_idx on public.products (product_type_id);

-- ---------------------------------------------------------------------------
-- Reference types (not demo data) and their attributes
-- ---------------------------------------------------------------------------
insert into public.product_types (key, name_fr, name_en, has_skin_profile, has_ingredients, has_usage, has_warnings, has_size,
                                  regulatory_profile, returns_opened_allowed, position) values
  ('skincare', 'Soin de la peau', 'Skincare', true, true, true, true, true, 'cosmetic', false, 1),
  ('makeup', 'Maquillage', 'Makeup', true, true, true, true, true, 'cosmetic', false, 2),
  ('mens_care', 'Soins pour hommes', 'Men''s care', true, true, true, true, true, 'cosmetic', false, 3),
  ('haircare', 'Produits capillaires', 'Haircare', false, true, true, true, true, 'cosmetic', false, 4),
  ('fragrance', 'Parfums', 'Fragrance', false, true, true, true, true, 'cosmetic', false, 5),
  ('accessories', 'Accessoires', 'Accessories', false, false, true, true, false, 'general', true, 6),
  ('other', 'Autre', 'Other', false, false, true, true, false, 'general', true, 7);

insert into public.attribute_definitions (product_type_id, key, label_fr, label_en, kind, options, filterable, position)
select t.id, a.key, a.label_fr, a.label_en, a.kind, a.options::jsonb, a.filterable, a.position
from public.product_types t
join (values
  ('makeup', 'shade', 'Teinte', 'Shade', 'text', '[]', false, 1),
  ('makeup', 'finish', 'Fini', 'Finish', 'select',
   '[{"value":"matte","label_fr":"Mat","label_en":"Matte"},{"value":"satin","label_fr":"Satiné","label_en":"Satin"},{"value":"radiant","label_fr":"Lumineux","label_en":"Radiant"},{"value":"natural","label_fr":"Naturel","label_en":"Natural"}]',
   true, 2),
  ('mens_care', 'area', 'Zone', 'Area', 'multiselect',
   '[{"value":"face","label_fr":"Visage","label_en":"Face"},{"value":"beard","label_fr":"Barbe","label_en":"Beard"},{"value":"body","label_fr":"Corps","label_en":"Body"},{"value":"hair","label_fr":"Cheveux","label_en":"Hair"}]',
   true, 1),
  ('haircare', 'hair_type', 'Type de cheveux', 'Hair type', 'multiselect',
   '[{"value":"straight","label_fr":"Raides","label_en":"Straight"},{"value":"wavy","label_fr":"Ondulés","label_en":"Wavy"},{"value":"curly","label_fr":"Bouclés","label_en":"Curly"},{"value":"coily","label_fr":"Crépus","label_en":"Coily"},{"value":"fine","label_fr":"Fins","label_en":"Fine"},{"value":"thick","label_fr":"Épais","label_en":"Thick"},{"value":"colored","label_fr":"Colorés","label_en":"Colour-treated"}]',
   true, 1),
  ('haircare', 'hair_concern', 'Besoin', 'Concern', 'multiselect',
   '[{"value":"hydration","label_fr":"Hydratation","label_en":"Hydration"},{"value":"volume","label_fr":"Volume","label_en":"Volume"},{"value":"frizz","label_fr":"Anti-frisottis","label_en":"Anti-frizz"},{"value":"repair","label_fr":"Réparation","label_en":"Repair"},{"value":"scalp","label_fr":"Cuir chevelu","label_en":"Scalp"}]',
   true, 2),
  ('fragrance', 'concentration', 'Concentration', 'Concentration', 'select',
   '[{"value":"edc","label_fr":"Eau de Cologne","label_en":"Eau de Cologne"},{"value":"edt","label_fr":"Eau de Toilette","label_en":"Eau de Toilette"},{"value":"edp","label_fr":"Eau de Parfum","label_en":"Eau de Parfum"},{"value":"parfum","label_fr":"Parfum","label_en":"Parfum"}]',
   true, 1),
  ('fragrance', 'family', 'Famille olfactive', 'Scent family', 'select',
   '[{"value":"floral","label_fr":"Florale","label_en":"Floral"},{"value":"woody","label_fr":"Boisée","label_en":"Woody"},{"value":"amber","label_fr":"Ambrée","label_en":"Amber"},{"value":"fresh","label_fr":"Fraîche","label_en":"Fresh"},{"value":"gourmand","label_fr":"Gourmande","label_en":"Gourmand"}]',
   true, 2),
  ('accessories', 'material', 'Matière', 'Material', 'text', '[]', false, 1),
  ('accessories', 'color', 'Couleur', 'Colour', 'text', '[]', false, 2),
  ('accessories', 'dimensions', 'Dimensions', 'Dimensions', 'text', '[]', false, 3)
) as a (type_key, key, label_fr, label_en, kind, options, filterable, position) on a.type_key = t.key;

-- Existing products are skincare; new products take their category's type, else skincare.
update public.products set product_type_id = (select id from public.product_types where key = 'skincare');

create or replace function private.default_product_type()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.product_type_id is null then
    select c.default_product_type_id into new.product_type_id
    from public.categories c where c.id = new.primary_category_id;
    if new.product_type_id is null then
      select id into new.product_type_id from public.product_types where key = 'skincare';
    end if;
  end if;
  return new;
end;
$$;
create trigger default_product_type before insert on public.products
  for each row execute function private.default_product_type();
alter table public.products alter column product_type_id set not null;

-- ---------------------------------------------------------------------------
-- Security: public read (catalog), catalog.manage write (MFA)
-- ---------------------------------------------------------------------------
alter table public.product_types enable row level security;
alter table public.attribute_definitions enable row level security;
alter table public.product_attribute_values enable row level security;

grant select on public.product_types, public.attribute_definitions, public.product_attribute_values to anon, authenticated;
grant insert, delete on public.product_types, public.attribute_definitions to authenticated;
grant insert, update, delete on public.product_attribute_values to authenticated;
-- Keys never change once created (filters, links and values rely on them), nor an
-- attribute's kind or type: to change those, create a new attribute.
grant update (name_fr, name_en, description_fr, description_en, has_skin_profile, has_ingredients, has_usage, has_warnings,
              has_size, regulatory_profile, return_window_days, returns_opened_allowed, position, is_active)
  on public.product_types to authenticated;
grant update (label_fr, label_en, options, unit, filterable, required, position) on public.attribute_definitions to authenticated;

create policy product_types_public_read on public.product_types for select to anon, authenticated using (true);
create policy attribute_definitions_public_read on public.attribute_definitions for select to anon, authenticated using (true);
create policy product_attribute_values_public_read on public.product_attribute_values for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published')
         or (select private.has_permission('catalog.manage')));

create policy product_types_manage on public.product_types for insert to authenticated
  with check ((select private.has_permission('catalog.manage')));
create policy product_types_update on public.product_types for update to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));
-- "skincare" is the default type of new products: it can be renamed, never deleted.
create policy product_types_delete on public.product_types for delete to authenticated
  using ((select private.has_permission('catalog.manage')) and key <> 'skincare');
create policy attribute_definitions_manage on public.attribute_definitions for insert to authenticated
  with check ((select private.has_permission('catalog.manage')));
create policy attribute_definitions_update on public.attribute_definitions for update to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));
create policy attribute_definitions_delete on public.attribute_definitions for delete to authenticated
  using ((select private.has_permission('catalog.manage')));
create policy product_attribute_values_manage on public.product_attribute_values for insert to authenticated
  with check ((select private.has_permission('catalog.manage')));
create policy product_attribute_values_update on public.product_attribute_values for update to authenticated
  using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));
create policy product_attribute_values_delete on public.product_attribute_values for delete to authenticated
  using ((select private.has_permission('catalog.manage')));

create trigger set_updated_at before update on public.product_types for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.attribute_definitions for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.product_attribute_values for each row execute function private.set_updated_at();
create trigger audit_row_change after insert or update or delete on public.product_types for each row execute function private.audit_row_change();
create trigger audit_row_change after insert or update or delete on public.attribute_definitions for each row execute function private.audit_row_change();

-- ---------------------------------------------------------------------------
-- Returns follow the rules of each product's type (window, opened items)
-- ---------------------------------------------------------------------------
create or replace function public.request_return(p_order_id uuid, p_items jsonb, p_reason public.return_reason, p_details text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_default integer;
  v_from timestamptz;
  v_item jsonb;
  v_window integer;
  v_opened_ok boolean;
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
  select return_window_days into v_default from public.store_settings where id = 1;
  select coalesce(max(delivered_at), max(shipped_at)) into v_from from public.shipments where order_id = p_order_id;
  v_from := coalesce(v_from, v_order.paid_at, v_order.placed_at);

  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'choose at least one item' using errcode = 'check_violation';
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    select coalesce(t.return_window_days, v_default), coalesce(t.returns_opened_allowed, true)
      into v_window, v_opened_ok
    from public.order_items oi
    left join public.products p on p.id = oi.product_id
    left join public.product_types t on t.id = p.product_type_id
    where oi.id = (v_item->>'order_item_id')::uuid and oi.order_id = p_order_id;
    if not found then
      raise exception 'item not in this order' using errcode = 'check_violation';
    end if;
    if v_from < now() - make_interval(days => coalesce(v_window, v_default)) then
      raise exception 'the return window is closed' using errcode = 'check_violation';
    end if;
    -- Hygiene: an opened item is only taken back when defective or after a reaction.
    if coalesce((v_item->>'is_opened')::boolean, false) and not v_opened_ok
       and p_reason not in ('damaged', 'wrong_item', 'not_as_described', 'skin_reaction') then
      raise exception 'opened hygiene products cannot be returned for this reason' using errcode = 'check_violation';
    end if;
  end loop;
  return private.create_return(v_order, auth.uid(), p_items, p_reason, p_details);
end;
$$;

revoke execute on function private.default_product_type() from public, anon, authenticated;
