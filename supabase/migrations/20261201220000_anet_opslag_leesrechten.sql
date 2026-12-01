-- Fix "Bucket not found" bij het uploaden van productfoto's in het beheer.
-- storage.buckets staat achter row level security zonder leesregel, waardoor een
-- ingelogde beheerder de bucket niet "ziet". Deze regels geven alleen beheerders
-- leesrecht op de ANET-bucket en de foto's daarin. Openbare foto-URL's werken los hiervan.
create policy "anet: beheerders zien productfotobucket" on storage.buckets
  for select to authenticated
  using (id = 'anet-product-images' and public.anet_is_admin());

create policy "anet: beheerders lezen productfoto's" on storage.objects
  for select to authenticated
  using (bucket_id = 'anet-product-images' and public.anet_is_admin());
