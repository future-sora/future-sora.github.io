// AuthProvider(AuthContext.tsx)와 나눈 이유는 data/useData.ts와 같다(개발 서버 Fast Refresh).
import { createContext, useContext } from 'react'
import type { Person } from '../config'

export interface AuthValue {
  ready: boolean
  /** 새로고침 시 저장된 세션 복원을 시도하는 중. true면 로그인 화면 대신 대기 표시. */
  bootstrapping: boolean
  /** 예전에 로그인했지만 토큰이 만료돼 복원하지 못함. 로그인 화면에 만료 안내를 띄운다. */
  sessionExpired: boolean
  token: string | null
  email: string | null
  person: Person | null
  signIn: () => Promise<void>
  signOut: () => void
  getToken: () => Promise<string>
}

export const AuthCtx = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const v = useContext(AuthCtx)
  if (!v) throw new Error('useAuth must be used within AuthProvider')
  return v
}
