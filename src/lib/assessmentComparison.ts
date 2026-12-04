import type { Tables } from '@/types/database'
import { calcFatFreeMass, calcFatMass, calcIMC, JP7_SKINFOLDS } from '@/lib/assessment'

export type ComparableAssessment = Pick<
  Tables<'physical_assessments'>,
  | 'id'
  | 'assessed_at'
  | 'created_at'
  | 'weight_kg'
  | 'height_cm'
  | 'body_fat_percent'
  | 'fat_mass_kg'
  | 'fat_free_mass_kg'
  | 'muscle_mass_kg'
  | 'skinfolds_mm'
>

/** Para onde a medida "melhora". Peso e IMC dependem do objetivo do aluno: neutros. */
export type Better = 'up' | 'down' | 'neutral'

export type MetricDef = {
  key: string
  label: string
  unit: string
  digits: number
  better: Better
  group: 'principal' | 'dobras'
  /** Aparece também como gráfico (os demais ficam só na tabela). */
  chart: boolean
  get: (a: ComparableAssessment) => number | null
}

function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.replace(',', '.'))
    return Number.isFinite(n) ? n : null
  }
  return null
}

function folds(a: ComparableAssessment): Record<string, unknown> {
  const f = a.skinfolds_mm
  return f && typeof f === 'object' && !Array.isArray(f) ? f : {}
}

function fatMassOf(a: ComparableAssessment): number | null {
  const stored = toNumber(a.fat_mass_kg)
  if (stored != null) return stored
  const r = calcFatMass(toNumber(a.weight_kg), toNumber(a.body_fat_percent))
  return r.ok ? r.value : null
}

export const METRICS: MetricDef[] = [
  { key: 'weight', label: 'Peso', unit: 'kg', digits: 1, better: 'neutral', group: 'principal', chart: true, get: (a) => toNumber(a.weight_kg) },
  { key: 'bodyFat', label: '% Gordura', unit: '%', digits: 1, better: 'down', group: 'principal', chart: true, get: (a) => toNumber(a.body_fat_percent) },
  { key: 'fatMass', label: 'Massa gorda', unit: 'kg', digits: 1, better: 'down', group: 'principal', chart: true, get: fatMassOf },
  {
    key: 'leanMass',
    label: 'Massa magra',
    unit: 'kg',
    digits: 1,
    better: 'up',
    group: 'principal',
    chart: true,
    get: (a) => {
      const stored = toNumber(a.fat_free_mass_kg)
      if (stored != null) return stored
      const r = calcFatFreeMass(toNumber(a.weight_kg), fatMassOf(a))
      return r.ok ? r.value : null
    },
  },
  {
    key: 'imc',
    label: 'IMC',
    unit: '',
    digits: 1,
    better: 'neutral',
    group: 'principal',
    chart: true,
    get: (a) => {
      const r = calcIMC(toNumber(a.weight_kg), toNumber(a.height_cm))
      return r.ok ? r.value : null
    },
  },
  { key: 'sum7', label: 'Soma 7 dobras', unit: 'mm', digits: 1, better: 'down', group: 'principal', chart: true, get: (a) => toNumber(folds(a).soma_7) },
  { key: 'muscleMass', label: 'Massa muscular', unit: 'kg', digits: 1, better: 'up', group: 'principal', chart: true, get: (a) => toNumber(a.muscle_mass_kg) },
  { key: 'height', label: 'Altura', unit: 'cm', digits: 1, better: 'neutral', group: 'principal', chart: false, get: (a) => toNumber(a.height_cm) },
  ...JP7_SKINFOLDS.map(
    ({ key, label }): MetricDef => ({
      key: `fold_${key}`,
      label,
      unit: 'mm',
      digits: 1,
      better: 'down',
      group: 'dobras',
      chart: false,
      get: (a) => toNumber(folds(a)[key]),
    }),
  ),
]

export type Delta = {
  diff: number
  direction: 'up' | 'down' | 'same'
  tone: 'good' | 'bad' | 'neutral'
}

export function computeDelta(
  current: number | null,
  previous: number | null,
  better: Better,
  digits: number,
): Delta | null {
  if (current == null || previous == null) return null
  const factor = 10 ** digits
  const diff = Math.round((current - previous) * factor) / factor
  const direction = diff > 0 ? 'up' : diff < 0 ? 'down' : 'same'
  const tone =
    direction === 'same' || better === 'neutral' ? 'neutral' : direction === better ? 'good' : 'bad'
  return { diff, direction, tone }
}

/** Mais antiga → mais recente. Mesma data: desempata pela hora em que foi registrada. */
export function sortChronological<T extends ComparableAssessment>(list: readonly T[]): T[] {
  return [...list].sort(
    (a, b) => a.assessed_at.localeCompare(b.assessed_at) || a.created_at.localeCompare(b.created_at),
  )
}

export type MetricRow = {
  def: MetricDef
  /** Um valor por avaliação da janela, na mesma ordem (null = não medido). */
  values: (number | null)[]
  /** Último valor medido. */
  current: number | null
  /** Última medida × a medida anterior a ela. */
  vsPrevious: Delta | null
  /** Último valor × primeiro valor da janela. */
  vsFirst: Delta | null
}

export type Comparison<T extends ComparableAssessment> = {
  /** Avaliações comparadas, da mais antiga para a atual. */
  window: T[]
  /** Medidas com pelo menos um valor na janela. */
  rows: MetricRow[]
}

/** `limit` = quantas avaliações comparar (a atual + as anteriores). null = todas. */
export function buildComparison<T extends ComparableAssessment>(
  assessments: readonly T[],
  limit: number | null,
): Comparison<T> {
  const sorted = sortChronological(assessments)
  const window = limit == null ? sorted : sorted.slice(-limit)

  const rows: MetricRow[] = []
  for (const def of METRICS) {
    const values = window.map((a) => def.get(a))
    const measured = values.filter((v): v is number => v != null)
    if (measured.length === 0) continue
    const current = measured[measured.length - 1] ?? null
    const previous = measured.length >= 2 ? (measured[measured.length - 2] ?? null) : null
    const first = measured.length >= 2 ? (measured[0] ?? null) : null
    rows.push({
      def,
      values,
      current,
      vsPrevious: computeDelta(current, previous, def.better, def.digits),
      vsFirst: computeDelta(current, first, def.better, def.digits),
    })
  }
  return { window, rows }
}

export function formatMetric(value: number, digits: number): string {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** "+0,8" / "−1,2" / "0,0" (sinal de menos tipográfico). */
export function formatSigned(value: number, digits: number): string {
  const abs = formatMetric(Math.abs(value), digits)
  if (value > 0) return `+${abs}`
  if (value < 0) return `−${abs}`
  return abs
}

/** Marcas redondas no eixo (82 / 83 / 84, 95 / 100 / 105…) cobrindo todos os valores. */
export function niceTicks(values: number[], target = 4): number[] {
  if (values.length === 0) return []
  let min = Math.min(...values)
  let max = Math.max(...values)
  if (min === max) {
    const pad = Math.abs(min) * 0.05 || 1
    min -= pad
    max += pad
  }
  const rawStep = (max - min) / (target - 1)
  const mag = 10 ** Math.floor(Math.log10(rawStep))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= rawStep) ?? 10 * mag
  const ticks: number[] = []
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.999; v += step) {
    ticks.push(Math.round(v * 1e6) / 1e6)
    if (ticks.length > 12) break
  }
  return ticks
}
