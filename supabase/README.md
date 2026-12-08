# Database (Supabase)

De tabellen van ANET staan in het Supabase-project **trainingcoach** (`yelbybdesdjsynzdfrit`),
maar volledig los van de trainingcoach-tabellen: alles heeft het voorvoegsel `anet_`
(tabellen, functies, type) en foto's staan in de opslagbucket `anet-product-images`.

- `anet_products`: producten, voorraad, volgorde, foto's en alle optionele velden
- `anet_orders`, `anet_order_items`, `anet_order_events`: bestellingen, regels en statushistorie
- `anet_settings`: één rij met verzendkosten, IBAN, de Tikkie-link (open bedrag) en de schakelaar "bestellen staat aan"
- `anet_place_order` / `anet_order_payment_info`: bestellen zonder account en de betaalgegevens op de bedankpagina
- `anet_admin_emails`: wie beheerder is (een bevestigd account met een e-mailadres op deze lijst)

Rechten lopen via row level security en `anet_is_admin()`. Bezoekers zien alleen producten
die op "zichtbaar" staan; bestellingen zijn alleen voor beheerders.

Beheerder toevoegen (SQL-editor in Supabase):

```sql
insert into public.anet_admin_emails (email) values ('naam@voorbeeld.nl');
```

De persoon logt daarna in op `/beheer` met een account in dit Supabase-project.

Let op: de inlogaccounts (Supabase Auth) zijn gedeeld met trainingcoach. Een account geeft
alleen beheerrechten als het e-mailadres op de beheerderslijst staat.

## Mollie Checkout (test)

- De website maakt de betaling aan in `src/lib/checkout.functions.ts`. Het bedrag komt uit de
  opgeslagen bestelling, nooit uit een bedrag dat de browser meestuurt.
- De webhook `/api/public/mollie-webhook` stuurt alleen het betaal-id door. De functie
  `anet-bestellen` haalt via `/api/public/mollie-status` de echte status bij Mollie op en controleert
  ordernummer, betaal-id, valuta en bedrag voordat hij iets wijzigt.
- De bestaande statustrigger zet voorraad terug bij een mislukte, verlopen of geannuleerde betaling.
  Herhaalde webhooks veranderen niets nogmaals. Een betaling die pas ná annulering binnenkomt,
  krijgt een interne notitie voor handmatige controle in plaats van automatisch voorraad te reserveren.
- Voor de testfase staan `MOLLIE_TEST_MODE` en de vaste preview-statusbrug in de code. Live betalingen
  zijn niet geactiveerd. Bij een latere livegang moeten bewust de testmodus, webhook- en status-URL's
  en de Mollie-sleutel worden vervangen.
- Publiceer na code-wijzigingen zowel de website als de bestaande `anet-bestellen`-functie. De
  mailteksten zitten in `anet-mail`; publiceer die functie mee als de betaalmail is aangepast.
- Lovable gebruikt de veilig gekoppelde Mollie-testverbinding. Voor de eigen Cloudflare Worker kan de
  testsleutel als server-side secret `MOLLIE_API_KEY` worden ingesteld (Workers → Settings → Variables
  and Secrets). Zet deze sleutel nooit in Git of in `VITE_*`-variabelen.
