create index invoices_issued_idx on public.invoices (issued_at desc, id desc);
create index payments_recorded_method_idx on public.payments (recorded_at desc, method, id desc);
create index orders_cancelled_at_idx on public.orders (cancelled_at desc, id desc) where status = 'CANCELLED';
create index orders_open_created_idx on public.orders (created_at asc) where status = 'OPEN';
