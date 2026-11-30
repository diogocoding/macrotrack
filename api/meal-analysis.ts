export const config = { runtime: 'edge' }

const MAX_FILE_BYTES = 4 * 1024 * 1024
const OPENAI_API = 'https://api.openai.com/v1'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

function toBase64(bytes: Uint8Array) {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

function getOutputText(payload: any): string {
  const content = payload?.choices?.[0]?.message?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map((part: any) => part.text ?? '').join('\n')
  throw new Error('A IA não retornou uma resposta válida.')
}

function normalizeItems(value: any) {
  if (!Array.isArray(value?.items) || value.items.length === 0) {
    throw new Error('Não consegui identificar alimentos com segurança. Tente descrever melhor a refeição ou enviar outra foto.')
  }
  return value.items.slice(0, 12).map((item: any) => {
    const name = String(item.name ?? '').trim().slice(0, 100)
    const grams = Number(item.grams)
    const calories = Number(item.calories)
    const protein = Number(item.protein)
    const carbs = Number(item.carbs)
    const fat = Number(item.fat)
    if (!name || ![grams, calories, protein, carbs, fat].every(Number.isFinite) ||
        grams <= 0 || calories < 0 || protein < 0 || carbs < 0 || fat < 0) {
      throw new Error('A IA retornou valores nutricionais inválidos. Tente novamente.')
    }
    return {
      name,
      grams: Math.round(grams),
      calories: Math.round(calories * 10) / 10,
      protein: Math.round(protein * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      fat: Math.round(fat * 10) / 10,
    }
  })
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const apiKey = process.env.OPENAI_API_KEY
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY
  if (!apiKey) return json({ error: 'A análise por IA ainda não está ativada. Configure OPENAI_API_KEY nas variáveis da Vercel.' }, 503)
  if (!supabaseUrl || !supabaseAnonKey) return json({ error: 'A autenticação do MacroTrack não está configurada no servidor.' }, 503)

  const authorization = request.headers.get('authorization') ?? ''
  const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
  if (!accessToken) return json({ error: 'Entre na sua conta para usar a análise por IA.' }, 401)

  try {
    const userResponse = await fetch(supabaseUrl.replace(/\/$/, '') + '/auth/v1/user', {
      headers: { apikey: supabaseAnonKey, Authorization: 'Bearer ' + accessToken },
    })
    if (!userResponse.ok) return json({ error: 'Sua sessão expirou. Entre novamente na sua conta.' }, 401)

    const form = await request.formData()
    const file = form.get('file')
    const kind = form.get('kind')
    if (!(file instanceof File)) return json({ error: 'Selecione um arquivo para analisar.' }, 400)
    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return json({ error: 'O arquivo deve ter conteúdo e no máximo 4 MB.' }, 413)
    }
    if (kind !== 'audio' && kind !== 'photo') return json({ error: 'Tipo de análise inválido.' }, 400)

    let userContent: any[]
    let transcript: string | undefined

    if (kind === 'audio') {
      if (!file.type.startsWith('audio/')) return json({ error: 'Envie um arquivo de áudio válido.' }, 400)
      const audioForm = new FormData()
      audioForm.append('file', file, file.name || 'refeicao-audio.webm')
      audioForm.append('model', 'gpt-4o-mini-transcribe')
      audioForm.append('language', 'pt')
      const transcriptionResponse = await fetch(OPENAI_API + '/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey },
        body: audioForm,
      })
      const transcription = await transcriptionResponse.json()
      if (!transcriptionResponse.ok) {
        return json({ error: transcription?.error?.message ?? 'Não foi possível transcrever o áudio.' }, 502)
      }
      transcript = String(transcription.text ?? '').trim()
      if (!transcript) return json({ error: 'Não consegui entender o áudio. Grave novamente em um local silencioso.' }, 422)
      userContent = [{
        type: 'text',
        text: 'Relato de refeição transcrito em português: ' + transcript,
      }]
    } else {
      if (!file.type.startsWith('image/')) return json({ error: 'Envie uma imagem válida.' }, 400)
      const imageData = toBase64(new Uint8Array(await file.arrayBuffer()))
      userContent = [
        { type: 'text', text: 'Analise visualmente esta refeição. Identifique cada alimento visível e estime a quantidade em gramas. Não afirme que o peso é exato. Se houver incerteza, use uma estimativa conservadora.' },
        { type: 'image_url', image_url: { url: 'data:' + file.type + ';base64,' + imageData, detail: 'high' } },
      ]
    }

    const instructions = `Você é um assistente de registro alimentar. Interprete a refeição e retorne apenas JSON válido, sem markdown, no formato {"items":[{"name":"nome do alimento","grams":150,"calories":240,"protein":30,"carbs":0,"fat":12}]}. Os valores nutricionais devem corresponder à quantidade total informada em grams, não a 100 g. Use estimativas plausíveis de alimentos preparados comuns no Brasil. Não invente ingredientes não mencionados ou não visíveis. Se a quantidade não for informada no áudio, estime uma porção comum e deixe claro no nome ou na descrição que é estimada. Separe alimentos diferentes em itens distintos. Não inclua água sem calorias, talheres, pratos ou embalagens. Limite a 12 itens. Se não houver alimento identificável, retorne {"items":[]}. Calorias em kcal, proteínas, carboidratos, gorduras e gramas como números.`

    const analysisResponse = await fetch(OPENAI_API + '/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.2,
        max_tokens: 1400,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: userContent },
        ],
      }),
    })
    const analysis = await analysisResponse.json()
    if (!analysisResponse.ok) {
      return json({ error: analysis?.error?.message ?? 'Não foi possível analisar a refeição.' }, 502)
    }
    let parsed: any
    try { parsed = JSON.parse(getOutputText(analysis)) }
    catch { return json({ error: 'A IA retornou uma resposta que não pôde ser interpretada. Tente novamente.' }, 502) }

    try {
      const items = normalizeItems(parsed)
      return json({ items, transcript })
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Não foi possível interpretar os alimentos.' }, 422)
    }
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Falha inesperada ao analisar o arquivo.' }, 500)
  }
}
