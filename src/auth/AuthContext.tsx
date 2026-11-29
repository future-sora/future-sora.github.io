import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import {
  requestToken,
  getValidToken,
  signOut as doSignOut,
  fetchUserEmail,
  isGisLoaded,
  storedValidToken,
  hadStoredSession,
  rememberAccount,
} from '../lib/googleAuth'
import { PERSON_BY_EMAIL, type Person } from '../config'

interface AuthValue {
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

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ])
}

const AuthCtx = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(isGisLoaded())
  // 로그인한 적이 없으면 복원할 게 없으니 처음부터 로그인 화면을 보여 준다.
  const [bootstrapping, setBootstrapping] = useState(hadStoredSession)
  // 저장 토큰이 없거나 무효라 GIS 준비 후 무팝업 재인증을 시도해야 함.
  const [needSilentAuth, setNeedSilentAuth] = useState(false)
  const [sessionExpired, setSessionExpired] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [email, setEmail] = useState<string | null>(null)

  // GIS 스크립트(async 로드) 준비 대기
  useEffect(() => {
    if (ready) return
    const id = setInterval(() => {
      if (isGisLoaded()) {
        setReady(true)
        clearInterval(id)
      }
    }, 150)
    return () => clearInterval(id)
  }, [ready])

  // 새로고침 시 세션 복원 1단계: 저장 토큰 확인은 GIS가 필요 없어 스크립트 로드를 기다리지 않는다.
  useEffect(() => {
    if (!hadStoredSession()) return
    let cancelled = false
    ;(async () => {
      const stored = storedValidToken()
      if (stored) {
        try {
          const e = await fetchUserEmail(stored) // 이메일 조회 겸 토큰 유효성 확인
          if (cancelled) return
          if (e !== null) {
            setToken(stored)
            setEmail(e)
            setBootstrapping(false)
            return
          }
        } catch {
          /* 네트워크 오류 → 재인증으로 */
        }
      }
      if (!cancelled) setNeedSilentAuth(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // 2단계: 만료/무효지만 과거 로그인 흔적 → GIS 준비 후 UI 없는 재인증 시도(실패해도 팝업 없음).
  useEffect(() => {
    if (!ready || !needSilentAuth) return
    let cancelled = false
    ;(async () => {
      try {
        const t = await withTimeout(requestToken('none'), 5000)
        if (cancelled) return
        setToken(t)
        setEmail(await fetchUserEmail(t))
      } catch {
        // 동의 필요/팝업 차단 → 로그인 화면에 만료 안내를 띄운다
        // (무팝업 재인증도 팝업이라 클릭 없이는 브라우저가 막아 보통 여기로 온다).
        if (!cancelled) setSessionExpired(true)
      } finally {
        if (!cancelled) setBootstrapping(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [ready, needSilentAuth])

  // 로그인된 계정을 기억해 다음 로그인 때 계정 선택을 건너뛴다.
  useEffect(() => {
    if (email) rememberAccount(email)
  }, [email])

  async function signIn() {
    // '' = 처음 한 번만 동의 화면, 이미 동의했으면 팝업이 바로 닫힌다('consent'는 매번 동의 화면).
    const t = await requestToken('', true)
    setSessionExpired(false)
    setToken(t)
    setEmail(await fetchUserEmail(t))
  }

  function signOut() {
    doSignOut()
    setToken(null)
    setEmail(null)
  }

  const person: Person | null = email ? PERSON_BY_EMAIL[email] ?? null : null

  const value: AuthValue = {
    ready,
    bootstrapping,
    sessionExpired,
    token,
    email,
    person,
    signIn,
    signOut,
    getToken: getValidToken,
  }
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const v = useContext(AuthCtx)
  if (!v) throw new Error('useAuth must be used within AuthProvider')
  return v
}
