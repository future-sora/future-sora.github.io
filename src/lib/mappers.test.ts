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
  rowToGoalItem,
  attachGoalItems,
  goalItemRows,
  LEDGER_HEADER,
  GOALS_HEADER,
  GOAL_ITEMS_HEADER,
} from './mappers'
import type { LedgerEntry, AssetEntry, Goal, RateEntry } from '../domain/types'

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
  it('goal 보존(타이틀 포함, 항목은 별도 탭)', () => {
    const g: Goal = {
      id: 'g1',
      kind: 'ISA (원금,저축)',
      title: '입주비용',
      targetAmount: 30000,
      targetDate: '2030-10',
      items: [],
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

describe('goals 5열 · 옛 4열 호환 (AC1·AC11)', () => {
  it('헤더는 기존 4열 뒤에 title', () => {
    expect(GOALS_HEADER).toEqual(['id', 'kind', 'target_amount', 'target_date', 'title'])
  })
  it('옛 4열 행 → 타이틀 없음·항목 0개, 다시 행으로 바꾸면 앞 4값 그대로', () => {
    const old = ['g1', '예적금', '1000', '2030-01']
    const g = rowToGoal(old)
    expect(g).toEqual({
      id: 'g1',
      kind: '예적금',
      title: '',
      targetAmount: 1000,
      targetDate: '2030-01',
      items: [],
    })
    const row = goalToRow(g!).map(String)
    expect(row.slice(0, 4)).toEqual(old)
    expect(row[4]).toBe('')
  })
})

describe('goal_items 매핑 (AC3·AC7·AC8)', () => {
  const goal = (id: string): Goal => ({
    id,
    kind: '예적금',
    title: '',
    targetAmount: 0,
    targetDate: '2030-01',
    items: [],
  })

  it('헤더', () => {
    expect(GOAL_ITEMS_HEADER).toEqual(['goal_id', 'name', 'amount', 'date'])
  })
  it('항목 행 파싱(시기 빈칸 허용, 시트가 잘라 낸 빈 끝 열 포함)', () => {
    expect(rowToGoalItem(['g1', '잔금', '30000', '2030-11'])).toEqual({
      goalId: 'g1',
      item: { name: '잔금', amount: 30000, date: '2030-11' },
    })
    expect(rowToGoalItem(['g1', '이사비', '300', ''])).toEqual({
      goalId: 'g1',
      item: { name: '이사비', amount: 300, date: '' },
    })
    expect(rowToGoalItem(['g1', '이사비', '300'])).toEqual({
      goalId: 'g1',
      item: { name: '이사비', amount: 300, date: '' },
    })
  })
  it.each([
    ['goal_id 없음', ['', '잔금', '1', '']],
    ['이름 없음', ['g1', '', '1', '']],
    ['금액 숫자 아님', ['g1', '잔금', 'abc', '']],
    ['금액 빈칸', ['g1', '잔금', '', '']],
    ['금액 0', ['g1', '잔금', '0', '']],
    ['금액 음수', ['g1', '잔금', '-5', '']],
    ['시기 형식 오류', ['g1', '잔금', '1', '2030/11']],
  ])('잘못된 항목 행은 버림: %s', (_, row) => {
    expect(rowToGoalItem(row)).toBeNull()
  })
  it('항목을 시트 행 순서대로 목표에 붙이고, 주인 없는 항목은 무시', () => {
    const goals = [goal('g1'), goal('g2')]
    const rows = [
      GOAL_ITEMS_HEADER,
      ['g2', '가', '1', ''],
      ['g1', '잔금', '30000', '2030-11'],
      ['gone', '고아', '5', ''],
      ['g1', '이사비', '300', ''],
    ]
    const out = attachGoalItems(goals, parseRows(rows, rowToGoalItem))
    expect(out[0].items.map((i) => i.name)).toEqual(['잔금', '이사비'])
    expect(out[1].items.map((i) => i.name)).toEqual(['가'])
    expect(goals[0].items).toEqual([]) // 입력은 바꾸지 않음
  })
  it('항목이 붙은 목표의 목표액은 시트 C열이 아니라 항목 합계 (AC4 — 옛 앱·수동 수정으로 어긋난 경우)', () => {
    const stale = { ...goal('g1'), targetAmount: 999 }
    const rows = [
      { goalId: 'g1', item: { name: '잔금', amount: 30000, date: '2030-11' } },
      { goalId: 'g1', item: { name: '이사비', amount: 300, date: '' } },
    ]
    expect(attachGoalItems([stale], rows)[0].targetAmount).toBe(30300)
    expect(attachGoalItems([stale], [])[0].targetAmount).toBe(999) // 항목 0개면 C열 그대로
  })
  it('저장 행 = 목표 순서 → 항목 순서. 목록에 없는(삭제된) 목표의 항목은 빠짐', () => {
    const g1 = { ...goal('g1'), items: [{ name: '잔금', amount: 30000, date: '2030-11' }, { name: '이사비', amount: 300, date: '' }] }
    const g2 = { ...goal('g2'), items: [{ name: '가', amount: 1, date: '' }] }
    expect(goalItemRows([g2, g1])).toEqual([
      ['g2', '가', 1, ''],
      ['g1', '잔금', 30000, '2030-11'],
      ['g1', '이사비', 300, ''],
    ])
    expect(goalItemRows([g1]).every((r) => r[0] === 'g1')).toBe(true)
  })
  it('목표·항목 왕복: 행으로 쓰고 다시 읽으면 같음', () => {
    const g1: Goal = {
      ...goal('g1'),
      title: '입주비용',
      targetAmount: 30300,
      items: [
        { name: '잔금', amount: 30000, date: '2030-11' },
        { name: '이사비', amount: 300, date: '' },
      ],
    }
    const goalRows = [GOALS_HEADER, goalToRow(g1).map(String)]
    const itemRows = [GOAL_ITEMS_HEADER, ...goalItemRows([g1]).map((r) => r.map(String))]
    const back = attachGoalItems(parseRows(goalRows, rowToGoal), parseRows(itemRows, rowToGoalItem))
    expect(back).toEqual([g1])
  })
})
