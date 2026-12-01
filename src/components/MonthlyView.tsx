import { useEffect, useMemo, useState } from 'react'
import { useData } from '../data/DataContext'
import { PERSONS, type Person } from '../config'
import type { EntryType, LedgerEntry } from '../domain/types'
import { summarizeMonth, previousMonthWithData, listMonths } from '../domain/aggregate'
import { ITEM_PRESETS } from '../domain/categories'
import { newId, currentMonth, fmtMoney } from '../lib/util'
import { MonthDropdown } from './MonthDropdown'
import { useRowDnD } from '../lib/useRowDnD'
import { LoadingOverlay } from './LoadingOverlay'
import { Icon } from './Icon'

const TYPES: EntryType[] = ['소득', '소비']

interface EditRow {
  id: string // React key (세션 내 안정). 프리셋/기존 항목은 `type:item`, 추가 행은 uuid.
  item: string // 항목명(편집모드에서 변경 가능)
  amounts: Record<Person, string> // 사람별 입력 문자열(만원)
}

type Grid = Record<EntryType, EditRow[]>

function sumCell(
  entries: LedgerEntry[],
  month: string,
  type: EntryType,
  item: string,
  person: Person,
): number {
  return entries
    .filter(
      (e) =>
        e.month === month && e.type === type && e.item === item && e.person === person,
    )
    .reduce((s, e) => s + e.amount, 0)
}

/**
 * 해당 달·구분의 항목 행을 구성. 값이 있는 항목만 보여준다(빈 항목은 숨김).
 * prefillMonth가 있으면(새 달) 그 달의 항목·금액을 디폴트로 미리 채운다.
 * alwaysShow 항목은 값이 없어도 항상 행으로 보인다(예: 월급).
 */
function buildRows(
  type: EntryType,
  ledger: LedgerEntry[],
  month: string,
  prefillMonth: string | null,
  alwaysShow: string[] = [],
): EditRow[] {
  const monthItems = ledger
    .filter((e) => e.month === month && e.type === type)
    .map((e) => e.item)
  const prevItems = prefillMonth
    ? ledger.filter((e) => e.month === prefillMonth && e.type === type).map((e) => e.item)
    : []
  const rows: EditRow[] = []
  // 시트 행 순서(등장 순)를 그대로 표시 순서로 쓴다(저장 시 순서대로 재기록되므로 유지됨).
  for (const item of [...new Set([...monthItems, ...prevItems, ...alwaysShow])]) {
    const amounts = Object.fromEntries(
      PERSONS.map((p) => {
        const saved = sumCell(ledger, month, type, item, p)
        if (saved > 0) return [p, fmtMoney(saved)]
        if (prefillMonth) {
          const prev = sumCell(ledger, prefillMonth, type, item, p)
          return [p, prev > 0 ? fmtMoney(prev) : '']
        }
        return [p, '']
      }),
    ) as Record<Person, string>
    // 빈 항목 숨김. 단 alwaysShow(월급 등)는 빈 채로도 표시.
    if (PERSONS.every((p) => amounts[p] === '') && !alwaysShow.includes(item)) continue
    rows.push({ id: `${type}:${item}`, item, amounts })
  }
  return rows
}

/** prefill: 소비를 최신 달 기준으로 미리 채움. salaryRow: 월급 행을 빈 채로도 표시. */
function buildGrid(
  ledger: LedgerEntry[],
  month: string,
  prefill: boolean,
  salaryRow: boolean,
): { grid: Grid; prefilled: boolean } {
  const prefillMonth = prefill ? previousMonthWithData(ledger, month) : null
  return {
    grid: {
      소득: buildRows('소득', ledger, month, null, salaryRow ? ['월급'] : []),
      소비: buildRows('소비', ledger, month, prefillMonth),
    },
    prefilled: prefillMonth != null,
  }
}

function emptyRow(): EditRow {
  return {
    id: newId(),
    item: '',
    amounts: Object.fromEntries(PERSONS.map((p) => [p, ''])) as Record<Person, string>,
  }
}

/** "YYYY-MM"에 delta개월 더한 달. */
function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function MonthlyView() {
  const { ledger, applyLedgerChanges } = useData()
  // 첫 화면부터 최근 입력된 달(없으면 이번 달). 첫 로드 뒤에만 마운트되므로 ledger는 이미 채워져 있다.
  const [month, setMonth] = useState(() => listMonths(ledger)[0] ?? currentMonth())
  const [grid, setGrid] = useState<Grid>(() => buildGrid(ledger, month, false, false).grid)
  const [dirty, setDirty] = useState(false)
  const [entering, setEntering] = useState(false) // 급여 입력(신규 달) 모드
  const [editing, setEditing] = useState(false) // 기존 달 편집 모드
  const [initialized, setInitialized] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [busyLabel, setBusyLabel] = useState('저장 중…')

  // 드래그로 같은 표(소득/소비) 안에서 행 순서 변경.
  const dnd = useRowDnD<{ type: EntryType; i: number }>((from, to) => {
    if (from.type !== to.type) return
    setGrid((g) => {
      const arr = [...g[from.type]]
      const [m] = arr.splice(from.i, 1)
      arr.splice(to.i, 0, m)
      return { ...g, [from.type]: arr }
    })
    setDirty(true)
  })

  const latestMonth = useMemo(() => listMonths(ledger)[0] ?? null, [ledger])
  // 드롭다운 후보: 데이터 있는 달 + 현재 선택 달, 최신순(최근이 맨 위).
  const monthOptions = useMemo(
    () => [...new Set([...listMonths(ledger), month])].sort().reverse(),
    [ledger, month],
  )
  const monthIndex = monthOptions.indexOf(month)
  const previousMonth = monthOptions[monthIndex + 1]
  const nextMonth = monthOptions[monthIndex - 1]
  const [year, monthNumber] = month.split('-')
  const hasData = useMemo(() => ledger.some((e) => e.month === month), [ledger, month])
  const inputs = editing || entering // 셀 편집 가능 상태(편집/신규)
  const showTables = hasData || entering // 표 표시(아니면 "데이터 없음" 메시지)

  // 접속하면 최근 입력된 달을 기본으로 보여준다(1회).
  useEffect(() => {
    if (!initialized && latestMonth) {
      setMonth(latestMonth)
      setInitialized(true)
    }
  }, [latestMonth, initialized])

  // ledger·달·모드 변화 시 표 재구성(저장 후 재로드 포함).
  useEffect(() => {
    const inEdit = editing || entering
    const prefill = entering && !ledger.some((e) => e.month === month)
    const { grid: g, prefilled } = buildGrid(ledger, month, prefill, inEdit)
    setGrid(g)
    setDirty(prefilled) // 미리채운 초안은 바로 저장할 수 있게 dirty
    setFormError(null)
  }, [ledger, month, entering, editing])

  const summary = useMemo(() => summarizeMonth(ledger, month), [ledger, month])
  const { income, expense, savable } = summary.total
  const overspent = Math.round((expense - income) * 10) / 10

  // 항목 추가 후보: 프리셋 + 지금껏 쓴 항목 중, 이 달 표에 아직 없는 것.
  const knownItems = useMemo(() => {
    const out = {} as Record<EntryType, string[]>
    for (const type of TYPES) {
      const used = ledger.filter((e) => e.type === type).map((e) => e.item)
      out[type] = [...new Set([...ITEM_PRESETS[type], ...used])]
    }
    return out
  }, [ledger])

  function unusedFor(type: EntryType): string[] {
    const inGrid = new Set(grid[type].map((r) => r.item.trim()).filter(Boolean))
    return knownItems[type].filter((i) => !inGrid.has(i))
  }

  function selectMonth(m: string) {
    setEditing(false)
    setEntering(false)
    setMonth(m)
  }

  // 급여 입력: 최신 달 다음 달을 신규 입력(소비는 최신 달 기준 프리필).
  function startEntry() {
    setEditing(false)
    setMonth(latestMonth ? shiftMonth(latestMonth, 1) : currentMonth())
    setEntering(true)
  }

  // 취소: 변경 버리고 조회 모드로(표는 useEffect가 저장본으로 재구성).
  function cancel() {
    setEditing(false)
    setEntering(false)
  }

  // 이 달 전체 삭제(되돌릴 수 없음). 삭제 후 남은 최신 달로 이동.
  async function deleteMonth() {
    const ids = ledger.filter((e) => e.month === month).map((e) => e.id)
    if (ids.length === 0) return
    if (!window.confirm(`${month} 데이터를 모두 삭제할까요? 되돌릴 수 없습니다.`)) return
    const others = [...new Set(ledger.filter((e) => e.month !== month).map((e) => e.month))]
      .sort()
      .reverse()
    setBusy(true)
    setBusyLabel('삭제 중…')
    setFormError(null)
    try {
      await applyLedgerChanges({ creates: [], updates: [], deletes: ids })
      setEditing(false)
      setEntering(false)
      setMonth(others[0] ?? currentMonth())
    } catch {
      setFormError('삭제에 실패했습니다. 다시 시도하세요.')
    } finally {
      setBusy(false)
    }
  }

  function setAmount(type: EntryType, rowId: string, person: Person, value: string) {
    setGrid((g) => ({
      ...g,
      [type]: g[type].map((r) =>
        r.id === rowId ? { ...r, amounts: { ...r.amounts, [person]: value } } : r,
      ),
    }))
    setDirty(true)
  }

  function setName(type: EntryType, rowId: string, value: string) {
    setGrid((g) => ({
      ...g,
      [type]: g[type].map((r) => (r.id === rowId ? { ...r, item: value } : r)),
    }))
    setDirty(true)
  }

  function addRow(type: EntryType) {
    setGrid((g) => ({ ...g, [type]: [...g[type], emptyRow()] }))
    setDirty(true)
  }

  function removeRow(type: EntryType, rowId: string) {
    setGrid((g) => ({ ...g, [type]: g[type].filter((r) => r.id !== rowId) }))
    setDirty(true)
  }

  async function save() {
    // 이 달의 행을 현재 표(순서 그대로)로 통째로 재기록한다.
    // 순서·삭제·이름변경이 한 번에 반영된다(다른 달은 건드리지 않음).
    const deletes: string[] = ledger.filter((e) => e.month === month).map((e) => e.id)
    const creates: LedgerEntry[] = []
    const seen = new Set<string>()

    for (const type of TYPES) {
      for (const row of grid[type]) {
        const item = row.item.trim()
        if (!item) continue
        for (const p of PERSONS) {
          const k = `${type}|${item}|${p}`
          if (seen.has(k)) continue // 같은 키 중복 행이면 첫 행만 반영
          seen.add(k)
          const raw = row.amounts[p].trim()
          if (raw === '') continue
          const v = Number(raw)
          if (!Number.isFinite(v) || v <= 0) {
            setFormError(`금액은 0보다 큰 숫자여야 합니다. (${type} · ${item} · ${p})`)
            return
          }
          creates.push({ id: newId(), month, person: p, type, item, amount: v })
        }
      }
    }

    if (deletes.length === 0 && creates.length === 0) {
      setDirty(false)
      setFormError(null)
      setEditing(false)
      setEntering(false)
      return
    }

    setBusy(true)
    setBusyLabel('저장 중…')
    setFormError(null)
    try {
      await applyLedgerChanges({ creates, updates: [], deletes })
      setEditing(false) // 저장하면 조회 모드로
      setEntering(false)
    } catch {
      setFormError('저장에 실패했습니다. 다시 시도하세요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="monthly">
      <LoadingOverlay show={busy} label={busyLabel} />
      <section className="monthly-overview" aria-label="월별 머리글">
        <div className="monthly-top">
          <div className="month-select-group">
            <button
              type="button"
              className="month-step"
              aria-label="이전 달"
              disabled={!previousMonth || inputs}
              onClick={() => { if (previousMonth) selectMonth(previousMonth) }}
            >
              <Icon name="chevronLeft" size={16} />
            </button>
            <MonthDropdown
              value={month}
              displayValue={`${year}년 ${Number(monthNumber)}월`}
              options={monthOptions}
              onChange={selectMonth}
            />
            <button
              type="button"
              className="month-step"
              aria-label="다음 달"
              disabled={!nextMonth || inputs}
              onClick={() => { if (nextMonth) selectMonth(nextMonth) }}
            >
              <Icon name="chevronRight" size={16} />
            </button>
          </div>
          <div className="monthly-actions">
            {inputs ? (
              <>
                <button
                  type="button"
                  className="next-month"
                  onClick={cancel}
                  disabled={busy}
                >
                  <Icon name="close" size={16} />
                  취소
                </button>
                <button
                  type="button"
                  onClick={save}
                  disabled={!dirty || busy}
                  className="save-btn"
                >
                  <Icon name="save" size={16} />
                  {busy ? '저장 중…' : '저장'}
                </button>
              </>
            ) : (
              hasData && (
                <>
                  <button
                    type="button"
                    className="next-month"
                    onClick={() => setEditing(true)}
                  >
                    <Icon name="edit" size={16} />
                    편집
                  </button>
                  <button
                    type="button"
                    className="next-month danger"
                    onClick={deleteMonth}
                  >
                    <Icon name="trash" size={16} />
                    삭제
                  </button>
                </>
              )
            )}
            {!inputs && (
              <button
                type="button"
                className="next-month add-month-btn"
                onClick={startEntry}
                title="최신 달 기준으로 새 달을 입력"
              >
                <Icon name="plus" size={16} />
                추가
              </button>
            )}
          </div>
        </div>

        {hasData && !inputs && (
          <div className="monthly-savings">
            <div className="monthly-savings-total">
              <h2>{overspent > 0 ? '이번 달 초과 지출' : '이번 달 저축 가능액'}</h2>
              <strong>
                {fmtMoney(overspent > 0 ? overspent : savable)}만 원
              </strong>
            </div>
            <p>두 사람 소득 {fmtMoney(income)}만 원 − 소비 {fmtMoney(expense)}만 원</p>
          </div>
        )}
      </section>

      {formError && <p className="error">{formError}</p>}

      {!showTables ? (
        <div className="empty-month">
          <img className="empty-photo" src="/img/char-empty-v2.webp" alt="" />
          <p className="muted">저장된 데이터가 없어요. ‘추가’로 시작해 보세요!</p>
        </div>
      ) : (
        <>
          {TYPES.map((type) => (
            <div key={type} className="monthly-grid">
              <div className="monthly-grid-heading">
                <h3>{type} <small>(만원)</small></h3>
                {!inputs && <span>합계 {fmtMoney(type === '소득' ? income : expense)}만 원</span>}
              </div>
              <table className="grid">
                <thead>
                  <tr>
                    <th>항목</th>
                    {PERSONS.map((p) => (
                      <th key={p} className="num">
                        {p}
                      </th>
                    ))}
                    {inputs && <th className="num"></th>}
                  </tr>
                </thead>
                <tbody>
                  {grid[type].length === 0 && (
                    <tr>
                      <td
                        colSpan={PERSONS.length + 1 + (inputs ? 1 : 0)}
                        className="muted"
                      >
                        {inputs ? '아래 + 로 항목을 추가하세요.' : '항목 없음'}
                      </td>
                    </tr>
                  )}
                  {grid[type].map((row, i) => (
                    <tr key={row.id} {...(inputs ? dnd.zone({ type, i }) : {})}>
                      <td>
                        {inputs ? (
                          <span className="kind-edit">
                            <button
                              type="button"
                              className="row-btn drag-handle"
                              title="드래그로 순서 변경"
                              aria-label="드래그로 순서 변경"
                              {...dnd.handle({ type, i })}
                            >
                              <Icon name="grip" size={16} />
                            </button>
                            <input
                              className="item-input"
                              list={`cat-${type}`}
                              placeholder="항목 선택/입력"
                              value={row.item}
                              onChange={(e) => setName(type, row.id, e.target.value)}
                            />
                          </span>
                        ) : (
                          row.item
                        )}
                      </td>
                      {PERSONS.map((p) => (
                        <td key={p} className="num">
                          {inputs ? (
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              inputMode="decimal"
                              className="amount-input"
                              value={row.amounts[p]}
                              onChange={(e) => setAmount(type, row.id, p, e.target.value)}
                            />
                          ) : (
                            row.amounts[p]
                          )}
                        </td>
                      ))}
                      {inputs && (
                        <td className="num">
                          <button
                            type="button"
                            className="row-btn row-del"
                            title="삭제"
                            aria-label="삭제"
                            onClick={() => removeRow(type, row.id)}
                          >
                            <Icon name="trash" size={16} />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                {inputs && (
                  <tfoot>
                    <tr>
                      <td colSpan={PERSONS.length + 2}>
                        <button
                          type="button"
                          className="add-row"
                          onClick={() => addRow(type)}
                        >
                          <Icon name="plus" size={16} />
                          항목 추가
                        </button>
                        <datalist id={`cat-${type}`}>
                          {unusedFor(type).map((i) => (
                            <option key={i} value={i} />
                          ))}
                        </datalist>
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          ))}

          <div className="summary">
            <div className="summary-head">
              <h3>{month} 집계 (만원)</h3>
              <img className="summary-photo" src="/img/char-vee-v2.webp" alt="" />
            </div>
            <table>
              <thead>
                <tr>
                  <th></th>
                  {PERSONS.map((p) => (
                    <th key={p} className="num">
                      {p}
                    </th>
                  ))}
                  <th className="num">합계</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>소득</td>
                  {PERSONS.map((p) => (
                    <td key={p} className="num">
                      {fmtMoney(summary.byPerson[p].income)}
                    </td>
                  ))}
                  <td className="num">{fmtMoney(summary.total.income)}</td>
                </tr>
                <tr>
                  <td>소비</td>
                  {PERSONS.map((p) => (
                    <td key={p} className="num">
                      {fmtMoney(summary.byPerson[p].expense)}
                    </td>
                  ))}
                  <td className="num">{fmtMoney(summary.total.expense)}</td>
                </tr>
                <tr className="total">
                  <td>저축가능</td>
                  {PERSONS.map((p) => (
                    <td key={p} className="num">
                      {fmtMoney(summary.byPerson[p].savable)}
                    </td>
                  ))}
                  <td className="num">{fmtMoney(summary.total.savable)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
