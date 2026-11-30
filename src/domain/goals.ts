import type { Goal, GoalItem } from './types'

/** 편집 중인 항목(입력 문자열 그대로). */
export interface GoalItemDraft {
  name: string
  amount: string
  date: string // YYYY-MM 또는 ''
}

/** 편집 중인 목표 행(입력 문자열 그대로). */
export interface GoalDraft {
  goalId: string | null // 기존 목표 id(저장 시 재사용). 새 행은 null.
  kind: string
  title: string
  targetAmount: string // 항목이 있으면 무시(항목 합계 사용)
  targetDate: string
  items: GoalItemDraft[]
}

export type DraftsResult = { ok: true; goals: Goal[] } | { ok: false; error: string }

const isMonth = (v: string): boolean => /^\d{4}-\d{2}$/.test(v)

// 0.1+0.2 같은 부동소수 잡음을 걷어 낸다(만원 금액 합계용).
const roundSum = (n: number): number => Math.round(n * 1e6) / 1e6

/** 항목 금액 합계(만원). 시트에 저장되므로 부동소수 잡음을 걷어 낸다. */
export function itemsTotal(items: readonly GoalItem[]): number {
  return roundSum(items.reduce((s, i) => s + i.amount, 0))
}

/**
 * 목표 전체 합계(만원). 목표액은 모두 더하고, 현재값은 저축 종류마다 한 번만 더한다
 * — 같은 종류 목표가 둘이면 같은 자산을 두 번 세게 되므로.
 */
export function goalsSummary(
  goals: readonly Pick<Goal, 'kind' | 'targetAmount'>[],
  currentByKind: (kind: string) => number,
): { target: number; current: number } {
  const kinds = new Set(goals.map((g) => g.kind))
  return {
    target: roundSum(goals.reduce((s, g) => s + g.targetAmount, 0)),
    current: roundSum([...kinds].reduce((s, k) => s + currentByKind(k), 0)),
  }
}

/**
 * 편집 중 항목의 합계(만원). 이름 있는 항목이 없으면 null — 목표액을 직접 입력하는 상태.
 * 아직 숫자가 아닌 금액은 0으로 센다(저장 때 draftsToGoals가 오류로 막는다).
 */
export function draftItemsTotal(items: readonly GoalItemDraft[]): number | null {
  const named = items.filter((i) => i.name.trim() !== '')
  if (named.length === 0) return null
  return itemsTotal(
    named.map((i) => {
      const amount = Number(i.amount)
      return { name: i.name, amount: Number.isFinite(amount) ? amount : 0, date: i.date }
    }),
  )
}

/**
 * 편집 행 → 저장할 목표 목록. 첫 오류에서 멈추고 그 문구를 돌려준다.
 * - 종류 없는 행은 항목째 건너뜀. 이름 없는 항목은 건너뜀.
 * - 남은 항목이 있으면 목표액 = 항목 합계, 없으면 직접 입력한 목표액.
 */
export function draftsToGoals(drafts: readonly GoalDraft[], makeId: () => string): DraftsResult {
  const goals: Goal[] = []
  for (const d of drafts) {
    const kind = d.kind.trim()
    if (!kind) continue

    const items: GoalItem[] = []
    for (const it of d.items) {
      const name = it.name.trim()
      if (!name) continue
      const amount = Number(it.amount)
      if (!Number.isFinite(amount) || amount <= 0) {
        return { ok: false, error: `항목 금액은 0보다 큰 숫자여야 합니다. (${name})` }
      }
      const date = it.date.trim()
      if (date !== '' && !isMonth(date)) {
        return { ok: false, error: `항목 시기를 YYYY-MM으로 입력하세요. (${name})` }
      }
      items.push({ name, amount, date })
    }

    let targetAmount: number
    if (items.length > 0) {
      targetAmount = itemsTotal(items)
    } else {
      targetAmount = Number(d.targetAmount)
      if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
        return { ok: false, error: `목표액은 0보다 큰 숫자여야 합니다. (${kind})` }
      }
    }
    if (!isMonth(d.targetDate)) {
      return { ok: false, error: `시점을 YYYY-MM으로 입력하세요. (${kind})` }
    }

    goals.push({
      id: d.goalId ?? makeId(),
      kind,
      title: d.title.trim(),
      targetAmount,
      targetDate: d.targetDate,
      items,
    })
  }
  return { ok: true, goals }
}
