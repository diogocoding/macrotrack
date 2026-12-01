import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

type ChartPoint = { label: string; calories?: number; minutes?: number }
type Props = {
  data: ChartPoint[]
  dataKey: 'calories' | 'minutes'
  unit: 'kcal' | 'min'
  label: string
  interval: number | 'preserveStartEnd'
  goal?: number
}

const number = (value: number) => Math.round(value).toLocaleString('pt-BR')

export default function DailyBarChart({ data, dataKey, unit, label, interval, goal }: Props) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 12, right: 8, left: -18, bottom: 2 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} interval={interval} />
        <YAxis tick={{ fill: 'var(--muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
        <Tooltip formatter={(value) => [`${number(Number(value))} ${unit}`, label]} labelFormatter={(day) => `Dia ${day}`} contentStyle={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)' }} />
        {goal !== undefined && <ReferenceLine y={goal} stroke="var(--muted)" strokeDasharray="5 4" />}
        <Bar dataKey={dataKey} name={label} fill="var(--accent)" radius={[5, 5, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}
