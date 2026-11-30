import type { Person } from '../config'

export type EntryType = '소득' | '소비'

export interface LedgerEntry {
  id: string
  month: string // YYYY-MM
  person: Person
  type: EntryType
  item: string
  amount: number // 만원
}

export interface AssetEntry {
  id: string
  person: Person
  kind: string
  amount: number // 만원
}

/** 상위 목표: 여러 목표를 한 목적(예: 입주비용)으로 묶는다. 목표액·진행률은 하위 목표 합계. */
export interface GoalGroup {
  id: string
  title: string
  targetDate: string // YYYY-MM, 없으면 ''
  kinds: string[] // 진행률의 '모은 돈'으로 셀 자산 종류(사용자가 고름). 비면 진행률 없음.
}

export interface Goal {
  id: string
  kind: string // 저축 종류(자산 종류 중 선택). 진행률 대상.
  targetAmount: number // 만원
  targetDate: string // YYYY-MM
  groupId: string // 상위 목표 id, 없으면 ''
}

export interface RateEntry {
  person: Person
  rate: number // ISA 평가 수익률(%). 손실이면 음수.
}
