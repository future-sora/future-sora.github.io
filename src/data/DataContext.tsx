import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  type ReactNode,
} from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  ensureTabs,
  loadAll,
  addLedger,
  importLedger,
  updateLedger,
  deleteLedger,
  addAsset,
  rewriteAssets as rewriteAssetsRepo,
  updateAsset,
  deleteAsset,
  addGoal,
  updateGoal,
  deleteGoal,
  rewriteGoals as rewriteGoalsRepo,
  saveRates as saveRatesRepo,
} from '../lib/repo'
import { errMsg } from '../lib/util'
import { AuthError } from '../lib/googleAuth'
import type { LedgerEntry, AssetEntry, Goal, GoalGroup, RateEntry } from '../domain/types'
import type { GoalData } from '../domain/goals'

interface Ops<T> {
  add: (x: T) => Promise<void>
  update: (x: T) => Promise<void>
  remove: (id: string) => Promise<void>
}

interface DataValue {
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
   * base(편집 시작 때 데이터) 뒤로 시트가 바뀌었으면 GoalConflictError를 던진다.
   */
  rewriteGoals: (groups: GoalGroup[], goals: Goal[], base: GoalData) => Promise<void>
  /** 사람별 ISA 수익률(%) 저장. */
  saveRates: (entries: RateEntry[]) => Promise<void>
}

const DataCtx = createContext<DataValue | null>(null)

interface Failure {
  message: string
  needsSignIn: boolean
}

function toFailure(e: unknown): Failure {
  return { message: errMsg(e), needsSignIn: e instanceof AuthError }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth()
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [ledger, setLedger] = useState<LedgerEntry[]>([])
  const [assets, setAssets] = useState<AssetEntry[]>([])
  const [goals, setGoals] = useState<Goal[]>([])
  const [goalGroups, setGoalGroups] = useState<GoalGroup[]>([])
  const [rates, setRates] = useState<RateEntry[]>([])

  const reload = useCallback(async () => {
    setLoading(true)
    setFailure(null)
    try {
      const all = await loadAll()
      setLedger(all.ledger)
      setAssets(all.assets)
      setGoals(all.goals)
      setGoalGroups(all.goalGroups)
      setRates(all.rates)
      setLoaded(true)
    } catch (e) {
      setFailure(toFailure(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!token) {
      setLedger([])
      setAssets([])
      setGoals([])
      setGoalGroups([])
      setRates([])
      return
    }
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setFailure(null)
      try {
        await ensureTabs()
        if (cancelled) return
        await reload()
      } catch (e) {
        if (!cancelled) {
          setFailure(toFailure(e))
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token, reload])

  // 저장 실패는 화면마다 자기 문구로 알린다. 다시 로그인해야 풀리는 오류만 위쪽 배너로 올린다.
  function failSave(e: unknown): never {
    if (e instanceof AuthError) setFailure(toFailure(e))
    throw e
  }

  // 변경 후 재로드. 에러는 다시 던져 호출부가 알 수 있게.
  function makeOps<T>(
    add: (x: T) => Promise<void>,
    update: (x: T) => Promise<void>,
    remove: (id: string) => Promise<void>,
  ): Ops<T> {
    const run = async (fn: () => Promise<void>) => {
      setFailure(null)
      try {
        await fn()
        await reload()
      } catch (e) {
        failSave(e)
      }
    }
    return {
      add: (x) => run(() => add(x)),
      update: (x) => run(() => update(x)),
      remove: (id) => run(() => remove(id)),
    }
  }

  const value: DataValue = {
    loading,
    loaded,
    error: failure?.message ?? null,
    needsSignIn: failure?.needsSignIn ?? false,
    ledger,
    assets,
    goals,
    goalGroups,
    rates,
    reload,
    retryLoad: async () => {
      setFailure(null)
      try {
        await ensureTabs()
      } catch (e) {
        setFailure(toFailure(e))
        return
      }
      await reload()
    },
    clearError: () => setFailure(null),
    ledgerOps: makeOps(addLedger, updateLedger, deleteLedger),
    bulkAddLedger: async (entries) => {
      setFailure(null)
      try {
        await importLedger(entries)
        await reload()
      } catch (e) {
        failSave(e)
      }
    },
    applyLedgerChanges: async ({ creates, updates, deletes }) => {
      setFailure(null)
      try {
        // 삭제 먼저(행 식별은 id 기반이라 순서 무관) → 수정 → 추가는 append.
        for (const id of deletes) await deleteLedger(id)
        for (const e of updates) await updateLedger(e)
        if (creates.length > 0) await importLedger(creates)
        await reload()
      } catch (e) {
        failSave(e)
      }
    },
    assetOps: makeOps(addAsset, updateAsset, deleteAsset),
    rewriteAssets: async (entries) => {
      setFailure(null)
      try {
        await rewriteAssetsRepo(entries)
        await reload()
      } catch (e) {
        failSave(e)
      }
    },
    goalOps: makeOps(addGoal, updateGoal, deleteGoal),
    rewriteGoals: async (groups, entries, base) => {
      setFailure(null)
      try {
        await rewriteGoalsRepo(groups, entries, base)
        await reload()
      } catch (e) {
        failSave(e)
      }
    },
    saveRates: async (entries) => {
      setFailure(null)
      try {
        await saveRatesRepo(entries)
        await reload()
      } catch (e) {
        failSave(e)
      }
    },
  }

  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataValue {
  const v = useContext(DataCtx)
  if (!v) throw new Error('useData must be used within DataProvider')
  return v
}
