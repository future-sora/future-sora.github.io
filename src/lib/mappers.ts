import { PERSONS, type Person } from '../config'
import type {
  LedgerEntry,
  AssetEntry,
  Goal,
  GoalItem,
  RateEntry,
  EntryType,
} from '../domain/types'
import { itemsTotal } from '../domain/goals'

export const LEDGER_HEADER = ['id', 'month', 'person', 'type', 'item', 'amount']
export const ASSETS_HEADER = ['id', 'person', 'kind', 'amount']
// title은 기존 4열 뒤에 붙인다(옛 4열 행·옛 앱과 호환).
export const GOALS_HEADER = ['id', 'kind', 'target_amount', 'target_date', 'title']
export const GOAL_ITEMS_HEADER = ['goal_id', 'name', 'amount', 'date']
export const RATES_HEADER = ['person', 'rate']

const isPerson = (v: string): v is Person =>
  (PERSONS as readonly string[]).includes(v)
const isType = (v: string): v is EntryType => v === '소득' || v === '소비'
const isMonth = (v: string): boolean => /^\d{4}-\d{2}$/.test(v)

// --- ledger ---
export function ledgerToRow(e: LedgerEntry): (string | number)[] {
  return [e.id, e.month, e.person, e.type, e.item, e.amount]
}

export function rowToLedger(row: string[]): LedgerEntry | null {
  const [id, month, person, type, item, amountRaw] = row
  if (!id || !item || !isMonth(month) || !isPerson(person) || !isType(type)) {
    return null
  }
  const amount = Number(amountRaw)
  if (!Number.isFinite(amount)) return null
  return { id, month, person, type, item, amount }
}

// --- assets ---
export function assetToRow(a: AssetEntry): (string | number)[] {
  return [a.id, a.person, a.kind, a.amount]
}

export function rowToAsset(row: string[]): AssetEntry | null {
  const [id, person, kind, amountRaw] = row
  if (!id || !kind || !isPerson(person)) return null
  const amount = Number(amountRaw)
  if (!Number.isFinite(amount)) return null
  return { id, person, kind, amount }
}

// --- goals ---
/** 목표 행. 항목은 goal_items 탭에 따로 쓴다(goalItemRows). */
export function goalToRow(g: Goal): (string | number)[] {
  return [g.id, g.kind, g.targetAmount, g.targetDate, g.title]
}

/** 항목은 비어 있다 — attachGoalItems로 붙인다. 옛 4열 행은 title ''. */
export function rowToGoal(row: string[]): Goal | null {
  const [id, kind, targetRaw, targetDate, title = ''] = row
  if (!id || !kind || !isMonth(targetDate)) return null
  const targetAmount = Number(targetRaw)
  if (!Number.isFinite(targetAmount)) return null
  return { id, kind, title, targetAmount, targetDate, items: [] }
}

// --- goal_items (목표별 상세 항목. 항목 순서 = 탭의 행 순서) ---
export interface GoalItemRow {
  goalId: string
  item: GoalItem
}

export function rowToGoalItem(row: string[]): GoalItemRow | null {
  const [goalId, name, amountRaw, date = ''] = row
  if (!goalId || !name || (date !== '' && !isMonth(date))) return null
  const amount = Number(amountRaw)
  // 화면 저장 규칙(0보다 큰 숫자)과 맞춘다 — 0 이하는 시트를 손으로 고친 경우뿐. 빈칸은 0이라 같이 걸러진다.
  if (!Number.isFinite(amount) || amount <= 0) return null
  return { goalId, item: { name, amount, date } }
}

/**
 * 항목을 행 순서대로 각 목표에 붙인 새 목록. 없는 목표를 가리키는 항목은 버린다.
 * 항목이 있는 목표의 목표액은 항목 합계로 맞춘다(옛 앱·수동 수정으로 C열이 어긋나도).
 */
export function attachGoalItems(goals: Goal[], rows: GoalItemRow[]): Goal[] {
  const byGoal = new Map<string, GoalItem[]>()
  for (const { goalId, item } of rows) {
    const list = byGoal.get(goalId)
    if (list) list.push(item)
    else byGoal.set(goalId, [item])
  }
  return goals.map((g) => {
    const items = byGoal.get(g.id)
    return items ? { ...g, items, targetAmount: itemsTotal(items) } : { ...g, items: [] }
  })
}

/** 저장할 항목 행: 목표 순서 → 항목 순서. 목록에 없는 목표의 항목은 생기지 않는다. */
export function goalItemRows(goals: Goal[]): (string | number)[][] {
  return goals.flatMap((g) => g.items.map((i) => [g.id, i.name, i.amount, i.date]))
}

// --- rates (사람별 ISA 수익률 %) ---
export function rateToRow(r: RateEntry): (string | number)[] {
  return [r.person, r.rate]
}

export function rowToRate(row: string[]): RateEntry | null {
  const [person, rateRaw] = row
  if (!isPerson(person)) return null
  const rate = Number(rateRaw)
  if (!Number.isFinite(rate)) return null
  return { person, rate }
}

/** 헤더 행을 제외하고 유효한 행만 파싱. (헤더는 첫 행으로 가정) */
export function parseRows<T>(
  rows: string[][],
  rowTo: (row: string[]) => T | null,
): T[] {
  const out: T[] = []
  for (let i = 1; i < rows.length; i++) {
    const parsed = rowTo(rows[i])
    if (parsed) out.push(parsed)
  }
  return out
}
