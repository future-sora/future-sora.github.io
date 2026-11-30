import { describe, it, expect } from 'vitest'
import { itemsTotal, draftItemsTotal, draftsToGoals, goalsSummary, type GoalDraft } from './goals'
import { goalProgress } from './aggregate'

let seq = 0
const makeId = () => `new-${++seq}`

function draft(over: Partial<GoalDraft> = {}): GoalDraft {
  return {
    goalId: 'g1',
    kind: '예적금',
    title: '',
    targetAmount: '1000',
    targetDate: '2030-01',
    items: [],
    ...over,
  }
}

function ok(drafts: GoalDraft[]) {
  const r = draftsToGoals(drafts, makeId)
  if (!r.ok) throw new Error(`예상 밖 오류: ${r.error}`)
  return r.goals
}

function err(drafts: GoalDraft[]): string {
  const r = draftsToGoals(drafts, makeId)
  if (r.ok) throw new Error('오류를 기대했지만 통과함')
  return r.error
}

describe('itemsTotal', () => {
  it('항목 금액 합계', () => {
    expect(
      itemsTotal([
        { name: '잔금', amount: 30000, date: '2030-11' },
        { name: '이사비', amount: 300, date: '' },
      ]),
    ).toBe(30300)
  })
  it('소수 합계에 부동소수 잡음이 남지 않음(시트에 그대로 써짐)', () => {
    expect(
      itemsTotal([
        { name: '가', amount: 0.1, date: '' },
        { name: '나', amount: 0.2, date: '' },
      ]),
    ).toBe(0.3)
  })
  it('항목 0개면 0', () => {
    expect(itemsTotal([])).toBe(0)
  })
})

describe('draftsToGoals — 목표액 (AC4·AC5)', () => {
  it('항목이 있으면 목표액 = 항목 합계, 직접 입력값은 무시', () => {
    const [g] = ok([
      draft({
        targetAmount: '', // 잠긴 입력칸 값은 상관없음
        items: [
          { name: '잔금', amount: '30000', date: '2030-11' },
          { name: '이사비', amount: '300', date: '' },
        ],
      }),
    ])
    expect(g.targetAmount).toBe(30300)
    expect(g.items).toEqual([
      { name: '잔금', amount: 30000, date: '2030-11' },
      { name: '이사비', amount: 300, date: '' },
    ])
  })
  it('항목이 0개면 직접 입력한 목표액', () => {
    const [g] = ok([draft({ targetAmount: '30300', items: [] })])
    expect(g.targetAmount).toBe(30300)
    expect(g.items).toEqual([])
  })
  it('항목 0개에서 목표액이 잘못되면 기존 오류', () => {
    expect(err([draft({ targetAmount: '0' })])).toBe('목표액은 0보다 큰 숫자여야 합니다. (예적금)')
  })
  it('이름 빈 항목만 있으면 항목 0개로 보고 직접 입력값 사용', () => {
    const [g] = ok([draft({ targetAmount: '500', items: [{ name: '  ', amount: '', date: '' }] })])
    expect(g.items).toEqual([])
    expect(g.targetAmount).toBe(500)
  })
})

describe('draftsToGoals — 입력 검증 (AC7)', () => {
  it('이름 빈 항목은 금액·시기와 상관없이 무시', () => {
    const [g] = ok([
      draft({
        items: [
          { name: '', amount: 'abc', date: '잘못' },
          { name: '잔금', amount: '100', date: '' },
        ],
      }),
    ])
    expect(g.items).toEqual([{ name: '잔금', amount: 100, date: '' }])
  })
  it.each(['0', '-5', 'abc', ''])('항목 금액 %j 은 오류(항목 이름 포함)', (amount) => {
    expect(err([draft({ items: [{ name: '잔금', amount, date: '' }] })])).toBe(
      '항목 금액은 0보다 큰 숫자여야 합니다. (잔금)',
    )
  })
  it('항목 시기는 비워도 되고, 입력했으면 YYYY-MM', () => {
    expect(ok([draft({ items: [{ name: '잔금', amount: '1', date: '' }] })])[0].items[0].date).toBe('')
    expect(err([draft({ items: [{ name: '잔금', amount: '1', date: '2030/11' }] })])).toBe(
      '항목 시기를 YYYY-MM으로 입력하세요. (잔금)',
    )
  })
  it('항목 이름·시기 앞뒤 공백 제거', () => {
    const [g] = ok([draft({ items: [{ name: ' 잔금 ', amount: '1', date: ' 2030-11 ' }] })])
    expect(g.items[0]).toEqual({ name: '잔금', amount: 1, date: '2030-11' })
  })
  it('시점이 잘못되면 기존 오류', () => {
    expect(err([draft({ targetDate: '2030' })])).toBe('시점을 YYYY-MM으로 입력하세요. (예적금)')
  })
})

describe('draftsToGoals — 타이틀·id·순서', () => {
  it('타이틀은 앞뒤 공백을 빼고 저장, 비면 빈 문자열 (AC1·AC2)', () => {
    expect(ok([draft({ title: ' 입주비용 ' })])[0].title).toBe('입주비용')
    expect(ok([draft({ title: '' })])[0].title).toBe('')
  })
  it('기존 목표 id는 재사용, 새 행은 새 id', () => {
    const goals = ok([draft({ goalId: 'g1' }), draft({ goalId: null })])
    expect(goals[0].id).toBe('g1')
    expect(goals[1].id).toMatch(/^new-/)
  })
  it('종류 없는 행은 항목째 건너뜀', () => {
    const goals = ok([
      draft({ goalId: 'g1', kind: '', items: [{ name: '잔금', amount: '1', date: '' }] }),
      draft({ goalId: 'g2' }),
    ])
    expect(goals.map((g) => g.id)).toEqual(['g2'])
  })
  it('항목 수정·삭제가 그대로 반영되고 합계도 바뀜 (AC6)', () => {
    // 원래 [잔금 30000, 이사비 300] → 잔금 금액 수정, 이사비 삭제, 중도금 추가
    const [g] = ok([
      draft({
        items: [
          { name: '잔금', amount: '29000', date: '2030-12' },
          { name: '중도금', amount: '1000', date: '' },
        ],
      }),
    ])
    expect(g.items.map((i) => i.name)).toEqual(['잔금', '중도금'])
    expect(g.targetAmount).toBe(30000)
  })
})

describe('진행률 기준 (AC13)', () => {
  it('분모는 항목 합계 목표액, 분자는 넘겨받은 현재값 그대로', () => {
    const [g] = ok([
      draft({
        items: [
          { name: '잔금', amount: '30000', date: '' },
          { name: '이사비', amount: '300', date: '' },
        ],
      }),
    ])
    expect(goalProgress(g, 3030)).toBeCloseTo(0.1)
  })
})

describe('draftItemsTotal — 편집 중 목표액 잠금·표시 (AC4·AC5)', () => {
  it('이름 있는 항목이 없으면 null(직접 입력)', () => {
    expect(draftItemsTotal([])).toBeNull()
    expect(draftItemsTotal([{ name: ' ', amount: '100', date: '' }])).toBeNull()
  })
  it('이름 있는 항목 금액 합계, 아직 숫자가 아닌 금액은 0으로 셈', () => {
    expect(
      draftItemsTotal([
        { name: '잔금', amount: '30000', date: '' },
        { name: '이사비', amount: '300', date: '' },
        { name: '', amount: '999', date: '' },
        { name: '중도금', amount: '', date: '' },
        { name: '기타', amount: 'abc', date: '' },
      ]),
    ).toBe(30300)
  })
  it('저장 결과의 목표액과 같은 규칙', () => {
    const items = [
      { name: '가', amount: '0.1', date: '' },
      { name: '나', amount: '0.2', date: '' },
    ]
    const r = draftsToGoals([draft({ items })], makeId)
    expect(r.ok && r.goals[0].targetAmount).toBe(draftItemsTotal(items))
  })
})

describe('goalsSummary — 목표 전체 합계', () => {
  const current = (kind: string) => ({ 예적금: 600, 청약: 300 })[kind] ?? 0
  it('목표액은 전부 더하고, 현재값은 종류별로 한 번만 더함', () => {
    expect(
      goalsSummary(
        [
          { kind: '예적금', targetAmount: 30300 },
          { kind: '청약', targetAmount: 500 },
          { kind: '예적금', targetAmount: 1000 }, // 같은 종류: 같은 자산을 두 번 세지 않는다
        ],
        current,
      ),
    ).toEqual({ target: 31800, current: 900 })
  })
  it('자산이 없는 종류는 0, 소수 합계 잡음 제거', () => {
    expect(
      goalsSummary(
        [
          { kind: '없는종류', targetAmount: 0.1 },
          { kind: '청약', targetAmount: 0.2 },
        ],
        current,
      ),
    ).toEqual({ target: 0.3, current: 300 })
  })
  it('목표가 없으면 0', () => {
    expect(goalsSummary([], current)).toEqual({ target: 0, current: 0 })
  })
})
