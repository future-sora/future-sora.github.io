import { describe, it, expect } from 'vitest'
import { rewriteRowsRequests } from './sheets'

describe('rewriteRowsRequests', () => {
  const sheet = { sheetId: 7, rowCount: 1000 }

  it('헤더 아래 열 범위를 행 끝까지 덮어쓰고, 남는 칸은 값만 지운다', () => {
    expect(rewriteRowsRequests(sheet, 3, [['g1', 300, '']])).toEqual([
      {
        updateCells: {
          range: { sheetId: 7, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: 3 },
          rows: [
            {
              values: [
                { userEnteredValue: { stringValue: 'g1' } },
                { userEnteredValue: { numberValue: 300 } },
                {},
              ],
            },
          ],
          fields: 'userEnteredValue',
        },
      },
    ])
  })

  it('행이 없으면 헤더 아래를 전부 비운다', () => {
    const [req] = rewriteRowsRequests(sheet, 3, [])
    expect(req).toMatchObject({ updateCells: { rows: [] } })
  })

  it('헤더와 행이 탭 행 수를 넘으면 모자란 만큼 행을 먼저 늘린다', () => {
    const rows = [['a'], ['b'], ['c']]
    expect(rewriteRowsRequests({ sheetId: 7, rowCount: 2 }, 1, rows)[0]).toEqual({
      appendDimension: { sheetId: 7, dimension: 'ROWS', length: 2 },
    })
    expect(rewriteRowsRequests({ sheetId: 7, rowCount: 4 }, 1, rows)).toHaveLength(1)
  })
})
