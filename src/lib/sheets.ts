import { AuthError, getValidToken } from './googleAuth'
import { SPREADSHEET_ID } from '../config'

const BASE = 'https://sheets.googleapis.com/v4/spreadsheets'

async function authedFetch(url: string, init?: RequestInit): Promise<Response> {
  const token = await getValidToken()
  return fetch(url, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  })
}

function httpError(action: string, status: number): Error {
  if (status === 403) return new AuthError(`${action}: 권한 없음(시트 공유/스코프 확인)`)
  if (status === 401) return new AuthError(`${action}: 인증 만료(다시 로그인 필요)`)
  return new Error(`${action}: HTTP ${status}`)
}

/** T3 검증용: 시트 메타 제목을 읽어 접근 확인. */
export async function pingSpreadsheet(): Promise<{
  ok: boolean
  title?: string
  error?: string
}> {
  try {
    const r = await authedFetch(`${BASE}/${SPREADSHEET_ID}?fields=properties.title`)
    if (!r.ok) return { ok: false, error: httpError('시트 접근', r.status).message }
    const j = (await r.json()) as { properties?: { title?: string } }
    return { ok: true, title: j.properties?.title }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

export interface SheetMeta {
  title: string
  sheetId: number
  /** 탭의 행 수(그리드 크기). */
  rowCount: number
}

export async function getSheetMeta(): Promise<SheetMeta[]> {
  const r = await authedFetch(
    `${BASE}/${SPREADSHEET_ID}?fields=sheets.properties(title,sheetId,gridProperties.rowCount)`,
  )
  if (!r.ok) throw httpError('메타 조회', r.status)
  const j = (await r.json()) as {
    sheets?: {
      properties: { title: string; sheetId: number; gridProperties?: { rowCount?: number } }
    }[]
  }
  return (j.sheets ?? []).map((s) => ({
    title: s.properties.title,
    sheetId: s.properties.sheetId,
    rowCount: s.properties.gridProperties?.rowCount ?? 0,
  }))
}

export async function getValues(range: string): Promise<string[][]> {
  const r = await authedFetch(
    `${BASE}/${SPREADSHEET_ID}/values/${encodeURIComponent(range)}`,
  )
  if (!r.ok) throw httpError(`읽기(${range})`, r.status)
  const j = (await r.json()) as { values?: string[][] }
  return j.values ?? []
}

/** 여러 범위를 한 요청으로 읽는다(읽기 할당량에서 1회로 센다). 결과는 ranges 순서. */
export async function batchGetValues(ranges: string[]): Promise<string[][][]> {
  const qs = ranges.map((range) => `ranges=${encodeURIComponent(range)}`).join('&')
  const r = await authedFetch(`${BASE}/${SPREADSHEET_ID}/values:batchGet?${qs}`)
  if (!r.ok) throw httpError(`읽기(${ranges.join(', ')})`, r.status)
  const j = (await r.json()) as { valueRanges?: { values?: string[][] }[] }
  return ranges.map((_, i) => j.valueRanges?.[i]?.values ?? [])
}

export async function appendRow(
  range: string,
  values: (string | number)[],
): Promise<void> {
  const r = await authedFetch(
    `${BASE}/${SPREADSHEET_ID}/values/${encodeURIComponent(
      range,
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: 'POST', body: JSON.stringify({ values: [values] }) },
  )
  if (!r.ok) throw httpError(`추가(${range})`, r.status)
}

export async function appendRows(
  range: string,
  rows: (string | number)[][],
): Promise<void> {
  if (rows.length === 0) return
  const r = await authedFetch(
    `${BASE}/${SPREADSHEET_ID}/values/${encodeURIComponent(
      range,
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: 'POST', body: JSON.stringify({ values: rows }) },
  )
  if (!r.ok) throw httpError(`일괄추가(${range})`, r.status)
}

export async function updateValues(
  range: string,
  values: (string | number)[][],
): Promise<void> {
  const r = await authedFetch(
    `${BASE}/${SPREADSHEET_ID}/values/${encodeURIComponent(
      range,
    )}?valueInputOption=RAW`,
    { method: 'PUT', body: JSON.stringify({ values }) },
  )
  if (!r.ok) throw httpError(`수정(${range})`, r.status)
}

export async function clearValues(range: string): Promise<void> {
  const r = await authedFetch(
    `${BASE}/${SPREADSHEET_ID}/values/${encodeURIComponent(range)}:clear`,
    { method: 'POST', body: '{}' },
  )
  if (!r.ok) throw httpError(`초기화(${range})`, r.status)
}

export async function batchUpdate(requests: unknown[]): Promise<void> {
  const r = await authedFetch(`${BASE}/${SPREADSHEET_ID}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests }),
  })
  if (!r.ok) throw httpError('batchUpdate', r.status)
}

type Cell = { userEnteredValue?: { stringValue: string } | { numberValue: number } }

function toCell(v: string | number): Cell {
  if (typeof v === 'number') return { userEnteredValue: { numberValue: v } }
  return v === '' ? {} : { userEnteredValue: { stringValue: v } }
}

/**
 * 탭의 헤더 아래(2행~끝) 앞쪽 columnCount열을 rows로 통째로 바꾸는 batchUpdate 요청들.
 * rows가 덮지 못한 칸은 값만 지워진다(서식 유지). 값은 RAW 쓰기와 같게 숫자·문자열 그대로 넣는다.
 * updateCells는 탭 행 수를 늘리지 않으므로, 헤더+rows가 넘치면 모자란 행을 먼저 붙인다.
 */
export function rewriteRowsRequests(
  sheet: Pick<SheetMeta, 'sheetId' | 'rowCount'>,
  columnCount: number,
  rows: (string | number)[][],
): object[] {
  const { sheetId, rowCount } = sheet
  const missing = rows.length + 1 - rowCount
  return [
    ...(missing > 0 ? [{ appendDimension: { sheetId, dimension: 'ROWS', length: missing } }] : []),
    {
      updateCells: {
        range: { sheetId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: columnCount },
        rows: rows.map((r) => ({ values: r.map(toCell) })),
        fields: 'userEnteredValue',
      },
    },
  ]
}
