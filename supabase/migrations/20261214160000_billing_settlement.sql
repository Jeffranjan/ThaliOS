
alter table public.restaurant_settings
  add column billing_tax_mode text,
  add column packaging_tax_rate_bps integer,
  add column packaging_tax_inclusive boolean,
  add column delivery_tax_rate_bps integer,
  add column delivery_tax_inclusive boolean,
  add constraint restaurant_billing_tax_mode_check
    check (billing_tax_mode in ('UNREGISTERED', 'INTRA_STATE', 'INTER_STATE')),
  add constraint restaurant_packaging_tax_check check (
    (packaging_tax_rate_bps is null and packaging_tax_inclusive is null)
    or (packaging_tax_rate_bps is not null and packaging_tax_rate_bps between 0 and 10000 and packaging_tax_inclusive is not null)
  ),
  add constraint restaurant_delivery_tax_check check (
    (delivery_tax_rate_bps is null and delivery_tax_inclusive is null)
    or (delivery_tax_rate_bps is not null and delivery_tax_rate_bps between 0 and 10000 and delivery_tax_inclusive is not null)
  );

alter table public.orders
  add column billing_adjustments jsonb,
  add constraint orders_billing_adjustments_check check (jsonb_typeof(billing_adjustments) = 'object');

create type public.payment_method as enum ('CASH', 'UPI', 'CARD');

create table public.invoice_counters (
  financial_year integer primary key check (financial_year between 2000 and 9998),
  last_value integer not null check (last_value between 1 and 999999)
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete restrict,
  invoice_number text not null unique,
  issued_at timestamptz not null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  grand_total_paise integer not null,
  snapshot jsonb not null,
  settlement_key uuid not null,
  settlement_hash text not null,
  constraint invoices_actor_key unique (created_by, settlement_key),
  constraint invoices_number_check check (invoice_number ~ '^[A-Za-z0-9]{1,4}-[0-9]{4}-[0-9]{6}$'),
  constraint invoices_hash_check check (settlement_hash ~ '^[0-9a-f]{64}$'),
  constraint invoices_total_check check (
    grand_total_paise >= 0 and jsonb_typeof(snapshot) = 'object'
    and (snapshot ->> 'schemaVersion') is not distinct from '1'
    and (snapshot #>> '{bill,totals,grandTotalPaise}') is not distinct from grand_total_paise::text
  )
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete restrict,
  position smallint not null check (position between 0 and 11),
  method public.payment_method not null,
  amount_paise integer not null check (amount_paise > 0),
  reference text,
  cash_tendered_paise integer,
  change_paise integer,
  recorded_by uuid not null references public.profiles(id) on delete restrict,
  recorded_at timestamptz not null,
  constraint payments_invoice_position_key unique (invoice_id, position),
  constraint payments_tender_check check (
    (method = 'CASH' and cash_tendered_paise is not null and cash_tendered_paise >= amount_paise
      and change_paise is not null and change_paise = cash_tendered_paise - amount_paise and reference is null)
    or (method <> 'CASH' and cash_tendered_paise is null and change_paise is null)
  )
);

alter table public.invoice_counters enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;
revoke all on public.invoice_counters, public.invoices, public.payments from public, anon, authenticated;

create function public.thalios_financial_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Finalized financial records are immutable' using errcode = '23514';
end;
$$;

create trigger invoices_immutable before update or delete on public.invoices
  for each row execute function public.thalios_financial_immutable();
create trigger payments_immutable before update or delete on public.payments
  for each row execute function public.thalios_financial_immutable();

create function public.thalios_financial_insert_open()
returns trigger language plpgsql set search_path = '' as $$
declare
  target_order uuid;
  current_status public.order_status;
  issuer uuid;
  issuance timestamptz;
begin
  if tg_table_name = 'invoices' then
    target_order := new.order_id;
  else
    select order_id, created_by, issued_at into target_order, issuer, issuance
    from public.invoices where id = new.invoice_id;
    if new.recorded_by is distinct from issuer or new.recorded_at is distinct from issuance then
      raise exception 'Payment actor and time must match issuance' using errcode = '23514';
    end if;
  end if;
  select status into current_status from public.orders where id = target_order for update;
  if current_status is distinct from 'OPEN'::public.order_status then
    raise exception 'Financial records require an open order' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger invoices_insert_open before insert on public.invoices
  for each row execute function public.thalios_financial_insert_open();
create trigger payments_insert_open before insert on public.payments
  for each row execute function public.thalios_financial_insert_open();

create function public.thalios_order_completion_check()
returns trigger language plpgsql set search_path = '' as $$
declare
  issued public.invoices%rowtype;
  applied bigint;
begin
  if tg_op = 'UPDATE' and old.status = 'COMPLETED' then
    if new is distinct from old then
      raise exception 'Completed orders are immutable' using errcode = '23514';
    end if;
  elsif new.status = 'COMPLETED' then
    select * into issued from public.invoices where order_id = new.id;
    if not found
       or issued.issued_at is distinct from new.completed_at
       or issued.created_by is distinct from new.updated_by
       or new.billing_adjustments is distinct from (issued.snapshot -> 'adjustments') then
      raise exception 'Completed order requires its finalized invoice' using errcode = '23514';
    end if;
    select coalesce(sum(amount_paise), 0) into applied from public.payments where invoice_id = issued.id;
    if applied <> issued.grand_total_paise then
      raise exception 'Payment allocations must match the invoice' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger orders_completion_guard before insert or update on public.orders
  for each row execute function public.thalios_order_completion_check();

create function public.thalios_invoice_completion_check()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.orders where id = new.order_id and status = 'COMPLETED') then
    raise exception 'An invoice must complete its order in the same transaction' using errcode = '23514';
  end if;
  return new;
end;
$$;

create constraint trigger invoices_require_completion after insert on public.invoices
  deferrable initially deferred for each row execute function public.thalios_invoice_completion_check();

revoke execute on function public.thalios_financial_immutable(), public.thalios_financial_insert_open(),
  public.thalios_order_completion_check(), public.thalios_invoice_completion_check() from public, anon, authenticated;
