import {
  getSheetMeta,
  getValues,
  batchGetValues,
  appendRow,
  appendRows,
  updateValues,
  clearValues,
  batchUpdate,
  rewriteRowsRequests,
} from './sheets'
import {
  LEDGER_HEADER,
  ASSETS_HEADER,
  GOALS_HEADER,
  GOAL_GROUPS_HEADER,
  RATES_HEADER,
  ledgerToRow,
  rowToLedger,
  assetToRow,
  rowToAsset,
  goalToRow,
  rowToGoal,
  groupToRow,
  rowToGroup,
  rateToRow,
  rowToRate,
  parseRows,
} from './mappers'
import type { LedgerEntry, AssetEntry, Goal, GoalGroup, RateEntry } from '../domain/types'
import { goalDataChanged, type GoalData } from '../domain/goals'

const TABS = {
  ledger: { title: 'ledger', header: LEDGER_HEADER, range: 'ledger!A:F' },
  assets: { title: 'assets', header: ASSETS_HEADER, range: 'assets!A:D' },
  goals: { title: 'goals', header: GOALS_HEADER, range: 'goals!A:E' },
  rates: { title: 'rates', header: RATES_HEADER, range: 'rates!A:B' },
  goalGroups: { title: 'goal_groups', header: GOAL_GROUPS_HEADER, range: 'goal_groups!A:D' },
} as const

const sheetIdCache = new Map<string, number>()

let ensuring: Promise<void> | null = null

/**
 * 앱 탭이 없으면 생성하고 헤더를 채운다. 로그인 후 1회 호출. 있는 탭의 빈 헤더는 loadAll이 채운다.
 * 동시에 여러 번 불리면(개발 모드 StrictMode의 이중 실행 등) 진행 중인 한 번을 같이 기다린다
 * — 각자 탭을 만들면 같은 이름 addSheet가 겹쳐 400이 난다.
 */
export function ensureTabs(): Promise<void> {
  ensuring ??= createMissingTabs().finally(() => {
    ensuring = null
  })
  return ensuring
}

async function createMissingTabs(): Promise<void> {
  const meta = await getSheetMeta()
  meta.forEach((m) => sheetIdCache.set(m.title, m.sheetId))
  const existing = new Set(meta.map((m) => m.title))

  const toCreate = Object.values(TABS).filter((t) => !existing.has(t.title))
  if (toCreate.length > 0) {
    await batchUpdate(
      toCreate.map((t) => ({ addSheet: { properties: { title: t.title } } })),
    )
    const meta2 = await getSheetMeta()
    meta2.forEach((m) => sheetIdCache.set(m.title, m.sheetId))
    await Promise.all(toCreate.map((t) => updateValues(`${t.title}!A1`, [t.header])))
  }
}

// --- load ---
/**
 * 앱 탭 전부를 batchGet 한 번으로 읽는다(시트 읽기 할당량: 사용자당 분당 60회).
 * 첫 줄이 빈 탭은 헤더를 채우고, 열이 늘어난 탭(goals 4→5열 group_id, goal_groups 3→4열 kinds)의
 * 옛 헤더는 새 헤더로 맞춘다
 * — 별도 헤더 확인 요청 없이 읽은 값으로 판단한다.
 */
export async function loadAll(): Promise<{
  ledger: LedgerEntry[]
  assets: AssetEntry[]
  goals: Goal[]
  goalGroups: GoalGroup[]
  rates: RateEntry[]
}> {
  const tabs = [TABS.ledger, TABS.assets, TABS.goals, TABS.rates, TABS.goalGroups]
  const values = await batchGetValues(tabs.map((t) => t.range))
  await Promise.all(
    tabs
      .filter((t, i) => {
        const len = values[i][0]?.length ?? 0
        return len === 0 || ((t === TABS.goals || t === TABS.goalGroups) && len < t.header.length)
      })
      .map((t) => updateValues(`${t.title}!A1`, [t.header])),
  )
  const [l, a, g, r, gg] = values
  return {
    ledger: parseRows(l, rowToLedger),
    assets: parseRows(a, rowToAsset),
    ...parseGoalTabs(g, gg),
    rates: parseRows(r, rowToRate),
  }
}

function parseGoalTabs(goalValues: string[][], groupValues: string[][]): GoalData {
  const goalGroups = parseRows(groupValues, rowToGroup)
  // 없는 상위 목표를 가리키는 소속(시트를 손으로 고친 경우)은 소속 없음으로 읽는다.
  const groupIds = new Set(goalGroups.map((x) => x.id))
  const goals = parseRows(goalValues, rowToGoal).map((x) =>
    groupIds.has(x.groupId) ? x : { ...x, groupId: '' },
  )
  return { goals, goalGroups }
}

/** 편집을 시작한 뒤 다른 곳(다른 기기·다른 사람)에서 목표가 바뀌어 저장을 멈췄다. */
export class GoalConflictError extends Error {
  constructor() {
    super('goal data changed since editing started')
    this.name = 'GoalConflictError'
  }
}

// --- helpers ---
/** id로 시트 행번호(1-based, 헤더=1)를 찾는다. */
async function findRowNumber(range: string, id: string): Promise<number | null> {
  const rows = await getValues(range)
  for (let i = 1; i < rows.length; i++) {
    if (rows[i]?.[0] === id) return i + 1
  }
  return null
}

async function sheetIdOf(tabTitle: string): Promise<number> {
  let sheetId = sheetIdCache.get(tabTitle)
  if (sheetId == null) {
    ;(await getSheetMeta()).forEach((m) => sheetIdCache.set(m.title, m.sheetId))
    sheetId = sheetIdCache.get(tabTitle)
  }
  if (sheetId == null) throw new Error(`${tabTitle} 탭을 찾지 못했습니다.`)
  return sheetId
}

async function deleteRow(tabTitle: string, range: string, id: string): Promise<void> {
  const n = await findRowNumber(range, id)
  if (n == null) return
  const sheetId = await sheetIdOf(tabTitle)
  await batchUpdate([
    {
      deleteDimension: {
        range: { sheetId, dimension: 'ROWS', startIndex: n - 1, endIndex: n },
      },
    },
  ])
}

// --- ledger CRUD ---
export async function addLedger(e: LedgerEntry): Promise<void> {
  await appendRow(TABS.ledger.range, ledgerToRow(e))
}
export async function importLedger(entries: LedgerEntry[]): Promise<void> {
  if (entries.length === 0) return
  await appendRows(TABS.ledger.range, entries.map(ledgerToRow))
}
export async function updateLedger(e: LedgerEntry): Promise<void> {
  const n = await findRowNumber(TABS.ledger.range, e.id)
  if (n == null) throw new Error('수정 대상 행을 찾지 못했습니다.')
  await updateValues(`ledger!A${n}:F${n}`, [ledgerToRow(e)])
}
export async function deleteLedger(id: string): Promise<void> {
  await deleteRow(TABS.ledger.title, TABS.ledger.range, id)
}

// --- assets CRUD ---
export async function addAsset(a: AssetEntry): Promise<void> {
  await appendRow(TABS.assets.range, assetToRow(a))
}
/** 자산 데이터 행을 통째로 다시 쓴다(헤더 유지). 행 순서 = entries 순서. */
export async function rewriteAssets(entries: AssetEntry[]): Promise<void> {
  await clearValues('assets!A2:D')
  if (entries.length > 0) await appendRows(TABS.assets.range, entries.map(assetToRow))
}
export async function updateAsset(a: AssetEntry): Promise<void> {
  const n = await findRowNumber(TABS.assets.range, a.id)
  if (n == null) throw new Error('수정 대상 행을 찾지 못했습니다.')
  await updateValues(`assets!A${n}:D${n}`, [assetToRow(a)])
}
export async function deleteAsset(id: string): Promise<void> {
  await deleteRow(TABS.assets.title, TABS.assets.range, id)
}

// --- goals CRUD ---
export async function addGoal(g: Goal): Promise<void> {
  await appendRow(TABS.goals.range, goalToRow(g))
}
export async function updateGoal(g: Goal): Promise<void> {
  const n = await findRowNumber(TABS.goals.range, g.id)
  if (n == null) throw new Error('수정 대상 행을 찾지 못했습니다.')
  await updateValues(`goals!A${n}:E${n}`, [goalToRow(g)])
}
export async function deleteGoal(id: string): Promise<void> {
  await deleteRow(TABS.goals.title, TABS.goals.range, id)
}
/**
 * 상위 목표와 목표 데이터 행을 통째로 다시 쓴다(헤더 유지). 행 순서 = 넘긴 순서.
 * 두 탭을 batchUpdate 한 번으로 쓴다: 하나라도 실패하면 아무것도 적용되지 않아,
 * 중간 실패로 탭이 비거나 목표가 없는 상위 목표를 가리키는 일이 없다.
 * 탭 id·행 수는 저장마다 새로 읽는다(열려 있는 동안 탭이 다시 만들어지거나 행 수가 바뀔 수 있다).
 * base = 편집을 시작할 때 본 데이터. 그 뒤 시트가 바뀌었으면 GoalConflictError로 멈춘다.
 */
export async function rewriteGoals(
  groups: GoalGroup[],
  goals: Goal[],
  base: GoalData,
): Promise<void> {
  // 편집을 시작할 때 본 데이터와 지금 시트가 다르면 덮어쓰지 않는다(다른 기기의 변경을 지우지 않게).
  // 확인과 쓰기 사이의 짧은 틈은 막지 못한다.
  const [goalValues, groupValues] = await batchGetValues([TABS.goals.range, TABS.goalGroups.range])
  if (goalDataChanged(base, parseGoalTabs(goalValues, groupValues))) throw new GoalConflictError()
  const meta = await getSheetMeta()
  meta.forEach((m) => sheetIdCache.set(m.title, m.sheetId))
  const tab = (title: string) => {
    const m = meta.find((x) => x.title === title)
    if (!m) throw new Error(`${title} 탭을 찾지 못했습니다.`)
    return m
  }
  await batchUpdate([
    ...rewriteRowsRequests(
      tab(TABS.goalGroups.title),
      TABS.goalGroups.header.length,
      groups.map(groupToRow),
    ),
    ...rewriteRowsRequests(tab(TABS.goals.title), TABS.goals.header.length, goals.map(goalToRow)),
  ])
}

// --- rates ---
/** 사람별 ISA 수익률을 통째로 다시 쓴다(헤더 유지). */
export async function saveRates(entries: RateEntry[]): Promise<void> {
  await clearValues('rates!A2:B')
  if (entries.length > 0) await appendRows(TABS.rates.range, entries.map(rateToRow))
}
