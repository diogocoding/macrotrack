import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Activity, Apple, ArrowUpRight, AudioLines, Camera, Check,
  ChevronDown, CircleHelp, Flame, Leaf, Moon, Plus, Search, Settings2, Pencil,
  Sun, Trash2, Utensils, X, Dumbbell, Footprints, Watch, Apple as AppleIcon
} from 'lucide-react'
import { goals, mealTypes } from './data'
import type { ActivityEntry, FoodEntry, MealType, IntegrationConnection } from './types'
import { loadEntries, saveEntries } from './storage'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import type { User } from '@supabase/supabase-js'
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

type InputMode = 'search' | 'library' | 'audio' | 'photo'
type SaveMode = 'confirm' | 'automatic'
type CustomFood = { id: string; name: string; calories: number; protein: number; carbs: number; fat: number }

const number = (value: number) => Math.round(value).toLocaleString('pt-BR')
const decimal = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
const localDateKey = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
const dateFromKey = (key: string) => new Date(`${key}T12:00:00`)
const formatDate = (key: string) => dateFromKey(key).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
const formatRange = (start: Date, end: Date) => `${start.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} a ${end.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}`

type BrowserSpeechRecognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition


function decodePasskeyBase64Url(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes.buffer
}

function encodePasskeyBase64Url(value: ArrayBuffer): string {
  const bytes = new Uint8Array(value)
  let binary = ''
  bytes.forEach(byte => { binary += String.fromCharCode(byte) })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function deserializePasskeyCreationOptions(options: any): PublicKeyCredentialCreationOptions {
  const { challenge, user, excludeCredentials, ...rest } = options
  return {
    ...rest,
    challenge: decodePasskeyBase64Url(challenge),
    user: { ...user, id: decodePasskeyBase64Url(user.id) },
    excludeCredentials: excludeCredentials?.map((item: any) => ({
      ...item,
      id: decodePasskeyBase64Url(item.id),
      type: 'public-key' as const,
    })),
  }
}

function deserializePasskeyRequestOptions(options: any): PublicKeyCredentialRequestOptions {
  const { challenge, allowCredentials, ...rest } = options
  return {
    ...rest,
    challenge: decodePasskeyBase64Url(challenge),
    allowCredentials: allowCredentials?.map((item: any) => ({
      ...item,
      id: decodePasskeyBase64Url(item.id),
      type: 'public-key' as const,
    })),
  }
}

function serializePasskeyRegistration(credential: PublicKeyCredential): any {
  const nativeCredential = credential as PublicKeyCredential & { toJSON?: () => any }
  if (typeof nativeCredential.toJSON === 'function') return nativeCredential.toJSON()
  const response = credential.response as AuthenticatorAttestationResponse
  return {
    id: credential.id,
    rawId: credential.id,
    type: 'public-key',
    response: {
      attestationObject: encodePasskeyBase64Url(response.attestationObject),
      clientDataJSON: encodePasskeyBase64Url(response.clientDataJSON),
      transports: typeof response.getTransports === 'function' ? response.getTransports() : undefined,
    },
    clientExtensionResults: credential.getClientExtensionResults(),
    authenticatorAttachment: (credential as PublicKeyCredential & { authenticatorAttachment?: string | null }).authenticatorAttachment ?? undefined,
  }
}

function serializePasskeyAuthentication(credential: PublicKeyCredential): any {
  const nativeCredential = credential as PublicKeyCredential & { toJSON?: () => any }
  if (typeof nativeCredential.toJSON === 'function') return nativeCredential.toJSON()
  const response = credential.response as AuthenticatorAssertionResponse
  return {
    id: credential.id,
    rawId: credential.id,
    type: 'public-key',
    response: {
      authenticatorData: encodePasskeyBase64Url(response.authenticatorData),
      clientDataJSON: encodePasskeyBase64Url(response.clientDataJSON),
      signature: encodePasskeyBase64Url(response.signature),
      userHandle: response.userHandle ? encodePasskeyBase64Url(response.userHandle) : undefined,
    },
    clientExtensionResults: credential.getClientExtensionResults(),
    authenticatorAttachment: (credential as PublicKeyCredential & { authenticatorAttachment?: string | null }).authenticatorAttachment ?? undefined,
  }
}

function App() {
  const [entries, setEntries] = useState<FoodEntry[]>([])
  const [storageReady, setStorageReady] = useState(false)
  const [loadedStorageKey, setLoadedStorageKey] = useState('')
  const [storageAvailable, setStorageAvailable] = useState(true)
  const [user, setUser] = useState<User | null>(null)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authMessage, setAuthMessage] = useState('')
  const [cloudStatus, setCloudStatus] = useState('Entre na sua conta para ativar a sincronização.')
  const [syncUserId, setSyncUserId] = useState<string | null>(null)
  const [syncAttempt, setSyncAttempt] = useState(0)
  const [dark, setDark] = useState(true)
  const [selectedDate, setSelectedDate] = useState(() => localDateKey(new Date()))
  const [legacyDateDrafts, setLegacyDateDrafts] = useState<Record<string, string>>({})
  const [dashboardPeriod, setDashboardPeriod] = useState<'week' | 'month' | 'custom'>('week')
  const [customStartDate, setCustomStartDate] = useState(() => { const date = new Date(); const day = (date.getDay() + 6) % 7; date.setDate(date.getDate() - day); return localDateKey(date) })
  const [customEndDate, setCustomEndDate] = useState(() => { const date = new Date(); const day = (date.getDay() + 6) % 7; date.setDate(date.getDate() - day + 6); return localDateKey(date) })
  const [modalOpen, setModalOpen] = useState(false)
  const [inputMode, setInputMode] = useState<InputMode>('search')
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
  const [profileOpen, setProfileOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [macroGoals, setMacroGoals] = useState(goals)
  const [goalDraft, setGoalDraft] = useState(goals)
  const [foodCatalog, setFoodCatalog] = useState<Array<{ id: number; description: string; category: string }>>([])
  const [foodSearch, setFoodSearch] = useState('')
  const [customFoodSearch, setCustomFoodSearch] = useState('')
  const [selectedFood, setSelectedFood] = useState<{ description: string; energy_kcal: number; protein_g: number; carbohydrate_g: number; lipids_g: number } | null>(null)
  const [customFoods, setCustomFoods] = useState<CustomFood[]>([])
  const [customFoodName, setCustomFoodName] = useState('')
  const [customFoodCalories, setCustomFoodCalories] = useState('')
  const [customFoodProtein, setCustomFoodProtein] = useState('')
  const [customFoodCarbs, setCustomFoodCarbs] = useState('')
  const [customFoodFat, setCustomFoodFat] = useState('')
  const [customEditingId, setCustomEditingId] = useState<string | null>(null)
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null)
  const [grams, setGrams] = useState('100')
  const [nutritionSource, setNutritionSource] = useState('')
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [aiTranscript, setAiTranscript] = useState('')
  const [isRecording, setIsRecording] = useState(false)
  const [photoName, setPhotoName] = useState('')
  const [activities, setActivities] = useState<ActivityEntry[]>([])
  const [integrationConnections, setIntegrationConnections] = useState<IntegrationConnection[]>([])
  const [activityType, setActivityType] = useState('Musculação')
  const [activityTitle, setActivityTitle] = useState('')
  const [activityDate, setActivityDate] = useState(() => localDateKey(new Date()))
  const [activityDuration, setActivityDuration] = useState('')
  const [activityCalories, setActivityCalories] = useState('')
  const [activityDistance, setActivityDistance] = useState('')
  const [activityMessage, setActivityMessage] = useState('')
  const [activityBusy, setActivityBusy] = useState(false)
  const [editingActivityId, setEditingActivityId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'food' | 'exercise'>('food')
  const speechRecognitionRef = useRef<BrowserSpeechRecognition | null>(null)


  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) setAuthMessage(error.message)
      setUser(data.session?.user ?? null)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthMessage('')
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    let active = true
    async function restorePersonalSettings() {
      let guestGoals: typeof goals | null = null
      let guestFoods: CustomFood[] = []
      try {
        const savedGoals = localStorage.getItem('macrotrack_goals_guest')
        const parsedGoals = savedGoals ? JSON.parse(savedGoals) : null
        if (parsedGoals && typeof parsedGoals === 'object') {
          guestGoals = {
            calories: Number(parsedGoals.calories) || goals.calories,
            protein: Number(parsedGoals.protein) || goals.protein,
            carbs: Number(parsedGoals.carbs) || goals.carbs,
            fat: Number(parsedGoals.fat) || goals.fat,
          }
        }
        const savedFoods = localStorage.getItem('macrotrack_custom_foods_guest')
        const parsedFoods = savedFoods ? JSON.parse(savedFoods) : []
        if (Array.isArray(parsedFoods)) guestFoods = parsedFoods
      } catch {
        guestGoals = null
        guestFoods = []
      }

      const accountGoals = user?.user_metadata?.macrotrack_goals
      const accountFoods = user?.user_metadata?.macrotrack_custom_foods
      const nextGoals = accountGoals && typeof accountGoals === 'object'
        ? { calories: Number(accountGoals.calories) || goals.calories, protein: Number(accountGoals.protein) || goals.protein, carbs: Number(accountGoals.carbs) || goals.carbs, fat: Number(accountGoals.fat) || goals.fat }
        : guestGoals ?? goals
      const nextFoods = Array.isArray(accountFoods) ? accountFoods : guestFoods

      if (user && supabase) {
        const ownerKey = 'macrotrack_guest_settings_owner'
        const guestOwner = localStorage.getItem(ownerKey)
        if (!guestOwner || guestOwner === user.id) {
          const metadataUpdate: Record<string, unknown> = {}
          if (!accountGoals && guestGoals) metadataUpdate.macrotrack_goals = guestGoals
          if (!Array.isArray(accountFoods) && guestFoods.length) metadataUpdate.macrotrack_custom_foods = guestFoods
          if (Object.keys(metadataUpdate).length) {
            const { error } = await supabase.auth.updateUser({ data: metadataUpdate })
            if (error) {
              if (active) setAuthMessage('Não foi possível importar suas configurações de visitante: ' + error.message)
              return
            }
          }
          localStorage.setItem(ownerKey, user.id)
        }
      }
      if (active) {
        setMacroGoals(nextGoals)
        setGoalDraft(nextGoals)
        setCustomFoods(nextFoods)
      }
    }
    void restorePersonalSettings()
    return () => { active = false }
  }, [user?.id])

  useEffect(() => {
    if (inputMode !== 'search' || foodCatalog.length) return
    let active = true
    setCatalogLoading(true)
    fetch('https://brolesi.github.io/taco/foods.json')
      .then(response => { if (!response.ok) throw new Error('Não foi possível carregar a base TACO.'); return response.json() })
      .then(data => { if (active) setFoodCatalog(data.foods ?? []) })
      .catch(error => { if (active) setNutritionSource(error instanceof Error ? error.message : 'Erro ao carregar alimentos.') })
      .finally(() => { if (active) setCatalogLoading(false) })
    return () => { active = false }
  }, [inputMode, foodCatalog.length])

  useEffect(() => {
    let active = true
    async function restoreActivities() {
      if (!user) {
        try {
          const raw = localStorage.getItem('macrotrack_activities_guest')
          const parsed = raw ? JSON.parse(raw) : []
          if (active) setActivities(Array.isArray(parsed) ? parsed : [])
        } catch { if (active) setActivities([]) }
        setIntegrationConnections([])
        return
      }
      try {
        const service = await import('./services/integrations')
        const [saved, connections] = await Promise.all([service.fetchActivityEntries(), service.fetchIntegrationConnections()])
        let guestActivities: ActivityEntry[] = []
        try {
          const raw = localStorage.getItem('macrotrack_activities_guest')
          const parsed = raw ? JSON.parse(raw) : []
          if (Array.isArray(parsed)) guestActivities = parsed.filter((item): item is ActivityEntry => item && item.source === 'manual' && typeof item.id === 'string')
        } catch { guestActivities = [] }
        const ownerKey = 'macrotrack_guest_activities_owner'
        const guestOwner = localStorage.getItem(ownerKey)
        const savedIds = new Set(saved.map(item => item.id))
        const missingGuestActivities = !guestOwner || guestOwner === user.id
          ? guestActivities.filter(item => !savedIds.has(item.id))
          : []
        if (missingGuestActivities.length) await service.upsertActivityEntries(missingGuestActivities)
        if (!guestOwner) localStorage.setItem(ownerKey, user.id)
        if (active) {
          setActivities([...saved, ...missingGuestActivities].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)))
          setIntegrationConnections(connections)
        }
      } catch (error) {
        if (active) setActivityMessage(error instanceof Error ? error.message : 'Não foi possível carregar ou importar as atividades.')
      }
    }
    void restoreActivities()
    return () => { active = false }
  }, [user?.id])

  const storageKey = user ? 'user:' + user.id : 'guest'

  useEffect(() => {
    let active = true
    setStorageReady(false)
    async function restoreEntries() {
      try {
        const saved = await loadEntries(storageKey)
        let restored = saved ?? []
        if (user) {
          const ownerKey = 'macrotrack_guest_food_entries_owner'
          const guestOwner = localStorage.getItem(ownerKey)
          if (!guestOwner || guestOwner === user.id) {
            const guestEntries = await loadEntries('guest') ?? []
            const merged = new Map(restored.map(item => [item.id, item]))
            guestEntries.forEach(item => {
              if (!merged.has(item.id)) merged.set(item.id, item)
            })
            restored = Array.from(merged.values()).sort((a, b) => Date.parse(b.consumedAt ?? '') - Date.parse(a.consumedAt ?? ''))
            await saveEntries(restored, storageKey)
            if (!guestOwner) localStorage.setItem(ownerKey, user.id)
          }
        }
        if (!active) return
        setEntries(restored)
        setLoadedStorageKey(storageKey)
        setStorageAvailable(true)
      } catch (error) {
        console.error('Erro ao recuperar o diário local:', error)
        if (active) { setEntries([]); setLoadedStorageKey(storageKey); setStorageAvailable(false) }
      } finally { if (active) setStorageReady(true) }
    }
    void restoreEntries()
    return () => { active = false }
  }, [storageKey])

  useEffect(() => {
    if (!storageReady || !storageAvailable || loadedStorageKey !== storageKey) return
    let active = true
    saveEntries(entries, storageKey).catch(error => {
      console.error('Erro ao persistir o diário local:', error)
      if (active) setStorageAvailable(false)
    })
    return () => { active = false }
  }, [entries, storageKey, storageReady, storageAvailable, loadedStorageKey])

  useEffect(() => {
    if (!user || !storageReady || loadedStorageKey !== storageKey || !storageAvailable || !supabase) { setSyncUserId(null); return }
    const activeUser = user
    let active = true
    setSyncUserId(null)
    setCloudStatus('Conectando ao diário na nuvem...')
    async function hydrate() {
      try {
        const service = await import('./services/foodEntries')
        const [cloud, deletedIds] = await Promise.all([
          service.fetchCloudEntries(),
          service.fetchDeletedFoodEntryIds(),
        ])
        const deleted = new Set(deletedIds)
        const local = (await loadEntries('user:' + activeUser.id) ?? []).filter(item => !deleted.has(item.id))
        if (!active) return
        const merged = new Map<string, FoodEntry>()
        cloud.filter(item => !deleted.has(item.id)).forEach(item => merged.set(item.id, item))
        local.forEach(item => {
          const cloudVersion = merged.get(item.id)
          const localUpdatedAt = item.updatedAt ? Date.parse(item.updatedAt) : 0
          const cloudUpdatedAt = cloudVersion?.updatedAt ? Date.parse(cloudVersion.updatedAt) : 0
          if (!cloudVersion || localUpdatedAt > cloudUpdatedAt) merged.set(item.id, item)
        })
        const combined = Array.from(merged.values())
        setEntries(combined)
        await saveEntries(combined, 'user:' + activeUser.id)
        await service.syncCloudEntries(combined)
        if (!active) return
        setSyncUserId(activeUser.id)
        setCloudStatus('Sincronizado com a nuvem.')
      } catch (error) {
        console.error('Erro ao sincronizar com Supabase:', error)
        if (active) setCloudStatus(error instanceof Error ? error.message : 'Não foi possível sincronizar com a nuvem.')
      }
    }
    void hydrate()
    return () => { active = false }
  }, [user?.id, storageKey, loadedStorageKey, storageReady, storageAvailable, syncAttempt])

  useEffect(() => {
    if (!user || syncUserId !== user.id || !supabase) return
    let active = true
    const timer = window.setTimeout(() => {
      void import('./services/foodEntries').then(({ syncCloudEntries }) => syncCloudEntries(entries))
        .then(() => { if (active) setCloudStatus('Sincronizado com a nuvem.') })
        .catch(error => { if (active) setCloudStatus(error instanceof Error ? error.message : 'Falha ao sincronizar.') })
    }, 500)
    return () => { active = false; window.clearTimeout(timer) }
  }, [entries, user?.id, syncUserId])

  const datedEntries = useMemo(() => entries.filter(item => item.consumedAt), [entries])
  const undatedEntries = useMemo(() => entries.filter(item => !item.consumedAt), [entries])
  const dayEntries = useMemo(() => datedEntries.filter(item => localDateKey(new Date(item.consumedAt as string)) === selectedDate), [datedEntries, selectedDate])
  const totals = useMemo(() => dayEntries.reduce((sum, item) => ({
    calories: sum.calories + item.calories,
    protein: sum.protein + item.protein,
    carbs: sum.carbs + item.carbs,
    fat: sum.fat + item.fat,
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 }), [dayEntries])

  const periodData = useMemo(() => {
    const anchor = dateFromKey(selectedDate)
    let start: Date
    let end: Date
    if (dashboardPeriod === 'week') {
      start = new Date(anchor)
      const weekday = (start.getDay() + 6) % 7
      start.setDate(start.getDate() - weekday)
      end = new Date(start)
      end.setDate(start.getDate() + 6)
    } else if (dashboardPeriod === 'month') {
      start = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12)
      end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0, 12)
    } else {
      start = dateFromKey(customStartDate)
      end = dateFromKey(customEndDate >= customStartDate ? customEndDate : customStartDate)
    }
    const rows: Array<{ date: string; label: string; calories: number; protein: number; carbs: number; fat: number; hasData: boolean }> = []
    for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
      const key = localDateKey(cursor)
      const day = datedEntries.filter(item => localDateKey(new Date(item.consumedAt as string)) === key)
      rows.push({
        date: key,
        label: dashboardPeriod === 'week' ? cursor.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '') : cursor.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
        calories: day.reduce((sum, item) => sum + item.calories, 0),
        protein: day.reduce((sum, item) => sum + item.protein, 0),
        carbs: day.reduce((sum, item) => sum + item.carbs, 0),
        fat: day.reduce((sum, item) => sum + item.fat, 0),
        hasData: day.length > 0,
      })
    }
    return { rows, start, end }
  }, [datedEntries, selectedDate, dashboardPeriod, customStartDate, customEndDate])

  const achievedDays = useMemo(() => ({
    calories: periodData.rows.filter(day => day.hasData && day.calories >= macroGoals.calories * 0.9 && day.calories <= macroGoals.calories * 1.1).length,
    protein: periodData.rows.filter(day => day.hasData && day.protein >= macroGoals.protein * 0.9).length,
    carbs: periodData.rows.filter(day => day.hasData && day.carbs >= macroGoals.carbs * 0.9).length,
    fat: periodData.rows.filter(day => day.hasData && day.fat >= macroGoals.fat * 0.9).length,
    tracked: periodData.rows.filter(day => day.hasData).length,
  }), [periodData, macroGoals])

  const activityPeriodData = useMemo(() => {
    const startKey = localDateKey(periodData.start)
    const endKey = localDateKey(periodData.end)
    const periodActivities = activities.filter(item => {
      const timestamp = Date.parse(item.occurredAt)
      if (!Number.isFinite(timestamp)) return false
      const date = localDateKey(new Date(timestamp))
      return date >= startKey && date <= endKey
    })
    const rows = periodData.rows.map(day => {
      const dayActivities = periodActivities.filter(item => localDateKey(new Date(item.occurredAt)) === day.date)
      return {
        date: day.date,
        label: day.label,
        sessions: dayActivities.length,
        minutes: Math.round(dayActivities.reduce((sum, item) => sum + (item.durationSeconds ?? 0), 0) / 60),
        calories: dayActivities.reduce((sum, item) => sum + (item.calories ?? 0), 0),
      }
    })
    return {
      rows,
      activities: periodActivities,
      total: periodActivities.length,
      activeDays: rows.filter(day => day.sessions > 0).length,
      minutes: rows.reduce((sum, day) => sum + day.minutes, 0),
      calories: rows.reduce((sum, day) => sum + day.calories, 0),
      manual: periodActivities.filter(item => item.source === 'manual').length,
      imported: periodActivities.filter(item => item.source !== 'manual').length,
    }
  }, [activities, periodData])

  function downloadPeriodExport(format: 'json' | 'csv') {
    const startKey = localDateKey(periodData.start)
    const endKey = localDateKey(periodData.end)
    const periodEntries = datedEntries
      .filter(item => {
        const date = localDateKey(new Date(item.consumedAt as string))
        return date >= startKey && date <= endKey
      })
      .sort((a, b) => String(a.consumedAt).localeCompare(String(b.consumedAt)))
    const dailyRows = periodData.rows.map(day => ({
      data: day.date,
      registrado: day.hasData,
      calorias_kcal: Number(day.calories.toFixed(1)),
      meta_calorias_kcal: macroGoals.calories,
      proteinas_g: Number(day.protein.toFixed(1)),
      meta_proteinas_g: macroGoals.protein,
      carboidratos_g: Number(day.carbs.toFixed(1)),
      meta_carboidratos_g: macroGoals.carbs,
      gorduras_g: Number(day.fat.toFixed(1)),
      meta_gorduras_g: macroGoals.fat,
    }))
    const payload = {
      aplicativo: 'MacroTrack',
      exportado_em: new Date().toISOString(),
      periodo: { inicio: startKey, fim: endKey, tipo: dashboardPeriod },
      metas_diarias_do_perfil: macroGoals,
      criterios_do_dashboard: {
        calorias: 'Consumo entre 90% e 110% da meta diária',
        proteinas: 'Consumo igual ou superior a 90% da meta diária',
        carboidratos: 'Consumo igual ou superior a 90% da meta diária',
        gorduras: 'Consumo igual ou superior a 90% da meta diária',
      },
      resumo_diario: dailyRows,
      registros_alimentares: periodEntries.map(item => ({
        data: item.consumedAt ? localDateKey(new Date(item.consumedAt)) : null,
        horario: item.consumedAt ?? null,
        refeicao: item.meal,
        alimento: item.name,
        quantidade: item.portion,
        calorias_kcal: item.calories,
        proteinas_g: item.protein,
        carboidratos_g: item.carbs,
        gorduras_g: item.fat,
      })),
    }
    const csvCell = (value: string | number | boolean) => '"' + String(value ?? '').replace(/"/g, '""') + '"'
    const csv = [
      ['Data', 'Registrado', 'Calorias (kcal)', 'Meta calorias (kcal)', 'Proteínas (g)', 'Meta proteínas (g)', 'Carboidratos (g)', 'Meta carboidratos (g)', 'Gorduras (g)', 'Meta gorduras (g)'],
      ...dailyRows.map(row => [row.data, row.registrado ? 'Sim' : 'Não', row.calorias_kcal, row.meta_calorias_kcal, row.proteinas_g, row.meta_proteinas_g, row.carboidratos_g, row.meta_carboidratos_g, row.gorduras_g, row.meta_gorduras_g]),
    ].map(row => row.map(value => csvCell(value)).join(';')).join('\n')
    const content = format === 'json' ? JSON.stringify(payload, null, 2) : '\uFEFF' + csv
    const mime = format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8'
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'macrotrack-' + startKey + '-a-' + endKey + '.' + format
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const remaining = Math.max(macroGoals.calories - totals.calories, 0)
  const progress = Math.min((totals.calories / macroGoals.calories) * 100, 100)

  async function selectCatalogFood(id: number) {
    setCatalogLoading(true); setNutritionSource('')
    try {
      const response = await fetch('https://brolesi.github.io/taco/foods/' + id + '.json')
      if (!response.ok) throw new Error('Não foi possível carregar os dados deste alimento.')
      const food = await response.json()
      setSelectedFood(food); setName(food.description); setPortion(grams + ' g')
      setCalories(String(Math.round(food.energy_kcal * Number(grams || 0) / 100 * 10) / 10))
      setProtein(String(Math.round(food.protein_g * Number(grams || 0) / 100 * 10) / 10))
      setCarbs(String(Math.round(food.carbohydrate_g * Number(grams || 0) / 100 * 10) / 10))
      setFat(String(Math.round(food.lipids_g * Number(grams || 0) / 100 * 10) / 10))
      setNutritionSource('Estimativa calculada com dados TACO por 100 g. Você pode ajustar os valores. Fonte: NEPA/UNICAMP, TACO 4ª edição.')
    } catch (error) { setNutritionSource(error instanceof Error ? error.message : 'Erro ao consultar alimento.') }
    finally { setCatalogLoading(false) }
  }

  function selectCustomFood(food: CustomFood) {
    const reference = { description: food.name, energy_kcal: food.calories, protein_g: food.protein, carbohydrate_g: food.carbs, lipids_g: food.fat }
    setSelectedFood(reference); setName(food.name); setGrams('100'); setPortion('100 g')
    setCalories(String(food.calories)); setProtein(String(food.protein)); setCarbs(String(food.carbs)); setFat(String(food.fat))
    setNutritionSource('Valores cadastrados por você, calculados proporcionalmente a partir de 100 g. Você pode ajustar os macros.')
  }

  async function saveCustomFood() {
    const foodName = customFoodName.trim()
    if (!foodName) return
    const values = [customFoodCalories, customFoodProtein, customFoodCarbs, customFoodFat].map(Number)
    if (customFoodCalories.trim() === '' || values.some(value => !Number.isFinite(value) || value < 0)) {
      setNutritionSource('Informe valores nutricionais válidos para 100 g.'); return
    }
    const nextFood: CustomFood = { id: customEditingId ?? crypto.randomUUID(), name: foodName, calories: values[0], protein: values[1], carbs: values[2], fat: values[3] }
    const next = [...customFoods.filter(food => food.id !== nextFood.id && food.name.toLocaleLowerCase() !== foodName.toLocaleLowerCase()), nextFood]
    if (user && supabase) {
      const { error } = await supabase.auth.updateUser({ data: { macrotrack_custom_foods: next } })
      if (error) { setNutritionSource('Não foi possível salvar na sua conta: ' + error.message); return }
    } else {
      try { localStorage.setItem('macrotrack_custom_foods_guest', JSON.stringify(next)) }
      catch { setNutritionSource('Não foi possível salvar neste dispositivo.'); return }
    }
    setCustomFoods(next); setCustomFoodName(''); setCustomFoodCalories(''); setCustomFoodProtein(''); setCustomFoodCarbs(''); setCustomFoodFat(''); setCustomEditingId(null)
    setNutritionSource(customEditingId ? 'Alimento atualizado na sua biblioteca.' : 'Alimento salvo na sua biblioteca. Ele poderá ser reutilizado em outros dias.')
  }

  function editCustomFood(food: CustomFood) {
    setCustomEditingId(food.id); setCustomFoodName(food.name); setCustomFoodCalories(String(food.calories)); setCustomFoodProtein(String(food.protein)); setCustomFoodCarbs(String(food.carbs)); setCustomFoodFat(String(food.fat));
  }

  async function deleteCustomFood(id: string) {
    if (!window.confirm('Excluir este alimento da sua biblioteca? Os registros já feitos no diário serão preservados.')) return
    const next = customFoods.filter(food => food.id !== id)
    if (user && supabase) {
      const { error } = await supabase.auth.updateUser({ data: { macrotrack_custom_foods: next } })
      if (error) { setNutritionSource('Não foi possível excluir da sua conta: ' + error.message); return }
    } else {
      try { localStorage.setItem('macrotrack_custom_foods_guest', JSON.stringify(next)) }
      catch { setNutritionSource('Não foi possível excluir neste dispositivo.'); return }
    }
    setCustomFoods(next)
    if (customEditingId === id) { setCustomEditingId(null); setCustomFoodName(''); setCustomFoodCalories(''); setCustomFoodProtein(''); setCustomFoodCarbs(''); setCustomFoodFat('') }
    setNutritionSource('Alimento removido da biblioteca. Os registros anteriores foram mantidos.')
  }

  function updateGrams(value: string) {
    setGrams(value)
    const amount = Number(value)
    setPortion(value ? value + ' g' : '')
    if (!selectedFood || !Number.isFinite(amount) || amount < 0) return
    setCalories(String(Math.round(selectedFood.energy_kcal * amount / 100 * 10) / 10))
    setProtein(String(Math.round(selectedFood.protein_g * amount / 100 * 10) / 10))
    setCarbs(String(Math.round(selectedFood.carbohydrate_g * amount / 100 * 10) / 10))
    setFat(String(Math.round(selectedFood.lipids_g * amount / 100 * 10) / 10))
  }

  async function saveGoals() {
    const next = { calories: Math.max(1, Number(goalDraft.calories) || goals.calories), protein: Math.max(1, Number(goalDraft.protein) || goals.protein), carbs: Math.max(1, Number(goalDraft.carbs) || goals.carbs), fat: Math.max(1, Number(goalDraft.fat) || goals.fat) }
    if (user && supabase) {
      const { error } = await supabase.auth.updateUser({ data: { macrotrack_goals: next } })
      if (error) { setAuthMessage('Não foi possível salvar suas metas: ' + error.message); return }
    } else {
      try { localStorage.setItem('macrotrack_goals_guest', JSON.stringify(next)) }
      catch { setAuthMessage('Não foi possível salvar as metas neste dispositivo.'); return }
    }
    setMacroGoals(next); setGoalDraft(next); setProfileOpen(false); setAuthMessage('Metas atualizadas.')
  }

  function startAudioRecording() {
    setAiTranscript('')
    const speechWindow = window as Window & {
      SpeechRecognition?: BrowserSpeechRecognitionConstructor
      webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor
    }
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
    if (!Recognition) {
      setAuthMessage('A transcrição por voz não é compatível com este navegador. Use a aba Pesquisar.')
      return
    }
    try {
      const recognition = new Recognition()
      recognition.lang = 'pt-BR'
      recognition.continuous = false
      recognition.interimResults = false
      recognition.onresult = event => {
        const transcript = Array.from(event.results).map(result => result[0]?.transcript ?? '').join(' ').trim()
        if (!transcript) {
          setAuthMessage('Não foi possível reconhecer a fala. Tente novamente ou digite o alimento.')
          return
        }
        setAiTranscript(transcript)
        setName(transcript)
        setPortion('')
        setInputMode('search')
        setAuthMessage('Transcrição preenchida no campo de alimento. Confira e informe a quantidade e os valores nutricionais, ou pesquise o alimento na TACO.')
      }
      recognition.onerror = () => setAuthMessage('Não foi possível transcrever o áudio. Verifique a permissão do microfone ou use a aba Pesquisar.')
      recognition.onend = () => setIsRecording(false)
      speechRecognitionRef.current = recognition
      recognition.start()
      setIsRecording(true)
      setAuthMessage('O navegador está ouvindo. Fale o nome dos alimentos e as quantidades.')
    } catch {
      setIsRecording(false)
      setAuthMessage('Não foi possível iniciar a transcrição. Tente novamente.')
    }
  }

  function stopAudioRecording() {
    speechRecognitionRef.current?.stop()
    setIsRecording(false)
  }

  function resetForm() {
    setName(''); setPortion(''); setCalories('150'); setProtein('10'); setCarbs('18'); setFat('4')
    setPending(null); setEditingEntryId(null); setInputMode('search'); setSelectedFood(null); setGrams('100'); setFoodSearch(''); setCustomFoodSearch(''); setNutritionSource(''); setCustomFoodName(''); setCustomFoodCalories(''); setCustomFoodProtein(''); setCustomFoodCarbs(''); setCustomFoodFat(''); setAiTranscript(''); setPhotoName('')
  }

  function addFood() {
    if (!name.trim()) return
    const existing = editingEntryId ? entries.find(entry => entry.id === editingEntryId) : undefined
    const item: FoodEntry = {
      id: editingEntryId ?? crypto.randomUUID(), name: name.trim(), portion: portion.trim() || 'Porção não informada',
      calories: Number(calories) || 0, protein: Number(protein) || 0,
      carbs: Number(carbs) || 0, fat: Number(fat) || 0, meal,
      consumedAt: existing?.consumedAt ?? new Date(`${selectedDate}T${new Date().toTimeString().slice(0, 8)}`).toISOString(),
      updatedAt: new Date().toISOString(),
    }
    if (saveMode === 'confirm') setPending(item)
    else { setEntries(current => editingEntryId ? current.map(entry => entry.id === editingEntryId ? item : entry) : [...current, item]); setModalOpen(false); resetForm() }
  }

  function assignLegacyEntryDate(id: string) {
    const date = legacyDateDrafts[id]
    if (!date) return
    const consumedAt = new Date(`${date}T12:00:00`).toISOString()
    const updatedAt = new Date().toISOString()
    setEntries(current => current.map(item => item.id === id ? { ...item, consumedAt, updatedAt } : item))
    setLegacyDateDrafts(current => { const next = { ...current }; delete next[id]; return next })
  }

  function editDiaryFood(item: FoodEntry) {
    setEditingEntryId(item.id); setName(item.name); setPortion(item.portion); setCalories(String(item.calories)); setProtein(String(item.protein)); setCarbs(String(item.carbs)); setFat(String(item.fat)); setMeal(item.meal); setSelectedFood(null); setPending(null); setInputMode('search'); setModalOpen(true)
  }

  function confirmFood() {
    if (pending) setEntries(current => editingEntryId ? current.map(entry => entry.id === editingEntryId ? pending : entry) : [...current, pending])
    setModalOpen(false); resetForm()
  }


  function resetActivityForm() {
    setEditingActivityId(null)
    setActivityType('Musculação')
    setActivityTitle('')
    setActivityDate(localDateKey(new Date()))
    setActivityDuration('')
    setActivityCalories('')
    setActivityDistance('')
  }

  function startEditingActivity(entry: ActivityEntry) {
    if (entry.source !== 'manual') return
    setEditingActivityId(entry.id)
    setActivityType(entry.activityType)
    setActivityTitle(entry.title)
    setActivityDate(localDateKey(new Date(entry.occurredAt)))
    setActivityDuration(entry.durationSeconds == null ? '' : String(Math.round(entry.durationSeconds / 60)))
    setActivityCalories(entry.calories == null ? '' : String(entry.calories))
    setActivityDistance(entry.distanceMeters == null ? '' : String(entry.distanceMeters / 1000))
    setActivityMessage('Editando atividade manual.')
    document.getElementById('activity-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  async function addActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const minutes = Number(activityDuration)
    const kcal = activityCalories.trim() ? Number(activityCalories) : null
    const km = activityDistance.trim() ? Number(activityDistance) : null
    if (!activityTitle.trim() || !Number.isFinite(minutes) || minutes <= 0 ||
      (kcal !== null && (!Number.isFinite(kcal) || kcal < 0)) ||
      (km !== null && (!Number.isFinite(km) || km < 0))) {
      setActivityMessage('Informe uma descrição e duração válida. Calorias e distância são opcionais.')
      return
    }

    const existing = editingActivityId ? activities.find(item => item.id === editingActivityId) : null
    if (editingActivityId && (!existing || existing.source !== 'manual')) {
      setActivityMessage('Somente atividades manuais podem ser editadas.')
      resetActivityForm()
      return
    }

    const entry: ActivityEntry = {
      id: existing?.id ?? crypto.randomUUID(),
      source: 'manual',
      activityType,
      title: activityTitle.trim(),
      occurredAt: new Date(activityDate + 'T12:00:00').toISOString(),
      durationSeconds: Math.round(minutes * 60),
      calories: kcal,
      distanceMeters: km === null ? null : km * 1000,
      ...(existing?.metadata ? { metadata: existing.metadata } : {}),
    }
    setActivityBusy(true)
    setActivityMessage('')
    try {
      if (user) {
        const service = await import('./services/integrations')
        if (existing) await service.updateManualActivityEntry(entry)
        else await service.upsertActivityEntries([entry])
      } else {
        const next = existing
          ? activities.map(item => item.id === existing.id ? entry : item)
          : [entry, ...activities]
        localStorage.setItem('macrotrack_activities_guest', JSON.stringify(next))
      }
      setActivities(current => existing
        ? current.map(item => item.id === existing.id ? entry : item).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
        : [entry, ...current])
      resetActivityForm()
      setActivityMessage(existing ? 'Atividade atualizada.' : user ? 'Atividade salva na sua conta.' : 'Atividade salva neste dispositivo.')
    } catch (error) {
      setActivityMessage(error instanceof Error ? error.message : 'Não foi possível salvar a atividade.')
    } finally { setActivityBusy(false) }
  }

  async function removeActivity(entry: ActivityEntry) {
    if (entry.source !== 'manual') return
    if (!window.confirm('Deseja realmente excluir esta atividade manual?')) return
    setActivityBusy(true)
    setActivityMessage('')
    try {
      if (user) {
        const service = await import('./services/integrations')
        await service.deleteManualActivityEntry(entry.id)
      } else {
        const next = activities.filter(item => item.id !== entry.id)
        localStorage.setItem('macrotrack_activities_guest', JSON.stringify(next))
      }
      setActivities(current => current.filter(item => item.id !== entry.id))
      if (editingActivityId === entry.id) resetActivityForm()
      setActivityMessage('Atividade excluída.')
    } catch (error) {
      setActivityMessage(error instanceof Error ? error.message : 'Não foi possível excluir a atividade.')
    } finally { setActivityBusy(false) }
  }

  async function removeFood(id: string) {
    if (user) {
      try {
        const service = await import('./services/foodEntries')
        await service.markFoodEntryDeleted(id)
        setCloudStatus('Registro excluído e sincronização atualizada.')
      } catch (error) {
        setCloudStatus(error instanceof Error ? error.message : 'Não foi possível confirmar a exclusão na nuvem.')
        return
      }
    }
    setEntries(current => current.filter(item => item.id !== id))
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setAuthBusy(true); setAuthMessage('')
    try {
      if (authMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password })
        if (error) throw error
        setAuthMessage(data.session ? 'Conta criada e acesso iniciado.' : 'Cadastro recebido. Confira seu e-mail para confirmar a conta e depois entre.')
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
        setAuthMessage('Login realizado.')
      }
    } catch (error) { setAuthMessage(error instanceof Error ? error.message : 'Não foi possível autenticar.') }
    finally { setAuthBusy(false) }
  }

  async function registerPasskey() {
    if (!supabase || !user) return
    setAuthBusy(true)
    setAuthMessage('')
    try {
      const { data: registration, error: optionsError } = await supabase.auth.passkey.startRegistration()
      if (optionsError) throw optionsError
      if (!registration) throw new Error('Não foi possível iniciar o cadastro da Passkey.')

      const options = deserializePasskeyCreationOptions(registration.options)
      options.authenticatorSelection = {
        ...options.authenticatorSelection,
        authenticatorAttachment: 'platform',
        residentKey: 'required',
        requireResidentKey: true,
        userVerification: 'required',
      }
      ;(options as PublicKeyCredentialCreationOptions & { hints?: string[] }).hints = ['client-device']
      options.attestation = 'none'

      const credential = await navigator.credentials.create({ publicKey: options })
      if (!(credential instanceof PublicKeyCredential)) {
        throw new Error('O dispositivo não retornou uma credencial válida.')
      }

      const { data, error } = await supabase.auth.passkey.verifyRegistration({
        challengeId: registration.challenge_id,
        credential: serializePasskeyRegistration(credential),
      })
      if (error) throw error
      setAuthMessage(data?.friendly_name
        ? 'Passkey cadastrada com sucesso: ' + data.friendly_name + '.'
        : 'Passkey cadastrada com sucesso neste dispositivo.')
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Não foi possível cadastrar a Passkey.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function signInWithPasskey() {
    if (!supabase) return
    setAuthBusy(true)
    setAuthMessage('')
    try {
      const { data: authentication, error: optionsError } = await supabase.auth.passkey.startAuthentication()
      if (optionsError) throw optionsError
      if (!authentication) throw new Error('Não foi possível iniciar a autenticação por Passkey.')

      const options = deserializePasskeyRequestOptions(authentication.options)
      options.userVerification = 'required'
      ;(options as PublicKeyCredentialRequestOptions & { hints?: string[] }).hints = ['client-device']

      const credential = await navigator.credentials.get({ publicKey: options })
      if (!(credential instanceof PublicKeyCredential)) {
        throw new Error('Nenhuma Passkey válida foi selecionada.')
      }

      const { error } = await supabase.auth.passkey.verifyAuthentication({
        challengeId: authentication.challenge_id,
        credential: serializePasskeyAuthentication(credential),
      })
      if (error) throw error
      setAuthMessage('Acesso realizado com Passkey.')
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Não foi possível entrar com Passkey.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function signOut() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (error) setAuthMessage(error.message)
    else { setSyncUserId(null); setCloudStatus('Você saiu. Os dados desta conta permanecem separados.') }
  }

  const visibleEntries = dayEntries.filter(item => item.name.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className={dark ? 'app dark' : 'app light'}>
      <aside className="sidebar">
        <a className="brand" href="#"><span className="brand-mark"><Activity size={21} /></span><span>macro<span className="brand-accent">track</span></span></a>
        <div className="side-label">MENU PRINCIPAL</div>
        <nav className="nav-list" aria-label="Seções do MacroTrack">
          <button type="button" className={activeTab === "food" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("food")}><Utensils size={18} /> Alimentação</button>
          <button type="button" className={activeTab === "exercise" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("exercise")}><Dumbbell size={18} /> Exercícios</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="tip-card"><span className="tip-icon"><Leaf size={17} /></span><strong>Pequenos hábitos, grandes resultados.</strong><p>A consistência importa mais que a perfeição.</p></div>
          <button type="button" className="nav-item settings-button" onClick={() => { setGoalDraft(macroGoals); setProfileOpen(true) }}><Settings2 size={18} /> Configurações</button>
          <div className="profile"><div className="avatar">D</div><div><strong>Meu perfil</strong><small>Plano pessoal</small></div><ChevronDown size={16} /></div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand"><span className="brand-mark"><Activity size={19} /></span> macro<span className="brand-accent">track</span></div>
          <div className="date-label">{dateFromKey(selectedDate).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" }).toUpperCase()}</div>
          <div className="top-actions">
            <button className="icon-button" aria-label="Ajuda"><CircleHelp size={18} /></button><button className="secondary-button" onClick={() => { setGoalDraft(macroGoals); setProfileOpen(true) }}>Perfil e metas</button>
            <button className="icon-button" aria-label="Alternar tema" onClick={() => setDark(!dark)}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
            <div className="profile-menu-wrap">
              <button className="avatar small-avatar profile-trigger" aria-label="Abrir menu da conta" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen(value => !value)}>{user?.email?.charAt(0).toUpperCase() || 'D'}</button>
              {profileMenuOpen && <div className="profile-dropdown" role="menu">
                {user ? <>
                  <div className="profile-dropdown-account"><span className="profile-dropdown-avatar">{user.email?.charAt(0).toUpperCase() || 'D'}</span><div><strong>Conta conectada</strong><small>{user.email}</small></div></div>
                  <div className="profile-dropdown-status"><span className={syncUserId === user.id ? 'status-dot connected' : 'status-dot'} />{cloudStatus}</div>
                  <button role="menuitem" onClick={() => { setSyncAttempt(value => value + 1); setProfileMenuOpen(false) }}>Sincronizar agora</button>
                  <button role="menuitem" onClick={() => { setProfileMenuOpen(false); void registerPasskey() }} disabled={authBusy}>{authBusy ? 'Aguarde...' : 'Cadastrar biometria'}</button>
                  <button role="menuitem" className="profile-dropdown-logout" onClick={() => { setProfileMenuOpen(false); void signOut() }}>Sair da conta</button>
                </> : <div className="profile-dropdown-guest"><strong>Modo visitante</strong><small>Entre na sua conta para sincronizar seus dados.</small></div>}
              </div>}
            </div>
          </div>
        </header>

        {!user && <section className="account-panel card">
          <div className="account-content">
            <div><strong>Sincronize seus dados com segurança</strong><p>Entre ou crie uma conta para manter seu diário disponível em outros dispositivos.</p></div>
            {isSupabaseConfigured && <form className="auth-form" onSubmit={submitAuth}>
              <input type="email" autoComplete="email" required placeholder="Seu e-mail" value={email} onChange={event => setEmail(event.target.value)} />
              <input type="password" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} minLength={6} required placeholder="Senha, mínimo de 6 caracteres" value={password} onChange={event => setPassword(event.target.value)} />
              <button className="primary-button" disabled={authBusy}>{authBusy ? 'Aguarde...' : authMode === 'login' ? 'Entrar' : 'Criar conta'}</button>
              {authMode === 'login' && <button type="button" className="secondary-button" onClick={() => void signInWithPasskey()} disabled={authBusy}>Entrar com biometria</button>}
              <button type="button" className="text-button" onClick={() => { setAuthMode(authMode === 'login' ? 'signup' : 'login'); setAuthMessage('') }}>{authMode === 'login' ? 'Ainda não tem conta? Cadastre-se' : 'Já tem conta? Entrar'}</button>
            </form>}
          </div>
          {authMessage && <p className="auth-message" role="status">{authMessage}</p>}
        </section>}
        {activeTab === 'food' ? (
          <>
        <section className="welcome">
          <div><div className="eyebrow">SEU RESUMO DIÁRIO</div><h1>Seu dia, <span>em equilíbrio.</span></h1><p>Acompanhe sua alimentação e mantenha o foco nos seus objetivos.</p></div>
          <div className="streak"><span className="streak-icon"><Flame size={19} /></span><div><strong>3 dias</strong><small>de consistência</small></div></div>
        </section>

        <section className="summary-grid" id="resumo">
          <article className="card calorie-card">
            <div className="card-heading"><span>Calorias consumidas</span><span className="metric-icon orange"><Flame size={17} /></span></div>
            <div className="calorie-number">{number(totals.calories)} <small>kcal</small></div>
            <div className="progress-track"><div className="progress-fill" style={{ width: progress + '%' }} /></div>
            <div className="progress-meta"><span>{number(remaining)} kcal restantes</span><span>Meta: {number(macroGoals.calories)}</span></div>
            <div className="calorie-foot"><span><ArrowUpRight size={15} /> {Math.round(progress)}% da meta diária</span><span>Hoje</span></div>
          </article>
          <article className="card macro-card">
            <div className="card-heading"><span>Macronutrientes</span><span className="metric-icon green"><Apple size={17} /></span></div>
            <div className="macro-list">
              <MacroLine label="Proteínas" value={totals.protein} goal={macroGoals.protein} color="purple" />
              <MacroLine label="Carboidratos" value={totals.carbs} goal={macroGoals.carbs} color="blue" />
              <MacroLine label="Gorduras" value={totals.fat} goal={macroGoals.fat} color="yellow" />
            </div>
          </article>
        </section>

        <section className="dashboard-section" aria-labelledby="dashboard-title">
          <div className="dashboard-heading">
            <div><div className="eyebrow">EVOLUÇÃO DO PERFIL</div><h2 id="dashboard-title">Dashboard de métricas</h2><p>{formatRange(periodData.start, periodData.end)}</p></div>
            <div className="period-switch" role="group" aria-label="Período do dashboard">
              <button className={dashboardPeriod === 'week' ? 'selected' : ''} onClick={() => setDashboardPeriod('week')}>Semana</button>
              <button className={dashboardPeriod === 'month' ? 'selected' : ''} onClick={() => setDashboardPeriod('month')}>Mês</button>
              <button className={dashboardPeriod === 'custom' ? 'selected' : ''} onClick={() => setDashboardPeriod('custom')}>Personalizado</button>
            </div>
          </div>
          {dashboardPeriod === 'custom' && <div className="dashboard-custom-range">
            <label>De <input type="date" value={customStartDate} max={customEndDate} onChange={event => setCustomStartDate(event.target.value)} /></label>
            <label>Até <input type="date" value={customEndDate} min={customStartDate} onChange={event => setCustomEndDate(event.target.value)} /></label>
          </div>}
          <div className="metric-summary-grid">
            <MetricSummary label="Calorias dentro da meta" value={achievedDays.calories} total={achievedDays.tracked} detail={number(macroGoals.calories * 0.9) + ' a ' + number(macroGoals.calories * 1.1) + ' kcal por dia'} />
            <MetricSummary label="Proteína mínima atingida" value={achievedDays.protein} total={achievedDays.tracked} detail={'Pelo menos ' + number(macroGoals.protein * 0.9) + ' g por dia'} />
            <MetricSummary label="Carboidratos mínimos atingidos" value={achievedDays.carbs} total={achievedDays.tracked} detail={'Pelo menos ' + number(macroGoals.carbs * 0.9) + ' g por dia'} />
            <MetricSummary label="Gorduras mínimas atingidas" value={achievedDays.fat} total={achievedDays.tracked} detail={'Pelo menos ' + number(macroGoals.fat * 0.9) + ' g por dia'} />
          </div>
          <div className="dashboard-export">
            <div><strong>Exportar seus dados</strong><small>Inclui suas metas, resumo diário e alimentos registrados no período.</small></div>
            <div><button type="button" className="secondary-button" onClick={() => downloadPeriodExport('csv')}>Exportar CSV</button><button type="button" className="secondary-button" onClick={() => downloadPeriodExport('json')}>Exportar JSON para IA</button></div>
          </div>
          <article className="card history-card">
            <div className="history-card-heading"><div><strong>Consumo de calorias</strong><small>Comparação diária com sua meta</small></div><span>{achievedDays.tracked}/{periodData.rows.length} dias registrados</span></div>
            <div className="history-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={periodData.rows} margin={{ top: 12, right: 8, left: -18, bottom: 2 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} interval={dashboardPeriod === 'week' ? 0 : 'preserveStartEnd'} />
                  <YAxis tick={{ fill: 'var(--muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(value) => [`${number(Number(value))} kcal`, 'Consumo']} labelFormatter={(label) => `Dia ${label}`} contentStyle={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)' }} />
                  <ReferenceLine y={macroGoals.calories} stroke="var(--muted)" strokeDasharray="5 4" />
                  <Bar dataKey="calories" name="Calorias" fill="var(--accent)" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="history-legend"><span><i /> Meta diária: {number(macroGoals.calories)} kcal</span><span>Os dias sem registros aparecem zerados, não como metas perdidas.</span></div>
          </article>
          <div className="history-calendar">
            <div className="history-calendar-heading"><strong>Consistência por dia</strong><small>Selecione uma data para consultar o diário.</small></div>
            <div className="history-day-grid">
              {periodData.rows.map(day => <button type="button" key={day.date} className={`history-day ${day.hasData ? 'has-data' : 'no-data'} ${day.date === selectedDate ? 'current' : ''}`} onClick={() => setSelectedDate(day.date)} title={formatDate(day.date)}>
                <span>{day.label}</span><strong>{day.hasData ? '●' : '·'}</strong>
              </button>)}
            </div>
          </div>
          {undatedEntries.length > 0 && <p className="undated-note">{undatedEntries.length} registros antigos não possuem data salva. Eles foram preservados, mas não entram nas métricas históricas até que uma data seja atribuída.</p>}
        </section>

        <section className="section-heading" id="metas"><div><div className="eyebrow">ACOMPANHAMENTO</div><h2>Seu diário alimentar</h2></div><button className="primary-button" onClick={() => setModalOpen(true)}><Plus size={17} /> Adicionar alimento</button></section>

        <section className="diary card">
          <div className="diary-toolbar"><div className="diary-date"><strong>{selectedDate === localDateKey(new Date()) ? "Hoje" : formatDate(selectedDate)}</strong><input aria-label="Selecionar data do diário" type="date" value={selectedDate} onChange={event => setSelectedDate(event.target.value)} /></div><label className="search-box"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar no diário" /></label></div>
          {undatedEntries.length > 0 && <div className="undated-entry-notice"><div><strong>{undatedEntries.length} {undatedEntries.length === 1 ? 'registro antigo sem data' : 'registros antigos sem data'}</strong><small>Escolha a data real de consumo para incluir esses itens no histórico e nos relatórios.</small></div><div className="undated-entry-list">{undatedEntries.map(item => <div className="undated-entry-row" key={item.id}><span>{item.name}</span><div><input aria-label={'Data de consumo de ' + item.name} type="date" value={legacyDateDrafts[item.id] ?? ''} onChange={event => setLegacyDateDrafts(current => ({ ...current, [item.id]: event.target.value }))} /><button type="button" className="secondary-button" disabled={!legacyDateDrafts[item.id]} onClick={() => assignLegacyEntryDate(item.id)}>Salvar data</button></div></div>)}</div></div>}
          {mealTypes.map(type => {
            const group = visibleEntries.filter(item => item.meal === type)
            const mealCalories = group.reduce((sum, item) => sum + item.calories, 0)
            return <div className="meal-group" key={type}>
              <div className="meal-heading"><div className="meal-title"><span className="meal-dot" /> <strong>{type}</strong><small>{group.length} {group.length === 1 ? 'item' : 'itens'}</small></div><strong>{number(mealCalories)} kcal</strong></div>
              {group.length ? group.map(item => <div className="food-row" key={item.id}><div className="food-symbol"><Apple size={17} /></div><div className="food-info"><strong>{item.name}</strong><small>{item.portion}</small></div><div className="food-macros"><span>{decimal(item.protein)}g <small>prot.</small></span><span>{decimal(item.carbs)}g <small>carb.</small></span><span>{decimal(item.fat)}g <small>gord.</small></span></div><strong className="food-calories">{number(item.calories)} <small>kcal</small></strong><button type="button" className="remove-button" onClick={() => editDiaryFood(item)} aria-label={'Editar ' + item.name}><Pencil size={15} /></button><button type="button" className="remove-button" onClick={() => removeFood(item.id)} aria-label={'Remover ' + item.name}><Trash2 size={15} /></button></div>) : <div className="empty-meal">Nenhum alimento registrado nesta refeição.</div>}
              <button className="add-meal" onClick={() => { setMeal(type); setInputMode('search'); setModalOpen(true) }}><Plus size={14} /> Adicionar alimento</button>
            </div>
          })}
          <div className="diary-total"><span>Total do dia, {formatDate(selectedDate)}</span><strong>{number(totals.calories)} kcal</strong></div>
        </section>

          </>
        ) : (
          <>
        <section className="exercise-dashboard">
          <div className="dashboard-heading">
            <div><div className="eyebrow">VISÃO GERAL</div><h2>Dashboard de exercícios</h2><p>{formatRange(periodData.start, periodData.end)}. Dados manuais e importados disponíveis no histórico.</p></div>
            <div className="period-switch" role="group" aria-label="Período do dashboard de exercícios">
              <button type="button" className={dashboardPeriod === 'week' ? 'selected' : ''} onClick={() => setDashboardPeriod('week')}>Semana</button>
              <button type="button" className={dashboardPeriod === 'month' ? 'selected' : ''} onClick={() => setDashboardPeriod('month')}>Mês</button>
              <button type="button" className={dashboardPeriod === 'custom' ? 'selected' : ''} onClick={() => setDashboardPeriod('custom')}>Personalizado</button>
            </div>
          </div>
          {dashboardPeriod === 'custom' && <div className="dashboard-custom-range">
            <label>De <input type="date" value={customStartDate} max={customEndDate} onChange={event => setCustomStartDate(event.target.value)} /></label>
            <label>Até <input type="date" value={customEndDate} min={customStartDate} onChange={event => setCustomEndDate(event.target.value)} /></label>
          </div>}
          <div className="metric-summary-grid exercise-metric-grid">
            <article className="card metric-summary"><span>Atividades realizadas</span><strong>{activityPeriodData.total}</strong><small>{activityPeriodData.manual} manuais, {activityPeriodData.imported} importadas</small></article>
            <article className="card metric-summary"><span>Dias com atividade</span><strong>{activityPeriodData.activeDays} <em>dias</em></strong><small>Frequência no período selecionado</small></article>
            <article className="card metric-summary"><span>Tempo de atividade</span><strong>{number(activityPeriodData.minutes)} <em>min</em></strong><small>{decimal(activityPeriodData.minutes / 60)} horas acumuladas</small></article>
            <article className="card metric-summary"><span>Calorias registradas</span><strong>{number(activityPeriodData.calories)} <em>kcal</em></strong><small>Somente atividades com calorias informadas</small></article>
          </div>
          <article className="card history-card exercise-history-card">
            <div className="history-card-heading"><div><strong>Duração das atividades</strong><small>Minutos registrados por dia no período</small></div><span>{activityPeriodData.total} atividades</span></div>
            {activityPeriodData.total > 0 ? <div className="history-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activityPeriodData.rows} margin={{ top: 12, right: 8, left: -18, bottom: 2 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} interval={dashboardPeriod === 'week' ? 0 : 'preserveStartEnd'} />
                  <YAxis tick={{ fill: 'var(--muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(value) => [`${number(Number(value))} min`, 'Duração']} labelFormatter={(label) => `Dia ${label}`} contentStyle={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)' }} />
                  <Bar dataKey="minutes" name="Duração" fill="var(--accent)" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div> : <div className="activity-empty">Nenhuma atividade registrada neste período. Registre uma atividade para começar a acompanhar sua evolução.</div>}
            <div className="history-legend"><span>{activityPeriodData.activeDays} de {activityPeriodData.rows.length} dias com atividade</span><span>Atividades sem duração informada não acrescentam minutos ao gráfico.</span></div>
          </article>
        </section>

        <section className="activity-section" id="atividades">
          <div className="section-heading activity-heading"><div><div className="eyebrow">MOVIMENTO E TREINOS</div><h2>Atividades físicas</h2></div><span className="activity-count">{activities.length} atividades</span></div>
          <div className="activity-layout">
            <form id="activity-form" className="card activity-form" onSubmit={addActivity}>
              <strong>{editingActivityId ? 'Editar atividade' : 'Registrar atividade'}</strong>
              <p>Adicione treinos, caminhadas e outras atividades manualmente.</p>
              <div className="activity-fields">
                <label>Tipo<select value={activityType} onChange={event => setActivityType(event.target.value)}><option>Musculação</option><option>Caminhada</option><option>Corrida</option><option>Ciclismo</option><option>Natação</option><option>Esporte</option><option>Outro</option></select></label>
                <label>Descrição<input value={activityTitle} onChange={event => setActivityTitle(event.target.value)} placeholder="Ex.: Treino de peito e tríceps" required /></label>
                <div className="activity-field-row"><label>Data<input type="date" value={activityDate} onChange={event => setActivityDate(event.target.value)} required /></label><label>Duração (min)<input type="number" min="1" step="1" value={activityDuration} onChange={event => setActivityDuration(event.target.value)} placeholder="60" required /></label></div>
                <div className="activity-field-row"><label>Calorias gastas, opcional<input type="number" min="0" step="1" value={activityCalories} onChange={event => setActivityCalories(event.target.value)} placeholder="kcal" /></label><label>Distância em km, opcional<input type="number" min="0" step="0.01" value={activityDistance} onChange={event => setActivityDistance(event.target.value)} placeholder="km" /></label></div>
              </div>
              <div className="activity-form-actions">
                <button className="primary-button" type="submit" disabled={activityBusy}>{activityBusy ? 'Salvando...' : editingActivityId ? 'Salvar alterações' : 'Salvar atividade'}</button>
                {editingActivityId && <button type="button" className="secondary-button" disabled={activityBusy} onClick={resetActivityForm}>Cancelar edição</button>}
              </div>
              {activityMessage && <small className="activity-message" role="status">{activityMessage}</small>}
            </form>
            <div className="card activity-history">
              <div className="activity-history-heading"><strong>Histórico recente</strong><small>Registros manuais e sincronizados</small></div>
              {activities.length ? <div className="activity-list">{activities.slice(0, 8).map(item => <div className="activity-item" key={item.id}><span className="activity-symbol">{item.activityType.toLowerCase().includes('caminhada') || item.activityType.toLowerCase().includes('corrida') ? <Footprints size={17} /> : <Dumbbell size={17} />}</span><div className="activity-item-info"><strong>{item.title}</strong><small>{item.activityType} · {new Date(item.occurredAt).toLocaleDateString('pt-BR')} · {Math.round((item.durationSeconds ?? 0) / 60)} min</small></div><span className="activity-source">{item.source === 'manual' ? 'Manual' : item.source}</span>{item.source === 'manual' && <div className="activity-actions"><button type="button" className="activity-action-button" aria-label={'Editar ' + item.title} title="Editar atividade" disabled={activityBusy} onClick={() => startEditingActivity(item)}><Pencil size={14} /></button><button type="button" className="activity-action-button danger" aria-label={'Excluir ' + item.title} title="Excluir atividade" disabled={activityBusy} onClick={() => void removeActivity(item)}><Trash2 size={14} /></button></div>}</div>)}</div> : <div className="activity-empty">Nenhuma atividade registrada ainda.</div>}
            </div>
          </div>
          <div className="integration-panel">
            <div className="integration-heading"><div><strong>Integrações</strong><small>Conexões disponíveis e planejadas</small></div><span>Sem autorização externa configurada</span></div>
            <div className="integration-grid">
              {[{ id: 'hevy', name: 'Hevy', detail: 'Treinos e exercícios', icon: <Dumbbell size={18} /> }, { id: 'wellhub', name: 'Wellhub', detail: 'Check-ins e atividades', icon: <Activity size={18} /> }, { id: 'health_connect', name: 'Health Connect', detail: 'Dados de saúde Android', icon: <Watch size={18} /> }, { id: 'apple_health', name: 'Apple Health', detail: 'Dados de saúde iPhone', icon: <AppleIcon size={18} /> }].map(provider => {
                const connection = integrationConnections.find(item => item.provider === provider.id)
                const connected = connection?.status === 'connected'
                return <div className="integration-item" key={provider.id}><span className="integration-icon">{provider.icon}</span><div><strong>{provider.name}</strong><small>{provider.detail}</small></div>{provider.id === 'hevy' ? <span className={connected ? 'integration-status connected' : 'integration-status'}>{connected ? 'Conectado' : 'Aguardando configuração'}</span> : <span className={connected ? 'integration-status connected' : 'integration-status'}>{connected ? 'Conectado' : 'Em preparação'}</span>}</div>
              })}
            </div>
            
            <p className="integration-note">A integração Hevy está em avaliação. Quando liberada, será somente para leitura de treinos. O MacroTrack não terá permissão para criar ou editar treinos no Hevy.</p>
          </div>
        </section>


          </>
        )}
        <footer className="footer-note">{!storageReady ? "Carregando seu diário..." : storageAvailable ? user ? cloudStatus + " Seus registros também ficam disponíveis offline neste dispositivo." : "Seus registros são salvos neste dispositivo e continuam disponíveis offline. Entre para ativar a sincronização na nuvem." : "Não foi possível acessar o armazenamento local. Seus registros podem não ser mantidos após fechar o app."} Confira as informações nutricionais antes de tomar decisões alimentares.</footer>
      </main>

      {profileOpen && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setProfileOpen(false) }}>
        <section className="modal profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title">
          <div className="modal-header"><div><div className="eyebrow">CONFIGURAÇÕES PESSOAIS</div><h2 id="profile-title">Meu perfil e metas</h2></div><button className="icon-button" onClick={() => setProfileOpen(false)} aria-label="Fechar"><X size={20} /></button></div>
          <p className="profile-description">Defina seus objetivos diários. As metas ficam vinculadas à sua conta quando você está conectado.</p>
          <div className="form-fields goal-fields">
            <label>Calorias diárias (kcal)<input type="number" min="1" value={goalDraft.calories} onChange={event => setGoalDraft(current => ({ ...current, calories: Number(event.target.value) }))} /></label>
            <label>Proteínas (g)<input type="number" min="1" value={goalDraft.protein} onChange={event => setGoalDraft(current => ({ ...current, protein: Number(event.target.value) }))} /></label>
            <label>Carboidratos (g)<input type="number" min="1" value={goalDraft.carbs} onChange={event => setGoalDraft(current => ({ ...current, carbs: Number(event.target.value) }))} /></label>
            <label>Gorduras (g)<input type="number" min="1" value={goalDraft.fat} onChange={event => setGoalDraft(current => ({ ...current, fat: Number(event.target.value) }))} /></label>
          </div>
          <div className="modal-actions"><button className="secondary-button" onClick={() => setProfileOpen(false)}>Cancelar</button><button className="primary-button" onClick={() => void saveGoals()}>Salvar metas</button></div>
        </section>
      </div>}
      {modalOpen && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { setModalOpen(false); resetForm() } }}>
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div className="modal-header"><div><div className="eyebrow">DIÁRIO ALIMENTAR</div><h2 id="modal-title">{editingEntryId ? 'Editar alimento registrado' : 'Adicionar alimento'}</h2></div><button className="icon-button" onClick={() => { setModalOpen(false); resetForm() }} aria-label="Fechar"><X size={20} /></button></div>
          <div className="mode-tabs">
            <button className={inputMode === 'search' ? 'selected' : ''} onClick={() => setInputMode('search')}><Search size={15} /> Pesquisar</button>
            <button className={inputMode === 'library' ? 'selected' : ''} onClick={() => setInputMode('library')}><Utensils size={15} /> Meus alimentos</button>
            <button className={inputMode === 'audio' ? 'selected' : ''} onClick={() => setInputMode('audio')}><AudioLines size={15} /> Áudio</button>
            <button className={inputMode === 'photo' ? 'selected' : ''} onClick={() => setInputMode('photo')}><Camera size={15} /> Foto</button>
          </div>
          {inputMode === 'audio' || inputMode === 'photo' ? <div className="upload-panel"><div className="upload-icon">{inputMode === 'audio' ? <AudioLines size={25} /> : <Camera size={25} />}</div><strong>{inputMode === 'audio' ? 'Registre sua refeição falando' : 'Use uma foto como referência'}</strong><p>{inputMode === 'audio' ? 'A transcrição usa o recurso de reconhecimento de voz do navegador, quando disponível. Ela preenche o campo de alimento, mas não calcula os macros automaticamente.' : 'A foto fica apenas como referência visual. Sem serviço de IA pago, o aplicativo não identifica os alimentos automaticamente. Use Pesquisar ou Meus alimentos para registrar a refeição.'}</p>{inputMode === 'audio' && <button type="button" className={isRecording ? 'record-button recording' : 'primary-button'} onClick={() => isRecording ? stopAudioRecording() : startAudioRecording()}>{isRecording ? 'Parar de ouvir' : 'Falar alimento'}</button>}{inputMode === 'photo' && <label className="secondary-button">Selecionar foto<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => { const file = event.target.files?.[0]; if (file) setPhotoName(file.name); event.currentTarget.value = '' }} /></label>}{photoName && <div className="notice">Foto selecionada: {photoName}. Use as abas Pesquisar ou Meus alimentos para registrar os alimentos e conferir os macros.</div>}{aiTranscript && <div className="notice"><strong>Texto reconhecido:</strong> {aiTranscript}</div>}<div className="notice">Nenhuma chamada à API paga é feita por esses recursos. O reconhecimento de voz depende do suporte e das condições do navegador.</div></div> : <div className="form-fields">
            {inputMode === 'search' && <div className="catalog-panel">
              <label>Pesquisar alimentos<input value={foodSearch} onChange={event => setFoodSearch(event.target.value)} placeholder="Ex.: sojinha, arroz branco, frango, banana" /></label>
              {customFoods.filter(food => food.name.toLowerCase().includes(foodSearch.toLowerCase())).length > 0 && <>
                <div className="eyebrow">MEUS ALIMENTOS</div>
                <div className="catalog-results">{customFoods.filter(food => food.name.toLowerCase().includes(foodSearch.toLowerCase())).map(food => <div className="custom-food-item" key={'custom-' + food.id}>
                  <button type="button" className="custom-food-select" onClick={() => selectCustomFood(food)}><strong>{food.name}</strong><small>{decimal(food.calories)} kcal · P {decimal(food.protein)} g · C {decimal(food.carbs)} g · G {decimal(food.fat)} g por 100 g</small></button>
                  <span className="custom-food-origin">Adicionado por você</span>
                </div>)}</div>
              </>}
              <div className="eyebrow">TABELA TACO</div>
              <div className="catalog-results">{catalogLoading && <small>Carregando base de alimentos...</small>}
                {foodCatalog.filter(food => food.description.toLowerCase().includes(foodSearch.toLowerCase())).slice(0, 8).map(food => <button type="button" key={food.id} onClick={() => void selectCatalogFood(food.id)}><strong>{food.description}</strong><small>{food.category}</small></button>)}
                {!catalogLoading && foodSearch && foodCatalog.filter(food => food.description.toLowerCase().includes(foodSearch.toLowerCase())).length === 0 && <small>Nenhum alimento correspondente na Tabela TACO.</small>}
                {!catalogLoading && !foodSearch && <small>Digite para pesquisar na Tabela TACO. Seus alimentos cadastrados aparecem acima.</small>}
              </div>
              {nutritionSource && <div className="notice">{nutritionSource}</div>}
            </div>}
            {inputMode === 'library' && <div className="catalog-panel">
              <div className="custom-food-library">
                <strong>Meus alimentos</strong>
                <small>Alimentos cadastrados por você, salvos para reutilizar. Os valores nutricionais são informados por 100 g.</small>
                {customFoods.length > 0 ? <>
                  <label>Buscar nos meus alimentos<input value={customFoodSearch} onChange={event => setCustomFoodSearch(event.target.value)} placeholder="Ex.: sojinha" /></label>
                  <div className="catalog-results">{customFoods.filter(food => food.name.toLowerCase().includes(customFoodSearch.toLowerCase())).map(food => <div className="custom-food-item" key={food.id}><button type="button" className="custom-food-select" onClick={() => selectCustomFood(food)}><strong>{food.name}</strong><small>{decimal(food.calories)} kcal · P {decimal(food.protein)} g · C {decimal(food.carbs)} g · G {decimal(food.fat)} g por 100 g</small></button><div className="custom-food-actions"><button type="button" className="text-button" onClick={() => editCustomFood(food)} aria-label={'Editar ' + food.name}><Pencil size={14} /> Editar</button><button type="button" className="text-button" onClick={() => void deleteCustomFood(food.id)} aria-label={'Excluir ' + food.name}><Trash2 size={14} /> Excluir</button></div></div>)}
                    {customFoods.every(food => !food.name.toLowerCase().includes(customFoodSearch.toLowerCase())) && <small>Nenhum alimento próprio encontrado.</small>}
                  </div>
                </> : <small>Você ainda não cadastrou alimentos próprios.</small>}
                <div className="custom-food-form">
                  <strong>{customEditingId ? 'Editar alimento da biblioteca' : 'Cadastrar novo alimento'}</strong>
                  <label>Nome<input value={customFoodName} onChange={event => setCustomFoodName(event.target.value)} placeholder="Ex.: Proteína texturizada de soja" /></label>
                  <small>Informe os valores do rótulo ou da sua referência para 100 g.</small>
                  <div className="field-row four-fields">
                    <label>Calorias<input type="number" min="0" step="0.1" value={customFoodCalories} onChange={event => setCustomFoodCalories(event.target.value)} placeholder="kcal" /></label>
                    <label>Proteínas<input type="number" min="0" step="0.1" value={customFoodProtein} onChange={event => setCustomFoodProtein(event.target.value)} placeholder="g" /></label>
                    <label>Carboidratos<input type="number" min="0" step="0.1" value={customFoodCarbs} onChange={event => setCustomFoodCarbs(event.target.value)} placeholder="g" /></label>
                    <label>Gorduras<input type="number" min="0" step="0.1" value={customFoodFat} onChange={event => setCustomFoodFat(event.target.value)} placeholder="g" /></label>
                  </div>
                  <div className="custom-food-form-actions"><button type="button" className="secondary-button" onClick={() => { setCustomEditingId(null); setCustomFoodName(''); setCustomFoodCalories(''); setCustomFoodProtein(''); setCustomFoodCarbs(''); setCustomFoodFat('') }}>Cancelar</button><button type="button" className="secondary-button" onClick={() => void saveCustomFood()} disabled={!customFoodName.trim() || customFoodCalories.trim() === ''}>{customEditingId ? 'Salvar alterações' : 'Salvar na minha biblioteca'}</button></div>
                </div>
              </div>
              {nutritionSource && <div className="notice">{nutritionSource}</div>}
            </div>}
            <label>Nome do alimento<input value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: Peito de frango grelhado" autoFocus /></label>
            <div className="field-row"><label>{selectedFood ? 'Quantidade (porções de 100 g)' : 'Quantidade / porção'}<input type={selectedFood ? 'number' : 'text'} min={selectedFood ? '0.1' : undefined} step={selectedFood ? '0.1' : undefined} value={selectedFood ? (grams ? String(Number(grams) / 100) : '') : portion} onChange={event => selectedFood ? updateGrams(event.target.value === '' ? '' : String(Number(event.target.value) * 100)) : setPortion(event.target.value)} placeholder={selectedFood ? 'Ex.: 2' : 'Ex.: 1 unidade, 2 fatias'} /></label><label>Refeição<select value={meal} onChange={event => setMeal(event.target.value as MealType)}>{mealTypes.map(item => <option key={item}>{item}</option>)}</select></label></div>
            {selectedFood && <div className="notice">Valores estimados a partir da TACO, referência de 100 g, recalculados para a quantidade informada. Os campos abaixo continuam editáveis.</div>}<div className="nutrition-label">INFORMAÇÕES NUTRICIONAIS, EDITE SE NECESSÁRIO</div>
            <div className="field-row four-fields"><label>Calorias (kcal)<input type="number" min="0" value={calories} onChange={event => setCalories(event.target.value)} /></label><label>Proteínas (g)<input type="number" min="0" value={protein} onChange={event => setProtein(event.target.value)} /></label><label>Carboidratos (g)<input type="number" min="0" value={carbs} onChange={event => setCarbs(event.target.value)} /></label><label>Gorduras (g)<input type="number" min="0" value={fat} onChange={event => setFat(event.target.value)} /></label></div>
          </div>}
          <div className="save-preference"><div><strong>Como deseja registrar?</strong><small>Você pode alterar essa opção quando quiser.</small></div><div className="save-options"><button className={saveMode === 'confirm' ? 'chosen' : ''} onClick={() => setSaveMode('confirm')}><Check size={14} /> Confirmar antes</button><button className={saveMode === 'automatic' ? 'chosen' : ''} onClick={() => setSaveMode('automatic')}><ArrowUpRight size={14} /> Automático</button></div></div>
          {pending && <div className="pending-review"><strong>Confira antes de salvar</strong><span>{pending.name}, {pending.portion}</span><span>{pending.calories} kcal · {pending.protein}g proteínas · {pending.carbs}g carboidratos · {pending.fat}g gorduras</span><button className="primary-button full-button" onClick={confirmFood}><Check size={16} /> Confirmar registro</button></div>}
          {!pending && <div className="modal-actions"><button className="secondary-button" onClick={() => { setModalOpen(false); resetForm() }}>Cancelar</button>{(inputMode === 'search' || inputMode === 'library') && <button className="primary-button" onClick={addFood} disabled={!name.trim()}><Plus size={16} /> Adicionar ao diário</button>}</div>}
        </section>
      </div>}
    </div>
  )
}

function MetricSummary({ label, value, total, detail }: { label: string; value: number; total: number; detail: string }) {
  const missed = Math.max(total - value, 0)
  return <article className="card metric-summary">
    <span>{label}</span>
    <strong>{value}<em>/{total} dias avaliados</em></strong>
    <small>{detail}</small>
    <small>{missed} {missed === 1 ? 'dia fora do critério' : 'dias fora do critério'}</small>
  </article>
}

function MacroLine({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
  return <div className="macro-line"><div className="macro-line-label"><span>{label}</span><strong>{number(value)} <small>/ {number(goal)} g</small></strong></div><div className="progress-track"><div className={'progress-fill ' + color} style={{ width: Math.min(value / goal * 100, 100) + '%' }} /></div></div>
}

export default App
