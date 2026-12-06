-- Tijdelijk betalen met Tikkie (tot de Mollie-koppeling er is), plus overboeken met kenmerk.
-- - anet_settings: verzendkosten, IBAN, de schakelaar "bestellen staat aan" en één Tikkie
--   met open bedrag (de klant typt zelf het bedrag); beheerder zet bestellingen handmatig op betaald
-- - anet_place_order: bezoekers plaatsen zelf een bestelling (prijzen op de server bepaald)
-- - anet_order_payment_info: betaalgegevens van één bestelling, op te vragen met een geheime code

-- ─────────────────────────────────────────────────────────────
-- Instellingen (precies één rij)
-- ─────────────────────────────────────────────────────────────
create table public.anet_settings (
  id smallint primary key default 1 check (id = 1),
  ordering_enabled boolean not null default false,
  shipping_cents integer not null default 0 check (shipping_cents >= 0),
  free_shipping_from_cents integer check (free_shipping_from_cents is null or free_shipping_from_cents > 0),
  iban text,
  account_name text,
  -- Eén Tikkie met open bedrag, voor alle bestellingen.
  tikkie_url text check (tikkie_url is null or tikkie_url ~ '^https://([a-z0-9-]+\.)*tikkie\.me/'),
  tikkie_valid_until date,
  updated_at timestamptz not null default now()
);
insert into public.anet_settings (id) values (1);
create trigger anet_settings_updated_at before update on public.anet_settings
  for each row execute function public.anet_set_updated_at();

alter table public.anet_settings enable row level security;
-- Openbaar leesbaar: de afrekenpagina toont verzendkosten, de bedankpagina het IBAN.
create policy "iedereen leest winkelinstellingen" on public.anet_settings
  for select to anon, authenticated using (true);
create policy "beheerders wijzigen winkelinstellingen" on public.anet_settings
  for update to authenticated using (public.anet_is_admin()) with check (public.anet_is_admin());

create or replace function public.anet_shipping_for(subtotal integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when s.free_shipping_from_cents is not null and subtotal >= s.free_shipping_from_cents then 0
    else s.shipping_cents
  end
  from public.anet_settings s where s.id = 1;
$$;
revoke all on function public.anet_shipping_for(integer) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- Bestellingen: naam op de bankrekening (als die anders is) en een geheime code voor de bedankpagina
-- ─────────────────────────────────────────────────────────────
alter table public.anet_orders
  add column payer_name text check (payer_name is null or length(payer_name) <= 100),
  add column access_token uuid not null default gen_random_uuid();
create unique index anet_orders_access_token_idx on public.anet_orders (access_token);

-- De Tikkie die nu getoond mag worden (null als er geen is of hij verlopen is).
create or replace function public.anet_current_tikkie()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.tikkie_url from public.anet_settings s
   where s.id = 1
     and s.tikkie_url is not null
     and (s.tikkie_valid_until is null
          or s.tikkie_valid_until >= (now() at time zone 'Europe/Amsterdam')::date);
$$;
revoke all on function public.anet_current_tikkie() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- Bestelling aanmaken: gedeelde kern (geen eigen rechtencheck, alleen intern)
-- ─────────────────────────────────────────────────────────────
create or replace function public.anet_insert_order(customer jsonb, items jsonb, test boolean, max_qty integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_subtotal integer := 0;
  v_shipping integer;
  v_item record;
  v_product public.anet_products%rowtype;
begin
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then
    raise exception 'De bestelling bevat geen producten';
  end if;
  if jsonb_array_length(items) > 20 then
    raise exception 'Te veel regels in de bestelling';
  end if;

  insert into public.anet_orders (
    is_test, email, first_name, last_name, phone, company_name, street, house_number,
    house_number_addition, postal_code, city, country, customer_note, newsletter_opt_in,
    payer_name, subtotal_cents, shipping_cents, total_cents
  ) values (
    test,
    lower(trim(customer->>'email')),
    trim(customer->>'first_name'),
    trim(customer->>'last_name'),
    nullif(trim(customer->>'phone'), ''),
    nullif(trim(customer->>'company_name'), ''),
    trim(customer->>'street'),
    trim(customer->>'house_number'),
    nullif(trim(customer->>'house_number_addition'), ''),
    upper(replace(trim(customer->>'postal_code'), ' ', '')),
    trim(customer->>'city'),
    'NL',
    nullif(trim(customer->>'customer_note'), ''),
    coalesce((customer->>'newsletter_opt_in')::boolean, false),
    nullif(left(trim(customer->>'payer_name'), 100), ''),
    0, 0, 0
  ) returning id into v_order_id;

  -- Dubbele regels van hetzelfde product samenvoegen.
  for v_item in
    select (e->>'product_id')::uuid as product_id, sum((e->>'quantity')::integer)::integer as qty
      from jsonb_array_elements(items) e
     group by 1
  loop
    if v_item.qty is null or v_item.qty < 1 or v_item.qty > max_qty then
      raise exception 'Je kunt per product 1 tot % stuks bestellen', max_qty;
    end if;

    select * into v_product from public.anet_products
     where id = v_item.product_id and is_visible
     for update;
    if not found then
      raise exception 'Product niet gevonden';
    end if;
    if v_product.stock < v_item.qty then
      raise exception 'Onvoldoende voorraad voor %', v_product.name;
    end if;

    update public.anet_products set stock = stock - v_item.qty where id = v_product.id;
    insert into public.anet_order_items (order_id, product_id, product_name, product_slug, unit_price_cents, quantity)
    values (v_order_id, v_product.id, v_product.name, v_product.slug, v_product.price_cents, v_item.qty);
    v_subtotal := v_subtotal + v_product.price_cents * v_item.qty;
  end loop;

  v_shipping := coalesce(public.anet_shipping_for(v_subtotal), 0);
  update public.anet_orders
     set subtotal_cents = v_subtotal,
         shipping_cents = v_shipping,
         total_cents = v_subtotal + v_shipping
   where id = v_order_id;

  return v_order_id;
end;
$$;
revoke all on function public.anet_insert_order(jsonb, jsonb, boolean, integer) from public, anon, authenticated;

-- Beheerders (testbestellingen, handmatige bestellingen): zelfde signatuur als voorheen.
create or replace function public.anet_create_order(customer jsonb, items jsonb, test boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.anet_is_admin() then
    raise exception 'Geen toegang' using errcode = '42501';
  end if;
  return public.anet_insert_order(customer, items, test, 99);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Betaalgegevens van één bestelling (bedankpagina)
-- ─────────────────────────────────────────────────────────────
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
    -- Alleen tonen zolang de bestelling openstaat en de Tikkie nog geldig is.
    'tikkie_url', case when o.status = 'aangemaakt' then public.anet_current_tikkie() end,
    'iban', s.iban,
    'account_name', s.account_name
  )
  from public.anet_orders o
  cross join public.anet_settings s
  where o.access_token = token and s.id = 1;
$$;
revoke all on function public.anet_order_payment_info(uuid) from public;
grant execute on function public.anet_order_payment_info(uuid) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- Bestelling plaatsen door een bezoeker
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
  select ordering_enabled into v_enabled from public.anet_settings where id = 1;
  if not coalesce(v_enabled, false) and not v_admin then
    raise exception 'Bestellen is nog niet mogelijk' using errcode = 'P0001';
  end if;

  -- Onzichtbaar veld: alleen spambots vullen dit in.
  if coalesce(trim(website), '') <> '' then
    raise exception 'Bestelling geweigerd';
  end if;

  -- Verplichte velden en een Nederlandse postcode.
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
revoke all on function public.anet_place_order(jsonb, jsonb, text) from public;
grant execute on function public.anet_place_order(jsonb, jsonb, text) to anon, authenticated;
