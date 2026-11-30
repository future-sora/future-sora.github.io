const paths = {
  target: (
    <>
      <path d="M19.1 9A8 8 0 1 1 15 4.7" fill="currentColor" fillOpacity=".13" />
      <circle cx="11.7" cy="12.5" r="3.8" />
      <path d="m11.7 12.5 8-8m-4 0h4v4" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5.5" width="17" height="15" rx="3" fill="currentColor" fillOpacity=".13" />
      <path d="M7.5 3.5v4m9-4v4m-13 3h17m-12.5 5h2m4 0h2" />
    </>
  ),
  wallet: (
    <>
      <path d="m5 7 11-3.2a1.5 1.5 0 0 1 1.9 1l.6 2.2" />
      <rect x="3.5" y="7.5" width="17" height="12.5" rx="3" fill="currentColor" fillOpacity=".13" />
      <path d="M20.5 11.5h-4a2.25 2.25 0 0 0 0 4.5h4" />
      <circle cx="16.5" cy="13.75" r=".75" fill="currentColor" stroke="none" />
    </>
  ),
  chart: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="currentColor" fillOpacity=".13" />
      <path d="M8 16v-3m4 3V8m4 8v-5" strokeWidth="2" />
    </>
  ),
  income: <path d="M18.5 5.5 5.5 18.5m0-7v7h7" />,
  expense: <path d="m5.5 18.5 13-13m-7 0h7v7" />,
  plus: <path d="M12 5.5v13m-6.5-6.5h13" />,
  edit: (
    <>
      <path d="m14.5 6.5 3 3m-12 9 1-4.5L16.7 3.8a2.1 2.1 0 0 1 3 3L9.5 17l-4 1.5Z" />
      <path d="M4.5 21h15" />
    </>
  ),
  save: (
    <>
      <path d="M5.5 3.5h10.7l4.3 4.3v10.7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z" />
      <path d="M8 3.5v5h7v-5M8 20.5v-6h8v6" />
    </>
  ),
  close: <path d="m6.5 6.5 11 11m-11 0 11-11" />,
  trash: (
    <>
      <path d="M4.5 6.5h15m-10.5 0V4.75c0-.7.55-1.25 1.25-1.25h3.5c.7 0 1.25.55 1.25 1.25V6.5" />
      <path d="m6.5 6.5.9 12.1a2 2 0 0 0 2 1.9h5.2a2 2 0 0 0 2-1.9l.9-12.1M10 10.5v6m4-6v6" />
    </>
  ),
  grip: (
    <g fill="currentColor" stroke="none">
      <circle cx="9" cy="6" r="1.5" /><circle cx="15" cy="6" r="1.5" />
      <circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" />
      <circle cx="9" cy="18" r="1.5" /><circle cx="15" cy="18" r="1.5" />
    </g>
  ),
  chevron: <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  chevronLeft: <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />,
  chevronRight: <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <circle cx="12" cy="8" r="1" fill="currentColor" stroke="none" />
    </>
  ),
} as const

export type IconName = keyof typeof paths

/** 장식용 아이콘. 접근성 이름은 함께 표시하는 텍스트 또는 버튼의 aria-label로 제공한다. */
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  )
}
