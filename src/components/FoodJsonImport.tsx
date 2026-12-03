import { useState } from 'react'
import type { FoodEntry, MealType } from '../types'

type Props = {
  defaultDate: string
  onImport: (entries: FoodEntry[]) => void
}

type RawFood = Record<string, unknown>

const meals: MealType[] = ['Café da manhã', 'Almoço', 'Lanche', 'Jantar']

function textValue(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
}

function numberValue(item: RawFood, keys: string[]): number | null {
  for (const key of keys) {
    const value = item[key]
    if (value !== undefined && value !== null && value !== '') {
      const parsed = Number(value)
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
    }
  }
  return null
}

function normalizeMeal(value: unknown): MealType | null {
  const normalized = textValue(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (normalized.includes('cafe') || normalized.includes('desjejum')) return 'Café da manhã'
  if (normalized.includes('almoco')) return 'Almoço'
  if (normalized.includes('lanche') || normalized.includes('colacao') || normalized.includes('merenda')) return 'Lanche'
  if (normalized.includes('jantar') || normalized.includes('ceia')) return 'Jantar'
  return null
}

function toConsumedAt(dateValue: unknown, timeValue: unknown, fallbackDate: string): string {
  const date = textValue(dateValue) || fallbackDate
  const time = textValue(timeValue)
  if (time && /^\d{4}-\d{2}-\d{2}T/.test(time)) {
    const parsed = new Date(time)
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString()
  }
  const clock = /^\d{2}:\d{2}(:\d{2})?$/.test(time) ? time : '12:00:00'
  const parsed = new Date(date + 'T' + clock)
  if (Number.isNaN(parsed.getTime())) throw new Error('Data inválida: ' + date)
  return parsed.toISOString()
}

function extractRows(payload: unknown): RawFood[] {
  if (Array.isArray(payload)) return payload as RawFood[]
  if (!payload || typeof payload !== 'object') throw new Error('O JSON precisa ser uma lista de alimentos ou um objeto com registros_alimentares/refeicoes.')
  const root = payload as RawFood
  if (Array.isArray(root.registros_alimentares)) return root.registros_alimentares as RawFood[]
  if (Array.isArray(root.alimentos)) {
    return (root.alimentos as RawFood[]).map(food => ({
      ...food,
      data: food.data ?? root.data,
      horario: food.horario ?? root.horario,
      refeicao: food.refeicao ?? root.refeicao,
    }))
  }
  if (root.alimento || root.nome || root.name) return [root]
  if (Array.isArray(root.refeicoes)) {
    return (root.refeicoes as RawFood[]).flatMap(meal => {
      const foods = Array.isArray(meal.alimentos) ? meal.alimentos as RawFood[] : []
      return foods.map(food => ({
        ...food,
        refeicao: food.refeicao ?? meal.refeicao ?? meal.nome,
        data: food.data ?? meal.data ?? root.data,
        horario: food.horario ?? meal.horario,
      }))
    })
  }
  throw new Error('Não encontrei registros_alimentares, alimentos ou refeicoes no JSON.')
}

export default function FoodJsonImport({ defaultDate, onImport }: Props) {
  const [raw, setRaw] = useState('')
  const [preview, setPreview] = useState<FoodEntry[]>([])
  const [error, setError] = useState('')
  const [showFormat, setShowFormat] = useState(false)
  const [copyMessage, setCopyMessage] = useState('')

  const jsonTemplate = JSON.stringify({
    data: '2026-12-02',
    refeicoes: [
      {
        refeicao: 'Café da manhã',
        horario: '08:00',
        alimentos: [{ alimento: 'Ovos mexidos', quantidade: '2 unidades', calorias_kcal: 180, proteinas_g: 13, carboidratos_g: 2, gorduras_g: 13 }],
      },
      {
        refeicao: 'Almoço',
        horario: '12:30',
        alimentos: [{ alimento: 'Peito de frango grelhado', quantidade: '150 g', calorias_kcal: 248, proteinas_g: 46, carboidratos_g: 0, gorduras_g: 5 }],
      },
    ],
  }, null, 2)

  async function copyTemplate() {
    try {
      await navigator.clipboard.writeText(jsonTemplate)
      setCopyMessage('Modelo copiado.')
    } catch {
      setCopyMessage('Não foi possível copiar automaticamente. Selecione e copie o JSON exibido.')
    }
  }

  function validate() {
    setError('')
    setPreview([])
    try {
      const payload = JSON.parse(raw) as unknown
      const rows = extractRows(payload)
      if (!rows.length) throw new Error('O JSON não contém alimentos.')
      const entries = rows.map((row, index): FoodEntry => {
        const name = textValue(row.alimento ?? row.nome ?? row.name)
        const meal = normalizeMeal(row.refeicao ?? row.meal)
        const calories = numberValue(row, ['calorias_kcal', 'calorias', 'calories'])
        const protein = numberValue(row, ['proteinas_g', 'proteinas', 'protein'])
        const carbs = numberValue(row, ['carboidratos_g', 'carboidratos', 'carbs'])
        const fat = numberValue(row, ['gorduras_g', 'gorduras', 'fat'])
        if (!name) throw new Error('O alimento ' + (index + 1) + ' está sem nome.')
        if (!meal) throw new Error('Informe uma refeição válida para ' + name + '.')
        if ([calories, protein, carbs, fat].some(value => value === null)) {
          throw new Error('Os valores nutricionais de ' + name + ' precisam ser números iguais ou maiores que zero.')
        }
        const date = textValue(row.data ?? row.date) || defaultDate
        return {
          id: crypto.randomUUID(),
          name,
          portion: textValue(row.quantidade ?? row.porcao ?? row.portion) || 'Porção não informada',
          calories: calories as number,
          protein: protein as number,
          carbs: carbs as number,
          fat: fat as number,
          meal,
          consumedAt: toConsumedAt(date, row.horario ?? row.consumido_em ?? row.consumedAt, defaultDate),
          updatedAt: new Date().toISOString(),
        }
      })
      setPreview(entries)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível validar o JSON.')
    }
  }

  const totalCalories = preview.reduce((sum, item) => sum + item.calories, 0)

  return <div className="form-fields">
    <div className="catalog-panel">
      <strong>Importar alimentação por JSON</strong>
      <p>Cole aqui o JSON que eu gerar a partir do que você comeu. Você pode importar um único alimento ou todas as refeições do dia de uma vez.</p>
      <div className="modal-actions">
        <button type="button" className="secondary-button" onClick={() => setShowFormat(value => !value)}>
          {showFormat ? 'Ocultar formato do JSON' : 'Ver formato do JSON'}
        </button>
      </div>
      {showFormat && <div className="pending-review">
        <strong>Modelo de JSON para preencher</strong>
        <p>Use este modelo para registrar várias refeições. Para um único alimento, também aceitamos um objeto com alimento, refeicao, quantidade, calorias_kcal, proteinas_g, carboidratos_g e gorduras_g.</p>
        <pre style={{ whiteSpace: "pre-wrap", overflowX: "auto", fontSize: "12px", padding: "12px", borderRadius: "8px", background: "var(--surface-secondary, #f3f4f6)" }}>{jsonTemplate}</pre>
        <button type="button" className="secondary-button" onClick={copyTemplate}>Copiar modelo JSON</button>
        {copyMessage && <small>{copyMessage}</small>}
        <small>Refeições aceitas: Café da manhã, Almoço, Lanche e Jantar. Campos nutricionais devem conter números em gramas ou kcal, sem unidades no valor.</small>
      </div>}
      <label>JSON da alimentação<textarea value={raw} onChange={event => { setRaw(event.target.value); setPreview([]); setError('') }} rows={12} placeholder={'{
  "data": "2026-12-02",
  "refeicoes": [
    {
      "refeicao": "Café da manhã",
      "horario": "08:00",
      "alimentos": [
        {
          "alimento": "Ovos mexidos",
          "quantidade": "2 unidades",
          "calorias_kcal": 180,
          "proteinas_g": 13,
          "carboidratos_g": 2,
          "gorduras_g": 13
        }
      ]
    }
  ]
}'} /></label>
      <div className="modal-actions"><button type="button" className="primary-button" onClick={validate} disabled={!raw.trim()}>Validar e visualizar</button></div>
      {error && <div className="notice">{error}</div>}
      {preview.length > 0 && <div className="pending-review">
        <strong>Prévia: {preview.length} {preview.length === 1 ? 'alimento' : 'alimentos'}</strong>
        {preview.map(item => <span key={item.id}>{item.meal}, {new Date(item.consumedAt ?? '').toLocaleDateString('pt-BR')} às {new Date(item.consumedAt ?? '').toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}, {item.name}, {item.portion}, {Math.round(item.calories)} kcal</span>)}
        <strong>Total: {Math.round(totalCalories)} kcal</strong>
        <button type="button" className="primary-button full-button" onClick={() => onImport(preview)}>Importar {preview.length} {preview.length === 1 ? 'alimento' : 'alimentos'} para o diário</button>
      </div>}
      <small>O importador não inventa valores nutricionais. Se algum dado estiver ausente ou inválido, ele aponta o alimento que precisa ser corrigido antes de salvar.</small>
    </div>
  </div>
}
