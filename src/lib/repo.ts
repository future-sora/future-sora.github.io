import {
  getSheetMeta,
  getValues,
  batchGetValues,
  appendRow,
  appendRows,
  updateValues,
  clearValues,
  batchUpdate,
} from './sheets'
import {
  LEDGER_HEADER,
  ASSETS_HEADER,
  GOALS_HEADER,
  RATES_HEADER,
  ledgerToRow,
  rowToLedger,
  assetToRow,
  rowToAsset,
  goalToRow,
  rowToGoal,
  rateToRow,
  rowToRate,
  parseRows,
} from './mappers'
import type { LedgerEntry, AssetEntry, Goal, RateEntry } from '../domain/types'

const TABS = {
  ledger: { title: 'ledger', header: LEDGER_HEADER, range: 'ledger!A:F' },
  assets: { title: 'assets', header: ASSETS_HEADER, range: 'assets!A:D' },
  goals: { title: 'goals', header: GOALS_HEADER, range: 'goals!A:D' },
  rates: { title: 'rates', header: RATES_HEADER, range: 'rates!A:B' },
} as const

const sheetIdCache = new Map<string, number>()

/** 앱 탭이 없으면 생성하고 헤더를 채운다. 로그인 후 1회 호출. 있는 탭의 빈 헤더는 loadAll이 채운다. */
export async function ensureTabs(): Promise<void> {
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
 * 네 탭을 batchGet 한 번으로 읽는다(시트 읽기 할당량: 사용자당 분당 60회).
 * 첫 줄이 빈 탭은 헤더를 채운다 — 별도 헤더 확인 요청 없이 읽은 값으로 판단한다.
 */
export async function loadAll(): Promise<{
  ledger: LedgerEntry[]
  assets: AssetEntry[]
  goals: Goal[]
  rates: RateEntry[]
}> {
  const tabs = [TABS.ledger, TABS.assets, TABS.goals, TABS.rates]
  const values = await batchGetValues(tabs.map((t) => t.range))
  await Promise.all(
    tabs
      .filter((_, i) => (values[i][0]?.length ?? 0) === 0)
      .map((t) => updateValues(`${t.title}!A1`, [t.header])),
  )
  const [l, a, g, r] = values
  return {
    ledger: parseRows(l, rowToLedger),
    assets: parseRows(a, rowToAsset),
    goals: parseRows(g, rowToGoal),
    rates: parseRows(r, rowToRate),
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

async function deleteRow(tabTitle: string, range: string, id: string): Promise<void> {
  const n = await findRowNumber(range, id)
  if (n == null) return
  let sheetId = sheetIdCache.get(tabTitle)
  if (sheetId == null) {
    ;(await getSheetMeta()).forEach((m) => sheetIdCache.set(m.title, m.sheetId))
    sheetId = sheetIdCache.get(tabTitle)
  }
  if (sheetId == null) throw new Error(`${tabTitle} 탭을 찾지 못했습니다.`)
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
  await updateValues(`goals!A${n}:D${n}`, [goalToRow(g)])
}
export async function deleteGoal(id: string): Promise<void> {
  await deleteRow(TABS.goals.title, TABS.goals.range, id)
}
/** 목표 데이터 행을 통째로 다시 쓴다(헤더 유지). 행 순서 = entries 순서. */
export async function rewriteGoals(entries: Goal[]): Promise<void> {
  await clearValues('goals!A2:D')
  if (entries.length > 0) await appendRows(TABS.goals.range, entries.map(goalToRow))
}

// --- rates ---
/** 사람별 ISA 수익률을 통째로 다시 쓴다(헤더 유지). */
export async function saveRates(entries: RateEntry[]): Promise<void> {
  await clearValues('rates!A2:B')
  if (entries.length > 0) await appendRows(TABS.rates.range, entries.map(rateToRow))
}
