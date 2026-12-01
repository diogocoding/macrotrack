-- Private storage for body progress photos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('body-progress-photos', 'body-progress-photos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Users can view their own body progress photos" on storage.objects;
create policy "Users can view their own body progress photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'body-progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can upload their own body progress photos" on storage.objects;
create policy "Users can upload their own body progress photos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'body-progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can delete their own body progress photos" on storage.objects;
create policy "Users can delete their own body progress photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'body-progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);
