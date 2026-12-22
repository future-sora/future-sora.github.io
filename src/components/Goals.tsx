import { Fragment, useEffect, useMemo, useState } from 'react'
import { useData } from '../data/DataContext'
import { PERSONS, type Person } from '../config'
import type { Goal, GoalGroup, RateEntry } from '../domain/types'
import { isaValuation } from '../domain/aggregate'
import { ISA_KIND, isaSavings, sumAsset } from '../domain/isa'
import {
  draftsToGoals,
  sumTargets,
  splitByGroup,
  type GoalData,
  type GoalDraft,
  type GroupDraft,
} from '../domain/goals'
import { GoalConflictError } from '../lib/repo'
import { newId, currentMonth, fmtMoney } from '../lib/util'
import { LoadingOverlay } from './LoadingOverlay'
import { Icon } from './Icon'
import { MultiSelect } from './MultiSelect'

interface GoalRow extends GoalDraft {
  id: string // React key. 기존 목표는 goal.id, 추가 행은 uuid.
  followsGroupDate?: boolean // 새 행이 시점을 직접 고치기 전까지 상위 목표 시점을 따라감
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
    targetAmount: String(g.targetAmount), // 편집 값은 반올림하지 않는다(그대로 저장될 수 있음)
    targetDate: g.targetDate,
    groupId: g.groupId,
  }))
}

function buildGroupRows(groups: GoalGroup[]): GroupDraft[] {
  return groups.map((g) => ({ ...g, kinds: [...g.kinds] }))
}

// 상위 목표 안에 새 하위 항목. 시점은 상위 목표 시점을 물려받고, 없으면 이번 달.
function emptyGoalRow(group: GroupDraft): GoalRow {
  return {
    id: newId(),
    goalId: null,
    kind: '',
    targetAmount: '',
    targetDate: group.targetDate || currentMonth(),
    groupId: group.id,
    followsGroupDate: true,
  }
}

/** 진행률 표시: "모은 금액 (n.n%)". 목표액이 0이면 계산할 수 없어 "-". */
function progressText(current: number, target: number): string {
  return target > 0 ? `${fmtMoney(current)} (${((current / target) * 100).toFixed(1)}%)` : '-'
}

export function Goals() {
  const { assets, goals, goalGroups, ledger, rates, rewriteGoals, saveRates } = useData()
  const isa = useMemo(() => isaSavings(ledger), [ledger])
  // ISA 평가금액 = 사람별 원금에 각자의 수익률 적용한 합. 목표(ISA) 진행률 분자.
  const isaVal = useMemo(() => isaValuation(isa, rates), [isa, rates])

  // === ISA 수익률 ===
  const [rateRows, setRateRows] = useState<Record<Person, string>>(() => buildRateRows(rates))
  const [rateEditing, setRateEditing] = useState(false)
  const [rdirty, setRdirty] = useState(false)
  const [rerr, setRerr] = useState<string | null>(null)
  const [rbusy, setRbusy] = useState(false)

  // 데이터가 바뀌면 표를 다시 채운다. 편집 중에는 다른 저장의 재로드가 초안을 지우지 않게 건너뛰고,
  // 편집을 끝낼 때(저장·취소) 다시 맞춘다.
  useEffect(() => {
    if (rateEditing) return
    setRateRows(buildRateRows(rates))
    setRdirty(false)
    setRerr(null)
  }, [rates, rateEditing])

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
  const [groupRows, setGroupRows] = useState<GroupDraft[]>(() => buildGroupRows(goalGroups))
  const [goalEditing, setGoalEditing] = useState(false)
  // 편집을 시작할 때 본 데이터. 저장 직전 시트와 비교해 그 사이 다른 기기의 변경을 덮어쓰지 않는다.
  const [editBase, setEditBase] = useState<GoalData>({ goals: [], goalGroups: [] })
  const [gdirty, setGdirty] = useState(false)
  const [gerr, setGerr] = useState<string | null>(null)
  const [gbusy, setGbusy] = useState(false)
  // 접은 상위 목표(id). 처음엔 모두 펼친 상태, 편집·보기 전환과 저장 뒤에도 유지한다.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())

  // 수익률 표와 같은 이유로 편집 중에는 다시 채우지 않는다.
  useEffect(() => {
    if (goalEditing) return
    setGoalRows(buildGoalRows(goals))
    setGroupRows(buildGroupRows(goalGroups))
    setGdirty(false)
    setGerr(null)
  }, [goals, goalGroups, goalEditing])

  // 목표 종류별 현재값(만원). ISA는 수익률 적용 평가금액, 그 외는 해당 종류 자산 합.
  function currentByKind(kind: string): number {
    if (kind === ISA_KIND) return isaVal
    return PERSONS.reduce((s, p) => s + sumAsset(assets, kind, p), 0)
  }
  // 목표 여러 개의 목표액 합계. 편집 중 아직 숫자가 아닌 목표액은 0으로 센다.
  function targetOf(rows: readonly GoalRow[]): number {
    return sumTargets(rows.map((r) => ({ targetAmount: Number(r.targetAmount) || 0 })))
  }
  // 상위 목표의 '모은 돈' = 사용자가 고른 자산 종류의 현재값 합(ISA는 평가금액).
  function savedOf(kinds: readonly string[]): number {
    return kinds.reduce((s, k) => s + currentByKind(k), 0)
  }
  // 진행률 원본이 있는 자산 종류(시트에 행이 있는 것). 없으면 0%가 아니라 '데이터 없음'.
  const assetKindsWithData = useMemo(
    () => new Set(assets.map((a) => a.kind).filter((k) => k !== ISA_KIND)),
    [assets],
  )
  // ISA 평가에 수익률이 빠진 사람이 있나(빠지면 0%로 계산되어 원금만 잡힘).
  const isaRateMissing = PERSONS.some((p) => !rates.some((r) => r.person === p))

  const { byGroup, loose } = splitByGroup(
    groupRows.map((g) => g.id),
    goalRows,
  )
  // 맨 아래 전체 합계는 최상위 줄(상위 목표 + 따로 선 목표)이 2개 이상일 때만.
  const topLevelCount = groupRows.length + loose.length
  const totalTarget = targetOf(goalRows)

  function setGoalField(
    rowId: string,
    field: 'kind' | 'targetAmount' | 'targetDate',
    value: string,
  ) {
    setGoalRows((rs) =>
      rs.map((r) =>
        r.id !== rowId
          ? r
          : { ...r, [field]: value, ...(field === 'targetDate' && { followsGroupDate: false }) },
      ),
    )
    setGdirty(true)
  }
  // 다른 상위 목표로 옮긴다. 시점을 직접 고치지 않은 새 항목은 옮긴 상위 목표의 시점을 따라간다.
  function moveGoalRow(rowId: string, groupId: string) {
    const groupDate = groupRows.find((g) => g.id === groupId)?.targetDate ?? ''
    setGoalRows((rs) =>
      rs.map((r) =>
        r.id !== rowId
          ? r
          : {
              ...r,
              groupId,
              ...(r.followsGroupDate && groupDate && { targetDate: groupDate }),
            },
      ),
    )
    setGdirty(true)
  }
  function setGroupField(groupId: string, field: 'title' | 'targetDate', value: string) {
    setGroupRows((gs) => gs.map((g) => (g.id === groupId ? { ...g, [field]: value } : g)))
    // 시점을 직접 고치지 않은 새 하위 항목은 상위 목표 시점을 따라간다.
    if (field === 'targetDate' && value) {
      setGoalRows((rs) =>
        rs.map((r) =>
          r.groupId === groupId && r.followsGroupDate ? { ...r, targetDate: value } : r,
        ),
      )
    }
    setGdirty(true)
  }
  function toggleGroupKind(groupId: string, kind: string) {
    setGroupRows((gs) =>
      gs.map((g) =>
        g.id !== groupId
          ? g
          : {
              ...g,
              kinds: g.kinds.includes(kind) ? g.kinds.filter((k) => k !== kind) : [...g.kinds, kind],
            },
      ),
    )
    setGdirty(true)
  }
  function toggleCollapsed(groupId: string) {
    setCollapsed((s) => {
      const next = new Set(s)
      if (!next.delete(groupId)) next.add(groupId)
      return next
    })
  }
  function addGoalRow(group: GroupDraft) {
    setGoalRows((rs) => [...rs, emptyGoalRow(group)])
    setGdirty(true)
  }
  function removeGoalRow(rowId: string) {
    setGoalRows((rs) => rs.filter((r) => r.id !== rowId))
    setGdirty(true)
  }
  // 상위 목표를 만들면 바로 채울 수 있게 빈 하위 항목 한 줄을 같이 연다(이름 없는 줄은 저장 때 버려짐).
  function addGroupRow() {
    const group: GroupDraft = { id: newId(), title: '', targetDate: '', kinds: [] }
    setGroupRows((gs) => [...gs, group])
    setGoalRows((rs) => [...rs, emptyGoalRow(group)])
    setGdirty(true)
  }
  // 상위 목표만 지우고 하위 목표는 따로 선 목표로 남긴다. 아무것도 안 쓴 새 빈 줄은 같이 지운다.
  function removeGroupRow(groupId: string) {
    setGroupRows((gs) => gs.filter((g) => g.id !== groupId))
    setGoalRows((rs) =>
      rs
        .filter(
          (r) =>
            !(
              r.groupId === groupId &&
              r.goalId === null &&
              !r.kind.trim() &&
              !r.targetAmount.trim()
            ),
        )
        .map((r) => (r.groupId === groupId ? { ...r, groupId: '' } : r)),
    )
    setGdirty(true)
  }
  function cancelGoals() {
    setGoalEditing(false)
    setGoalRows(buildGoalRows(goals))
    setGroupRows(buildGroupRows(goalGroups))
    setGdirty(false)
    setGerr(null)
  }
  function startGoalEdit() {
    setEditBase({ goals, goalGroups })
    setGoalEditing(true)
  }
  async function saveGoals() {
    const result = draftsToGoals(groupRows, goalRows, newId)
    if (!result.ok) {
      setGerr(result.error)
      return
    }
    setGbusy(true)
    setGerr(null)
    try {
      await rewriteGoals(result.groups, result.goals, editBase)
      setGoalEditing(false)
    } catch (e) {
      setGerr(
        e instanceof GoalConflictError
          ? '편집하는 동안 다른 곳에서 목표가 바뀌었습니다. 취소한 뒤 다시 편집하세요.'
          : '저장에 실패했습니다. 다시 시도하세요.',
      )
    } finally {
      setGbusy(false)
    }
  }

  const goalKindOptions = useMemo(
    () => [ISA_KIND, ...assetKindsWithData],
    [assetKindsWithData],
  )

  // 목표 한 줄. child = 상위 목표 아래(들여 씀).
  function renderGoalRow(row: GoalRow, child: boolean, last: boolean) {
    const cur = currentByKind(row.kind)
    const tgt = Number(row.targetAmount)
    const pct = Number.isFinite(tgt) && tgt > 0 ? (cur / tgt) * 100 : 0
    const name = row.kind.trim() || '새 목표'
    return (
      <tr
        key={row.id}
        className={`goal-row${child ? ' goal-child' : ''}${last ? ' goal-group-end' : ''}`}
      >
        <td className={child ? 'goal-indent' : undefined}>
          {goalEditing ? (
            <div className="goal-name-inputs">
              <input
                className="item-input"
                list="goal-kinds"
                aria-label="항목"
                placeholder="항목 이름(예: 이사비) 또는 저축 종류"
                value={row.kind}
                onChange={(e) => setGoalField(row.id, 'kind', e.target.value)}
              />
              {/* 하위 항목을 다른 상위 목표로 옮기거나, 밖에 있는 항목을 상위 목표에 넣는다. */}
              <select
                className="item-input"
                aria-label={`${name} 상위 목표`}
                value={row.groupId}
                onChange={(e) => moveGoalRow(row.id, e.target.value)}
              >
                <option value="">상위 목표 없음</option>
                {groupRows.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title.trim() || '이름 없는 상위 목표'}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            row.kind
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
              aria-label="목표액"
              value={row.targetAmount}
              onChange={(e) => setGoalField(row.id, 'targetAmount', e.target.value)}
            />
          ) : (
            fmtMoney(tgt)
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
            {/* 자산 종류가 아닌 줄(분담금·이사비 같은 비용 항목)은 진행률을 비운다. */}
            {row.kind !== ISA_KIND && !assetKindsWithData.has(row.kind) ? null : (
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
    )
  }

  return (
    <section>
      <LoadingOverlay show={rbusy || gbusy} />

      {/* 목표 */}
      <div className="monthly-top">
        <h3>
          목표 <small>(만원)</small>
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
            <button type="button" className="next-month" onClick={startGoalEdit}>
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
          {topLevelCount === 0 && (
            <tr>
              <td colSpan={4} className="muted goals-empty">
                {goalEditing ? '아래 + 로 상위 목표를 추가하세요.' : '목표가 없습니다.'}
              </td>
            </tr>
          )}
          {groupRows.map((group) => {
            const children = byGroup.get(group.id) ?? []
            const target = targetOf(children)
            // 편집 중에는 접어 둔 상위 목표도 펼친다 — 접힌 행의 입력·오류가 안 보이지 않게.
            const open = goalEditing || !collapsed.has(group.id)
            const title = group.title.trim() || '이름 없는 상위 목표'
            return (
              <Fragment key={group.id}>
                <tr
                  className={`goal-row goal-parent${
                    open && (children.length > 0 || goalEditing) ? ' goal-open' : ' goal-group-end'
                  }`}
                >
                  <td>
                    <div className="goal-name">
                      <button
                        type="button"
                        className="row-btn goal-toggle"
                        aria-label={`${title} 하위 항목`}
                        aria-expanded={open}
                        disabled={goalEditing}
                        onClick={() => toggleCollapsed(group.id)}
                      >
                        <Icon name="chevron" size={16} />
                      </button>
                      {goalEditing ? (
                        <input
                          className="item-input"
                          aria-label="상위 목표 이름"
                          placeholder="상위 목표 이름"
                          value={group.title}
                          onChange={(e) => setGroupField(group.id, 'title', e.target.value)}
                        />
                      ) : (
                        <span className="goal-name-text">{title}</span>
                      )}
                    </div>
                  </td>
                  <td className="num goal-sum">{fmtMoney(target)}</td>
                  <td>
                    {goalEditing ? (
                      <input
                        type="month"
                        className="item-input"
                        aria-label="상위 목표 시점"
                        value={group.targetDate}
                        onChange={(e) => setGroupField(group.id, 'targetDate', e.target.value)}
                      />
                    ) : (
                      group.targetDate
                    )}
                  </td>
                  <td className="num">
                    {goalEditing ? (
                      <button
                        type="button"
                        className="row-btn row-del"
                        title="상위 목표 삭제(하위 항목은 남음)"
                        aria-label={`${title} 삭제`}
                        onClick={() => removeGroupRow(group.id)}
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    ) : group.kinds.length === 0 ? (
                      <span className="muted">자산 미선택</span>
                    ) : (
                      <span title={`진행률 기준: ${group.kinds.join(', ')}`}>
                        {progressText(savedOf(group.kinds), target)}
                      </span>
                    )}
                  </td>
                </tr>
                {goalEditing && (
                  <tr className="goal-row goal-child goal-kinds-row">
                    <td colSpan={4} className="goal-indent">
                      <div className="goal-kinds">
                        <span>진행률에 넣을 자산</span>
                        <MultiSelect
                          label={`${title} 진행률에 넣을 자산`}
                          options={[...new Set([...goalKindOptions, ...group.kinds])]}
                          selected={group.kinds}
                          onToggle={(k) => toggleGroupKind(group.id, k)}
                        />
                      </div>
                    </td>
                  </tr>
                )}
                {!goalEditing && open && children.length === 0 && (
                  <tr className="goal-row goal-child goal-group-end">
                    <td colSpan={4} className="goal-indent muted">
                      하위 항목이 없습니다.
                    </td>
                  </tr>
                )}
                {open &&
                  children.map((row, i) =>
                    renderGoalRow(row, true, !goalEditing && i === children.length - 1),
                  )}
                {goalEditing && (
                  <tr className="goal-row goal-child goal-group-end">
                    <td colSpan={4} className="goal-indent">
                      <button type="button" className="add-row" onClick={() => addGoalRow(group)}>
                        <Icon name="plus" size={16} />
                        하위 항목 추가
                      </button>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
          {loose.map((row) => renderGoalRow(row, false, false))}
        </tbody>
        {goalEditing && (
          <tfoot>
            <tr>
              <td colSpan={4}>
                <button type="button" className="add-row" onClick={addGroupRow}>
                  <Icon name="plus" size={16} />
                  상위 목표 추가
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
        {!goalEditing && topLevelCount > 1 && (
          <tfoot>
            <tr className="goal-total">
              <td>전체 합계</td>
              <td className="num">{fmtMoney(totalTarget)}</td>
              <td></td>
              <td></td>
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
