create type public.staff_role as enum ('ADMIN', 'CASHIER');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) > 0),
  role public.staff_role not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.restaurant_settings (
  id smallint primary key default 1 check (id = 1),
  restaurant_name text not null check (length(btrim(restaurant_name)) > 0),
  legal_business_name text,
  address text,
  phone text,
  email text,
  gstin text,
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Kolkata',
  invoice_prefix text not null default 'INV' check (length(btrim(invoice_prefix)) > 0),
  default_tax_rate_bps integer check (default_tax_rate_bps between 0 and 10000),
  default_tax_inclusive boolean not null default false,
  receipt_paper_mm smallint not null default 80 check (receipt_paper_mm in (58, 80)),
  receipt_header text,
  receipt_footer text,
  rounding_mode text not null default 'none' check (rounding_mode in ('none', 'nearest', 'up', 'down')),
  rounding_increment_paise integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint consistent_rounding check (
    (rounding_mode = 'none' and rounding_increment_paise is null)
    or (rounding_mode <> 'none' and rounding_increment_paise is not null and rounding_increment_paise > 0)
  )
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users (id) on delete set null,
  action text not null check (length(btrim(action)) > 0),
  entity_type text not null check (length(btrim(entity_type)) > 0),
  entity_id text,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index audit_logs_created_at_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_user_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, created_at desc);

create function public.thalios_set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.thalios_set_updated_at();

create trigger restaurant_settings_set_updated_at before update on public.restaurant_settings
for each row execute function public.thalios_set_updated_at();

revoke execute on function public.thalios_set_updated_at() from public, anon, authenticated;

alter table public.profiles enable row level security;
alter table public.restaurant_settings enable row level security;
alter table public.audit_logs enable row level security;

revoke all on public.profiles, public.restaurant_settings, public.audit_logs from public, anon, authenticated;
grant select on public.profiles to authenticated;

create policy profiles_read_own_active on public.profiles
for select to authenticated
using (is_active and id = (select auth.uid()));

-- Restaurant settings and audit logs have no client grants or policies.
