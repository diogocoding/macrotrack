-- Restrict edits and deletions to manually created activities.
-- Imported integration records remain readable but immutable to end users.
drop policy if exists "Users can update their own activity entries" on public.activity_entries;
create policy "Users can update their own manual activity entries"
  on public.activity_entries for update to authenticated
  using (auth.uid() = user_id and source = 'manual')
  with check (auth.uid() = user_id and source = 'manual');

drop policy if exists "Users can delete their own activity entries" on public.activity_entries;
create policy "Users can delete their own manual activity entries"
  on public.activity_entries for delete to authenticated
  using (auth.uid() = user_id and source = 'manual');
