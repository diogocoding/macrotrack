-- Keep user-created activities writable from the client.
-- Imported activity records and integration connection state are server-managed.
drop policy if exists "Users can insert their own activity entries" on public.activity_entries;
create policy "Users can insert their own manual activity entries"
  on public.activity_entries for insert to authenticated
  with check (auth.uid() = user_id and source = 'manual');

drop policy if exists "Users can insert their own integration connections" on public.integration_connections;
drop policy if exists "Users can update their own integration connections" on public.integration_connections;
drop policy if exists "Users can delete their own integration connections" on public.integration_connections;

-- The authenticated user can still read their own connection status.
-- Server-side integrations use the Supabase secret key after validating the user session.
