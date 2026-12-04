import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatMetric, niceTicks, type MetricDef } from '@/lib/assessmentComparison'
import { formatDateBR, parseDateOnly } from '@/lib/utils'

export type ChartPoint = { id: string; date: string; value: number | null }

const AXIS_TICK = { fill: 'var(--muted-foreground)', fontSize: 11 }

function shortDate(date: string) {
  return parseDateOnly(date).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })
}

function axisNumber(v: number) {
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
}

/** Evolução de uma medida: uma linha, sem legenda (o título do card diz o que é). */
export function MetricLineChart({ def, points }: { def: MetricDef; points: ChartPoint[] }) {
  const dateById = new Map(points.map((p) => [p.id, p.date]))
  const ticks = niceTicks(points.flatMap((p) => (p.value != null ? [p.value] : [])))

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={points} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeWidth={1} />
        <XAxis
          dataKey="id"
          tickFormatter={(id: string) => shortDate(dateById.get(id) ?? '')}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={{ stroke: 'var(--border)' }}
          interval="preserveStartEnd"
          minTickGap={12}
        />
        <YAxis
          width={40}
          domain={[ticks[0] ?? 'auto', ticks[ticks.length - 1] ?? 'auto']}
          ticks={ticks}
          interval={0}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          tickFormatter={axisNumber}
        />
        <Tooltip
          cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
          isAnimationActive={false}
          content={({ active, payload }) => {
            const point = active ? (payload?.[0]?.payload as ChartPoint | undefined) : undefined
            if (!point) return null
            return (
              <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-md">
                <p className="text-sm font-semibold">
                  {point.value != null
                    ? `${formatMetric(point.value, def.digits)}${def.unit ? ` ${def.unit}` : ''}`
                    : 'Não medido'}
                </p>
                <p className="text-xs text-muted-foreground">{formatDateBR(point.date)}</p>
              </div>
            )
          }}
        />
        <Line
          type="linear"
          dataKey="value"
          name={def.label}
          stroke="var(--chart-line)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          connectNulls
          dot={{ r: 4, fill: 'var(--chart-line)', stroke: 'var(--card)', strokeWidth: 2 }}
          activeDot={{ r: 6, fill: 'var(--chart-line)', stroke: 'var(--card)', strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
