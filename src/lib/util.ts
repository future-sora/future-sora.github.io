export function newId(): string {
  return crypto.randomUUID()
}

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/**
 * 지연 로드하는 화면 파일(대시보드 등)을 받아 오지 못한 오류인지.
 * 개발 서버가 꺼졌거나, 탭을 열어 둔 사이 새 버전이 배포돼 옛 파일이 사라졌을 때 난다.
 * React.lazy는 실패를 기억해 다시 그려도 같은 오류라 새로고침해야 풀린다. 문구는 브라우저마다 다르다.
 */
export function isChunkLoadError(error: Error): boolean {
  return /dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(
    error.message,
  )
}

export function currentMonth(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** "490", "1.5" 같은 만원 금액 표기. 소수 한 자리로 반올림하고, 결과가 정수면 ".0"을 붙이지 않는다. */
export function fmtMoney(n: number): string {
  const s = n.toFixed(1)
  return s.endsWith('.0') ? String(Number(s)) : s
}
