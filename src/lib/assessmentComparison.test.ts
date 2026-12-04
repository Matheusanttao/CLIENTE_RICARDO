import { describe, expect, it } from 'vitest'
import {
  buildComparison,
  computeDelta,
  formatSigned,
  niceTicks,
  type ComparableAssessment,
} from './assessmentComparison'

function assessment(
  id: string,
  assessed_at: string,
  fields: Partial<ComparableAssessment> = {},
): ComparableAssessment {
  return {
    id,
    assessed_at,
    created_at: `${assessed_at}T10:00:00Z`,
    weight_kg: null,
    height_cm: null,
    body_fat_percent: null,
    fat_mass_kg: null,
    fat_free_mass_kg: null,
    muscle_mass_kg: null,
    skinfolds_mm: {},
    ...fields,
  }
}

function row(c: ReturnType<typeof buildComparison>, key: string) {
  return c.rows.find((r) => r.def.key === key)
}

describe('computeDelta', () => {
  it('gordura que cai é melhora', () => {
    expect(computeDelta(18, 20, 'down', 1)).toEqual({ diff: -2, direction: 'down', tone: 'good' })
  })
  it('massa magra que cai é piora', () => {
    expect(computeDelta(60, 61.5, 'up', 1)).toEqual({ diff: -1.5, direction: 'down', tone: 'bad' })
  })
  it('peso é neutro nos dois sentidos', () => {
    expect(computeDelta(82, 80, 'neutral', 1)?.tone).toBe('neutral')
    expect(computeDelta(78, 80, 'neutral', 1)?.tone).toBe('neutral')
  })
  it('diferença que some no arredondamento conta como igual', () => {
    expect(computeDelta(80.02, 80, 'down', 1)).toEqual({ diff: 0, direction: 'same', tone: 'neutral' })
  })
  it('sem um dos valores não há variação', () => {
    expect(computeDelta(80, null, 'down', 1)).toBeNull()
  })
})

describe('buildComparison', () => {
  const list = [
    // fora de ordem de propósito: a função ordena
    assessment('d', '2026-04-01', { weight_kg: 77, body_fat_percent: 17 }),
    assessment('a', '2026-01-01', { weight_kg: 80, body_fat_percent: 20 }),
    assessment('c', '2026-03-01', { weight_kg: 78, body_fat_percent: 18 }),
    assessment('e', '2026-05-01', { weight_kg: 76.5, body_fat_percent: 16.5 }),
    assessment('b', '2026-02-01', { weight_kg: 79, body_fat_percent: 19 }),
  ]

  it('compara a atual com as 3 anteriores por padrão de janela 4', () => {
    const c = buildComparison(list, 4)
    expect(c.window.map((a) => a.id)).toEqual(['b', 'c', 'd', 'e'])
    const bf = row(c, 'bodyFat')!
    expect(bf.values).toEqual([19, 18, 17, 16.5])
    expect(bf.current).toBe(16.5)
    expect(bf.vsPrevious?.diff).toBe(-0.5)
    expect(bf.vsFirst?.diff).toBe(-2.5)
    expect(bf.vsFirst?.tone).toBe('good')
  })

  it('sem limite usa todas', () => {
    expect(buildComparison(list, null).window).toHaveLength(5)
  })

  it('calcula massa gorda e magra quando não foram gravadas', () => {
    const c = buildComparison(list, null)
    expect(row(c, 'fatMass')!.values[0]).toBe(16) // 80 kg × 20%
    expect(row(c, 'leanMass')!.values[0]).toBe(64)
  })

  it('omite medidas que nunca foram feitas', () => {
    const c = buildComparison(list, null)
    expect(row(c, 'muscleMass')).toBeUndefined()
    expect(row(c, 'fold_triceps')).toBeUndefined()
  })

  it('compara com a última avaliação que mediu, pulando as que não mediram', () => {
    const c = buildComparison(
      [
        assessment('1', '2026-01-01', { skinfolds_mm: { triceps: 15, soma_7: 120 } }),
        assessment('2', '2026-02-01', { weight_kg: 80 }),
        assessment('3', '2026-03-01', { skinfolds_mm: { triceps: '12,5', soma_7: 110 } }),
      ],
      null,
    )
    const triceps = row(c, 'fold_triceps')!
    expect(triceps.values).toEqual([15, null, 12.5])
    expect(triceps.vsPrevious?.diff).toBe(-2.5)
    expect(row(c, 'sum7')!.vsPrevious?.tone).toBe('good')
  })

  it('mesma data: desempata pela hora de registro', () => {
    const c = buildComparison(
      [
        assessment('tarde', '2026-01-01', { created_at: '2026-01-01T18:00:00Z', weight_kg: 81 }),
        assessment('manha', '2026-01-01', { created_at: '2026-01-01T08:00:00Z', weight_kg: 80 }),
      ],
      null,
    )
    expect(c.window.map((a) => a.id)).toEqual(['manha', 'tarde'])
  })
})

describe('formatSigned', () => {
  it('formata com sinal e vírgula', () => {
    expect(formatSigned(0.8, 1)).toBe('+0,8')
    expect(formatSigned(-1.25, 1)).toBe('−1,3')
    expect(formatSigned(0, 1)).toBe('0,0')
  })
})

describe('niceTicks', () => {
  it('gera marcas redondas que cobrem todos os valores', () => {
    expect(niceTicks([84.6, 83.2, 83.9, 82.7])).toEqual([82, 83, 84, 85])
    expect(niceTicks([113, 105.5, 98.6])).toEqual([95, 100, 105, 110, 115])
  })
  it('valor repetido não quebra o eixo', () => {
    const t = niceTicks([178, 178])
    expect(t[0]).toBeLessThan(178)
    expect(t[t.length - 1]).toBeGreaterThan(178)
  })
})
