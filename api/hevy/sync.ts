import { createClient } from '@supabase/supabase-js'

declare const process: { env: Record<string, string | undefined> }

type Request = {
  method?: string
  headers: Record<string, string | string[] | undefined>
}
type Response = {
  status: (code: number) => Response
  json: (body: unknown) => void
}

type HevyWorkout = {
  id: string
  title: string
  description?: string
  start_time: string
  end_time: string
  exercises?: Array<{
    title: string
    sets?: Array<{
      reps: number | null
      weight_kg: number | null
      type: string
    }>
  }>
}

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const authorization = req.headers.authorization
  const token = typeof authorization === 'string' && authorization.startsWith('Bearer ')
    ? authorization.slice(7)
    : ''

  const hevyApiKey = process.env.HEVY_API_KEY
  const allowedEmail = process.env.HEVY_ALLOWED_EMAIL?.trim().toLowerCase()
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY
  const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY

  if (!hevyApiKey || !allowedEmail || !supabaseUrl || !supabaseAnonKey || !supabaseSecretKey) {
    return res.status(503).json({
      error: 'Integração Hevy ainda não configurada no ambiente seguro do servidor.',
    })
  }
  if (!token) return res.status(401).json({ error: 'Faça login no MacroTrack.' })

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const adminClient = createClient(supabaseUrl, supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: authData, error: authError } = await authClient.auth.getUser(token)
  const user = authData.user
  if (authError || !user) return res.status(401).json({ error: 'Sessão inválida. Entre novamente.' })
  if ((user.email ?? '').trim().toLowerCase() !== allowedEmail) {
    return res.status(403).json({ error: 'Esta conexão Hevy não está habilitada para esta conta MacroTrack.' })
  }

  try {
    const workouts: HevyWorkout[] = []
    let pageCount = 1
    const maxPages = 10

    for (let page = 1; page <= Math.min(pageCount, maxPages); page += 1) {
      const response = await fetch(`https://api.hevyapp.com/v1/workouts?page=${page}&pageSize=10`, {
        headers: { 'api-key': hevyApiKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          return res.status(502).json({ error: 'O Hevy recusou a chave de API. Confira a chave e sua assinatura Hevy Pro.' })
        }
        return res.status(502).json({ error: `Falha ao consultar o Hevy (HTTP ${response.status}). Tente novamente mais tarde.` })
      }
      const payload = await response.json() as { page_count?: number; workouts?: HevyWorkout[] }
      if (!Array.isArray(payload.workouts)) {
        return res.status(502).json({ error: 'O Hevy retornou um formato de dados inesperado.' })
      }
      pageCount = Math.max(1, Number(payload.page_count) || 1)
      workouts.push(...payload.workouts)
    }

    const rows = workouts.map(workout => {
      const start = new Date(workout.start_time)
      const end = new Date(workout.end_time)
      const elapsed = end.getTime() - start.getTime()
      const volume = (workout.exercises ?? []).reduce((total, exercise) => {
        return total + (exercise.sets ?? []).reduce((exerciseTotal, set) => {
          if (set.type === 'warmup' || set.weight_kg === null || set.reps === null) return exerciseTotal
          return exerciseTotal + Math.max(0, set.weight_kg) * Math.max(0, set.reps)
        }, 0)
      }, 0)

      return {
        id: crypto.randomUUID(),
        user_id: user.id,
        source: 'hevy',
        external_id: workout.id,
        activity_type: 'Musculação',
        title: workout.title || 'Treino Hevy',
        occurred_at: start.toISOString(),
        duration_seconds: Number.isFinite(elapsed) && elapsed >= 0 ? Math.round(elapsed / 1000) : null,
        volume_kg: volume > 0 ? Math.round(volume * 100) / 100 : null,
        metadata: {
          description: workout.description ?? '',
          exercise_count: workout.exercises?.length ?? 0,
          exercises: (workout.exercises ?? []).map(exercise => ({
            title: exercise.title,
            sets: (exercise.sets ?? []).length,
          })),
        },
        updated_at: new Date().toISOString(),
      }
    })

    if (rows.length) {
      const { error: upsertError } = await adminClient
        .from('activity_entries')
        .upsert(rows, { onConflict: 'user_id,source,external_id' })
      if (upsertError) throw upsertError
    }

    const now = new Date().toISOString()
    const { error: connectionError } = await adminClient
      .from('integration_connections')
      .upsert({
        user_id: user.id,
        provider: 'hevy',
        status: 'connected',
        account_label: 'Conta Hevy',
        connected_at: now,
        last_sync_at: now,
        metadata: { imported_workouts: rows.length, truncated: pageCount > maxPages },
        updated_at: now,
      }, { onConflict: 'user_id,provider' })
    if (connectionError) throw connectionError

    return res.status(200).json({
      imported: rows.length,
      truncated: pageCount > maxPages,
      message: rows.length
        ? `${rows.length} treinos importados do Hevy.`
        : 'Nenhum treino encontrado na conta Hevy.',
    })
  } catch (error) {
    return res.status(500).json({
      error: error instanceof Error ? error.message : 'Não foi possível sincronizar com o Hevy.',
    })
  }
}
