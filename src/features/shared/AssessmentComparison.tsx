import { ArrowDown, ArrowUp, Minus } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  buildComparison,
  formatMetric,
  formatSigned,
  type ComparableAssessment,
  type Delta,
  type MetricDef,
  type MetricRow,
} from '@/lib/assessmentComparison'
import { cn, formatDateBR } from '@/lib/utils'

// recharts é pesado: só baixa quando o comparativo aparece
const MetricLineChart = lazy(() =>
  import('@/features/shared/MetricLineChart').then((m) => ({ default: m.MetricLineChart })),
)

/** A atual + as 3 anteriores. */
const DEFAULT_WINDOW = 4

export function AssessmentComparison({ assessments }: { assessments: readonly ComparableAssessment[] }) {
  const [showAll, setShowAll] = useState(false)

  if (assessments.length === 0) return null
  if (assessments.length === 1) {
    return (
      <Card>
        <CardContent className="p-4 text-sm text-muted-foreground">
          O comparativo com gráficos aparece a partir da 2ª avaliação.
        </CardContent>
      </Card>
    )
  }

  const total = assessments.length
  const { window, rows } = buildComparison(assessments, showAll ? null : DEFAULT_WINDOW)
  const current = window[window.length - 1]!
  const previousCount = window.length - 1
  const charted = rows.filter((r) => r.def.chart && r.values.filter((v) => v != null).length >= 2)

  return (
    <section className="space-y-3" aria-labelledby="comparativo-titulo">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="comparativo-titulo" className="font-display text-lg font-semibold">
            Comparativo
          </h2>
          <p className="text-sm text-muted-foreground">
            Atual ({formatDateBR(current.assessed_at)}) × {previousCount}{' '}
            {previousCount === 1 ? 'anterior' : 'anteriores'}
          </p>
        </div>
        {total > DEFAULT_WINDOW && (
          <div className="inline-flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Quantas avaliações comparar">
            <WindowButton active={!showAll} onClick={() => setShowAll(false)}>
              Últimas {DEFAULT_WINDOW}
            </WindowButton>
            <WindowButton active={showAll} onClick={() => setShowAll(true)}>
              Todas ({total})
            </WindowButton>
          </div>
        )}
      </div>

      <ToneLegend />

      {charted.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {charted.map((row) => (
            <MetricCard key={row.def.key} row={row} window={window} />
          ))}
        </div>
      )}

      <ComparisonTable rows={rows} window={window} />
    </section>
  )
}

function WindowButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'h-9 rounded-md px-3 text-sm',
        active ? 'bg-card font-semibold shadow-sm' : 'font-medium text-muted-foreground',
      )}
    >
      {children}
    </button>
  )
}

function ToneLegend() {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-delta-good" aria-hidden />
        melhorou
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-delta-bad" aria-hidden />
        piorou
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-muted-foreground" aria-hidden />
        sem cor: peso, IMC e altura dependem do objetivo
      </span>
    </p>
  )
}

function withUnit(text: string, def: MetricDef) {
  return def.unit ? `${text} ${def.unit}` : text
}

function DeltaText({ delta, def, className }: { delta: Delta | null; def: MetricDef; className?: string }) {
  if (!delta) return <span className="text-muted-foreground">—</span>
  const Icon = delta.direction === 'up' ? ArrowUp : delta.direction === 'down' ? ArrowDown : Minus
  const verdict = delta.tone === 'good' ? 'melhorou' : delta.tone === 'bad' ? 'piorou' : null
  return (
    <span
      className={cn(
        // relative: prende o texto sr-only aqui, senão ele escapa da rolagem da tabela e alarga a página
        'relative inline-flex items-center gap-0.5 whitespace-nowrap font-medium tabular-nums',
        delta.tone === 'good' && 'text-delta-good',
        delta.tone === 'bad' && 'text-delta-bad',
        delta.tone === 'neutral' && 'text-muted-foreground',
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {delta.direction === 'same' ? 'igual' : withUnit(formatSigned(delta.diff, def.digits), def)}
      {verdict && <span className="sr-only"> ({verdict})</span>}
    </span>
  )
}

function MetricCard({ row, window }: { row: MetricRow; window: readonly ComparableAssessment[] }) {
  const { def } = row
  const points = window.map((a, i) => ({ id: a.id, date: a.assessed_at, value: row.values[i] ?? null }))
  const firstIndex = row.values.findIndex((v) => v != null)
  const measuredCount = row.values.filter((v) => v != null).length

  return (
    <Card className="min-w-0">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">{def.label}</p>
            <p className="text-2xl font-semibold">
              {row.current != null ? formatMetric(row.current, def.digits) : '—'}
              {def.unit && <span className="ml-1 text-sm font-normal text-muted-foreground">{def.unit}</span>}
            </p>
          </div>
          <div className="text-right text-sm">
            <DeltaText delta={row.vsPrevious} def={def} />
            <p className="text-xs text-muted-foreground">vs anterior</p>
          </div>
        </div>

        <div className="h-36 w-full min-w-0 overflow-hidden">
          <Suspense fallback={<Skeleton className="h-full w-full" />}>
            <MetricLineChart def={def} points={points} />
          </Suspense>
        </div>

        {measuredCount > 2 && firstIndex >= 0 && (
          <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            Desde {formatDateBR(window[firstIndex]!.assessed_at)}:
            <DeltaText delta={row.vsFirst} def={def} />
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function ComparisonTable({ rows, window }: { rows: MetricRow[]; window: readonly ComparableAssessment[] }) {
  const main = rows.filter((r) => r.def.group === 'principal')
  const folds = rows.filter((r) => r.def.group === 'dobras')
  const showPeriod = window.length > 2
  const colCount = window.length + (showPeriod ? 3 : 2)
  const current = window[window.length - 1]!
  const older = window.slice(0, -1).reverse()

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Todas as medidas</CardTitle>
        <CardDescription>“—” = não medido nessa avaliação.</CardDescription>
      </CardHeader>
      <CardContent className="px-0 pb-2">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-max text-sm tabular-nums">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th scope="col" className="sticky left-0 bg-card px-4 py-2 text-left font-medium">
                  Medida
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  <span className="block text-foreground">Atual</span>
                  {formatDateBR(current.assessed_at)}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Última × anterior
                </th>
                {showPeriod && (
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    No período
                  </th>
                )}
                {/* anteriores: da mais recente para a mais antiga */}
                {older.map((a, i) => (
                  <th
                    key={a.id}
                    scope="col"
                    className={cn('px-3 py-2 text-right font-medium', i === 0 && 'border-l border-border')}
                  >
                    {formatDateBR(a.assessed_at)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {main.map((row) => (
                <TableRow key={row.def.key} row={row} showPeriod={showPeriod} />
              ))}
              {folds.length > 0 && (
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={colCount}
                    className="px-4 pb-1 pt-4 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    Dobras cutâneas
                  </th>
                </tr>
              )}
              {folds.map((row) => (
                <TableRow key={row.def.key} row={row} showPeriod={showPeriod} />
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  )
}

function TableRow({ row, showPeriod }: { row: MetricRow; showPeriod: boolean }) {
  const { def } = row
  const show = (v: number | null | undefined) => (v != null ? formatMetric(v, def.digits) : '—')
  const latest = row.values[row.values.length - 1]
  const older = row.values.slice(0, -1).reverse()
  return (
    <tr className="border-b border-border last:border-0">
      <th scope="row" className="sticky left-0 bg-card px-4 py-2 text-left font-medium">
        {def.label}
        {def.unit && <span className="font-normal text-muted-foreground"> ({def.unit})</span>}
      </th>
      <td className="px-3 py-2 text-right font-semibold">{show(latest)}</td>
      <td className="px-3 py-2 text-right">
        <DeltaText delta={row.vsPrevious} def={def} className="justify-end" />
      </td>
      {showPeriod && (
        <td className="px-3 py-2 text-right">
          <DeltaText delta={row.vsFirst} def={def} className="justify-end" />
        </td>
      )}
      {older.map((v, i) => (
        <td
          key={i}
          className={cn('px-3 py-2 text-right text-muted-foreground', i === 0 && 'border-l border-border')}
        >
          {show(v)}
        </td>
      ))}
    </tr>
  )
}
