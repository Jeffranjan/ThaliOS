create type public.order_type as enum ('DINE_IN', 'TAKEAWAY', 'DELIVERY');
create type public.order_status as enum ('OPEN', 'COMPLETED', 'CANCELLED');

create sequence public.order_number_seq as bigint;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  order_type public.order_type not null,
  status public.order_status not null default 'OPEN',
  customer_name text,
  customer_phone text,
  notes text,
  subtotal_paise integer not null,
  version integer not null default 0,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  cancelled_by uuid references public.profiles(id) on delete restrict,
  cancellation_reason text,
  cancelled_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  create_key uuid not null,
  create_hash text not null,
  create_response jsonb,
  constraint orders_create_key unique (created_by, create_key),
  constraint orders_amount_version_check check (subtotal_paise >= 0 and version >= 0),
  constraint orders_cancellation_check check (
    (status = 'CANCELLED' and cancelled_by is not null and cancelled_at is not null
      and cancellation_reason is not null and length(btrim(cancellation_reason)) > 0)
    or (status <> 'CANCELLED' and cancelled_by is null and cancelled_at is null and cancellation_reason is null)
  ),
  constraint orders_completion_check check ((status = 'COMPLETED') = (completed_at is not null))
);

create index orders_created_idx on public.orders (created_at desc, id desc);
create index orders_status_created_idx on public.orders (status, created_at desc, id desc);
create index orders_type_created_idx on public.orders (order_type, created_at desc, id desc);
create index orders_creator_created_idx on public.orders (created_by, created_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  menu_item_id uuid not null references public.menu_items(id) on delete restrict,
  menu_item_variant_id uuid references public.menu_item_variants(id) on delete restrict,
  category_id uuid not null references public.categories(id) on delete restrict,
  item_name text not null,
  item_code text not null,
  category_name text not null,
  variant_name text,
  dietary_type public.menu_dietary_type not null,
  unit_price_paise integer not null,
  quantity integer not null,
  line_subtotal_paise integer not null,
  tax_rate_bps integer,
  tax_inclusive boolean,
  notes text,
  sort_order integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint order_items_quantity_amount_check check (
    quantity between 1 and 999 and unit_price_paise >= 0
    and line_subtotal_paise = unit_price_paise::bigint * quantity and sort_order >= 0
  ),
  constraint order_items_tax_check check (tax_rate_bps between 0 and 10000),
  constraint order_items_variant_check check ((menu_item_variant_id is null) = (variant_name is null))
);

create index order_items_order_idx on public.order_items (order_id, sort_order, id);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
revoke all on public.orders, public.order_items from public, anon, authenticated;
revoke all on sequence public.order_number_seq from public, anon, authenticated;

