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
    .select('id,name,portion,calories,protein,carbs,fat,meal,user_id,created_at,updated_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true })

  if (error) throw error
  return (data as FoodEntryRow[]).map(({ id, name, portion, calories, protein, carbs, fat, meal }) => ({
    id, name, portion, calories: Number(calories), protein: Number(protein),
    carbs: Number(carbs), fat: Number(fat), meal,
  }))
}

export async function syncCloudEntries(entries: FoodEntry[]): Promise<void> {
  const client = requireSupabase()
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!user) throw new Error('Entre na sua conta para sincronizar o diário.')

  const { error: deleteError } = await client
    .from('food_entries')
    .delete()
    .eq('user_id', user.id)
  if (deleteError) throw deleteError

  if (entries.length === 0) return

  const rows = entries.map(entry => ({
    ...entry,
    user_id: user.id,
    updated_at: new Date().toISOString(),
  }))
  const { error } = await client.from('food_entries').insert(rows)
  if (error) throw error
}

export async function deleteCloudEntry(id: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('food_entries').delete().eq('id', id)
  if (error) throw error
}
