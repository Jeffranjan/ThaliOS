alter table public.restaurant_settings
  add column receipt_default_format text not null default '80mm',
  add column cash_enabled boolean not null default true,
  add column upi_enabled boolean not null default true,
  add column card_enabled boolean not null default true,
  add column version integer not null default 0,
  add constraint restaurant_receipt_default_format_check
    check (receipt_default_format in ('58mm', '80mm', 'a4')),
  add constraint restaurant_payment_methods_check
    check (cash_enabled or upi_enabled or card_enabled),
  add constraint restaurant_settings_version_check
    check (version >= 0);

update public.restaurant_settings
set receipt_default_format = case when receipt_paper_mm = 58 then '58mm' else '80mm' end;
