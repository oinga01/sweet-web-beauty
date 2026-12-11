-- =============================================================================
-- Sweet Web Beauty — Storage buckets
-- product-images: public read, catalog managers write.
-- return-photos: private; customers upload into their own folder (<user id>/...).
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('return-photos', 'return-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy product_images_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'product-images');

create policy product_images_catalog_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and (select private.has_permission('catalog.manage')));

create policy product_images_catalog_update on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and (select private.has_permission('catalog.manage')))
  with check (bucket_id = 'product-images' and (select private.has_permission('catalog.manage')));

create policy product_images_catalog_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and (select private.has_permission('catalog.manage')));

create policy return_photos_owner_upload on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'return-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy return_photos_owner_or_staff_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'return-photos'
    and ((storage.foldername(name))[1] = (select auth.uid())::text
         or (select private.has_permission('orders.manage'))));
