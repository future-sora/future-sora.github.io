import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

/** 여러 개를 고르는 드롭다운. 고를 때마다 닫지 않고, 바깥을 누르거나 Esc·포커스 이탈 때 닫는다. */
export function MultiSelect({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string
  options: readonly string[]
  selected: readonly string[]
  onToggle: (option: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])
  const valueText = selected.length === 0 ? '선택 안 함' : selected.join(', ')
  return (
    <div
      className="month-dd multi-dd"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation()
          setOpen(false)
          buttonRef.current?.focus()
        }
      }}
      onBlur={(e) => {
        // 탭 키 등으로 포커스가 드롭다운 밖 요소로 옮겨 가면 닫는다. relatedTarget이 없으면
        // (Safari는 체크박스 클릭에 포커스를 안 줌) 닫지 않고 바깥 클릭 처리에 맡긴다.
        const next = e.relatedTarget
        if (next && !e.currentTarget.contains(next)) setOpen(false)
      }}
    >
      <button
        type="button"
        className="month-dd-btn"
        ref={buttonRef}
        aria-label={`${label}: ${valueText}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="multi-dd-value">{valueText}</span>
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <ul className="month-dd-list">
          {options.map((o) => (
            <li key={o}>
              <label>
                <input
                  type="checkbox"
                  checked={selected.includes(o)}
                  onChange={() => onToggle(o)}
                />
                {o}
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
