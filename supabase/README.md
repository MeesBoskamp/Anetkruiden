# Database (Supabase)

De tabellen van ANET staan in het Supabase-project **trainingcoach** (`yelbybdesdjsynzdfrit`),
maar volledig los van de trainingcoach-tabellen: alles heeft het voorvoegsel `anet_`
(tabellen, functies, type) en foto's staan in de opslagbucket `anet-product-images`.

- `anet_products`: producten, voorraad, volgorde, foto's en alle optionele velden
- `anet_orders`, `anet_order_items`, `anet_order_events`: bestellingen, regels en statushistorie
- `anet_settings`: één rij met verzendkosten, termijnen voor onbetaalde bestellingen en de schakelaar "bestellen staat aan"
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

## Betalen met Mollie

- Alles loopt via de edge function `anet-bestellen` (verify_jwt uit). De sleutel staat alleen als
  Supabase-secret `MOLLIE_API_KEY`; `test_…` geeft testbetalingen (bestelling krijgt `is_test`),
  `live_…` echte betalingen. Live gaan = de secret vervangen, verder niets.
- Afrekenen: de website plaatst de bestelling en vraagt daarna `{"action":"betalen","token":…}`.
  De functie maakt de betaling aan met het bedrag uit de bestelling (nooit uit de browser) en
  geeft de Mollie-betaallink terug. Lukt dat niet, dan kan de klant het op `/bestelling/<code>` opnieuw proberen.
- Webhook: `https://yelbybdesdjsynzdfrit.supabase.co/functions/v1/anet-bestellen?mollie=webhook`.
  Mollie stuurt alleen een betaal-id; de functie haalt de betaling zelf op, controleert ordernummer en
  bedrag, en zet de bestelling op betaald. De databasetrigger boekt de voorraad en zet de mails klaar
  (bevestiging voor de klant en "nieuwe bestelling" voor Annette).
- Mislukt, geannuleerd of verlopen: de bestelling blijft open, de klant kan opnieuw betalen.
  Onbetaald na `unpaid_cancel_days` (Beheer > Instellingen) annuleert de database hem en komt de voorraad terug.
- Na een wijziging aan `supabase/functions/` beide functies opnieuw publiceren (`anet-bestellen`, `anet-mail`).
- De kolommen voor Tikkie en IBAN in `anet_settings` worden niet meer gebruikt.
