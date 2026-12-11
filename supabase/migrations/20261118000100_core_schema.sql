-- =============================================================================
-- Sweet Web Beauty — core schema
-- Money is stored as integer cents (bigint). Markets: CA (CAD) and US (USD).
-- Orders keep frozen copies (names, SKUs, prices, taxes, addresses).
-- =============================================================================

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.market as enum ('CA', 'US');
create type public.currency_code as enum ('CAD', 'USD');
create type public.locale_code as enum ('fr', 'en');
create type public.publication_status as enum ('draft', 'published', 'archived');
create type public.product_kind as enum ('single', 'bundle');
create type public.regulatory_class as enum ('cosmetic', 'requires_special_review');
create type public.compliance_status as enum ('not_verified', 'documents_requested', 'in_review', 'approved', 'blocked');
create type public.brand_authorization as enum ('private_label', 'unverified', 'pending', 'authorized', 'refused');
create type public.availability as enum ('available', 'preorder', 'out_of_stock', 'discontinued');
create type public.size_unit as enum ('ml', 'g', 'fl_oz', 'oz', 'unit');
create type public.skin_type as enum ('dry', 'oily', 'combination', 'sensitive', 'normal', 'all');
create type public.skin_concern as enum ('hydration', 'radiance', 'cleansing', 'exfoliation', 'nourishment', 'comfort', 'eye_area', 'body_care');
create type public.supplier_status as enum ('active', 'inactive');
create type public.ordering_method as enum ('manual_email', 'manual_portal', 'api');
create type public.payment_status as enum ('pending', 'paid', 'failed', 'partially_refunded', 'refunded');
create type public.procurement_status as enum ('not_started', 'awaiting_supplier', 'ordered', 'confirmed', 'supplier_issue');
create type public.fulfillment_status as enum ('not_shipped', 'preparing', 'shipped', 'in_transit', 'delivered', 'delivery_exception');
create type public.delivery_mode as enum ('direct_to_customer', 'via_merchant');
create type public.purchase_order_status as enum ('draft', 'sent', 'confirmed', 'shipped', 'problem', 'cancelled');
create type public.payment_record_status as enum ('pending', 'succeeded', 'failed', 'cancelled', 'partially_refunded', 'refunded');
create type public.refund_status as enum ('pending', 'succeeded', 'failed', 'cancelled');
create type public.dispute_status as enum ('open', 'under_review', 'won', 'lost', 'closed');
create type public.event_processing_status as enum ('received', 'processed', 'ignored', 'failed');
create type public.return_status as enum ('requested', 'under_review', 'approved', 'rejected', 'received', 'refunded', 'closed');
create type public.return_reason as enum ('damaged', 'wrong_item', 'not_as_described', 'skin_reaction', 'changed_mind', 'other');
create type public.review_status as enum ('pending', 'approved', 'rejected');
create type public.support_status as enum ('open', 'pending', 'resolved', 'closed');
create type public.promotion_kind as enum ('percentage', 'fixed_amount', 'free_shipping');
create type public.promotion_scope as enum ('all', 'category', 'product');
create type public.tax_type as enum ('GST', 'HST', 'PST', 'QST', 'RST', 'SALES_TAX');
create type public.shipment_leg as enum ('supplier_to_customer', 'supplier_to_merchant', 'merchant_to_customer');
create type public.subscription_status as enum ('pending', 'subscribed', 'unsubscribed');
create type public.history_kind as enum ('payment', 'procurement', 'fulfillment', 'note');

-- ---------------------------------------------------------------------------
-- Identity, roles and permissions (users = auth.users, managed by Supabase Auth)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 200),
  phone text check (char_length(phone) <= 40),
  preferred_locale public.locale_code not null default 'fr',
  preferred_market public.market not null default 'CA',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.roles (
  id smallint generated always as identity primary key,
  key text not null unique check (key ~ '^[a-z_]+$'),
  description text not null
);

create table public.permissions (
  id smallint generated always as identity primary key,
  key text not null unique check (key ~ '^[a-z_.]+$'),
  description text not null
);

create table public.role_permissions (
  role_id smallint not null references public.roles (id) on delete cascade,
  permission_id smallint not null references public.permissions (id) on delete cascade,
  primary key (role_id, permission_id)
);

create table public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role_id smallint not null references public.roles (id) on delete restrict,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users (id) on delete set null,
  primary key (user_id, role_id)
);

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------
create table public.brands (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 120),
  name text not null check (char_length(name) between 1 and 120),
  description_fr text,
  description_en text,
  logo_url text check (char_length(logo_url) <= 2048),
  authorization_status public.brand_authorization not null default 'unverified',
  authorization_verified_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories (id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 120),
  name_fr text not null check (char_length(name_fr) between 1 and 120),
  name_en text not null check (char_length(name_en) between 1 and 120),
  description_fr text,
  description_en text,
  position integer not null default 0,
  is_active boolean not null default true,
  requires_special_review boolean not null default false,
  seo_title_fr text,
  seo_title_en text,
  seo_description_fr text,
  seo_description_en text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_not_own_parent check (parent_id is null or parent_id <> id)
);
create index categories_parent_idx on public.categories (parent_id, position);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 160),
  kind public.product_kind not null default 'single',
  brand_id uuid not null references public.brands (id) on delete restrict,
  primary_category_id uuid references public.categories (id) on delete set null,
  name_fr text not null check (char_length(name_fr) between 1 and 200),
  name_en text not null check (char_length(name_en) between 1 and 200),
  short_description_fr text check (char_length(short_description_fr) <= 400),
  short_description_en text check (char_length(short_description_en) <= 400),
  description_fr text,
  description_en text,
  how_to_use_fr text,
  how_to_use_en text,
  warnings_fr text,
  warnings_en text,
  regulatory_info_fr text,
  regulatory_info_en text,
  return_policy_note_fr text,
  return_policy_note_en text,
  country_of_origin char(2) check (country_of_origin ~ '^[A-Z]{2}$'),
  skin_types public.skin_type[] not null default '{}',
  concerns public.skin_concern[] not null default '{}',
  regulatory_class public.regulatory_class not null default 'cosmetic',
  special_review_completed_at timestamptz,
  status public.publication_status not null default 'draft',
  is_demo boolean not null default false,
  published_at timestamptz,
  seo_title_fr text,
  seo_title_en text,
  seo_description_fr text,
  seo_description_en text,
  search_vector tsvector generated always as (
    to_tsvector('simple',
      coalesce(name_fr, '') || ' ' || coalesce(name_en, '') || ' ' ||
      coalesce(short_description_fr, '') || ' ' || coalesce(short_description_en, ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_published_has_date check (status <> 'published' or published_at is not null)
);
create index products_brand_idx on public.products (brand_id);
create index products_primary_category_idx on public.products (primary_category_id);
create index products_status_published_idx on public.products (status, published_at desc);
create index products_search_idx on public.products using gin (search_vector);

create table public.product_categories (
  product_id uuid not null references public.products (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  primary key (product_id, category_id)
);
create index product_categories_category_idx on public.product_categories (category_id);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null unique check (sku ~ '^[A-Z0-9][A-Z0-9-]{1,63}$'),
  barcode text check (barcode ~ '^[0-9]{8,14}$'),
  name_fr text not null check (char_length(name_fr) between 1 and 120),
  name_en text not null check (char_length(name_en) between 1 and 120),
  size_value numeric(10, 2) check (size_value > 0),
  size_unit public.size_unit,
  weight_grams integer not null default 0 check (weight_grams between 0 and 30000),
  availability public.availability not null default 'out_of_stock',
  position integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_variants_size_pair check ((size_value is null) = (size_unit is null))
);
create index product_variants_product_idx on public.product_variants (product_id, position);

create table public.product_prices (
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  market public.market not null,
  currency public.currency_code not null,
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 10000000),
  updated_at timestamptz not null default now(),
  primary key (variant_id, market),
  constraint product_prices_currency_matches_market check (
    (market = 'CA' and currency = 'CAD') or (market = 'US' and currency = 'USD')
  )
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  url text not null check (char_length(url) between 1 and 2048),
  alt_fr text not null default '',
  alt_en text not null default '',
  position integer not null default 0,
  is_demo_placeholder boolean not null default false,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on public.product_images (product_id, position);

create table public.product_ingredients (
  product_id uuid not null references public.products (id) on delete cascade,
  position integer not null check (position >= 0),
  inci_name text not null check (char_length(inci_name) between 1 and 200),
  primary key (product_id, position)
);

-- Internal commercial authorization per market. NOT an official certification.
create table public.product_market_approvals (
  product_id uuid not null references public.products (id) on delete cascade,
  market public.market not null,
  status public.compliance_status not null default 'not_verified',
  reviewed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (product_id, market)
);

-- Internal compliance evidence (admin only).
create table public.product_compliance_documents (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  market public.market,
  kind text not null check (kind in (
    'inci_list', 'label_photo', 'safety_assessment', 'sds', 'health_canada_notification',
    'mocra_listing', 'brand_authorization', 'special_review', 'other')),
  url text check (char_length(url) <= 2048),
  notes text check (char_length(notes) <= 4000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index product_compliance_documents_product_idx on public.product_compliance_documents (product_id);

create table public.product_relations (
  product_id uuid not null references public.products (id) on delete cascade,
  related_product_id uuid not null references public.products (id) on delete cascade,
  position integer not null default 0,
  primary key (product_id, related_product_id),
  constraint product_relations_not_self check (product_id <> related_product_id)
);

create table public.bundle_items (
  bundle_product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  quantity integer not null default 1 check (quantity between 1 and 20),
  primary key (bundle_product_id, variant_id)
);

-- ---------------------------------------------------------------------------
-- Suppliers
-- ---------------------------------------------------------------------------
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  country char(2) not null check (country ~ '^[A-Z]{2}$'),
  address_line1 text,
  address_line2 text,
  city text,
  region text,
  postal_code text,
  email text check (email is null or (email = lower(email) and char_length(email) <= 320)),
  phone text check (char_length(phone) <= 40),
  website text check (char_length(website) <= 2048),
  catalog_url text check (char_length(catalog_url) <= 2048),
  billing_currency char(3) not null check (billing_currency ~ '^[A-Z]{3}$'),
  processing_days_min smallint check (processing_days_min >= 0),
  processing_days_max smallint,
  shipping_days_min smallint check (shipping_days_min >= 0),
  shipping_days_max smallint,
  served_countries char(2)[] not null default '{}',
  return_terms text,
  refund_terms text,
  compliance_notes text,
  ordering_method public.ordering_method not null default 'manual_email',
  -- Name of a connector configured in code. Never a secret.
  api_connector_key text check (api_connector_key ~ '^[a-z0-9_]+$'),
  status public.supplier_status not null default 'inactive',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint suppliers_processing_range check (processing_days_max is null or processing_days_max >= processing_days_min),
  constraint suppliers_shipping_range check (shipping_days_max is null or shipping_days_max >= shipping_days_min)
);

create table public.supplier_products (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  supplier_sku text check (char_length(supplier_sku) <= 100),
  unit_cost_cents bigint not null check (unit_cost_cents >= 0),
  cost_currency char(3) not null check (cost_currency ~ '^[A-Z]{3}$'),
  min_order_quantity integer not null default 1 check (min_order_quantity > 0),
  is_preferred boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier_id, variant_id)
);
create unique index supplier_products_one_preferred_idx on public.supplier_products (variant_id) where is_preferred;
create index supplier_products_variant_idx on public.supplier_products (variant_id);

-- ---------------------------------------------------------------------------
-- Promotions (real, dated promotions only — no free-form "compare at" prices)
-- ---------------------------------------------------------------------------
create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  code text unique check (code ~ '^[A-Z0-9_-]{3,40}$'),
  name text not null check (char_length(name) between 1 and 120),
  description_fr text,
  description_en text,
  kind public.promotion_kind not null,
  percent_off_bps integer check (percent_off_bps between 1 and 10000),
  amount_off_cents bigint check (amount_off_cents > 0),
  amount_currency public.currency_code,
  markets public.market[] not null default '{CA,US}',
  scope public.promotion_scope not null default 'all',
  min_subtotal_cents bigint not null default 0 check (min_subtotal_cents >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz,
  usage_limit integer check (usage_limit > 0),
  usage_count integer not null default 0 check (usage_count >= 0),
  per_customer_limit integer check (per_customer_limit > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promotions_dates check (ends_at is null or ends_at > starts_at),
  constraint promotions_usage check (usage_limit is null or usage_count <= usage_limit),
  constraint promotions_kind_values check (
    (kind = 'percentage' and percent_off_bps is not null and amount_off_cents is null and amount_currency is null)
    or (kind = 'fixed_amount' and amount_off_cents is not null and amount_currency is not null and percent_off_bps is null)
    or (kind = 'free_shipping' and percent_off_bps is null and amount_off_cents is null and amount_currency is null)
  ),
  constraint promotions_fixed_amount_market check (
    kind <> 'fixed_amount'
    or (amount_currency = 'CAD' and markets = '{CA}'::public.market[])
    or (amount_currency = 'USD' and markets = '{US}'::public.market[])
  )
);

create table public.promotion_targets (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references public.promotions (id) on delete cascade,
  product_id uuid references public.products (id) on delete cascade,
  category_id uuid references public.categories (id) on delete cascade,
  constraint promotion_targets_one_target check ((product_id is null) <> (category_id is null))
);
create unique index promotion_targets_unique_idx on public.promotion_targets (promotion_id, coalesce(product_id, category_id));

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create sequence public.order_number_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('SWB-' || lpad(nextval('public.order_number_seq')::text, 7, '0')),
  user_id uuid references auth.users (id) on delete set null,
  email text not null check (email = lower(email) and char_length(email) between 3 and 320),
  locale public.locale_code not null,
  market public.market not null,
  currency public.currency_code not null,
  payment_status public.payment_status not null default 'pending',
  procurement_status public.procurement_status not null default 'not_started',
  fulfillment_status public.fulfillment_status not null default 'not_shipped',
  subtotal_cents bigint not null check (subtotal_cents >= 0),
  discount_cents bigint not null default 0 check (discount_cents >= 0),
  shipping_cents bigint not null default 0 check (shipping_cents >= 0),
  tax_cents bigint not null default 0 check (tax_cents >= 0),
  total_cents bigint not null check (total_cents >= 0),
  refunded_cents bigint not null default 0 check (refunded_cents >= 0),
  shipping_address jsonb not null,
  billing_address jsonb,
  tax_breakdown jsonb not null default '[]',
  shipping_method jsonb,
  delivery_estimate jsonb,
  promotion_id uuid references public.promotions (id) on delete set null,
  promotion_code text,
  customs_terms text check (customs_terms in ('domestic', 'DDP', 'DAP')),
  customer_note text check (char_length(customer_note) <= 1000),
  guest_access_token_hash text,
  checkout_reference text unique,
  livemode boolean not null default false,
  placed_at timestamptz not null default now(),
  paid_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_currency_matches_market check (
    (market = 'CA' and currency = 'CAD') or (market = 'US' and currency = 'USD')
  ),
  constraint orders_total_consistent check (total_cents = subtotal_cents - discount_cents + shipping_cents + tax_cents),
  constraint orders_discount_le_subtotal check (discount_cents <= subtotal_cents),
  constraint orders_refund_le_total check (refunded_cents <= total_cents)
);
create index orders_user_idx on public.orders (user_id, placed_at desc);
create index orders_status_idx on public.orders (payment_status, procurement_status, fulfillment_status);
create index orders_email_idx on public.orders (email);
create index orders_placed_idx on public.orders (placed_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  product_id uuid references public.products (id) on delete set null,
  variant_id uuid references public.product_variants (id) on delete set null,
  product_name text not null,
  variant_name text not null,
  sku text not null,
  brand_name text,
  image_url text,
  unit_price_cents bigint not null check (unit_price_cents >= 0),
  quantity integer not null check (quantity between 1 and 100),
  line_subtotal_cents bigint not null,
  line_discount_cents bigint not null default 0,
  line_total_cents bigint not null,
  supplier_id uuid references public.suppliers (id) on delete set null,
  unit_cost_cents bigint check (unit_cost_cents >= 0),
  cost_currency char(3) check (cost_currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  constraint order_items_subtotal check (line_subtotal_cents = unit_price_cents * quantity),
  constraint order_items_discount check (line_discount_cents between 0 and line_subtotal_cents),
  constraint order_items_total check (line_total_cents = line_subtotal_cents - line_discount_cents),
  constraint order_items_cost_pair check ((unit_cost_cents is null) = (cost_currency is null))
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  kind public.history_kind not null,
  from_status text,
  to_status text,
  note text check (char_length(note) <= 2000),
  visible_to_customer boolean not null default true,
  actor_user_id uuid references auth.users (id) on delete set null,
  actor_kind text not null default 'system' check (actor_kind in ('system', 'admin', 'customer', 'webhook')),
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

-- ---------------------------------------------------------------------------
-- Payments, provider events, refunds, disputes
-- ---------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  provider text not null check (provider in ('stripe')),
  provider_payment_id text,
  provider_checkout_id text,
  status public.payment_record_status not null default 'pending',
  amount_cents bigint not null check (amount_cents >= 0),
  currency public.currency_code not null,
  refunded_cents bigint not null default 0,
  livemode boolean not null default false,
  failure_code text,
  succeeded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_payment_id),
  unique (provider, provider_checkout_id),
  constraint payments_refund_range check (refunded_cents between 0 and amount_cents)
);
create index payments_order_idx on public.payments (order_id);

-- Every provider event is stored once: the unique key makes webhook handling idempotent.
create table public.payment_events (
  id bigint generated always as identity primary key,
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  livemode boolean not null,
  status public.event_processing_status not null default 'received',
  payload jsonb not null,
  error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, provider_event_id)
);

-- ---------------------------------------------------------------------------
-- Supplier purchase orders and shipments
-- ---------------------------------------------------------------------------
create sequence public.purchase_order_number_seq start 1001;

create table public.supplier_purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text not null unique default ('PO-' || lpad(nextval('public.purchase_order_number_seq')::text, 7, '0')),
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  order_id uuid not null references public.orders (id) on delete restrict,
  status public.purchase_order_status not null default 'draft',
  delivery_mode public.delivery_mode not null default 'direct_to_customer',
  supplier_reference text check (char_length(supplier_reference) <= 120),
  total_cost_cents bigint check (total_cost_cents >= 0),
  cost_currency char(3) check (cost_currency ~ '^[A-Z]{3}$'),
  sent_at timestamptz,
  confirmed_at timestamptz,
  notes text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint supplier_purchase_orders_cost_pair check ((total_cost_cents is null) = (cost_currency is null))
);
create index supplier_purchase_orders_order_idx on public.supplier_purchase_orders (order_id);
create index supplier_purchase_orders_supplier_idx on public.supplier_purchase_orders (supplier_id, status);

create table public.supplier_purchase_order_items (
  purchase_order_id uuid not null references public.supplier_purchase_orders (id) on delete cascade,
  order_item_id uuid not null references public.order_items (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_cost_cents bigint check (unit_cost_cents >= 0),
  primary key (purchase_order_id, order_item_id)
);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  purchase_order_id uuid references public.supplier_purchase_orders (id) on delete set null,
  leg public.shipment_leg not null default 'supplier_to_customer',
  carrier text check (char_length(carrier) <= 100),
  tracking_number text check (char_length(tracking_number) <= 100),
  tracking_url text check (tracking_url ~ '^https://' and char_length(tracking_url) <= 2048),
  status public.fulfillment_status not null default 'preparing',
  shipped_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index shipments_order_idx on public.shipments (order_id);

create table public.shipment_items (
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  order_item_id uuid not null references public.order_items (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  primary key (shipment_id, order_item_id)
);

-- ---------------------------------------------------------------------------
-- Returns, refunds, disputes
-- ---------------------------------------------------------------------------
create table public.return_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  user_id uuid references auth.users (id) on delete set null,
  email text not null check (email = lower(email) and char_length(email) <= 320),
  reason public.return_reason not null,
  details text check (char_length(details) <= 2000),
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 5),
  status public.return_status not null default 'requested',
  decision_note text check (char_length(decision_note) <= 2000),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index return_requests_order_idx on public.return_requests (order_id);
create index return_requests_user_idx on public.return_requests (user_id);

create table public.return_request_items (
  return_request_id uuid not null references public.return_requests (id) on delete cascade,
  order_item_id uuid not null references public.order_items (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  is_opened boolean,
  primary key (return_request_id, order_item_id)
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  payment_id uuid not null references public.payments (id) on delete restrict,
  return_request_id uuid references public.return_requests (id) on delete set null,
  provider_refund_id text unique,
  idempotency_key text not null unique check (char_length(idempotency_key) between 8 and 200),
  amount_cents bigint not null check (amount_cents > 0),
  currency public.currency_code not null,
  reason text not null check (char_length(reason) between 1 and 500),
  status public.refund_status not null default 'pending',
  requested_by uuid references auth.users (id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index refunds_order_idx on public.refunds (order_id);
create index refunds_payment_idx on public.refunds (payment_id);

create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id) on delete restrict,
  order_id uuid not null references public.orders (id) on delete restrict,
  provider_dispute_id text not null unique,
  amount_cents bigint not null check (amount_cents >= 0),
  currency public.currency_code not null,
  reason text,
  status public.dispute_status not null default 'open',
  evidence_due_by timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index disputes_order_idx on public.disputes (order_id);

-- ---------------------------------------------------------------------------
-- Customer data
-- ---------------------------------------------------------------------------
create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  label text check (char_length(label) <= 60),
  full_name text not null check (char_length(full_name) between 1 and 200),
  line1 text not null check (char_length(line1) between 1 and 200),
  line2 text check (char_length(line2) <= 200),
  city text not null check (char_length(city) between 1 and 100),
  region_code text not null check (region_code ~ '^[A-Z]{2}$'),
  postal_code text not null,
  country char(2) not null check (country in ('CA', 'US')),
  phone text check (char_length(phone) <= 40),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint addresses_postal_code_format check (
    (country = 'CA' and postal_code ~ '^[ABCEGHJ-NPRSTVXY][0-9][ABCEGHJ-NPRSTV-Z] [0-9][ABCEGHJ-NPRSTV-Z][0-9]$')
    or (country = 'US' and postal_code ~ '^[0-9]{5}(-[0-9]{4})?$')
  )
);
create index addresses_user_idx on public.addresses (user_id);
create unique index addresses_one_default_idx on public.addresses (user_id) where is_default;

create table public.favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- Guest carts live in the browser; signed-in customers get a synced cart.
create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  market public.market not null default 'CA',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cart_items (
  cart_id uuid not null references public.carts (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  quantity integer not null check (quantity between 1 and 10),
  added_at timestamptz not null default now(),
  primary key (cart_id, variant_id)
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  order_item_id uuid not null unique references public.order_items (id) on delete restrict,
  rating smallint not null check (rating between 1 and 5),
  title text check (char_length(title) <= 120),
  body text not null check (char_length(body) between 10 and 4000),
  locale public.locale_code not null,
  status public.review_status not null default 'pending',
  moderated_by uuid references auth.users (id) on delete set null,
  moderated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reviews_product_idx on public.reviews (product_id, status, created_at desc);

create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  name text not null check (char_length(name) between 1 and 200),
  email text not null check (email = lower(email) and char_length(email) <= 320),
  subject text not null check (char_length(subject) between 1 and 200),
  message text not null check (char_length(message) between 1 and 5000),
  locale public.locale_code not null default 'fr',
  status public.support_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_requests_status_idx on public.support_requests (status, created_at desc);

-- Marketing consent (CASL / CAN-SPAM): current state + immutable proof log.
create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and char_length(email) <= 320),
  user_id uuid references auth.users (id) on delete set null,
  locale public.locale_code not null default 'fr',
  status public.subscription_status not null default 'pending',
  confirmation_token_hash text,
  unsubscribe_token_hash text not null,
  subscribed_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.marketing_consents (
  id bigint generated always as identity primary key,
  email text not null check (email = lower(email)),
  user_id uuid references auth.users (id) on delete set null,
  granted boolean not null,
  consent_text text not null,
  source text not null check (source in ('newsletter_form', 'checkout', 'account', 'unsubscribe_link', 'admin')),
  locale public.locale_code not null,
  created_at timestamptz not null default now()
);
create index marketing_consents_email_idx on public.marketing_consents (email, created_at desc);

create table public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  email text not null check (email = lower(email)),
  kind text not null check (kind in ('access', 'correction', 'deletion', 'portability', 'withdraw_consent')),
  status text not null default 'received' check (status in ('received', 'verifying', 'in_progress', 'completed', 'rejected')),
  due_at timestamptz not null default (now() + interval '30 days'),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Settings: taxes, shipping, store
-- ---------------------------------------------------------------------------
create table public.tax_settings (
  id uuid primary key default gen_random_uuid(),
  country char(2) not null check (country in ('CA', 'US')),
  region_code text check (region_code ~ '^[A-Z]{2}$'),
  tax_type public.tax_type not null,
  label_fr text not null,
  label_en text not null,
  rate numeric(8, 6) not null check (rate >= 0 and rate < 1),
  is_collected boolean not null default false,
  applies_to_shipping boolean not null default true,
  registration_number text,
  effective_from date not null default current_date,
  effective_to date,
  nexus_threshold_sales_cents bigint check (nexus_threshold_sales_cents > 0),
  nexus_threshold_transactions integer check (nexus_threshold_transactions > 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tax_settings_dates check (effective_to is null or effective_to > effective_from)
);
create unique index tax_settings_unique_idx
  on public.tax_settings (country, coalesce(region_code, ''), tax_type, effective_from);

create table public.shipping_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  country char(2) not null check (country in ('CA', 'US')),
  region_codes text[],
  is_active boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shipping_rates (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.shipping_zones (id) on delete cascade,
  name_fr text not null,
  name_en text not null,
  carrier text,
  currency public.currency_code not null,
  min_weight_grams integer not null default 0 check (min_weight_grams >= 0),
  max_weight_grams integer,
  amount_cents bigint not null check (amount_cents >= 0),
  free_over_cents bigint check (free_over_cents > 0),
  estimated_days_min smallint check (estimated_days_min >= 0),
  estimated_days_max smallint,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shipping_rates_weight_range check (max_weight_grams is null or max_weight_grams > min_weight_grams),
  constraint shipping_rates_days_pair check ((estimated_days_min is null) = (estimated_days_max is null)),
  constraint shipping_rates_days_range check (estimated_days_max is null or estimated_days_max >= estimated_days_min)
);
create index shipping_rates_zone_idx on public.shipping_rates (zone_id);

create table public.store_settings (
  id smallint primary key default 1 check (id = 1),
  store_name text not null default 'Sweet Web Beauty',
  logo_url text,
  logo_compact_url text,
  favicon_url text,
  brand_colors jsonb not null default '{}',
  default_locale public.locale_code not null default 'fr',
  enabled_locales public.locale_code[] not null default '{fr,en}',
  enabled_markets public.market[] not null default '{CA,US}',
  -- Closed by default. Opening sales requires the owner's explicit decision.
  sales_enabled boolean not null default false,
  maintenance_mode boolean not null default false,
  primary_domain text,
  support_email text,
  admin_notification_email text,
  security_contact_email text,
  legal_entity_name text,
  legal_address text,
  business_number text,
  customs_policy_fr text,
  customs_policy_en text,
  announcement_fr text,
  announcement_en text,
  updated_at timestamptz not null default now()
);
insert into public.store_settings (id) values (1);

-- ---------------------------------------------------------------------------
-- Infrastructure: email outbox, audit log
-- ---------------------------------------------------------------------------
create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  template text not null,
  to_email text not null,
  locale public.locale_code not null,
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'cancelled')),
  attempts integer not null default 0,
  last_error text,
  send_after timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index email_outbox_pending_idx on public.email_outbox (status, send_after);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_user_id uuid,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  old_data jsonb,
  new_data jsonb,
  context jsonb not null default '{}'
);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, occurred_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_user_id, occurred_at desc);

-- ---------------------------------------------------------------------------
-- Reference data (not demo data): roles, permissions, Canadian tax defaults
-- ---------------------------------------------------------------------------
insert into public.roles (key, description) values
  ('admin', 'Store owner: every permission'),
  ('staff', 'Order handling and customer support');

insert into public.permissions (key, description) values
  ('catalog.manage', 'Create and edit products, categories, brands, prices and compliance'),
  ('orders.manage', 'Update procurement and fulfillment, shipments and returns'),
  ('refunds.manage', 'Issue refunds'),
  ('suppliers.manage', 'Manage suppliers, costs and purchase orders'),
  ('customers.view', 'View customer profiles, addresses and support requests'),
  ('reviews.moderate', 'Moderate reviews (content policy only, never by rating)'),
  ('marketing.manage', 'Promotions, newsletter and campaigns'),
  ('settings.manage', 'Store, tax, shipping and payment settings'),
  ('audit.view', 'Read audit logs and payment events');

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p where r.key = 'admin';

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r join public.permissions p
  on p.key in ('orders.manage', 'customers.view', 'reviews.moderate')
where r.key = 'staff';

-- Canadian sales taxes. Rates must be verified, and NOTHING is collected until the
-- owner confirms the business's registration status (is_collected = false).
insert into public.tax_settings (country, region_code, tax_type, label_fr, label_en, rate, applies_to_shipping, effective_from, notes) values
  ('CA', 'AB', 'GST', 'TPS', 'GST', 0.050000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'BC', 'GST', 'TPS', 'GST', 0.050000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'MB', 'GST', 'TPS', 'GST', 0.050000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'NT', 'GST', 'TPS', 'GST', 0.050000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'NU', 'GST', 'TPS', 'GST', 0.050000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'QC', 'GST', 'TPS', 'GST', 0.050000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'SK', 'GST', 'TPS', 'GST', 0.050000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'YT', 'GST', 'TPS', 'GST', 0.050000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'ON', 'HST', 'TVH', 'HST', 0.130000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'NB', 'HST', 'TVH', 'HST', 0.150000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'NL', 'HST', 'TVH', 'HST', 0.150000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'NS', 'HST', 'TVH', 'HST', 0.140000, true, '2025-04-01', 'Rate reduced from 15% to 14% on 2025-04-01; verify'),
  ('CA', 'PE', 'HST', 'TVH', 'HST', 0.150000, true, '2025-01-01', 'Verify rate and registration'),
  ('CA', 'QC', 'QST', 'TVQ', 'QST', 0.099750, true, '2025-01-01', 'Requires QST registration (Revenu Québec)'),
  ('CA', 'BC', 'PST', 'TVP (C.-B.)', 'PST (BC)', 0.070000, false, '2025-01-01', 'Out-of-province sellers may have to register; verify shipping taxability'),
  ('CA', 'SK', 'PST', 'TVP (Sask.)', 'PST (SK)', 0.060000, false, '2025-01-01', 'Verify registration obligations'),
  ('CA', 'MB', 'RST', 'TVD (Man.)', 'RST (MB)', 0.070000, false, '2025-01-01', 'Verify registration obligations');
