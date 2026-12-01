-- Foto is niet meer verplicht voor een zichtbaar product (wens Mees, 01-12).
-- De shop toont dan een tijdelijke illustratie.
alter table public.anet_products drop constraint if exists anet_zichtbaar_product_heeft_foto;
