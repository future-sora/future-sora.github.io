import { describe, it, expect } from 'vitest'
import {
  ledgerToRow,
  rowToLedger,
  assetToRow,
  rowToAsset,
  goalToRow,
  rowToGoal,
  rateToRow,
  rowToRate,
  parseRows,
  groupToRow,
  rowToGroup,
  LEDGER_HEADER,
  GOALS_HEADER,
  GOAL_GROUPS_HEADER,
} from './mappers'
import type { LedgerEntry, AssetEntry, Goal, GoalGroup, RateEntry } from '../domain/types'

describe('ledger round-trip', () => {
  it('객체→행→객체가 보존된다', () => {
    const e: LedgerEntry = {
      id: 'x1',
      month: '2026-06',
      person: '소라삐',
      type: '소비',
      item: '용돈',
      amount: 70,
    }
    const back = rowToLedger((ledgerToRow(e) as string[]).map(String))
    expect(back).toEqual(e)
  })

  it('소수 금액 보존', () => {
    const e: LedgerEntry = {
      id: 'x2', month: '2026-06', person: '민달팽이', type: '소비', item: '넷플릭스', amount: 1.5,
    }
    expect(rowToLedger((ledgerToRow(e) as string[]).map(String))).toEqual(e)
  })
})

describe('rowToLedger 검증', () => {
  it('잘못된 month는 null', () => {
    expect(rowToLedger(['id', '2026/06', '소라삐', '소득', '월급', '490'])).toBeNull()
  })
  it('알 수 없는 person은 null', () => {
    expect(rowToLedger(['id', '2026-06', '홍길동', '소득', '월급', '490'])).toBeNull()
  })
  it('잘못된 type은 null', () => {
    expect(rowToLedger(['id', '2026-06', '소라삐', '투자', '월급', '490'])).toBeNull()
  })
  it('숫자가 아닌 금액은 null', () => {
    expect(rowToLedger(['id', '2026-06', '소라삐', '소득', '월급', 'abc'])).toBeNull()
  })
  it('빈 항목명은 null', () => {
    expect(rowToLedger(['id', '2026-06', '소라삐', '소득', '', '490'])).toBeNull()
  })
})

describe('asset / goal round-trip', () => {
  it('asset 보존', () => {
    const a: AssetEntry = { id: 'a1', person: '소라삐', kind: '예적금', amount: 5000 }
    expect(rowToAsset((assetToRow(a) as string[]).map(String))).toEqual(a)
  })
  it('goal 보존(소속 상위 목표 포함)', () => {
    const g: Goal = {
      id: 'g1',
      kind: 'ISA (원금,저축)',
      targetAmount: 30000,
      targetDate: '2030-10',
      groupId: 'p1',
    }
    expect(rowToGoal((goalToRow(g) as string[]).map(String))).toEqual(g)
  })
  it('goal 잘못된 날짜는 null', () => {
    expect(rowToGoal(['g1', 'ISA', '30000', '2030'])).toBeNull()
  })
  it('rate 보존(음수 수익률 포함)', () => {
    const r: RateEntry = { person: '민달팽이', rate: -3.5 }
    expect(rowToRate((rateToRow(r) as string[]).map(String))).toEqual(r)
  })
  it('rate 알 수 없는 person은 null', () => {
    expect(rowToRate(['홍길동', '10'])).toBeNull()
  })
})

describe('parseRows', () => {
  it('헤더를 건너뛰고 유효 행만 파싱', () => {
    const rows = [
      LEDGER_HEADER,
      ['i1', '2026-06', '소라삐', '소득', '월급', '490'],
      ['i2', 'bad', '소라삐', '소비', '용돈', '70'], // 무효
      ['i3', '2026-06', '민달팽이', '소비', '생활비', '50'],
    ]
    const parsed = parseRows(rows, rowToLedger)
    expect(parsed).toHaveLength(2)
    expect(parsed.map((e) => e.id)).toEqual(['i1', 'i3'])
  })
})

describe('goals 5열 · 옛 4열 호환 (AC10)', () => {
  it('헤더는 기존 4열 뒤에 group_id', () => {
    expect(GOALS_HEADER).toEqual(['id', 'kind', 'target_amount', 'target_date', 'group_id'])
  })
  it('옛 4열 행 → 소속 없음, 다시 행으로 바꾸면 앞 4값 그대로', () => {
    const old = ['g1', '예적금', '1000', '2030-01']
    const g = rowToGoal(old)
    expect(g).toEqual({
      id: 'g1',
      kind: '예적금',
      targetAmount: 1000,
      targetDate: '2030-01',
      groupId: '',
    })
    const row = goalToRow(g!).map(String)
    expect(row.slice(0, 4)).toEqual(old)
    expect(row[4]).toBe('')
  })
})

describe('goal_groups 매핑 (AC1)', () => {
  it('헤더', () => {
    expect(GOAL_GROUPS_HEADER).toEqual(['id', 'title', 'target_date', 'kinds'])
  })
  it('왕복 보존(시점 빈칸, 쉼표 든 자산 종류 포함)', () => {
    const withDate: GoalGroup = {
      id: 'p1',
      title: '입주비용',
      targetDate: '2030-11',
      kinds: ['예적금', 'ISA (원금,저축)'],
    }
    const noDate: GoalGroup = { id: 'p2', title: '여행', targetDate: '', kinds: [] }
    expect(rowToGroup(groupToRow(withDate).map(String))).toEqual(withDate)
    expect(rowToGroup(groupToRow(noDate).map(String))).toEqual(noDate)
  })
  it('시트가 잘라 낸 빈 끝 열(옛 3열 행 포함)은 시점·자산 없음', () => {
    const empty = { id: 'p1', title: '입주비용', targetDate: '', kinds: [] }
    expect(rowToGroup(['p1', '입주비용'])).toEqual(empty)
    expect(rowToGroup(['p1', '입주비용', ''])).toEqual(empty)
  })
  it('자산 칸이 손으로 망가지면 행은 살리고 자산만 비움', () => {
    expect(rowToGroup(['p1', '입주비용', '', '예적금'])?.kinds).toEqual([])
    expect(rowToGroup(['p1', '입주비용', '', '[1,"예적금"]'])?.kinds).toEqual([])
  })
  it.each([
    [['', '입주비용', ''], 'id 없음'],
    [['p1', '', ''], '이름 없음'],
    [['p1', '입주비용', '2030'], '시점 형식 오류'],
  ])('%j 은 버림(%s)', (row) => {
    expect(rowToGroup(row)).toBeNull()
  })
})
