import { useEffect, useMemo, useRef, useState } from 'react'
import { BrowserMultiFormatReader } from '@zxing/browser'
import { Barcode, Lightbulb, Utensils } from 'lucide-react'
import type { FoodEntry } from '../types'

type Goals = { calories: number; protein: number; carbs: number; fat: number }
type DaySummary = { date: string; calories: number; protein: number; carbs: number; fat: number; count: number }

export default function NutritionInsights({ entries, goals }: { entries: FoodEntry[]; goals: Goals }) {
  const [scanning, setScanning] = useState(false)
  const [cameraMessage, setCameraMessage] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const readerRef = useRef<BrowserMultiFormatReader | null>(null)
  const controlsRef = useRef<{ stop: () => void } | null>(null)
  const [barcodeResult, setBarcodeResult] = useState('')
  const [barcodeBusy, setBarcodeBusy] = useState(false)
  const [foodResult, setFoodResult] = useState<{name:string; brand:string; kcal:number; protein:number; carbs:number; fat:number} | null>(null)
  const days = useMemo(() => {
    const map = new Map<string, DaySummary>()
    for (const entry of entries) {
      if (!entry.consumedAt) continue
      const date = new Date(entry.consumedAt).toLocaleDateString('en-CA')
      const day = map.get(date) ?? { date, calories:0, protein:0, carbs:0, fat:0, count:0 }
      day.calories += entry.calories; day.protein += entry.protein; day.carbs += entry.carbs; day.fat += entry.fat; day.count++
      map.set(date, day)
    }
    return [...map.values()].sort((a,b) => a.date.localeCompare(b.date)).slice(-7)
  }, [entries])
  const averages = days.length ? days.reduce((sum, day) => ({ calories:sum.calories+day.calories, protein:sum.protein+day.protein, carbs:sum.carbs+day.carbs, fat:sum.fat+day.fat }), {calories:0,protein:0,carbs:0,fat:0}) : null
  const tracked = days.length
  const average = averages ? { calories:averages.calories/tracked, protein:averages.protein/tracked, carbs:averages.carbs/tracked, fat:averages.fat/tracked } : null
  const suggestions = average ? [
    average.protein < goals.protein * .9 ? 'Sua média de proteínas ficou abaixo de 90% da meta. Considere distribuir fontes proteicas entre as refeições.' : 'Sua média de proteínas alcançou pelo menos 90% da meta definida.',
    average.calories > goals.calories * 1.1 ? 'A média calórica ficou acima de 110% da meta. Confira porções e alimentos registrados antes de ajustar sua alimentação.' : average.calories < goals.calories * .9 ? 'A média calórica ficou abaixo de 90% da meta. Verifique se todos os alimentos e refeições foram registrados.' : 'A média calórica ficou dentro de uma faixa de 90% a 110% da meta.',
    tracked < 7 ? 'Há apenas ' + tracked + ' dia(s) com registros recentes. O resumo ficará mais representativo com registros consistentes.' : 'Há registros em sete dias distintos no período analisado.',
  ] : ['Registre suas refeições para gerar uma análise dos últimos sete dias com dados disponíveis.']
  const remaining = { calories:Math.max(0,goals.calories-(average?.calories ?? 0)), protein:Math.max(0,goals.protein-(average?.protein ?? 0)), carbs:Math.max(0,goals.carbs-(average?.carbs ?? 0)), fat:Math.max(0,goals.fat-(average?.fat ?? 0)) }

  async function lookupBarcode(rawCode: string) {
    const code = rawCode.trim()
    if (!/^\d{8,14}$/.test(code)) { setBarcodeResult('Digite um código de barras com 8 a 14 números.'); return }
    setBarcodeBusy(true); setBarcodeResult(''); setFoodResult(null)
    try {
      const response = await fetch('https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) + '.json')
      if (!response.ok) throw new Error('Não foi possível consultar o catálogo.')
      const data = await response.json()
      if (data.status !== 1 || !data.product) { setBarcodeResult('Produto não encontrado no Open Food Facts.'); return }
      const product = data.product
      const n = product.nutriments ?? {}
      setFoodResult({ name:product.product_name || 'Produto sem nome informado', brand:product.brands || 'Marca não informada', kcal:Number(n['energy-kcal_100g'] ?? 0), protein:Number(n.proteins_100g ?? 0), carbs:Number(n.carbohydrates_100g ?? 0), fat:Number(n.fat_100g ?? 0) })
      setBarcodeResult('Valores por 100 g, conforme cadastro comunitário do Open Food Facts. Confira o rótulo físico.')
    } catch (error) { setBarcodeResult(error instanceof Error ? error.message : 'Falha ao consultar o código.') }
    finally { setBarcodeBusy(false) }
  }

  async function startBarcodeCamera() {
    if (!videoRef.current || scanning) return
    setCameraMessage('Solicitando acesso à câmera...')
    setBarcodeResult('')
    setFoodResult(null)
    setScanning(true)
    const reader = new BrowserMultiFormatReader()
    readerRef.current = reader
    try {
      const controls = await reader.decodeFromVideoDevice(undefined, videoRef.current, result => {
        if (!result) return
        const code = result.getText()
        controlsRef.current?.stop()
        readerRef.current?.reset()
        setScanning(false)
        setCameraMessage('')
        void lookupBarcode(code)
      })
      controlsRef.current = controls
    } catch (error) {
      setScanning(false)
      setCameraMessage(error instanceof Error ? error.message : 'Não foi possível acessar a câmera. Verifique a permissão do navegador.')
    }
  }

  function stopBarcodeCamera() {
    controlsRef.current?.stop()
    controlsRef.current = null
    readerRef.current?.reset()
    setScanning(false)
    setCameraMessage('')
  }

  useEffect(() => () => {
    controlsRef.current?.stop()
    readerRef.current?.reset()
  }, [])

  return <section className="nutrition-insights-section">
    <div className="section-heading"><div><div className="eyebrow">ANÁLISE E PLANEJAMENTO</div><h2>Inteligência nutricional</h2><p>Leitura automática dos seus registros, sem substituir orientação profissional.</p></div></div>
    <div className="nutrition-insights-grid">
      <article className="card nutrition-insight-card">
        <div className="history-card-heading"><div><strong><Lightbulb size={16}/> Padrões dos últimos dias</strong><small>Média dos últimos sete dias com registros</small></div><span>{tracked}/7 dias</span></div>
        {average ? <div className="nutrition-average-grid">
          <div><strong>{Math.round(average.calories).toLocaleString('pt-BR')}</strong><small>kcal/dia</small></div>
          <div><strong>{average.protein.toFixed(1).replace('.',',')} g</strong><small>proteínas/dia</small></div>
          <div><strong>{average.carbs.toFixed(1).replace('.',',')} g</strong><small>carboidratos/dia</small></div>
          <div><strong>{average.fat.toFixed(1).replace('.',',')} g</strong><small>gorduras/dia</small></div>
        </div> : <div className="activity-empty">Ainda não há dados suficientes para calcular médias.</div>}
        <ul className="nutrition-suggestions">{suggestions.map((item,index) => <li key={index}>{item}</li>)}</ul>
      </article>
      <article className="card nutrition-insight-card">
        <div className="history-card-heading"><div><strong><Utensils size={16}/> Planejamento diário</strong><small>Diferença entre a meta e a média registrada</small></div></div>
        <p className="nutrition-plan-intro">Use estes valores como referência para distribuir o restante do dia. Não são uma prescrição alimentar.</p>
        <div className="nutrition-plan-grid">
          <div><span>Calorias</span><strong>{Math.round(remaining.calories)} kcal</strong></div>
          <div><span>Proteínas</span><strong>{remaining.protein.toFixed(1).replace('.',',')} g</strong></div>
          <div><span>Carboidratos</span><strong>{remaining.carbs.toFixed(1).replace('.',',')} g</strong></div>
          <div><span>Gorduras</span><strong>{remaining.fat.toFixed(1).replace('.',',')} g</strong></div>
        </div>
        <small className="integration-note">A referência usa a média dos dias registrados, não o consumo do dia atual.</small>
      </article>
    </div>
    <article className="card barcode-card">
      <div className="history-card-heading"><div><strong><Barcode size={16}/> Ler código de barras pela câmera</strong><small>Aponte a câmera traseira para o código do produto</small></div></div>
      {!scanning && <button type="button" className="primary-button barcode-camera-button" onClick={() => void startBarcodeCamera()}><Barcode size={17}/> Abrir câmera e escanear</button>}
      <div className="barcode-scanner" hidden={!scanning}>
        <video ref={videoRef} className="barcode-video" muted playsInline />
        {scanning && <><p>Centralize o código de barras na imagem. A leitura será feita automaticamente.</p><button type="button" className="secondary-button" onClick={stopBarcodeCamera}>Cancelar leitura</button></>}
      </div>
      {cameraMessage && <p className="activity-message" role="status">{cameraMessage}</p>}
      {barcodeResult && <p className="activity-message" role="status">{barcodeResult}</p>}
      {foodResult && <div className="barcode-product"><strong>{foodResult.name}</strong><small>{foodResult.brand}</small><div>{foodResult.kcal} kcal · P {foodResult.protein} g · C {foodResult.carbs} g · G {foodResult.fat} g por 100 g</div></div>}
      <small className="integration-note">Os dados vêm do catálogo colaborativo Open Food Facts e podem estar incompletos. Confira o rótulo físico. A leitura não adiciona automaticamente o produto ao diário.</small>
    </article>
  </section>
}
