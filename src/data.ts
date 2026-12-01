import type { FoodEntry, MealType } from './types'

export const initialEntries: FoodEntry[] = [
  { id: '1', name: 'Ovos mexidos', portion: '2 unidades', calories: 180, protein: 13, carbs: 2, fat: 13, meal: 'Café da manhã' },
  { id: '2', name: 'Pão integral', portion: '2 fatias', calories: 140, protein: 6, carbs: 24, fat: 2, meal: 'Café da manhã' },
  { id: '3', name: 'Arroz branco', portion: '150 g', calories: 195, protein: 4, carbs: 42, fat: 0, meal: 'Almoço' },
  { id: '4', name: 'Peito de frango grelhado', portion: '120 g', calories: 198, protein: 37, carbs: 0, fat: 4, meal: 'Almoço' },
  { id: '5', name: 'Banana', portion: '1 unidade média', calories: 90, protein: 1, carbs: 23, fat: 0, meal: 'Lanche' },
]

export const mealTypes: MealType[] = ['Café da manhã', 'Almoço', 'Lanche', 'Jantar']

export const goals = {
  calories: 2200,
  protein: 140,
  carbs: 250,
  fat: 70,
}
