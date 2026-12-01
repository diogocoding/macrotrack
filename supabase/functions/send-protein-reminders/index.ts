import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

type ReminderTarget = {
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
  protein_goal: number
  protein_consumed: number
  remaining: number
  reminder_hour: number
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const cronSecret = Deno.env.get('CRON_SECRET')
  if (!cronSecret || request.headers.get('x-cron-secret') !== cronSecret) {
    return new Response('Unauthorized', { status: 401 })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  const subject = Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@macrotrack.app'
  if (!supabaseUrl || !serviceRoleKey || !publicKey || !privateKey) {
    return new Response('Missing push server configuration', { status: 500 })
  }

  webpush.setVapidDetails(subject, publicKey, privateKey)
  const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
  const { data, error } = await supabase.rpc('claim_protein_reminder_targets')
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 })

  const targets = (data ?? []) as ReminderTarget[]
  let sent = 0
  let failed = 0
  for (const target of targets) {
    const payload = JSON.stringify({
      title: 'Lembrete de proteínas',
      body: `Você consumiu ${Math.round(Number(target.protein_consumed))} g. Faltam ${Math.round(Number(target.remaining))} g para sua meta de ${Math.round(Number(target.protein_goal))} g.`,
      url: '/',
      tag: `macrotrack-protein-${target.reminder_hour}`,
    })
    try {
      await webpush.sendNotification({
        endpoint: target.endpoint,
        keys: { p256dh: target.p256dh, auth: target.auth },
      }, payload, { TTL: 3600 })
      sent += 1
    } catch (error) {
      failed += 1
      const statusCode = (error as { statusCode?: number }).statusCode
      if (statusCode === 404 || statusCode === 410) {
        await supabase.from('push_subscriptions').delete().eq('endpoint', target.endpoint)
      }
    }
  }

  return new Response(JSON.stringify({ claimed: targets.length, sent, failed }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status: 200,
  })
})
