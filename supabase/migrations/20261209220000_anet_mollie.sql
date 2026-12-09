-- Mollie in plaats van Tikkie en overboeken.
-- 1. Mails: de klant krijgt de bevestiging pas als de betaling binnen is, en Annette krijgt dan pas
--    de melding "nieuwe bestelling". Een bestelling die nog bij Mollie hangt, mailt niets.
-- 2. De bestelpagina krijgt de betaalprovider en testmarkering, en geen Tikkie- of IBAN-gegevens meer.
-- 3. Onbetaalde bestellingen: herinnering na 1 dag, annuleren (voorraad terug) na 2 dagen.
-- De Tikkie- en IBAN-kolommen in anet_settings blijven voorlopig bestaan, maar worden niet meer gebruikt.

create or replace function public.anet_orders_queue_mail()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    return null;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'betaald' and old.status = 'aangemaakt' then
      insert into public.anet_email_outbox (order_id, kind) values
        (new.id, 'betaald'),
        (new.id, 'nieuwe_bestelling');
    elsif new.status = 'verzonden' then
      -- Tien minuten wachten, zodat de track-and-tracecode er nog bij kan.
      insert into public.anet_email_outbox (order_id, kind, send_after)
      values (new.id, 'verzonden', now() + interval '10 minutes');
    elsif new.status = 'geannuleerd' and old.status = 'aangemaakt' then
      insert into public.anet_email_outbox (order_id, kind) values (new.id, 'geannuleerd');
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.anet_orders_queue_mail() from public, anon, authenticated;

create or replace function public.anet_order_payment_info(token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'reference', 'ANET-' || o.order_number,
    'status', o.status,
    'first_name', o.first_name,
    'last_name', o.last_name,
    'subtotal_cents', o.subtotal_cents,
    'shipping_cents', o.shipping_cents,
    'total_cents', o.total_cents,
    'created_at', o.created_at,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', i.product_name, 'quantity', i.quantity, 'unit_price_cents', i.unit_price_cents)
             order by i.product_name), '[]'::jsonb)
        from public.anet_order_items i where i.order_id = o.id
    ),
    'payment_provider', o.payment_provider,
    'is_test', o.is_test,
    'pay_before', case when o.status = 'aangemaakt' and s.unpaid_cancel_days is not null
                       then o.created_at + make_interval(days => s.unpaid_cancel_days) end
  )
  from public.anet_orders o
  cross join public.anet_settings s
  where o.access_token = token and s.id = 1;
$$;

update public.anet_settings
   set unpaid_reminder_days = 1, unpaid_cancel_days = 2
 where id = 1;
