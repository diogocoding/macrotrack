import type { ActivityEntry, ActivitySource, IntegrationConnection } from '../types'
import { supabase } from '../lib/supabase'

function requireSupabase() {
  if (!supabase) throw new Error('Supabase ainda não foi configurado.')
  return supabase
}

export async function fetchActivityEntries(): Promise<ActivityEntry[]> {
  const client = requireSupabase()
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!user) return []

  const { data, error } = await client
    .from('activity_entries')
    .select('id,source,external_id,activity_type,title,occurred_at,duration_seconds,distance_meters,calories,steps,volume_kg,metadata')
    .eq('user_id', user.id)
    .order('occurred_at', { ascending: false })
  if (error) throw error

  return (data ?? []).map(row => ({
    id: row.id,
    source: row.source as ActivitySource,
    externalId: row.external_id,
    activityType: row.activity_type,
    title: row.title,
    occurredAt: row.occurred_at,
    durationSeconds: row.duration_seconds === null ? null : Number(row.duration_seconds),
    distanceMeters: row.distance_meters === null ? null : Number(row.distance_meters),
    calories: row.calories === null ? null : Number(row.calories),
    steps: row.steps === null ? null : Number(row.steps),
    volumeKg: row.volume_kg === null ? null : Number(row.volume_kg),
    metadata: row.metadata ?? {},
  }))
}

export async function upsertActivityEntries(entries: ActivityEntry[]): Promise<void> {
  if (!entries.length) return
  if (entries.some(entry => entry.source !== 'manual')) {
    throw new Error('O aplicativo só pode cadastrar atividades manuais. Registros importados devem ser gravados pelo servidor.')
  }
  const client = requireSupabase()
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!user) throw new Error('Entre na sua conta para salvar atividades.')

  const rows = entries.map(entry => ({
    id: entry.id,
    user_id: user.id,
    source: entry.source,
    external_id: entry.externalId ?? null,
    activity_type: entry.activityType,
    title: entry.title,
    occurred_at: entry.occurredAt,
    duration_seconds: entry.durationSeconds ?? null,
    distance_meters: entry.distanceMeters ?? null,
    calories: entry.calories ?? null,
    steps: entry.steps ?? null,
    volume_kg: entry.volumeKg ?? null,
    metadata: entry.metadata ?? {},
    updated_at: new Date().toISOString(),
  }))
  const { error } = await client.from('activity_entries').upsert(rows, { onConflict: 'id' })
  if (error) throw error
}

export async function updateManualActivityEntry(entry: ActivityEntry): Promise<void> {
  if (entry.source !== 'manual') throw new Error('Somente atividades manuais podem ser editadas.')
  const client = requireSupabase()
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!user) throw new Error('Entre na sua conta para editar atividades.')

  const { data, error } = await client
    .from('activity_entries')
    .update({
      activity_type: entry.activityType,
      title: entry.title,
      occurred_at: entry.occurredAt,
      duration_seconds: entry.durationSeconds ?? null,
      distance_meters: entry.distanceMeters ?? null,
      calories: entry.calories ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', entry.id)
    .eq('user_id', user.id)
    .eq('source', 'manual')
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Atividade não encontrada ou não pode ser editada.')
}

export async function deleteManualActivityEntry(id: string): Promise<void> {
  const client = requireSupabase()
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!user) throw new Error('Entre na sua conta para excluir atividades.')

  const { data, error } = await client
    .from('activity_entries')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)
    .eq('source', 'manual')
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Atividade não encontrada ou não pode ser excluída.')
}

export async function fetchIntegrationConnections(): Promise<IntegrationConnection[]> {
  const client = requireSupabase()
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!user) return []

  const { data, error } = await client
    .from('integration_connections')
    .select('id,provider,status,account_label,connected_at,last_sync_at')
    .eq('user_id', user.id)
  if (error) throw error
  return (data ?? []).map(row => ({
    id: row.id,
    provider: row.provider as IntegrationConnection['provider'],
    status: row.status as IntegrationConnection['status'],
    accountLabel: row.account_label,
    connectedAt: row.connected_at,
    lastSyncAt: row.last_sync_at,
  }))
}


export async function syncHevyWorkouts(): Promise<{ imported: number; truncated: boolean; message: string }> {
  const client = requireSupabase()
  const { data: { session }, error } = await client.auth.getSession()
  if (error) throw error
  if (!session?.access_token) throw new Error('Entre na sua conta para conectar o Hevy.')

  const response = await fetch('/api/hevy/sync', {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}` },
  })
  const result = await response.json() as { imported?: number; truncated?: boolean; message?: string; error?: string }
  if (!response.ok) throw new Error(result.error || 'Não foi possível sincronizar com o Hevy.')
  return {
    imported: Number(result.imported) || 0,
    truncated: Boolean(result.truncated),
    message: result.message || 'Sincronização concluída.',
  }
}
