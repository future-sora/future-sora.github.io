import { describe, it, expect } from 'vitest'
import {
  draftsToGoals,
  goalDataChanged,
  sumTargets,
  splitByGroup,
  type GoalDraft,
  type GroupDraft,
} from './goals'

let seq = 0
const makeId = () => `new-${++seq}`

function goal(over: Partial<GoalDraft> = {}): GoalDraft {
  return {
    goalId: 'g1',
    kind: '예적금',
    targetAmount: '1000',
    targetDate: '2030-01',
    groupId: '',
    ...over,
  }
}

function group(over: Partial<GroupDraft> = {}): GroupDraft {
  return { id: 'p1', title: '입주비용', targetDate: '2030-11', kinds: [], ...over }
}

function ok(groups: GroupDraft[], goals: GoalDraft[]) {
  const r = draftsToGoals(groups, goals, makeId)
  if (!r.ok) throw new Error(`예상 밖 오류: ${r.error}`)
  return r
}

function err(groups: GroupDraft[], goals: GoalDraft[]): string {
  const r = draftsToGoals(groups, goals, makeId)
  if (r.ok) throw new Error('오류를 기대했지만 통과함')
  return r.error
}

describe('draftsToGoals — 상위 목표 (AC1)', () => {
  it('이름·시점 저장, 앞뒤 공백 제거', () => {
    const r = ok([group({ title: ' 입주비용 ', targetDate: ' 2030-11 ' })], [])
    expect(r.groups).toEqual([{ id: 'p1', title: '입주비용', targetDate: '2030-11', kinds: [] }])
  })
  it('진행률에 넣을 자산 종류는 고른 그대로 저장(중복 제거)', () => {
    const r = ok([group({ kinds: ['예적금', 'ISA', '예적금'] })], [])
    expect(r.groups[0].kinds).toEqual(['예적금', 'ISA'])
  })
  it('시점은 비워도 됨', () => {
    expect(ok([group({ targetDate: '' })], []).groups[0].targetDate).toBe('')
  })
  it('이름이 비면 오류', () => {
    expect(err([group({ title: '  ' })], [])).toBe('상위 목표 이름을 입력하세요.')
  })
  it('시점 형식이 틀리면 오류(이름 포함)', () => {
    expect(err([group({ targetDate: '2030' })], [])).toBe(
      '상위 목표 시점을 YYYY-MM으로 입력하세요. (입주비용)',
    )
  })
})

describe('draftsToGoals — 목표와 소속 (AC2·AC5)', () => {
  it('소속 id를 그대로 저장', () => {
    const r = ok([group()], [goal({ groupId: 'p1' })])
    expect(r.goals[0].groupId).toBe('p1')
  })
  it('저장 목록에 없는(삭제된) 상위 목표를 가리키면 소속 없음으로', () => {
    const r = ok([], [goal({ groupId: 'p1' })])
    expect(r.goals[0].groupId).toBe('')
  })
  it('기존 목표 검증·id 규칙은 그대로', () => {
    expect(err([], [goal({ targetAmount: '0' })])).toBe('목표액은 0보다 큰 숫자여야 합니다. (예적금)')
    expect(err([], [goal({ targetDate: '2030' })])).toBe('시점을 YYYY-MM으로 입력하세요. (예적금)')
    const r = ok([], [goal({ goalId: 'g1' }), goal({ goalId: null }), goal({ kind: ' ', targetAmount: ' ' })])
    expect(r.goals.map((g) => g.id)).toEqual(['g1', expect.stringMatching(/^new-/)])
  })
  it('이름 없이 목표액만 넣은 행은 버리지 않고 오류', () => {
    expect(err([], [goal({ kind: ' ', targetAmount: '500' })])).toBe(
      '목표액을 넣은 항목의 이름을 입력하세요. (500만원)',
    )
  })
})

describe('splitByGroup — 화면 배치 (AC8·AC11)', () => {
  it('상위 목표 순서대로 하위 목표를 행 순서로 모으고, 소속 없는 목표는 따로', () => {
    const goals = [
      { id: 'a', groupId: 'p2' },
      { id: 'b', groupId: '' },
      { id: 'c', groupId: 'p1' },
      { id: 'd', groupId: 'p2' },
    ]
    const r = splitByGroup(['p1', 'p2', 'p3'], goals)
    expect(r.byGroup.get('p1')?.map((g) => g.id)).toEqual(['c'])
    expect(r.byGroup.get('p2')?.map((g) => g.id)).toEqual(['a', 'd'])
    expect(r.byGroup.get('p3')).toEqual([])
    expect(r.loose.map((g) => g.id)).toEqual(['b'])
  })
  it('없는 상위 목표를 가리키는 목표는 따로 선 목표로', () => {
    const r = splitByGroup(['p1'], [{ id: 'a', groupId: 'gone' }])
    expect(r.loose.map((g) => g.id)).toEqual(['a'])
  })
})

describe('sumTargets — 상위 목표·전체 합계 목표액 (AC3·AC9)', () => {
  it('목표액을 모두 더하고 소수 합계 잡음 제거', () => {
    expect(sumTargets([{ targetAmount: 35000 }, { targetAmount: 300 }])).toBe(35300)
    expect(sumTargets([{ targetAmount: 0.1 }, { targetAmount: 0.2 }])).toBe(0.3)
  })
  it('목표가 없으면 0', () => {
    expect(sumTargets([])).toBe(0)
  })
})

describe('goalDataChanged', () => {
  const g = { id: 'g1', kind: '예적금', targetAmount: 300, targetDate: '2030-10', groupId: 'p1' }
  const p = { id: 'p1', title: '입주', targetDate: '2030-10', kinds: ['예적금'] }

  it('같은 내용이면 바뀌지 않은 것으로 본다', () => {
    expect(
      goalDataChanged({ goals: [g], goalGroups: [p] }, { goals: [{ ...g }], goalGroups: [{ ...p, kinds: ['예적금'] }] }),
    ).toBe(false)
  })

  it('목표나 상위 목표의 값·개수·순서가 다르면 바뀐 것으로 본다', () => {
    const base = { goals: [g], goalGroups: [p] }
    expect(goalDataChanged(base, { goals: [{ ...g, targetAmount: 301 }], goalGroups: [p] })).toBe(true)
    expect(goalDataChanged(base, { goals: [g, { ...g, id: 'g2' }], goalGroups: [p] })).toBe(true)
    expect(goalDataChanged(base, { goals: [g], goalGroups: [{ ...p, kinds: [] }] })).toBe(true)
  })
})
