// DataProvider(DataContext.tsx)와 나눈 이유: 컴포넌트와 훅을 한 파일에서 내보내면 개발 서버가
// 그 파일을 Fast Refresh하지 못하고, 갱신 때 옛 Provider와 새 context가 어긋나 화면 전체가 빈다.
import { createContext, useContext } from 'react'
import type { LedgerEntry, AssetEntry, Goal, GoalGroup, RateEntry } from '../domain/types'
import type { GoalData } from '../domain/goals'

export interface Ops<T> {
  add: (x: T) => Promise<void>
  update: (x: T) => Promise<void>
  remove: (id: string) => Promise<void>
}

export interface DataValue {
  loading: boolean
  /** 첫 로드가 끝났나. false인 동안 빈 배열은 '데이터 없음'이 아니라 '아직 모름'이다. */
  loaded: boolean
  error: string | null
  /** error가 다시 로그인해야 풀리는 오류인가(토큰 만료·인증 거부·권한 없음). */
  needsSignIn: boolean
  ledger: LedgerEntry[]
  assets: AssetEntry[]
  goals: Goal[]
  goalGroups: GoalGroup[]
  rates: RateEntry[]
  reload: () => Promise<void>
  /** 오류 배너의 새로고침: 탭 확인(없으면 생성)부터 다시 한 뒤 읽는다. 탭 생성이 실패했을 때도 풀린다. */
  retryLoad: () => Promise<void>
  clearError: () => void
  ledgerOps: Ops<LedgerEntry>
  /** 여러 ledger 항목을 한 번에 추가(한 번만 재로드). 예: 새 달 정기항목 복제. */
  bulkAddLedger: (entries: LedgerEntry[]) => Promise<void>
  /** 표 편집 저장: 삭제·수정·추가를 한 번에 적용하고 한 번만 재로드. */
  applyLedgerChanges: (changes: {
    creates: LedgerEntry[]
    updates: LedgerEntry[]
    deletes: string[]
  }) => Promise<void>
  assetOps: Ops<AssetEntry>
  /** 자산 표 편집 저장: 현재 순서대로 자산 탭을 통째로 다시 쓴다(순서·삭제·이름변경 반영). */
  rewriteAssets: (entries: AssetEntry[]) => Promise<void>
  goalOps: Ops<Goal>
  /**
   * 목표 표 편집 저장: 현재 순서대로 상위 목표·목표 탭을 통째로 다시 쓴다.
   * base(편집 시작 때 데이터) 뒤로 시트가 바뀌었으면 데이터를 다시 읽고 GoalConflictError를 던진다.
   */
  rewriteGoals: (groups: GoalGroup[], goals: Goal[], base: GoalData) => Promise<void>
  /** 사람별 ISA 수익률(%) 저장. */
  saveRates: (entries: RateEntry[]) => Promise<void>
}

export const DataCtx = createContext<DataValue | null>(null)

export function useData(): DataValue {
  const v = useContext(DataCtx)
  if (!v) throw new Error('useData must be used within DataProvider')
  return v
}
