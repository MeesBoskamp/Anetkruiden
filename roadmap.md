# Mollie Checkout integratie

- [x] Bestaande checkout, besteladministratie, voorraad- en statuslogica in kaart brengen
- [x] Mollie-testkoppeling veilig verbinden (geen live betalingen)
- [x] Server-side Mollie-betaling aanmaken op basis van het opgeslagen bestelbedrag
- [x] Beveiligde Mollie-webhook met opnieuw opgehaalde betaalstatus en idempotente verwerking
- [x] Checkout doorsturen naar Mollie en terugbrengen naar de bestaande bestelpagina
- [x] Mislukte, geannuleerde en openstaande betalingen afhandelen zonder voorraadfouten
- [x] Gerichte tests toevoegen en uitvoeren (58 tests slagen)
- [x] Checkout met meerdere producten en bestaande vormgeving visueel controleren
- [x] Secret- en livegangsinstructies vastleggen; geen extra databasesleutel nodig
- [ ] Volledige proefbetaling van bestelling tot webhook uitvoeren — wacht op publicatie van `anet-bestellen` en een beheerderssessie omdat bestellen voor bezoekers nog uit staat
