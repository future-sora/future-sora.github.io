import { Fragment, useEffect, useMemo, useState } from 'react'
import { useData } from '../data/DataContext'
import { PERSONS, type Person } from '../config'
import type { Goal, RateEntry } from '../domain/types'
import { isaValuation } from '../domain/aggregate'
import { ISA_KIND, isaSavings, sumAsset } from '../domain/isa'
import {
  draftItemsTotal,
  draftsToGoals,
  goalsSummary,
  type GoalDraft,
  type GoalItemDraft,
} from '../domain/goals'
import { newId, currentMonth, fmtMoney } from '../lib/util'
import { LoadingOverlay } from './LoadingOverlay'
import { Icon } from './Icon'

interface ItemRow extends GoalItemDraft {
  id: string // React key
}

interface GoalRow extends GoalDraft {
  id: string // React key. 기존 목표는 goal.id, 추가 행은 uuid.
  items: ItemRow[]
}

/** 사람별 수익률 입력 문자열(미지정은 빈칸). */
function buildRateRows(rates: RateEntry[]): Record<Person, string> {
  const by = new Map(rates.map((r) => [r.person, r.rate]))
  return Object.fromEntries(
    PERSONS.map((p) => [p, by.has(p) ? String(by.get(p)) : '']),
  ) as Record<Person, string>
}

function buildGoalRows(goals: Goal[]): GoalRow[] {
  return goals.map((g) => ({
    id: g.id,
    goalId: g.id,
    kind: g.kind,
    title: g.title,
    targetAmount: String(g.targetAmount), // 편집 값은 반올림하지 않는다(그대로 저장될 수 있음)
    targetDate: g.targetDate,
    items: g.items.map((i) => ({
      id: newId(),
      name: i.name,
      amount: String(i.amount),
      date: i.date,
    })),
  }))
}

function emptyGoalRow(): GoalRow {
  return {
    id: newId(),
    goalId: null,
    kind: '',
    title: '',
    targetAmount: '',
    targetDate: currentMonth(),
    items: [],
  }
}

export function Goals() {
  const { assets, goals, ledger, rates, rewriteGoals, saveRates } = useData()
  const isa = useMemo(() => isaSavings(ledger), [ledger])
  // ISA 평가금액 = 사람별 원금에 각자의 수익률 적용한 합. 목표(ISA) 진행률 분자.
  const isaVal = useMemo(() => isaValuation(isa, rates), [isa, rates])

  // === ISA 수익률 ===
  const [rateRows, setRateRows] = useState<Record<Person, string>>(() => buildRateRows(rates))
  const [rateEditing, setRateEditing] = useState(false)
  const [rdirty, setRdirty] = useState(false)
  const [rerr, setRerr] = useState<string | null>(null)
  const [rbusy, setRbusy] = useState(false)

  useEffect(() => {
    setRateRows(buildRateRows(rates))
    setRdirty(false)
    setRerr(null)
  }, [rates])

  function setRate(p: Person, value: string) {
    setRateRows((rr) => ({ ...rr, [p]: value }))
    setRdirty(true)
  }
  function cancelRates() {
    setRateEditing(false)
    setRateRows(buildRateRows(rates))
    setRdirty(false)
    setRerr(null)
  }
  async function saveRateRows() {
    const entries: RateEntry[] = []
    for (const p of PERSONS) {
      const raw = rateRows[p].trim()
      if (raw === '') continue // 미입력은 0%(저장 안 함)
      const v = Number(raw)
      if (!Number.isFinite(v)) {
        setRerr(`수익률은 숫자여야 합니다. (${p})`)
        return
      }
      entries.push({ person: p, rate: v })
    }
    setRbusy(true)
    setRerr(null)
    try {
      await saveRates(entries)
      setRateEditing(false)
    } catch {
      setRerr('저장에 실패했습니다. 다시 시도하세요.')
    } finally {
      setRbusy(false)
    }
  }

  // === 목표 ===
  const [goalRows, setGoalRows] = useState<GoalRow[]>(() => buildGoalRows(goals))
  const [goalEditing, setGoalEditing] = useState(false)
  const [gdirty, setGdirty] = useState(false)
  const [gerr, setGerr] = useState<string | null>(null)
  const [gbusy, setGbusy] = useState(false)
  // 상세 항목을 펼친 목표 행(row.id). 편집·보기 전환과 저장 뒤에도 유지한다.
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())

  useEffect(() => {
    setGoalRows(buildGoalRows(goals))
    setGdirty(false)
    setGerr(null)
  }, [goals])

  // 목표 종류별 현재값(만원). ISA는 수익률 적용 평가금액, 그 외는 해당 종류 자산 합.
  function currentByKind(kind: string): number {
    if (kind === ISA_KIND) return isaVal
    return PERSONS.reduce((s, p) => s + sumAsset(assets, kind, p), 0)
  }
  // 목표 표 맨 아래 전체 합계(보기 화면). 보기 중에는 목표액 칸이 저장된 숫자 그대로다.
  const summary = goalsSummary(
    goalRows.map((r) => ({ kind: r.kind, targetAmount: Number(r.targetAmount) })),
    currentByKind,
  )
  // 진행률 원본이 있는 자산 종류(시트에 행이 있는 것). 없으면 0%가 아니라 '데이터 없음'.
  const assetKindsWithData = useMemo(
    () => new Set(assets.map((a) => a.kind).filter((k) => k !== ISA_KIND)),
    [assets],
  )
  // ISA 평가에 수익률이 빠진 사람이 있나(빠지면 0%로 계산되어 원금만 잡힘).
  const isaRateMissing = PERSONS.some((p) => !rates.some((r) => r.person === p))

  function setGoalField(
    rowId: string,
    field: 'kind' | 'title' | 'targetAmount' | 'targetDate',
    value: string,
  ) {
    setGoalRows((rs) => rs.map((r) => (r.id === rowId ? { ...r, [field]: value } : r)))
    setGdirty(true)
  }
  function toggleExpanded(rowId: string) {
    setExpanded((s) => {
      const next = new Set(s)
      if (!next.delete(rowId)) next.add(rowId)
      return next
    })
  }
  // 항목을 바꿀 때마다 합계를 목표액 칸에 적어 둔다 — 마지막 항목을 지워도 직전 합계가 남는다.
  // 칸 값은 그대로 저장될 수 있어 표시용 반올림(fmtMoney) 없이 적는다.
  function updateItems(rowId: string, fn: (items: ItemRow[]) => ItemRow[]) {
    setGoalRows((rs) =>
      rs.map((r) => {
        if (r.id !== rowId) return r
        const items = fn(r.items)
        const total = draftItemsTotal(items)
        return { ...r, items, targetAmount: total === null ? r.targetAmount : String(total) }
      }),
    )
    setGdirty(true)
  }
  function setItemField(rowId: string, itemId: string, field: keyof GoalItemDraft, value: string) {
    updateItems(rowId, (items) =>
      items.map((i) => (i.id === itemId ? { ...i, [field]: value } : i)),
    )
  }
  function addItem(rowId: string) {
    updateItems(rowId, (items) => [...items, { id: newId(), name: '', amount: '', date: '' }])
  }
  function removeItem(rowId: string, itemId: string) {
    updateItems(rowId, (items) => items.filter((i) => i.id !== itemId))
  }
  function addGoalRow() {
    setGoalRows((rs) => [...rs, emptyGoalRow()])
    setGdirty(true)
  }
  function removeGoalRow(rowId: string) {
    setGoalRows((rs) => rs.filter((r) => r.id !== rowId))
    setGdirty(true)
  }
  function cancelGoals() {
    setGoalEditing(false)
    setGoalRows(buildGoalRows(goals))
    setGdirty(false)
    setGerr(null)
  }
  async function saveGoals() {
    const result = draftsToGoals(goalRows, newId)
    if (!result.ok) {
      setGerr(result.error)
      return
    }
    setGbusy(true)
    setGerr(null)
    try {
      await rewriteGoals(result.goals)
      setGoalEditing(false)
    } catch {
      setGerr('저장에 실패했습니다. 다시 시도하세요.')
    } finally {
      setGbusy(false)
    }
  }

  const goalKindOptions = useMemo(
    () => [ISA_KIND, ...assetKindsWithData],
    [assetKindsWithData],
  )

  return (
    <section>
      <LoadingOverlay show={rbusy || gbusy} />

      {/* 목표 */}
      <div className="monthly-top">
        <h3>
          목표 (종류별 진행률) <small>(만원)</small>
        </h3>
        <span className="monthly-actions">
          {goalEditing ? (
            <>
              <button type="button" className="next-month" onClick={cancelGoals} disabled={gbusy}>
                <Icon name="close" size={16} />
                취소
              </button>
              <button
                type="button"
                className="save-btn"
                onClick={saveGoals}
                disabled={!gdirty || gbusy}
              >
                <Icon name="save" size={16} />
                {gbusy ? '저장 중…' : '저장'}
              </button>
            </>
          ) : (
            <button type="button" className="next-month" onClick={() => setGoalEditing(true)}>
              <Icon name="edit" size={16} />
              편집
            </button>
          )}
        </span>
      </div>
      {gerr && <p className="error">{gerr}</p>}
      <table className={`grid goal-table${goalEditing ? ' editing' : ''}`}>
        <thead>
          <tr>
            <th>목표</th>
            <th className="num">목표액</th>
            <th>시점</th>
            {goalEditing ? <th className="num"></th> : <th className="num">진행률</th>}
          </tr>
        </thead>
        <tbody>
          {goalRows.length === 0 && (
            <tr>
              <td colSpan={4} className="muted goals-empty">
                {goalEditing ? '아래 + 로 목표를 추가하세요.' : '목표가 없습니다.'}
              </td>
            </tr>
          )}
          {goalRows.map((row) => {
            const cur = currentByKind(row.kind)
            const tgt = Number(row.targetAmount)
            const pct = Number.isFinite(tgt) && tgt > 0 ? (cur / tgt) * 100 : 0
            // 이름 있는 항목이 있으면 목표액 = 항목 합계(updateItems가 칸에 적어 둠), 직접 고칠 수 없다.
            const itemTotal = draftItemsTotal(row.items)
            const locked = itemTotal !== null
            const open = expanded.has(row.id)
            // 제목 자리: 타이틀, 없으면 저축 종류. 버튼 이름(aria-label)에도 같은 값을 쓴다.
            const title = row.title.trim()
            const name = title || row.kind.trim() || '새 목표'
            return (
              <Fragment key={row.id}>
                <tr className={`goal-row${open ? ' goal-open' : ''}`}>
                  <td>
                    <div className="goal-name">
                      <button
                        type="button"
                        className="row-btn goal-toggle"
                        aria-label={`${name} 상세 항목`}
                        aria-expanded={open}
                        onClick={() => toggleExpanded(row.id)}
                      >
                        <Icon name="chevron" size={16} />
                      </button>
                      {goalEditing ? (
                        <div className="goal-name-inputs">
                          <input
                            className="item-input"
                            aria-label="목표 이름"
                            placeholder="목표 이름(선택)"
                            value={row.title}
                            onChange={(e) => setGoalField(row.id, 'title', e.target.value)}
                          />
                          <input
                            className="item-input"
                            list="goal-kinds"
                            aria-label="저축 종류"
                            placeholder="종류 선택"
                            value={row.kind}
                            onChange={(e) => setGoalField(row.id, 'kind', e.target.value)}
                          />
                        </div>
                      ) : (
                        <span className="goal-name-text">{title || row.kind}</span>
                      )}
                    </div>
                  </td>
                  <td className="num">
                    {goalEditing ? (
                      <input
                        type="number"
                        step="1"
                        min="0"
                        inputMode="decimal"
                        className="amount-input"
                        aria-label="목표액"
                        title={locked ? '상세 항목 합계' : undefined}
                        disabled={locked}
                        value={row.targetAmount}
                        onChange={(e) => setGoalField(row.id, 'targetAmount', e.target.value)}
                      />
                    ) : (
                      fmtMoney(Number(row.targetAmount))
                    )}
                  </td>
                  <td>
                    {goalEditing ? (
                      <input
                        type="month"
                        className="item-input"
                        aria-label="목표 시점"
                        value={row.targetDate}
                        onChange={(e) => setGoalField(row.id, 'targetDate', e.target.value)}
                      />
                    ) : (
                      row.targetDate
                    )}
                  </td>
                  {goalEditing ? (
                    <td className="num">
                      <button
                        type="button"
                        className="row-btn row-del"
                        title="삭제"
                        aria-label={`${name} 삭제`}
                        onClick={() => removeGoalRow(row.id)}
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    </td>
                  ) : (
                    <td className="num">
                      {row.kind !== ISA_KIND && !assetKindsWithData.has(row.kind) ? (
                        <span className="muted">자산 데이터 없음</span>
                      ) : (
                        <>
                          {fmtMoney(cur)} ({pct.toFixed(1)}%)
                          {row.kind === ISA_KIND && isaRateMissing && (
                            <span className="muted"> · 수익률 미입력</span>
                          )}
                        </>
                      )}
                    </td>
                  )}
                </tr>
                {open && row.items.length === 0 && (
                  <tr className={`goal-item-row${goalEditing ? '' : ' goal-group-end'}`}>
                    <td colSpan={4} className="goal-item-first muted">
                      상세 항목이 없습니다.
                    </td>
                  </tr>
                )}
                {open && row.items.length > 0 && (
                  <tr className="goal-item-head">
                    <th className="goal-item-first">항목</th>
                    <th className="num">금액</th>
                    <th>시기</th>
                    <th></th>
                  </tr>
                )}
                {open &&
                  row.items.map((it, idx) => (
                    <tr
                      key={it.id}
                      className={`goal-item-row${
                        !goalEditing && itemTotal === null && idx === row.items.length - 1
                          ? ' goal-group-end'
                          : ''
                      }`}
                    >
                      <td className="goal-item-first">
                        {goalEditing ? (
                          <input
                            className="item-input"
                            aria-label="항목 이름"
                            placeholder="항목 이름"
                            value={it.name}
                            onChange={(e) =>
                              setItemField(row.id, it.id, 'name', e.target.value)
                            }
                          />
                        ) : (
                          it.name
                        )}
                      </td>
                      <td className="num">
                        {goalEditing ? (
                          <input
                            type="number"
                            step="1"
                            min="0"
                            inputMode="decimal"
                            className="amount-input"
                            aria-label="항목 금액"
                            value={it.amount}
                            onChange={(e) =>
                              setItemField(row.id, it.id, 'amount', e.target.value)
                            }
                          />
                        ) : (
                          fmtMoney(Number(it.amount))
                        )}
                      </td>
                      <td>
                        {goalEditing ? (
                          <input
                            type="month"
                            className="item-input"
                            aria-label="항목 시기"
                            value={it.date}
                            onChange={(e) =>
                              setItemField(row.id, it.id, 'date', e.target.value)
                            }
                          />
                        ) : (
                          it.date
                        )}
                      </td>
                      <td className="num">
                        {goalEditing && (
                          <button
                            type="button"
                            className="row-btn row-del"
                            title="항목 삭제"
                            aria-label={`${it.name.trim() || '빈 항목'} 삭제`}
                            onClick={() => removeItem(row.id, it.id)}
                          >
                            <Icon name="trash" size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                {open && itemTotal !== null && (
                  <tr
                    className={`goal-item-row goal-item-total${goalEditing ? '' : ' goal-group-end'}`}
                  >
                    <td className="goal-item-first">합계</td>
                    <td className="num">{fmtMoney(itemTotal)}</td>
                    <td></td>
                    <td></td>
                  </tr>
                )}
                {open && goalEditing && (
                  <tr className="goal-item-row goal-group-end">
                    <td colSpan={4} className="goal-item-first">
                      <button type="button" className="add-row" onClick={() => addItem(row.id)}>
                        <Icon name="plus" size={16} />
                        항목 추가
                      </button>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
        {goalEditing && (
          <tfoot>
            <tr>
              <td colSpan={4}>
                <button type="button" className="add-row" onClick={addGoalRow}>
                  <Icon name="plus" size={16} />
                  목표 추가
                </button>
                <datalist id="goal-kinds">
                  {goalKindOptions.map((k) => (
                    <option key={k} value={k} />
                  ))}
                </datalist>
              </td>
            </tr>
          </tfoot>
        )}
        {!goalEditing && goalRows.length > 1 && (
          <tfoot>
            <tr className="goal-total">
              <td>전체 합계</td>
              <td className="num">{fmtMoney(summary.target)}</td>
              <td></td>
              <td className="num">
                {fmtMoney(summary.current)} (
                {summary.target > 0 ? ((summary.current / summary.target) * 100).toFixed(1) : '0.0'}
                %)
              </td>
            </tr>
          </tfoot>
        )}
      </table>
      <p className="goals-note">
        <Icon name="info" size={14} />
        <span>ISA 목표 진행률은 입력한 수익률을 반영한 평가금액으로 계산해요.</span>
      </p>

      {/* ISA 수익률 */}
      <div className="monthly-top goals-isa-heading">
        <h3>ISA 수익률</h3>
        <span className="monthly-actions">
          {rateEditing ? (
            <>
              <button type="button" className="next-month" onClick={cancelRates} disabled={rbusy}>
                <Icon name="close" size={16} />
                취소
              </button>
              <button
                type="button"
                className="save-btn"
                onClick={saveRateRows}
                disabled={!rdirty || rbusy}
              >
                <Icon name="save" size={16} />
                {rbusy ? '저장 중…' : '저장'}
              </button>
            </>
          ) : (
            <button type="button" className="next-month" onClick={() => setRateEditing(true)}>
              <Icon name="edit" size={16} />
              편집
            </button>
          )}
        </span>
      </div>
      {rerr && <p className="error">{rerr}</p>}
      <table className="grid">
        <thead>
          <tr>
            <th></th>
            {PERSONS.map((p) => (
              <th key={p} className="num">
                {p}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>수익률(%)</td>
            {PERSONS.map((p) => (
              <td key={p} className="num">
                {rateEditing ? (
                  <input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    className="amount-input"
                    value={rateRows[p]}
                    onChange={(e) => setRate(p, e.target.value)}
                  />
                ) : (
                  `${rateRows[p] || '0'}%`
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="goals-note">
        <Icon name="info" size={14} />
        <span>ISA 원금에 적용할 수익률이에요. 손실은 음수로 입력해요.</span>
      </p>
    </section>
  )
}
