import { useState } from 'react'
import { Bell, BellOff, Target } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

type Props = {
  consumed: number
  goal: number
  user: User | null
  isToday: boolean
}

function decodeVapidKey(value: string): Uint8Array {
  const padding = '='.repeat((4 - value.length % 4) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  return Uint8Array.from([...raw].map(character => character.charCodeAt(0)))
}

export default function ProteinReminder({ consumed, goal, user, isToday }: Props) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const remaining = Math.max(goal - consumed, 0)
  const progress = goal > 0 ? Math.min(consumed / goal * 100, 100) : 0
  const publicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

  async function enablePush() {
    if (!user || !supabase) {
      setMessage('Entre na sua conta para ativar notificações push.')
      return
    }
    if (!publicKey) {
      setMessage('A configuração do servidor de notificações ainda não foi concluída.')
      return
    }
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setMessage('Este navegador não oferece suporte a notificações push.')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') throw new Error('Permissão de notificações não concedida.')
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(publicKey),
      })
      const json = subscription.toJSON()
      const endpoint = json.endpoint
      const p256dh = json.keys?.p256dh
      const auth = json.keys?.auth
      if (!endpoint || !p256dh || !auth) throw new Error('O navegador não retornou os dados necessários da assinatura.')
      const { error } = await supabase.from('push_subscriptions').upsert({
        user_id: user.id,
        endpoint,
        p256dh,
        auth,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Recife',
        updated_at: new Date().toISOString(),
      }, { onConflict: 'endpoint' })
      if (error) throw error
      setMessage('Notificações push ativadas neste dispositivo.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível ativar as notificações.')
    } finally {
      setBusy(false)
    }
  }

  async function disablePush() {
    if (!user || !supabase) return
    setBusy(true)
    setMessage('')
    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()
      if (subscription) {
        const endpoint = subscription.endpoint
        await subscription.unsubscribe()
        const { error } = await supabase.from('push_subscriptions').delete().eq('user_id', user.id).eq('endpoint', endpoint)
        if (error) throw error
      }
      setMessage('Notificações desativadas neste dispositivo.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível desativar as notificações.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="protein-reminder card" aria-live="polite">
    <div className="protein-reminder-heading">
      <div>
        <div className="eyebrow">META DE PROTEÍNAS</div>
        <h2>{isToday ? 'Acompanhe o que falta hoje' : 'Resumo do dia selecionado'}</h2>
      </div>
      <span className="protein-reminder-icon"><Target size={19} /></span>
    </div>
    <div className="protein-reminder-values">
      <strong>{consumed.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g <small>consumidos</small></strong>
      <strong>{remaining.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g <small>{remaining > 0 ? 'restantes' : 'acima da meta'}</small></strong>
    </div>
    <div className="progress-track"><div className="progress-fill protein-reminder-progress" style={{ width: progress + '%' }} /></div>
    <p>{remaining > 0
      ? `Você já consumiu ${consumed.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g de proteína. Faltam ${remaining.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g para sua meta de ${goal} g.`
      : `Meta de ${goal} g atingida. Você consumiu ${consumed.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g.`}</p>
    {isToday && <div className="protein-push-controls">
      <button type="button" className="secondary-button" onClick={() => void enablePush()} disabled={busy || !user || !publicKey}>
        <Bell size={15} /> {busy ? 'Aguarde...' : 'Ativar notificações'}
      </button>
      <button type="button" className="text-button" onClick={() => void disablePush()} disabled={busy || !user}>
        <BellOff size={15} /> Desativar neste dispositivo
      </button>
    </div>}
    {!user && isToday && <small className="protein-reminder-note">Entre na sua conta para habilitar lembretes push.</small>}
    {!publicKey && user && isToday && <small className="protein-reminder-note">A chave pública de notificações ainda não foi incluída nesta versão publicada.</small>}
    {message && <small className="protein-reminder-status" role="status">{message}</small>}
    <small className="protein-reminder-note">Os lembretes programados serão enviados às 12h, 16h e 20h, no fuso horário do dispositivo, quando a meta ainda não tiver sido atingida.</small>
  </section>
}
