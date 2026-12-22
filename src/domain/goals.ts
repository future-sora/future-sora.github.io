import type { Goal, GoalGroup } from './types'

/** 편집 중인 상위 목표(입력 문자열 그대로). id는 추가할 때 정해 두어 하위 목표가 가리킬 수 있다. */
export interface GroupDraft {
  id: string
  title: string
  targetDate: string // YYYY-MM 또는 ''
  kinds: string[] // 진행률에 셀 자산 종류
}

/** 편집 중인 목표 행(입력 문자열 그대로). */
export interface GoalDraft {
  goalId: string | null // 기존 목표 id(저장 시 재사용). 새 행은 null.
  kind: string
  targetAmount: string
  targetDate: string
  groupId: string // 상위 목표 id, 없으면 ''
}

export type DraftsResult =
  | { ok: true; groups: GoalGroup[]; goals: Goal[] }
  | { ok: false; error: string }

const isMonth = (v: string): boolean => /^\d{4}-\d{2}$/.test(v)

// 0.1+0.2 같은 부동소수 잡음을 걷어 낸다(만원 금액 합계용).
const roundSum = (n: number): number => Math.round(n * 1e6) / 1e6

/**
 * 편집 내용 → 저장할 상위 목표·목표 목록. 첫 오류에서 멈추고 그 문구를 돌려준다.
 * - 상위 목표: 이름 필수, 시점은 빈칸 또는 YYYY-MM.
 * - 목표: 이름·목표액이 모두 빈 행은 건너뛰고, 목표액만 있으면 오류. 저장 목록에 없는(삭제된) 상위 목표를 가리키면 소속 없음.
 */
export function draftsToGoals(
  groupDrafts: readonly GroupDraft[],
  goalDrafts: readonly GoalDraft[],
  makeId: () => string,
): DraftsResult {
  const groups: GoalGroup[] = []
  for (const d of groupDrafts) {
    const title = d.title.trim()
    if (!title) return { ok: false, error: '상위 목표 이름을 입력하세요.' }
    const targetDate = d.targetDate.trim()
    if (targetDate !== '' && !isMonth(targetDate)) {
      return { ok: false, error: `상위 목표 시점을 YYYY-MM으로 입력하세요. (${title})` }
    }
    groups.push({ id: d.id, title, targetDate, kinds: [...new Set(d.kinds)] })
  }
  const groupIds = new Set(groups.map((g) => g.id))

  const goals: Goal[] = []
  for (const d of goalDrafts) {
    const kind = d.kind.trim()
    if (!kind) {
      // 빈 줄은 버리고, 목표액을 넣었는데 이름만 빠진 줄은 조용히 잃지 않게 오류로 알린다.
      const amount = d.targetAmount.trim()
      if (amount === '') continue
      return { ok: false, error: `목표액을 넣은 항목의 이름을 입력하세요. (${amount}만원)` }
    }
    const targetAmount = Number(d.targetAmount)
    if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
      return { ok: false, error: `목표액은 0보다 큰 숫자여야 합니다. (${kind})` }
    }
    if (!isMonth(d.targetDate)) {
      return { ok: false, error: `시점을 YYYY-MM으로 입력하세요. (${kind})` }
    }
    goals.push({
      id: d.goalId ?? makeId(),
      kind,
      targetAmount,
      targetDate: d.targetDate,
      groupId: groupIds.has(d.groupId) ? d.groupId : '',
    })
  }
  return { ok: true, groups, goals }
}

/**
 * 화면 배치: 상위 목표별 하위 목표(행 순서 유지)와 소속 없는 목표.
 * 없는 상위 목표를 가리키는 목표도 소속 없는 목표로 본다.
 */
export function splitByGroup<T extends { groupId: string }>(
  groupIds: readonly string[],
  goals: readonly T[],
): { byGroup: Map<string, T[]>; loose: T[] } {
  const byGroup = new Map<string, T[]>(groupIds.map((id) => [id, []]))
  const loose: T[] = []
  for (const g of goals) {
    const list = byGroup.get(g.groupId)
    if (list) list.push(g)
    else loose.push(g)
  }
  return { byGroup, loose }
}

/** 목표액 합계(만원). 상위 목표 줄·전체 합계 줄의 목표액. */
export function sumTargets(goals: readonly Pick<Goal, 'targetAmount'>[]): number {
  return roundSum(goals.reduce((s, g) => s + g.targetAmount, 0))
}

/** 시트에 저장된 목표 데이터(목표 + 상위 목표). */
export interface GoalData {
  goals: Goal[]
  goalGroups: GoalGroup[]
}

/** 편집을 시작할 때 본 데이터(base)와 지금 시트의 데이터(fresh)가 다른가. 둘 다 같은 매퍼로 읽은 값이어야 한다. */
export function goalDataChanged(base: GoalData, fresh: GoalData): boolean {
  return (
    JSON.stringify([base.goals, base.goalGroups]) !== JSON.stringify([fresh.goals, fresh.goalGroups])
  )
}
