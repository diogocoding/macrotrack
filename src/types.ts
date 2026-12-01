export type MealType = 'Café da manhã' | 'Almoço' | 'Lanche' | 'Jantar'

export interface FoodEntry {
  id: string
  name: string
  portion: string
  calories: number
  protein: number
  carbs: number
  fat: number
  meal: MealType
  consumedAt?: string | null
  updatedAt?: string | null
}

export interface NutritionTotals {
  calories: number
  protein: number
  carbs: number
  fat: number
}


export type ActivitySource = 'manual' | 'hevy' | 'wellhub' | 'health_connect' | 'apple_health'

export interface ActivityEntry {
  id: string
  source: ActivitySource
  externalId?: string | null
  activityType: string
  title: string
  occurredAt: string
  durationSeconds?: number | null
  distanceMeters?: number | null
  calories?: number | null
  steps?: number | null
  volumeKg?: number | null
  metadata?: Record<string, unknown>
}

export interface IntegrationConnection {
  id: string
  provider: Exclude<ActivitySource, 'manual'>
  status: 'connected' | 'disconnected' | 'pending' | 'error'
  accountLabel?: string | null
  connectedAt?: string | null
  lastSyncAt?: string | null
}
