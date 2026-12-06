-- Automatische mails, onbetaalde bestellingen en bestellen via de server (Turnstile).
--
-- - anet_email_outbox: wachtrij. Triggers op anet_orders zetten er mails in; de edge function
--   anet-mail verstuurt ze via Brevo (sleutel BREVO_API_KEY als Supabase-secret, nooit in de code).
-- - anet_mail_settings: afzender en het adres voor meldingen van nieuwe bestellingen (alleen beheerders).
-- - Onbetaalde bestellingen: na X dagen een herinnering, na Y dagen automatisch geannuleerd
--   (de voorraad komt dan terug via de bestaande statustrigger).
-- - anet_place_order mag niet meer rechtstreeks door bezoekers worden aangeroepen: dat gaat via
--   de edge function anet-bestellen, die eerst de Turnstile-controle doet. Beheerders mogen hem
--   wel direct aanroepen (proefbestellingen).
-- - pg_cron en pg_net: geplande taken met het voorvoegsel anet-.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ─────────────────────────────────────────────────────────────
-- Instellingen
-- ─────────────────────────────────────────────────────────────
alter table public.anet_settings
  add column unpaid_reminder_days integer default 3
    check (unpaid_reminder_days is null or unpaid_reminder_days between 1 and 60),
  add column unpaid_cancel_days integer default 7
    check (unpaid_cancel_days is null or unpaid_cancel_days between 1 and 60),
  -- Openbare sitekey van Cloudflare Turnstile (de geheime sleutel staat als Supabase-secret).
  add column turnstile_site_key text check (turnstile_site_key is null or turnstile_site_key ~ '^[0-9A-Za-z_-]{10,100}$');

create table public.anet_mail_settings (
  id smallint primary key default 1 check (id = 1),
  from_email text not null default 'info@anetkruiden.nl' check (from_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  from_name text not null default 'ANET',
  reply_to text check (reply_to is null or reply_to ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  -- Hier komt de melding "nieuwe bestelling" binnen. Leeg = geen melding.
  notify_email text check (notify_email is null or notify_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  site_url text not null default 'https://anetkruiden.nl' check (site_url ~ '^https://'),
  updated_at timestamptz not null default now()
);
insert into public.anet_mail_settings (id) values (1);
create trigger anet_mail_settings_updated_at before update on public.anet_mail_settings
  for each row execute function public.anet_set_updated_at();
alter table public.anet_mail_settings enable row level security;
create policy "beheerders lezen mailinstellingen" on public.anet_mail_settings
  for select to authenticated using (public.anet_is_admin());
create policy "beheerders wijzigen mailinstellingen" on public.anet_mail_settings
  for update to authenticated using (public.anet_is_admin()) with check (public.anet_is_admin());

alter table public.anet_orders add column reminder_sent_at timestamptz;

-- ─────────────────────────────────────────────────────────────
-- Wachtrij
-- ─────────────────────────────────────────────────────────────
create table public.anet_email_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.anet_orders (id) on delete cascade,
  kind text not null check (kind in (
    'bestelling_ontvangen', 'nieuwe_bestelling', 'betaald', 'verzonden', 'herinnering', 'geannuleerd'
  )),
  status text not null default 'wachten' check (status in ('wachten', 'bezig', 'verstuurd', 'mislukt', 'overgeslagen')),
  attempts integer not null default 0,
  last_error text,
  send_after timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index anet_email_outbox_todo_idx on public.anet_email_outbox (send_after) where status in ('wachten', 'bezig', 'mislukt');
create index anet_email_outbox_order_idx on public.anet_email_outbox (order_id, created_at);
alter table public.anet_email_outbox enable row level security;
create policy "beheerders lezen mailwachtrij" on public.anet_email_outbox
  for select to authenticated using (public.anet_is_admin());

-- De edge function verwerken laten (asynchroon, pas na de commit).
create or replace function public.anet_kick_mail()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://yelbybdesdjsynzdfrit.supabase.co/functions/v1/anet-mail',
    body := '{}'::jsonb,
    headers := '{"content-type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;
revoke all on function public.anet_kick_mail() from public, anon, authenticated;

create or replace function public.anet_outbox_kick()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.anet_kick_mail();
  return null;
end;
$$;
revoke all on function public.anet_outbox_kick() from public, anon, authenticated;
create trigger anet_email_outbox_kick after insert on public.anet_email_outbox
  for each statement execute function public.anet_outbox_kick();

-- Mails klaarzetten bij een nieuwe bestelling en bij statuswijzigingen.
create or replace function public.anet_orders_queue_mail()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.anet_email_outbox (order_id, kind) values
      (new.id, 'bestelling_ontvangen'),
      (new.id, 'nieuwe_bestelling');
    return null;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'betaald' and old.status = 'aangemaakt' then
      insert into public.anet_email_outbox (order_id, kind) values (new.id, 'betaald');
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
create trigger anet_orders_mail_insert after insert on public.anet_orders
  for each row execute function public.anet_orders_queue_mail();
create trigger anet_orders_mail_update after update of status on public.anet_orders
  for each row execute function public.anet_orders_queue_mail();

-- Mails ophalen om te versturen (alleen de edge function, met de service-rol).
-- Mails die al te lang wachten (bijvoorbeeld omdat er nog geen Brevo-sleutel was) worden overgeslagen,
-- zodat klanten nooit dagen later een verouderde mail krijgen.
create or replace function public.anet_claim_emails(max_count integer default 20)
returns setof public.anet_email_outbox
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.anet_email_outbox
     set status = 'overgeslagen', last_error = coalesce(last_error, 'Te oud om nog te versturen')
   where status in ('wachten', 'mislukt', 'bezig')
     and send_after < now() - interval '2 days';

  return query
  update public.anet_email_outbox o
     set status = 'bezig', locked_at = now(), attempts = o.attempts + 1
   where o.id in (
     select x.id from public.anet_email_outbox x
      where x.send_after <= now()
        and (x.status = 'wachten'
             or (x.status = 'mislukt' and x.attempts < 5)
             or (x.status = 'bezig' and x.locked_at < now() - interval '10 minutes' and x.attempts < 5))
      order by x.send_after
      limit greatest(1, least(max_count, 50))
      for update skip locked
   )
  returning o.*;
end;
$$;
revoke all on function public.anet_claim_emails(integer) from public, anon, authenticated;
grant execute on function public.anet_claim_emails(integer) to service_role;

-- ─────────────────────────────────────────────────────────────
-- Onbetaalde bestellingen: herinneren en annuleren
-- ─────────────────────────────────────────────────────────────
create or replace function public.anet_handle_unpaid()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_remind integer;
  v_cancel integer;
begin
  select unpaid_reminder_days, unpaid_cancel_days into v_remind, v_cancel
    from public.anet_settings where id = 1;

  if v_cancel is not null then
    update public.anet_orders
       set status = 'geannuleerd',
           admin_note = concat_ws(E'\n', admin_note, 'Automatisch geannuleerd: niet betaald binnen ' || v_cancel || ' dagen.')
     where status = 'aangemaakt'
       and created_at < now() - make_interval(days => v_cancel);
  end if;

  if v_remind is not null and (v_cancel is null or v_remind < v_cancel) then
    with due as (
      update public.anet_orders
         set reminder_sent_at = now()
       where status = 'aangemaakt'
         and reminder_sent_at is null
         and created_at < now() - make_interval(days => v_remind)
      returning id
    )
    insert into public.anet_email_outbox (order_id, kind)
    select id, 'herinnering' from due;
  end if;
end;
$$;
revoke all on function public.anet_handle_unpaid() from public, anon, authenticated;

-- Betaalgegevens: ook de annuleringstermijn tonen op de bestelpagina.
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
    'payer_name', o.payer_name,
    'tikkie_url', case when o.status = 'aangemaakt' then public.anet_current_tikkie() end,
    'iban', s.iban,
    'account_name', s.account_name,
    'pay_before', case when o.status = 'aangemaakt' and s.unpaid_cancel_days is not null
                       then o.created_at + make_interval(days => s.unpaid_cancel_days) end
  )
  from public.anet_orders o
  cross join public.anet_settings s
  where o.access_token = token and s.id = 1;
$$;

-- ─────────────────────────────────────────────────────────────
-- Bestellen alleen via de server (Turnstile) of als beheerder
-- ─────────────────────────────────────────────────────────────
create or replace function public.anet_place_order(customer jsonb, items jsonb, website text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin boolean := public.anet_is_admin();
  v_enabled boolean;
  v_email text := lower(trim(customer->>'email'));
  v_order_id uuid;
  v_token uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not v_admin then
    raise exception 'Geen toegang' using errcode = '42501';
  end if;

  select ordering_enabled into v_enabled from public.anet_settings where id = 1;
  if not coalesce(v_enabled, false) and not v_admin then
    raise exception 'Bestellen is nog niet mogelijk' using errcode = 'P0001';
  end if;

  -- Onzichtbaar veld: alleen spambots vullen dit in.
  if coalesce(trim(website), '') <> '' then
    raise exception 'Bestelling geweigerd';
  end if;

  if coalesce(trim(customer->>'first_name'), '') = '' or coalesce(trim(customer->>'last_name'), '') = ''
     or coalesce(trim(customer->>'street'), '') = '' or coalesce(trim(customer->>'house_number'), '') = ''
     or coalesce(trim(customer->>'city'), '') = '' or coalesce(v_email, '') = '' then
    raise exception 'Vul alle verplichte velden in';
  end if;
  if upper(replace(trim(customer->>'postal_code'), ' ', '')) !~ '^[1-9][0-9]{3}[A-Z]{2}$' then
    raise exception 'Vul een geldige Nederlandse postcode in';
  end if;
  if length(customer::text) > 4000 then
    raise exception 'De gegevens zijn te lang';
  end if;

  -- Eenvoudige rem tegen misbruik (voorraad leegtrekken met nepbestellingen).
  if not v_admin then
    if (select count(*) from public.anet_orders
         where email = v_email and status = 'aangemaakt' and created_at > now() - interval '1 hour') >= 3 then
      raise exception 'Je hebt al een paar openstaande bestellingen. Neem contact met me op als dit niet klopt.';
    end if;
    if (select count(*) from public.anet_orders
         where status = 'aangemaakt' and created_at > now() - interval '10 minutes') >= 30 then
      raise exception 'Het is even erg druk. Probeer het over een paar minuten opnieuw.';
    end if;
  end if;

  v_order_id := public.anet_insert_order(customer, items, false, 5);
  select access_token into v_token from public.anet_orders where id = v_order_id;
  return jsonb_build_object('token', v_token);
end;
$$;
revoke all on function public.anet_place_order(jsonb, jsonb, text) from public, anon;
grant execute on function public.anet_place_order(jsonb, jsonb, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────
-- Geplande taken
-- ─────────────────────────────────────────────────────────────
-- Elke 5 minuten: uitgestelde mails (verzonden) en nieuwe pogingen, alleen als er iets klaarstaat.
select cron.schedule('anet-mail-wachtrij', '*/5 * * * *', $$
  select public.anet_kick_mail()
   where exists (select 1 from public.anet_email_outbox
                  where status in ('wachten', 'mislukt', 'bezig') and send_after <= now() and attempts < 5)
$$);
select cron.schedule('anet-onbetaald', '17 * * * *', $$select public.anet_handle_unpaid()$$);

-- De edge function anet-mail leest de geldige Tikkie met de service-rol.
grant execute on function public.anet_current_tikkie() to service_role;
