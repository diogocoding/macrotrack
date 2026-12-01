import { useEffect, useMemo, useState } from 'react'
import { Camera, ImagePlus, Ruler, Scale, Target, Trash2, X } from 'lucide-react'
import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

type BodyRecord = { id: string; date: string; weight: number; waist: number | null; chest: number | null; hip: number | null; arm: number | null; thigh: number | null; note: string; photos?: string[] }
type Period = '30' | '90' | 'all' | 'custom'
type MeasureKey = 'waist' | 'chest' | 'hip' | 'arm' | 'thigh'

const keyFor = (user: User | null) => user ? 'macrotrack_body_metrics_' + user.id : 'macrotrack_body_metrics_guest'
const goalKeyFor = (user: User | null) => user ? 'macrotrack_weight_goal_' + user.id : 'macrotrack_weight_goal_guest'
const todayKey = () => {
  const now = new Date()
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
}
const formatDate = (value: string) => new Date(value + 'T12:00:00').toLocaleDateString('pt-BR')
const formatNumber = (value: number, digits = 1) => value.toLocaleString('pt-BR', { maximumFractionDigits: digits })

const measureLabels: Record<MeasureKey, string> = {
  waist: 'Cintura', chest: 'Peito', hip: 'Quadril', arm: 'Braço', thigh: 'Coxa',
}

export default function BodyMetrics({ user }: { user: User | null }) {
  const [records, setRecords] = useState<BodyRecord[]>([])
  const [date, setDate] = useState(todayKey)
  const [weight, setWeight] = useState('')
  const [waist, setWaist] = useState('')
  const [chest, setChest] = useState('')
  const [hip, setHip] = useState('')
  const [arm, setArm] = useState('')
  const [thigh, setThigh] = useState('')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState('')
  const [period, setPeriod] = useState<Period>('90')
  const [customStart, setCustomStart] = useState(todayKey)
  const [customEnd, setCustomEnd] = useState(todayKey)
  const [weightGoal, setWeightGoal] = useState('')
  const [goalDraft, setGoalDraft] = useState('')
  const [goalMessage, setGoalMessage] = useState('')
  const [selectedPhotos, setSelectedPhotos] = useState<File[]>([])
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({})
  const [photoMessage, setPhotoMessage] = useState('')
  const [compareFirst, setCompareFirst] = useState('')
  const [compareSecond, setCompareSecond] = useState('')

  useEffect(() => {
    let active = true
    const restore = async () => {
      try {
        if (user && supabase) {
          const saved = user.user_metadata?.macrotrack_body_metrics
          const goal = user.user_metadata?.macrotrack_weight_goal
          if (active) {
            setRecords(Array.isArray(saved) ? saved : [])
            setWeightGoal(typeof goal === 'number' && goal > 0 ? String(goal) : '')
            setGoalDraft(typeof goal === 'number' && goal > 0 ? String(goal) : '')
          }
        } else {
          const saved = localStorage.getItem(keyFor(null))
          const goal = localStorage.getItem(goalKeyFor(null))
          if (active) {
            setRecords(saved ? JSON.parse(saved) : [])
            setWeightGoal(goal || '')
            setGoalDraft(goal || '')
          }
        }
      } catch {
        if (active) setRecords([])
      }
    }
    void restore()
    return () => { active = false }
  }, [user?.id])

  const sorted = useMemo(() => [...records].sort((a, b) => a.date.localeCompare(b.date)), [records])

  useEffect(() => {
    let active = true
    const loadPhotoUrls = async () => {
      if (!user || !supabase) { setPhotoUrls({}); return }
      const paths = records.flatMap(record => (record.photos || []).map(path => ({ id: record.id + ':' + path, path })))
      const entries = await Promise.all(paths.map(async item => {
        const { data } = await supabase!.storage.from('body-progress-photos').createSignedUrl(item.path, 3600)
        return data?.signedUrl ? [item.id, data.signedUrl] as const : null
      }))
      if (active) setPhotoUrls(Object.fromEntries(entries.filter((item): item is readonly [string, string] => item !== null)))
    }
    void loadPhotoUrls()
    return () => { active = false }
  }, [records, user?.id])
  const filtered = useMemo(() => {
    if (period === 'all') return sorted
    if (period === 'custom') return sorted.filter(item => item.date >= customStart && item.date <= customEnd)
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - Number(period))
    const cutoffKey = [cutoff.getFullYear(), String(cutoff.getMonth() + 1).padStart(2, '0'), String(cutoff.getDate()).padStart(2, '0')].join('-')
    return sorted.filter(item => item.date >= cutoffKey)
  }, [sorted, period, customStart, customEnd])

  const latest = sorted[sorted.length - 1]
  const firstWeight = sorted[0]?.weight
  const totalDelta = latest && firstWeight !== undefined ? latest.weight - firstWeight : null
  const firstInPeriod = filtered[0]
  const lastInPeriod = filtered[filtered.length - 1]
  const periodDelta = firstInPeriod && lastInPeriod ? lastInPeriod.weight - firstInPeriod.weight : null
  const periodPercent = periodDelta !== null && firstInPeriod && firstInPeriod.weight > 0 ? (periodDelta / firstInPeriod.weight) * 100 : null
  const target = Number(weightGoal)
  const distanceToGoal = latest && Number.isFinite(target) && target > 0 ? latest.weight - target : null

  function addSelectedPhotos(files: FileList | null) {
    if (!files?.length) return
    setSelectedPhotos(current => [...current, ...Array.from(files)])
    setPhotoMessage('')
  }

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
    const values = [waist, chest, hip, arm, thigh].map(value => value.trim() ? Number(value) : null)
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0 || values.some(value => value !== null && (!Number.isFinite(value) || value <= 0))) {
      setMessage('Informe um peso válido e medidas positivas, quando disponíveis.')
      return
    }
    const existing = records.find(item => item.date === date)
    const record: BodyRecord = { id: existing?.id || crypto.randomUUID(), date, weight: parsedWeight, waist: values[0], chest: values[1], hip: values[2], arm: values[3], thigh: values[4], note: note.trim(), photos: existing?.photos || [] }
    try {
      if (selectedPhotos.length && (!user || !supabase)) throw new Error('Entre na sua conta para armazenar fotos com segurança.')
      const next = [...records.filter(item => item.date !== date), record]
      await persist(next)
      if (selectedPhotos.length && user && supabase) {
        const uploaded: string[] = []
        for (const file of selectedPhotos) {
          if (!file.type.startsWith('image/')) throw new Error('Selecione apenas arquivos de imagem.')
          if (file.size > 8 * 1024 * 1024) throw new Error('Cada foto deve ter no máximo 8 MB.')
          const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
          const path = user.id + '/' + record.id + '/' + crypto.randomUUID() + '.' + extension
          const { error } = await supabase.storage.from('body-progress-photos').upload(path, file, { contentType: file.type, upsert: false })
          if (error) throw error
          uploaded.push(path)
        }
        const withPhotos = { ...record, photos: [...(record.photos || []), ...uploaded] }
        await persist([...next.filter(item => item.id !== record.id), withPhotos])
      }
      setSelectedPhotos([]); setPhotoMessage('')
      setWeight(''); setWaist(''); setChest(''); setHip(''); setArm(''); setThigh(''); setNote('')
      setMessage('Medição salva.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível salvar a medição.') }
  }

  async function saveGoal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = goalDraft.trim() ? Number(goalDraft) : null
    if (value !== null && (!Number.isFinite(value) || value <= 0 || value > 500)) {
      setGoalMessage('Informe uma meta de peso válida.')
      return
    }
    try {
      if (user && supabase) {
        const { error } = await supabase.auth.updateUser({ data: { macrotrack_weight_goal: value } })
        if (error) throw error
      } else if (value === null) localStorage.removeItem(goalKeyFor(null))
      else localStorage.setItem(goalKeyFor(null), String(value))
      setWeightGoal(value === null ? '' : String(value))
      setGoalMessage(value === null ? 'Meta removida.' : 'Meta de peso salva.')
    } catch (error) { setGoalMessage(error instanceof Error ? error.message : 'Não foi possível salvar a meta.') }
  }

  async function removeGoal() {
    try {
      if (user && supabase) {
        const { error } = await supabase.auth.updateUser({ data: { macrotrack_weight_goal: null } })
        if (error) throw error
      } else localStorage.removeItem(goalKeyFor(null))
      setGoalDraft('')
      setWeightGoal('')
      setGoalMessage('Meta removida.')
    } catch (error) { setGoalMessage(error instanceof Error ? error.message : 'Não foi possível remover a meta.') }
  }

  async function remove(id: string) {
    if (!window.confirm('Excluir este registro corporal?')) return
    try {
      const record = records.find(item => item.id === id)
      if (user && supabase && record?.photos?.length) {
        const { error } = await supabase.storage.from('body-progress-photos').remove(record.photos)
        if (error) throw error
      }
      await persist(records.filter(item => item.id !== id)); setMessage('Registro excluído.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível excluir o registro.') }
  }

  const chartData = filtered.map(item => ({ ...item, label: new Date(item.date + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) }))
  const measureKeys: MeasureKey[] = ['waist', 'chest', 'hip', 'arm', 'thigh']
  const deltaLabel = periodDelta === null ? 'Registre mais medições' : (periodDelta > 0 ? '+' : '') + formatNumber(periodDelta) + ' kg'
  return <section className="body-metrics-section">
    <div className="section-heading"><div><div className="eyebrow">ACOMPANHAMENTO PESSOAL</div><h2>Peso e medidas corporais</h2></div><span className="activity-count">{records.length} registros</span></div>

    <div className="body-metrics-summary">
      <article className="card metric-summary"><span>Peso mais recente</span><strong>{latest ? formatNumber(latest.weight, 2) : 'Não informado'} <em>{latest ? 'kg' : ''}</em></strong><small>{latest ? formatDate(latest.date) : 'Registre sua primeira medição'}</small></article>
      <article className="card metric-summary"><span>Variação no período</span><strong className={periodDelta !== null && periodDelta < 0 ? 'body-positive' : ''}>{deltaLabel}</strong><small>{periodPercent === null ? 'Necessário mais de um registro' : formatNumber(periodPercent, 2) + '% desde o primeiro registro do período'}</small></article>
      <article className="card metric-summary"><span>Variação desde o início</span><strong>{totalDelta === null ? 'Não informado' : (totalDelta > 0 ? '+' : '') + formatNumber(totalDelta) + ' kg'}</strong><small>{firstWeight !== undefined ? 'Comparação com o primeiro peso salvo' : 'Seu histórico aparecerá aqui'}</small></article>
      {weightGoal && <article className="card metric-summary"><span>Distância até a meta</span><strong>{distanceToGoal === null ? 'Não informado' : formatNumber(Math.abs(distanceToGoal)) + ' kg'}</strong><small>{distanceToGoal === null ? 'Registre seu peso' : distanceToGoal > 0 ? 'Acima da meta de ' + formatNumber(target) + ' kg' : distanceToGoal < 0 ? 'Abaixo da meta de ' + formatNumber(target) + ' kg' : 'Meta atingida'}</small></article>}
    </div>

    <section className="card body-goal-panel">
      <div><strong><Target size={16}/> Meta de peso</strong><small>Defina um objetivo para acompanhar a distância até ele.</small></div>
      <form onSubmit={saveGoal}><label htmlFor="body-weight-goal">Peso desejado em kg</label><input id="body-weight-goal" type="number" min="1" max="500" step="0.1" value={goalDraft} onChange={event => setGoalDraft(event.target.value)} placeholder="Ex.: 75,0"/><button className="secondary-button" type="submit">Salvar meta</button><button className="text-button" type="button" onClick={() => void removeGoal()}>Remover meta</button></form>
      {goalMessage && <small className="activity-message" role="status">{goalMessage}</small>}
    </section>

    <section className="body-dashboard">
      <div className="dashboard-heading"><div><div className="eyebrow">EVOLUÇÃO CORPORAL</div><h2>Seu progresso</h2><p>Acompanhe as mudanças registradas ao longo do tempo.</p></div>
        <div className="period-switch" aria-label="Período do gráfico">
          <button type="button" className={period === '30' ? 'selected' : ''} onClick={() => setPeriod('30')}>30 dias</button>
          <button type="button" className={period === '90' ? 'selected' : ''} onClick={() => setPeriod('90')}>90 dias</button>
          <button type="button" className={period === 'all' ? 'selected' : ''} onClick={() => setPeriod('all')}>Tudo</button>
          <button type="button" className={period === 'custom' ? 'selected' : ''} onClick={() => setPeriod('custom')}>Personalizado</button>
        </div>
      </div>
      {period === 'custom' && <div className="dashboard-custom-range"><label>De <input type="date" value={customStart} onChange={event => setCustomStart(event.target.value)}/></label><label>Até <input type="date" value={customEnd} min={customStart} onChange={event => setCustomEnd(event.target.value)}/></label></div>}
      <div className="card body-chart-card">
        <div className="history-card-heading"><div><strong><Scale size={16}/> Evolução do peso</strong><small>{filtered.length ? formatDate(filtered[0].date) + ' até ' + formatDate(filtered[filtered.length - 1].date) : 'Sem registros neste período'}</small></div><span>{filtered.length} medições</span></div>
        {chartData.length > 0 ? <div className="body-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={chartData} margin={{ top: 12, right: 12, left: -12, bottom: 4 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/><XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 10 }} minTickGap={22}/><YAxis domain={['dataMin - 2', 'dataMax + 2']} tick={{ fill: 'var(--muted)', fontSize: 10 }}/><Tooltip formatter={(value) => [formatNumber(Number(value), 2) + ' kg', 'Peso']} labelStyle={{ color: '#20242b' }}/><Line type="monotone" dataKey="weight" name="Peso" stroke="var(--accent)" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }}/>{weightGoal && <ReferenceLine y={target} stroke="#d49b50" strokeDasharray="5 4" label={{ value: 'Meta', fill: '#d49b50', fontSize: 10 }}/>}</LineChart></ResponsiveContainer></div> : <div className="activity-empty">Ainda não há medições neste período. Registre seu peso para começar o gráfico.</div>}
      </div>

      <div className="body-measure-charts">
        {measureKeys.map(key => {
          const data = chartData.filter(item => item[key] !== null).map(item => ({ label: item.label, value: item[key] as number }))
          return <article className="card body-measure-chart-card" key={key}><div className="history-card-heading"><div><strong>{measureLabels[key]}</strong><small>Evolução em centímetros</small></div><span>{data.length} medições</span></div>
            {data.length > 0 ? <div className="body-small-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={data} margin={{ top: 10, right: 8, left: -20, bottom: 2 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/><XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 9 }} minTickGap={18}/><YAxis domain={['dataMin - 2', 'dataMax + 2']} tick={{ fill: 'var(--muted)', fontSize: 9 }}/><Tooltip formatter={(value) => [formatNumber(Number(value)) + ' cm', measureLabels[key]]} labelStyle={{ color: '#20242b' }}/><Line type="monotone" dataKey="value" stroke="var(--accent)" strokeWidth={2} dot={{ r: 2.5 }} activeDot={{ r: 4 }}/></LineChart></ResponsiveContainer></div> : <div className="body-chart-empty">Sem dados de {measureLabels[key].toLowerCase()} neste período.</div>}
          </article>
        })}
      </div>
    </section>

    <section className="body-photo-section">
      <div className="dashboard-heading"><div><div className="eyebrow">REGISTRO VISUAL</div><h2>Fotos da evolução</h2><p>Adicione fotos em cada medição e compare diferentes momentos.</p></div></div>
      {!user && <p className="integration-note">Entre na sua conta para enviar fotos. Elas ficam armazenadas de forma privada.</p>}
      {sorted.some(item => item.photos?.length) ? <div className="body-photo-gallery">{[...sorted].reverse().filter(item => item.photos?.length).map(record => <article className="card body-photo-date-group" key={record.id}>
        <div className="history-card-heading"><div><strong>{formatDate(record.date)}</strong><small>{formatNumber(record.weight, 2)} kg · {(record.photos || []).length} fotos</small></div></div>
        <div className="body-photo-grid">{(record.photos || []).map(path => <div className="body-photo-thumb" key={path}><img src={photoUrls[record.id + ':' + path] || ''} alt={'Foto corporal de ' + formatDate(record.date)} loading="lazy"/><a href={photoUrls[record.id + ':' + path] || undefined} target="_blank" rel="noreferrer">Abrir foto</a></div>)}</div>
      </article>)}</div> : <div className="card body-photo-empty">Suas fotos aparecerão aqui, agrupadas pela data de cada medição.</div>}
      {sorted.filter(item => item.photos?.length).length >= 2 && <section className="card body-photo-compare">
        <strong>Comparar evolução</strong>
        <div className="body-photo-compare-controls">
          <label>Primeira data<select value={compareFirst} onChange={event => setCompareFirst(event.target.value)}><option value="">Selecione</option>{sorted.filter(item => item.photos?.length).map(item => <option key={item.id} value={item.id}>{formatDate(item.date)}</option>)}</select></label>
          <label>Segunda data<select value={compareSecond} onChange={event => setCompareSecond(event.target.value)}><option value="">Selecione</option>{sorted.filter(item => item.photos?.length).map(item => <option key={item.id} value={item.id}>{formatDate(item.date)}</option>)}</select></label>
        </div>
        {compareFirst && compareSecond && compareFirst !== compareSecond && <div className="body-photo-comparison">{[compareFirst, compareSecond].map(id => { const item = records.find(record => record.id === id); return item ? <div key={id}><strong>{formatDate(item.date)} · {formatNumber(item.weight, 2)} kg</strong><div className="body-photo-grid">{(item.photos || []).map(path => <img key={path} src={photoUrls[item.id + ':' + path] || ''} alt={'Comparação corporal de ' + formatDate(item.date)}/>)}</div></div> : null })}</div>}
      </section>}
    </section>

    <div className="body-metrics-layout">
      <form className="card body-metrics-form" onSubmit={save}>
        <strong><Scale size={16}/> Registrar medição</strong>
        <label>Data<input type="date" value={date} onChange={event => setDate(event.target.value)} required /></label>
        <label>Peso em kg<input type="number" min="1" max="500" step="0.01" value={weight} onChange={event => setWeight(event.target.value)} placeholder="Ex.: 78,5" required /></label>
        <div className="body-measure-grid">
          <label>Cintura, cm<input type="number" min="1" step="0.1" value={waist} onChange={event => setWaist(event.target.value)} placeholder="Opcional"/></label>
          <label>Peito, cm<input type="number" min="1" step="0.1" value={chest} onChange={event => setChest(event.target.value)} placeholder="Opcional"/></label>
          <label>Quadril, cm<input type="number" min="1" step="0.1" value={hip} onChange={event => setHip(event.target.value)} placeholder="Opcional"/></label>
          <label>Braço, cm<input type="number" min="1" step="0.1" value={arm} onChange={event => setArm(event.target.value)} placeholder="Opcional"/></label>
          <label>Coxa, cm<input type="number" min="1" step="0.1" value={thigh} onChange={event => setThigh(event.target.value)} placeholder="Opcional"/></label>
        </div>
        <label>Observação<input value={note} onChange={event => setNote(event.target.value)} placeholder="Ex.: ao acordar, antes do café"/></label>
        <div className="body-photo-upload-options">
          <strong><ImagePlus size={15}/> Fotos deste registro</strong>
          <div className="body-photo-input-options">
            <label className="body-photo-upload-option">
              <Camera size={16}/> Tirar foto
              <input type="file" accept="image/*" capture="environment" disabled={!user} onChange={event => { addSelectedPhotos(event.currentTarget.files); event.currentTarget.value = '' }}/>
            </label>
            <label className="body-photo-upload-option">
              <ImagePlus size={16}/> Escolher da galeria
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={!user} onChange={event => { addSelectedPhotos(event.currentTarget.files); event.currentTarget.value = '' }}/>
            </label>
          </div>
          <small>{selectedPhotos.length ? selectedPhotos.length + ' foto(s) selecionada(s)' : 'Você pode tirar uma foto ou selecionar várias imagens, até 8 MB cada.'}</small>
        </div>
        {selectedPhotos.length > 0 && <div className="body-photo-selected">{selectedPhotos.map((file, index) => <span key={file.name + index}>{file.name}<button type="button" onClick={() => setSelectedPhotos(items => items.filter((_, i) => i !== index))} aria-label="Remover foto selecionada"><X size={13}/></button></span>)}</div>}
        <button className="primary-button" type="submit">Salvar medição</button>
        {message && <small className="activity-message" role="status">{message}</small>}
      </form>
      <div className="card body-history">
        <div className="activity-history-heading"><strong><Ruler size={16}/> Histórico corporal</strong><small>Registros ordenados por data</small></div>
        {sorted.length ? <div className="body-record-list">{[...sorted].reverse().map(item => <article className="body-record" key={item.id}>
          <div><strong>{formatNumber(item.weight, 2)} kg</strong><small>{formatDate(item.date)}{item.note ? ' · ' + item.note : ''}</small>
            <span>{[['Cintura', item.waist], ['Peito', item.chest], ['Quadril', item.hip], ['Braço', item.arm], ['Coxa', item.thigh]].filter(([, value]) => value !== null).map(([label, value]) => label + ' ' + value + ' cm').join(' · ') || 'Sem medidas adicionais'}</span>
          </div><button type="button" className="activity-action-button danger" onClick={() => void remove(item.id)} aria-label="Excluir medição"><Trash2 size={14}/></button>
        </article>)}</div> : <div className="activity-empty">Nenhuma medição registrada. Salve seu peso e, se desejar, suas medidas para iniciar o histórico.</div>}
      </div>
    </div>
    <p className="integration-note">As medições são informações pessoais de acompanhamento, não diagnósticos. Compare registros feitos em condições semelhantes. Os dados ficam na sua conta ou neste dispositivo no modo visitante.</p>
  </section>
}
