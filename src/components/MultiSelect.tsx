import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

/** 여러 개를 고르는 드롭다운. 고를 때마다 닫지 않고, 바깥을 누르면 닫는다. */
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
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])
  return (
    <div className="month-dd multi-dd" ref={ref}>
      <button
        type="button"
        className="month-dd-btn"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="multi-dd-value">
          {selected.length === 0 ? '선택 안 함' : selected.join(', ')}
        </span>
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
