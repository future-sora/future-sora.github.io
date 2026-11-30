import { describe, it, expect } from 'vitest'
import {
  draftsToGoals,
  goalsSummary,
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
  return { id: 'p1', title: '입주비용', targetDate: '2030-11', ...over }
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
    expect(r.groups).toEqual([{ id: 'p1', title: '입주비용', targetDate: '2030-11' }])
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
    const r = ok([], [goal({ goalId: 'g1' }), goal({ goalId: null }), goal({ kind: ' ' })])
    expect(r.goals.map((g) => g.id)).toEqual(['g1', expect.stringMatching(/^new-/)])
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

describe('goalsSummary — 상위 목표·전체 합계 (AC3·AC9)', () => {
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
