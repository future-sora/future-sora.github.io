import {
  useState,
  useCallback,
  useEffect,
  type ReactNode,
} from 'react'
import { useAuth } from '../auth/useAuth'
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
  GoalConflictError,
  saveRates as saveRatesRepo,
} from '../lib/repo'
import { errMsg } from '../lib/util'
import { AuthError } from '../lib/googleAuth'
import type { LedgerEntry, AssetEntry, Goal, GoalGroup, RateEntry } from '../domain/types'
import { DataCtx, type DataValue, type Ops } from './useData'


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
        // 충돌이면 지금 시트를 다시 읽어 둔다: 취소하고 다시 편집할 때 최신 데이터에서 시작하게.
        if (e instanceof GoalConflictError) await reload()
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
