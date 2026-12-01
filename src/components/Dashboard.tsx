import { useEffect, useMemo, useState } from 'react'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import { useData } from '../data/DataContext'
import {
  savingsTrend,
  summarizeMonth,
  savingsRate,
  expenseByItem,
  listMonths,
} from '../domain/aggregate'
import { currentMonth, fmtMoney } from '../lib/util'
import { Icon } from './Icon'
import { MonthDropdown } from './MonthDropdown'

export function Dashboard({ onGoToMonthly }: { onGoToMonthly: () => void }) {
  const { ledger } = useData()
  const months = useMemo(() => listMonths(ledger), [ledger])
  const [month, setMonth] = useState(() => months[0] ?? currentMonth())
  const [metric, setMetric] = useState<'amount' | 'rate'>('amount')

  useEffect(() => {
    if (months.length > 0 && !months.includes(month)) setMonth(months[0])
  }, [months, month])

  const trend = useMemo(() => savingsTrend(ledger), [ledger])
  const summary = useMemo(() => summarizeMonth(ledger, month), [ledger, month])
  const rate = savingsRate(summary)
  const byItem = useMemo(() => expenseByItem(ledger, month), [ledger, month])
  const monthIndex = months.indexOf(month)
  const previousMonth = months[monthIndex + 1]
  const nextMonth = months[monthIndex - 1]
  const [year, monthNumber] = month.split('-')
  const { income, expense, savable } = summary.total
  const showAmount = metric === 'amount'

  if (ledger.length === 0) {
    return (
      <section className="dashboard-empty" aria-labelledby="dashboard-empty-title">
        <img src="/img/char-empty-v2.webp" width="96" height="96" alt="" />
        <h2 id="dashboard-empty-title">아직 기록이 없어요</h2>
        <p>수입과 지출을 기록하면 달마다 돈의 흐름을 볼 수 있어요.</p>
        <button type="button" className="save-btn" onClick={onGoToMonthly}>
          월별 입력으로
        </button>
      </section>
    )
  }

  return (
    <section className="dashboard">
      <section className="dashboard-trend" aria-labelledby="dashboard-trend-title">
        <div className="chart-head">
          <h3 id="dashboard-trend-title">
            {showAmount ? '월별 최종저축·소득 추이 (만원)' : '월별 저축률 추이 (%)'}
          </h3>
          <div className="metric-toggle" role="group" aria-label="지표 선택">
            <button type="button" aria-pressed={showAmount} onClick={() => setMetric('amount')}>
              금액
            </button>
            <button type="button" aria-pressed={!showAmount} onClick={() => setMetric('rate')}>
              저축률
            </button>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart key={metric} data={trend} margin={{ top: 8, right: 13, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="month" tick={{ fill: 'var(--muted)', fontSize: 10 }} minTickGap={10} />
            <YAxis
              tick={{ fill: 'var(--muted)', fontSize: 11 }}
              width="auto"
              tickFormatter={showAmount ? undefined : (value) => `${Math.round(Number(value) * 100)}%`}
            />
            <Tooltip
              formatter={showAmount ? undefined : (value) => `${(Number(value) * 100).toFixed(1)}%`}
            />
            {showAmount && <Legend wrapperStyle={{ fontSize: '0.75rem', paddingTop: '0.3rem' }} />}
            <Line
              type="monotone"
              dataKey={showAmount ? 'savable' : 'rate'}
              name={showAmount ? '최종저축' : '저축률'}
              stroke="var(--accent-strong)"
              strokeWidth={2}
              dot={{ r: 3 }}
              isAnimationActive={false}
            />
            {showAmount && (
              <Line
                type="monotone"
                dataKey="income"
                name="소득"
                stroke="var(--chart-income)"
                strokeWidth={2}
                dot={{ r: 3 }}
                isAnimationActive={false}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </section>

      <section className="dashboard-month" aria-label="선택한 달의 저축률">
        <div className="dash-controls">
          <div className="month-select-group">
            <button
              type="button"
              className="month-step"
              aria-label="이전 달"
              disabled={!previousMonth}
              onClick={() => setMonth(previousMonth)}
            >
              <Icon name="chevronLeft" size={16} />
            </button>
            <MonthDropdown
              value={month}
              displayValue={`${year}년 ${Number(monthNumber)}월`}
              options={months}
              onChange={setMonth}
            />
            <button
              type="button"
              className="month-step"
              aria-label="다음 달"
              disabled={!nextMonth}
              onClick={() => setMonth(nextMonth)}
            >
              <Icon name="chevronRight" size={16} />
            </button>
          </div>
          <span className="rate">저축률 <strong>{(rate * 100).toFixed(1)}%</strong></span>
        </div>
        <p className="dashboard-month-summary">
          소득 {fmtMoney(income)}만 원 · 지출 {fmtMoney(expense)}만 원 · 저축 가능액 {fmtMoney(savable)}만 원
        </p>
      </section>

      <section aria-labelledby="dashboard-expenses-title">
        <div className="chart-head">
          <h3 id="dashboard-expenses-title">항목별 지출</h3>
          <span className="dashboard-expense-total">합계 {fmtMoney(expense)}만 원</span>
        </div>
        {byItem.length === 0 ? (
          <p className="muted">이 달 지출이 없습니다.</p>
        ) : (
          <ul className="dashboard-expenses">
            {byItem.map(({ item, amount }) => {
              const share = expense > 0 ? (amount / expense) * 100 : 0
              return (
                <li key={item}>
                  <div className="dashboard-expense-label">
                    <span>{item}</span>
                    <span>{fmtMoney(amount)}만 원 ({Math.round(share)}%)</span>
                  </div>
                  <div className="dashboard-expense-track" aria-hidden="true">
                    <div style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </section>
  )
}
