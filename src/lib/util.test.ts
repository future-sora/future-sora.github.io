import { describe, it, expect } from 'vitest'
import { isChunkLoadError } from './util'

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
