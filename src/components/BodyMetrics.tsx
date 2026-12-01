import { useEffect, useMemo, useState } from 'react'
import { Ruler, Scale, Trash2 } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

type BodyRecord = { id: string; date: string; weight: number; waist: number | null; chest: number | null; hip: number | null; arm: number | null; thigh: number | null; note: string }

const keyFor = (user: User | null) => user ? 'macrotrack_body_metrics_' + user.id : 'macrotrack_body_metrics_guest'

export default function BodyMetrics({ user }: { user: User | null }) {
  const [records, setRecords] = useState<BodyRecord[]>([])
  const [date, setDate] = useState(new Date().toLocaleDateString('en-CA'))
  const [weight, setWeight] = useState('')
  const [waist, setWaist] = useState('')
  const [chest, setChest] = useState('')
  const [hip, setHip] = useState('')
  const [arm, setArm] = useState('')
  const [thigh, setThigh] = useState('')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    const restore = async () => {
      try {
        if (user && supabase) {
          const saved = user.user_metadata?.macrotrack_body_metrics
          if (active) setRecords(Array.isArray(saved) ? saved : [])
        } else {
          const saved = localStorage.getItem(keyFor(null))
          if (active) setRecords(saved ? JSON.parse(saved) : [])
        }
      } catch { if (active) setRecords([]) }
    }
    void restore()
    return () => { active = false }
  }, [user?.id])

  const sorted = useMemo(() => [...records].sort((a,b) => a.date.localeCompare(b.date)), [records])
  const latest = sorted[sorted.length - 1]
  const previous = sorted.length > 1 ? sorted[sorted.length - 2] : null
  const weightDelta = latest && previous ? latest.weight - previous.weight : null

  async function persist(next: BodyRecord[]) {
    if (user && supabase) {
      const { error } = await supabase.auth.updateUser({ data: { macrotrack_body_metrics: next } })
      if (error) throw error
    } else localStorage.setItem(keyFor(null), JSON.stringify(next))
    setRecords(next)
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsedWeight = Number(weight)
    const values = [waist,chest,hip,arm,thigh].map(value => value.trim() ? Number(value) : null)
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0 || values.some(value => value !== null && (!Number.isFinite(value) || value <= 0))) {
      setMessage('Informe um peso válido e medidas positivas, quando disponíveis.')
      return
    }
    const record: BodyRecord = { id: crypto.randomUUID(), date, weight: parsedWeight, waist: values[0], chest: values[1], hip: values[2], arm: values[3], thigh: values[4], note: note.trim() }
    try {
      await persist([...records.filter(item => item.date !== date), record])
      setWeight(''); setWaist(''); setChest(''); setHip(''); setArm(''); setThigh(''); setNote('')
      setMessage('Medidas salvas.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível salvar as medidas.') }
  }

  async function remove(id: string) {
    if (!window.confirm('Excluir este registro corporal?')) return
    try { await persist(records.filter(item => item.id !== id)); setMessage('Registro excluído.') }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível excluir o registro.') }
  }

  const firstWeight = sorted[0]?.weight
  const totalDelta = latest && firstWeight ? latest.weight - firstWeight : null
  return <section className="body-metrics-section">
    <div className="section-heading"><div><div className="eyebrow">ACOMPANHAMENTO PESSOAL</div><h2>Peso e medidas corporais</h2></div><span className="activity-count">{records.length} registros</span></div>
    <div className="body-metrics-summary">
      <article className="card metric-summary"><span>Peso mais recente</span><strong>{latest ? latest.weight.toLocaleString('pt-BR') : '—'} <em>kg</em></strong><small>{latest ? new Date(latest.date + 'T12:00:00').toLocaleDateString('pt-BR') : 'Registre sua primeira medição'}</small></article>
      <article className="card metric-summary"><span>Variação desde o registro anterior</span><strong>{weightDelta === null ? '—' : (weightDelta > 0 ? '+' : '') + weightDelta.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} <em>kg</em></strong><small>{previous ? 'Comparação entre os dois registros mais recentes' : 'Necessário pelo menos dois registros'}</small></article>
      <article className="card metric-summary"><span>Variação desde o início</span><strong>{totalDelta === null ? '—' : (totalDelta > 0 ? '+' : '') + totalDelta.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} <em>kg</em></strong><small>{firstWeight ? 'Comparação com o primeiro peso salvo' : 'Seu histórico aparecerá aqui'}</small></article>
    </div>
    <div className="body-metrics-layout">
      <form className="card body-metrics-form" onSubmit={save}>
        <strong><Scale size={16}/> Registrar medição</strong>
        <label>Data<input type="date" value={date} onChange={event => setDate(event.target.value)} required /></label>
        <label>Peso em kg<input type="number" min="1" max="500" step="0.01" value={weight} onChange={event => setWeight(event.target.value)} placeholder="Ex.: 78,5" required /></label>
        <div className="body-measure-grid">
          <label>Cintura, cm<input type="number" min="1" step="0.1" value={waist} onChange={event => setWaist(event.target.value)} placeholder="Opcional"/></label>
          <label>Peito, cm<input type="number" min="1" step="0.1" value={chest} onChange={event => setChest(event.target.value)} placeholder="Opcional"/></label>
          <label>Quadril, cm<input type="number" min="1" step="0.1" value={hip} onChange={event => setHip(event.target.value)} placeholder="Opcional"/></label>
          <label> braço, cm<input type="number" min="1" step="0.1" value={arm} onChange={event => setArm(event.target.value)} placeholder="Opcional"/></label>
          <label>Coxa, cm<input type="number" min="1" step="0.1" value={thigh} onChange={event => setThigh(event.target.value)} placeholder="Opcional"/></label>
        </div>
        <label>Observação<input value={note} onChange={event => setNote(event.target.value)} placeholder="Ex.: ao acordar, antes do café"/></label>
        <button className="primary-button" type="submit">Salvar medição</button>
        {message && <small className="activity-message" role="status">{message}</small>}
      </form>
      <div className="card body-history">
        <div className="activity-history-heading"><strong><Ruler size={16}/> Histórico corporal</strong><small>Registros ordenados por data</small></div>
        {sorted.length ? <div className="body-record-list">{[...sorted].reverse().map(item => <article className="body-record" key={item.id}>
          <div><strong>{item.weight.toLocaleString('pt-BR')} kg</strong><small>{new Date(item.date + 'T12:00:00').toLocaleDateString('pt-BR')}{item.note ? ' · ' + item.note : ''}</small>
            <span>{[['Cintura',item.waist],['Peito',item.chest],['Quadril',item.hip],['Braço',item.arm],['Coxa',item.thigh]].filter(([,value]) => value !== null).map(([label,value]) => label + ' ' + value + ' cm').join(' · ') || 'Sem medidas adicionais'}</span>
          </div><button type="button" className="activity-action-button danger" onClick={() => void remove(item.id)} aria-label="Excluir medição"><Trash2 size={14}/></button>
        </article>)}</div> : <div className="activity-empty">Nenhuma medição registrada. Salve seu peso e, se desejar, suas medidas para iniciar o histórico.</div>}
      </div>
    </div>
    <p className="integration-note">As medições são informações pessoais de acompanhamento, não diagnósticos. Compare registros feitos em condições semelhantes. Os dados ficam na sua conta ou neste dispositivo no modo visitante.</p>
  </section>
}
