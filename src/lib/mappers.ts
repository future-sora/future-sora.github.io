import { PERSONS, type Person } from '../config'
import type {
  LedgerEntry,
  AssetEntry,
  Goal,
  GoalGroup,
  RateEntry,
  EntryType,
} from '../domain/types'

export const LEDGER_HEADER = ['id', 'month', 'person', 'type', 'item', 'amount']
export const ASSETS_HEADER = ['id', 'person', 'kind', 'amount']
// group_id(소속 상위 목표)는 기존 4열 뒤에 붙인다(옛 4열 행·옛 앱과 호환).
export const GOALS_HEADER = ['id', 'kind', 'target_amount', 'target_date', 'group_id']
export const GOAL_GROUPS_HEADER = ['id', 'title', 'target_date', 'kinds']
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
export function goalToRow(g: Goal): (string | number)[] {
  return [g.id, g.kind, g.targetAmount, g.targetDate, g.groupId]
}

/** 옛 4열 행(E열 없음)은 소속 없음. */
export function rowToGoal(row: string[]): Goal | null {
  const [id, kind, targetRaw, targetDate, groupId = ''] = row
  if (!id || !kind || !isMonth(targetDate)) return null
  const targetAmount = Number(targetRaw)
  if (!Number.isFinite(targetAmount)) return null
  return { id, kind, targetAmount, targetDate, groupId }
}

// --- goal_groups (상위 목표. 순서 = 탭의 행 순서) ---
// kinds는 JSON 배열 문자열로 쓴다 — 자산 종류 이름에 쉼표가 들어갈 수 있어서(예: ISA (원금,저축)).
export function groupToRow(g: GoalGroup): (string | number)[] {
  return [g.id, g.title, g.targetDate, JSON.stringify(g.kinds)]
}

/** 옛 3열 행·빈 D열은 자산 없음. D열이 문자열 배열 JSON이 아니면(손으로 고친 경우) 행은 살리고 자산만 비운다. */
export function rowToGroup(row: string[]): GoalGroup | null {
  const [id, title, targetDate = '', kindsRaw = ''] = row
  if (!id || !title || (targetDate !== '' && !isMonth(targetDate))) return null
  return { id, title, targetDate, kinds: parseKinds(kindsRaw) }
}

function parseKinds(raw: string): string[] {
  if (raw === '') return []
  try {
    const v: unknown = JSON.parse(raw)
    return Array.isArray(v) && v.every((k) => typeof k === 'string') ? v : []
  } catch {
    return []
  }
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
