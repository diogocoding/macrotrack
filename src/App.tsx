import { useEffect, useMemo, useState } from 'react'
import {
  Activity, Apple, ArrowDown, ArrowUpRight, AudioLines, Camera, Check,
  ChevronDown, CircleHelp, Flame, Leaf, Moon, Plus, Search, Settings2,
  Sun, Target, Trash2, Utensils, X
} from 'lucide-react'
import { initialEntries, goals, mealTypes } from './data'
import type { FoodEntry, MealType } from './types'
import { loadEntries, saveEntries } from './storage'

type InputMode = 'manual' | 'search' | 'audio' | 'photo'
type SaveMode = 'confirm' | 'automatic'

const number = (value: number) => Math.round(value).toLocaleString('pt-BR')
const decimal = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })

function App() {
  const [entries, setEntries] = useState<FoodEntry[]>([])
  const [storageReady, setStorageReady] = useState(false)
  const [storageAvailable, setStorageAvailable] = useState(true)
  const [dark, setDark] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [inputMode, setInputMode] = useState<InputMode>('manual')
  const [saveMode, setSaveMode] = useState<SaveMode>('confirm')
  const [pending, setPending] = useState<FoodEntry | null>(null)
  const [name, setName] = useState('')
  const [portion, setPortion] = useState('')
  const [meal, setMeal] = useState<MealType>('Lanche')
  const [calories, setCalories] = useState('150')
  const [protein, setProtein] = useState('10')
  const [carbs, setCarbs] = useState('18')
  const [fat, setFat] = useState('4')
  const [query, setQuery] = useState('')


  useEffect(() => {
    let active = true
    async function restoreEntries() {
      try {
        const savedEntries = await loadEntries()
        if (!active) return
        if (savedEntries === null) {
          setEntries(initialEntries)
          await saveEntries(initialEntries)
        } else {
          setEntries(savedEntries)
        }
        if (active) setStorageAvailable(true)
      } catch (error) {
        console.error('Erro ao recuperar o diário local:', error)
        if (active) {
          setEntries(initialEntries)
          setStorageAvailable(false)
        }
      } finally {
        if (active) setStorageReady(true)
      }
    }
    void restoreEntries()
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!storageReady || !storageAvailable) return
    let active = true
    saveEntries(entries).catch(error => {
      console.error('Erro ao persistir o diário local:', error)
      if (active) setStorageAvailable(false)
    })
    return () => { active = false }
  }, [entries, storageReady, storageAvailable])

  const totals = useMemo(() => entries.reduce((sum, item) => ({
    calories: sum.calories + item.calories,
    protein: sum.protein + item.protein,
    carbs: sum.carbs + item.carbs,
    fat: sum.fat + item.fat,
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 }), [entries])

  const remaining = Math.max(goals.calories - totals.calories, 0)
  const progress = Math.min((totals.calories / goals.calories) * 100, 100)

  function resetForm() {
    setName(''); setPortion(''); setCalories('150'); setProtein('10'); setCarbs('18'); setFat('4')
    setPending(null); setInputMode('manual')
  }

  function addFood() {
    if (!name.trim()) return
    const item: FoodEntry = {
      id: crypto.randomUUID(), name: name.trim(), portion: portion.trim() || 'Porção não informada',
      calories: Number(calories) || 0, protein: Number(protein) || 0,
      carbs: Number(carbs) || 0, fat: Number(fat) || 0, meal,
    }
    if (saveMode === 'confirm') setPending(item)
    else { setEntries(current => [...current, item]); setModalOpen(false); resetForm() }
  }

  function confirmFood() {
    if (pending) setEntries(current => [...current, pending])
    setModalOpen(false); resetForm()
  }

  function removeFood(id: string) {
    setEntries(current => current.filter(item => item.id !== id))
  }

  const visibleEntries = entries.filter(item => item.name.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className={dark ? 'app dark' : 'app light'}>
      <aside className="sidebar">
        <a className="brand" href="#"><span className="brand-mark"><Activity size={21} /></span><span>macro<span className="brand-accent">track</span></span></a>
        <div className="side-label">MENU PRINCIPAL</div>
        <nav className="nav-list">
          <a className="nav-item active" href="#"><Utensils size={18} /> Diário alimentar</a>
          <a className="nav-item" href="#resumo"><Activity size={18} /> Meu progresso</a>
          <a className="nav-item" href="#metas"><Target size={18} /> Minhas metas</a>
        </nav>
        <div className="sidebar-bottom">
          <div className="tip-card"><span className="tip-icon"><Leaf size={17} /></span><strong>Pequenos hábitos, grandes resultados.</strong><p>A consistência importa mais que a perfeição.</p></div>
          <button className="nav-item settings-button"><Settings2 size={18} /> Configurações</button>
          <div className="profile"><div className="avatar">D</div><div><strong>Meu perfil</strong><small>Plano pessoal</small></div><ChevronDown size={16} /></div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand"><span className="brand-mark"><Activity size={19} /></span> macro<span className="brand-accent">track</span></div>
          <div className="date-label">SEGUNDA-FEIRA, 30 DE NOVEMBRO</div>
          <div className="top-actions">
            <button className="icon-button" aria-label="Ajuda"><CircleHelp size={18} /></button>
            <button className="icon-button" aria-label="Alternar tema" onClick={() => setDark(!dark)}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
            <button className="avatar small-avatar">D</button>
          </div>
        </header>

        <section className="welcome">
          <div><div className="eyebrow">SEU RESUMO DIÁRIO</div><h1>Seu dia, <span>em equilíbrio.</span></h1><p>Acompanhe sua alimentação e mantenha o foco nos seus objetivos.</p></div>
          <div className="streak"><span className="streak-icon"><Flame size={19} /></span><div><strong>3 dias</strong><small>de consistência</small></div></div>
        </section>

        <section className="summary-grid" id="resumo">
          <article className="card calorie-card">
            <div className="card-heading"><span>Calorias consumidas</span><span className="metric-icon orange"><Flame size={17} /></span></div>
            <div className="calorie-number">{number(totals.calories)} <small>kcal</small></div>
            <div className="progress-track"><div className="progress-fill" style={{ width: progress + '%' }} /></div>
            <div className="progress-meta"><span>{number(remaining)} kcal restantes</span><span>Meta: {number(goals.calories)}</span></div>
            <div className="calorie-foot"><span><ArrowUpRight size={15} /> {Math.round(progress)}% da meta diária</span><span>Hoje</span></div>
          </article>
          <article className="card macro-card">
            <div className="card-heading"><span>Macronutrientes</span><span className="metric-icon green"><Apple size={17} /></span></div>
            <div className="macro-list">
              <MacroLine label="Proteínas" value={totals.protein} goal={goals.protein} color="purple" />
              <MacroLine label="Carboidratos" value={totals.carbs} goal={goals.carbs} color="blue" />
              <MacroLine label="Gorduras" value={totals.fat} goal={goals.fat} color="yellow" />
            </div>
          </article>
        </section>

        <section className="section-heading" id="metas"><div><div className="eyebrow">ACOMPANHAMENTO</div><h2>Seu diário alimentar</h2></div><button className="primary-button" onClick={() => setModalOpen(true)}><Plus size={17} /> Adicionar alimento</button></section>

        <section className="diary card">
          <div className="diary-toolbar"><div className="diary-date"><button className="date-arrow"><ArrowDown size={15} /></button><strong>Hoje</strong><span>30 nov, segunda-feira</span></div><label className="search-box"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar no diário" /></label></div>
          {mealTypes.map(type => {
            const group = visibleEntries.filter(item => item.meal === type)
            const mealCalories = group.reduce((sum, item) => sum + item.calories, 0)
            return <div className="meal-group" key={type}>
              <div className="meal-heading"><div className="meal-title"><span className="meal-dot" /> <strong>{type}</strong><small>{group.length} {group.length === 1 ? 'item' : 'itens'}</small></div><strong>{number(mealCalories)} kcal</strong></div>
              {group.length ? group.map(item => <div className="food-row" key={item.id}><div className="food-symbol"><Apple size={17} /></div><div className="food-info"><strong>{item.name}</strong><small>{item.portion}</small></div><div className="food-macros"><span>{decimal(item.protein)}g <small>prot.</small></span><span>{decimal(item.carbs)}g <small>carb.</small></span><span>{decimal(item.fat)}g <small>gord.</small></span></div><strong className="food-calories">{number(item.calories)} <small>kcal</small></strong><button className="remove-button" onClick={() => removeFood(item.id)} aria-label={'Remover ' + item.name}><Trash2 size={15} /></button></div>) : <div className="empty-meal">Nenhum alimento registrado nesta refeição.</div>}
              <button className="add-meal" onClick={() => { setMeal(type); setModalOpen(true) }}><Plus size={14} /> Adicionar alimento</button>
            </div>
          })}
          <div className="diary-total"><span>Total do dia</span><strong>{number(totals.calories)} kcal</strong></div>
        </section>
        <footer className="footer-note">{!storageReady ? "Carregando seu diário..." : storageAvailable ? "Seus registros são salvos neste dispositivo e continuam disponíveis offline." : "Não foi possível acessar o armazenamento local. Seus registros podem não ser mantidos após fechar o app."} Os dados nutricionais iniciais são demonstrativos. Confira as informações antes de tomar decisões alimentares.</footer>
      </main>

      {modalOpen && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { setModalOpen(false); resetForm() } }}>
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div className="modal-header"><div><div className="eyebrow">DIÁRIO ALIMENTAR</div><h2 id="modal-title">Adicionar alimento</h2></div><button className="icon-button" onClick={() => { setModalOpen(false); resetForm() }} aria-label="Fechar"><X size={20} /></button></div>
          <div className="mode-tabs">
            <button className={inputMode === 'manual' ? 'selected' : ''} onClick={() => setInputMode('manual')}><Plus size={15} /> Digitar</button>
            <button className={inputMode === 'search' ? 'selected' : ''} onClick={() => setInputMode('search')}><Search size={15} /> Pesquisar</button>
            <button className={inputMode === 'audio' ? 'selected' : ''} onClick={() => setInputMode('audio')}><AudioLines size={15} /> Áudio</button>
            <button className={inputMode === 'photo' ? 'selected' : ''} onClick={() => setInputMode('photo')}><Camera size={15} /> Foto</button>
          </div>
          {inputMode === 'audio' || inputMode === 'photo' ? <div className="upload-panel"><div className="upload-icon">{inputMode === 'audio' ? <AudioLines size={25} /> : <Camera size={25} />}</div><strong>{inputMode === 'audio' ? 'Envie um áudio da sua refeição' : 'Envie uma foto da sua refeição'}</strong><p>{inputMode === 'audio' ? 'A transcrição e interpretação por IA serão adicionadas em uma próxima etapa.' : 'A estimativa dos alimentos e porções por IA será adicionada em uma próxima etapa.'}</p><label className="secondary-button">{inputMode === 'audio' ? 'Selecionar áudio' : 'Selecionar imagem'}<input type="file" accept={inputMode === 'audio' ? 'audio/*' : 'image/*'} onChange={event => event.target.files?.[0] && alert('Arquivo selecionado. A análise ainda não está conectada.')} /></label></div> : <div className="form-fields">
            {inputMode === 'search' && <div className="notice"><Search size={16} /> A pesquisa em bases nutricionais será conectada em uma próxima etapa. Por enquanto, informe os dados manualmente.</div>}
            <label>Nome do alimento<input value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: Peito de frango grelhado" autoFocus /></label>
            <div className="field-row"><label>Quantidade / porção<input value={portion} onChange={event => setPortion(event.target.value)} placeholder="Ex.: 120 g" /></label><label>Refeição<select value={meal} onChange={event => setMeal(event.target.value as MealType)}>{mealTypes.map(item => <option key={item}>{item}</option>)}</select></label></div>
            <div className="nutrition-label">INFORMAÇÕES NUTRICIONAIS</div>
            <div className="field-row four-fields"><label>Calorias (kcal)<input type="number" min="0" value={calories} onChange={event => setCalories(event.target.value)} /></label><label>Proteínas (g)<input type="number" min="0" value={protein} onChange={event => setProtein(event.target.value)} /></label><label>Carboidratos (g)<input type="number" min="0" value={carbs} onChange={event => setCarbs(event.target.value)} /></label><label>Gorduras (g)<input type="number" min="0" value={fat} onChange={event => setFat(event.target.value)} /></label></div>
          </div>}
          <div className="save-preference"><div><strong>Como deseja registrar?</strong><small>Você pode alterar essa opção quando quiser.</small></div><div className="save-options"><button className={saveMode === 'confirm' ? 'chosen' : ''} onClick={() => setSaveMode('confirm')}><Check size={14} /> Confirmar antes</button><button className={saveMode === 'automatic' ? 'chosen' : ''} onClick={() => setSaveMode('automatic')}><ArrowUpRight size={14} /> Automático</button></div></div>
          {pending && <div className="pending-review"><strong>Confira antes de salvar</strong><span>{pending.name}, {pending.portion}</span><span>{pending.calories} kcal · {pending.protein}g proteínas · {pending.carbs}g carboidratos · {pending.fat}g gorduras</span><button className="primary-button full-button" onClick={confirmFood}><Check size={16} /> Confirmar registro</button></div>}
          {!pending && <div className="modal-actions"><button className="secondary-button" onClick={() => { setModalOpen(false); resetForm() }}>Cancelar</button>{(inputMode === 'manual' || inputMode === 'search') && <button className="primary-button" onClick={addFood} disabled={!name.trim()}><Plus size={16} /> Adicionar ao diário</button>}</div>}
        </section>
      </div>}
    </div>
  )
}

function MacroLine({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
  return <div className="macro-line"><div className="macro-line-label"><span>{label}</span><strong>{number(value)} <small>/ {number(goal)} g</small></strong></div><div className="progress-track"><div className={'progress-fill ' + color} style={{ width: Math.min(value / goal * 100, 100) + '%' }} /></div></div>
}

export default App
