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
}

export interface NutritionTotals {
  calories: number
  protein: number
  carbs: number
  fat: number
}
