import type { FoodEntry } from '../types'
import { supabase } from '../lib/supabase'

type FoodEntryRow = FoodEntry & {
  user_id: string
  created_at: string
  updated_at: string
}

function requireSupabase() {
  if (!supabase) throw new Error('Supabase ainda não foi configurado.')
  return supabase
}

export async function fetchCloudEntries(): Promise<FoodEntry[]> {
  const client = requireSupabase()
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!user) return []

  const { data, error } = await client
    .from('food_entries')
    .select('id,name,portion,calories,protein,carbs,fat,meal,consumed_at,user_id,created_at,updated_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true })

  if (error) throw error
  return (data as (FoodEntryRow & { consumed_at: string | null })[]).map(({ id, name, portion, calories, protein, carbs, fat, meal, consumed_at, created_at, updated_at }) => ({
    id, name, portion, calories: Number(calories), protein: Number(protein),
    carbs: Number(carbs), fat: Number(fat), meal, consumedAt: consumed_at ?? created_at, updatedAt: updated_at,
  }))
}

// Upsert only: never delete the complete cloud diary during synchronization.
// Deletions are sent explicitly through deleteCloudEntry.
export async function syncCloudEntries(entries: FoodEntry[]): Promise<void> {
  if (entries.length === 0) return
  const client = requireSupabase()
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!user) throw new Error('Entre na sua conta para sincronizar o diário.')

  const deletedIds = new Set(Array.isArray(user.user_metadata?.macrotrack_deleted_food_entry_ids)
    ? user.user_metadata.macrotrack_deleted_food_entry_ids.filter((id: unknown): id is string => typeof id === 'string')
    : [])
  const activeEntries = entries.filter(entry => !deletedIds.has(entry.id))
  if (activeEntries.length === 0) return

  const rows = activeEntries.map(({ consumedAt, updatedAt, ...entry }) => ({
    ...entry,
    consumed_at: consumedAt ?? null,
    user_id: user.id,
    updated_at: updatedAt ?? new Date().toISOString(),
  }))
  const { error } = await client
    .from('food_entries')
    .upsert(rows, { onConflict: 'id' })
  if (error) throw error
}

export async function deleteCloudEntry(id: string): Promise<void> {
  const client = requireSupabase()
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!user) throw new Error('Entre na sua conta para sincronizar o diário.')
  const { error } = await client
    .from('food_entries')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)
  if (error) throw error
}


export async function fetchDeletedFoodEntryIds(): Promise<string[]> {
  const client = requireSupabase()
  const { data: { user }, error } = await client.auth.getUser()
  if (error) throw error
  if (!user) return []
  const ids = user.user_metadata?.macrotrack_deleted_food_entry_ids
  return Array.isArray(ids) ? ids.filter((id: unknown): id is string => typeof id === 'string') : []
}

export async function markFoodEntryDeleted(id: string): Promise<void> {
  const client = requireSupabase()
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!user) throw new Error('Entre na sua conta para sincronizar o diário.')

  const current = Array.isArray(user.user_metadata?.macrotrack_deleted_food_entry_ids)
    ? user.user_metadata.macrotrack_deleted_food_entry_ids.filter((value: unknown): value is string => typeof value === 'string')
    : []
  if (!current.includes(id)) {
    const { error } = await client.auth.updateUser({
      data: { macrotrack_deleted_food_entry_ids: [...current, id] },
    })
    if (error) throw error
  }
  await deleteCloudEntry(id)
}
