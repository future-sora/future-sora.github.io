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

/** 목표의 상세 항목. 목록 순서 = 입력 순서. */
export interface GoalItem {
  name: string
  amount: number // 만원
  date: string // YYYY-MM, 없으면 ''
}

export interface Goal {
  id: string
  kind: string // 저축 종류(자산 종류 중 선택). 진행률 대상.
  title: string // 없으면 '' (화면은 저축 종류로 대체)
  targetAmount: number // 만원. 항목이 있으면 항목 합계.
  targetDate: string // YYYY-MM
  items: GoalItem[]
}

export interface RateEntry {
  person: Person
  rate: number // ISA 평가 수익률(%). 손실이면 음수.
}
