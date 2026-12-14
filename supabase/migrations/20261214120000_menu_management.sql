create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create type public.menu_dietary_type as enum ('VEG', 'NON_VEG', 'EGG');
create type public.menu_pricing_type as enum ('FIXED', 'VARIANT');

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 100 and name !~ '^[[:space:]]|[[:space:]]$'),
  description text,
  sort_order integer not null default 0 check (sort_order >= 0),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index categories_active_name_idx on public.categories (lower(name)) where archived_at is null;
create index categories_display_idx on public.categories (sort_order, id);
create index categories_name_search_idx on public.categories using gin (name extensions.gin_trgm_ops);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete restrict,
  name text not null check (length(name) between 1 and 150 and name !~ '^[[:space:]]|[[:space:]]$'),
  code text not null constraint menu_items_code_key unique check (code ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$'),
  description text,
  dietary_type public.menu_dietary_type not null,
  price_paise integer check (price_paise >= 0),
  pricing_type public.menu_pricing_type not null,
  tax_rate_bps integer check (tax_rate_bps between 0 and 10000),
  tax_inclusive boolean,
  is_available boolean not null default true,
  sort_order integer not null default 0 check (sort_order >= 0),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint menu_items_pricing_check check (
    (pricing_type = 'FIXED' and price_paise is not null) or
    (pricing_type = 'VARIANT' and price_paise is null)
  )
);

create index menu_items_category_display_idx on public.menu_items (category_id, sort_order, id);
create index menu_items_availability_idx on public.menu_items (is_available, sort_order, id) where archived_at is null;
create index menu_items_name_search_idx on public.menu_items using gin (name extensions.gin_trgm_ops);
create index menu_items_code_search_idx on public.menu_items using gin (code extensions.gin_trgm_ops);

create table public.menu_item_variants (
  id uuid primary key default gen_random_uuid(),
  menu_item_id uuid not null references public.menu_items (id) on delete restrict,
  name text not null check (length(name) between 1 and 100 and name !~ '^[[:space:]]|[[:space:]]$'),
  price_paise integer not null check (price_paise >= 0),
  is_available boolean not null default true,
  sort_order integer not null default 0 check (sort_order >= 0),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index menu_variants_active_name_idx on public.menu_item_variants (menu_item_id, lower(name)) where archived_at is null;
create index menu_variants_item_display_idx on public.menu_item_variants (menu_item_id, sort_order, id);

create trigger categories_set_updated_at before update on public.categories
for each row execute function public.thalios_set_updated_at();

create trigger menu_items_set_updated_at before update on public.menu_items
for each row execute function public.thalios_set_updated_at();

create trigger menu_variants_set_updated_at before update on public.menu_item_variants
for each row execute function public.thalios_set_updated_at();

alter table public.categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.menu_item_variants enable row level security;

-- Menu data is available only through role-checked server endpoints.
revoke all on public.categories, public.menu_items, public.menu_item_variants from public, anon, authenticated;
