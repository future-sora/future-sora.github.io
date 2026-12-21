import { describe, it, expect } from 'vitest'
import { fmtMoney, isChunkLoadError } from './util'

describe('isChunkLoadError', () => {
  it('브라우저별 지연 로드 실패 문구를 인식한다', () => {
    for (const msg of [
      'Failed to fetch dynamically imported module: https://future-sora.github.io/assets/Dashboard-DDGtBJBX.js', // Chrome
      'error loading dynamically imported module: https://future-sora.github.io/assets/Dashboard-DDGtBJBX.js', // Firefox
      'Importing a module script failed.', // Safari
      'Unable to preload CSS for /assets/Dashboard-DDGtBJBX.css', // Vite CSS preload
    ]) {
      expect(isChunkLoadError(new Error(msg))).toBe(true)
    }
  })

  it('일반 렌더링 오류는 아니라고 본다', () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false)
  })
})

describe('fmtMoney', () => {
  it('정수와 소수 한 자리를 그대로 보여 준다', () => {
    expect(fmtMoney(490)).toBe('490')
    expect(fmtMoney(1.5)).toBe('1.5')
    expect(fmtMoney(6806.64)).toBe('6806.6')
  })

  it('반올림 결과가 정수면 .0을 붙이지 않는다', () => {
    expect(fmtMoney(6806.96)).toBe('6807')
    expect(fmtMoney(0.1 + 0.2 - 0.3)).toBe('0')
    expect(fmtMoney(-0.04)).toBe('0')
  })
})
