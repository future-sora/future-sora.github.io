import { lazy, Suspense, useRef, useState } from 'react'
import { useAuth } from './auth/useAuth'
import { DataProvider } from './data/DataContext'
import { useData } from './data/useData'
import { MonthlyView } from './components/MonthlyView'
import { Assets } from './components/Assets'
import { Goals } from './components/Goals'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Icon, type IconName } from './components/Icon'
import { errMsg } from './lib/util'
import { SESSION_EXPIRED_MESSAGE } from './lib/googleAuth'
import './App.css'

// recharts가 무거워 대시보드는 탭 진입 시 지연 로드
const Dashboard = lazy(() =>
  import('./components/Dashboard').then((m) => ({ default: m.Dashboard })),
)

type Tab = 'goals' | 'monthly' | 'dashboard' | 'assets'

function App() {
  const { token, ready, bootstrapping, sessionExpired, signIn } = useAuth()
  const [error, setError] = useState<string | null>(null)

  async function handleLogin() {
    setError(null)
    try {
      await signIn()
    } catch (e) {
      setError(errMsg(e))
    }
  }

  if (!token) {
    if (bootstrapping) return <InitialLoading />
    return (
      <main className="auth">
        <div className="auth-brand">
          <img className="auth-photo" src="/img/char-login-v2.webp" width="210" height="210" alt="우리 커플 캐릭터" />
          <h1>가계부</h1>
        </div>
        <div className="auth-card">
          {sessionExpired && <p className="muted">{SESSION_EXPIRED_MESSAGE}</p>}
          <button
            type="button"
            className="login-btn"
            onClick={handleLogin}
            disabled={!ready}
          >
            {ready ? 'Google 로그인' : '로딩 중…'}
          </button>
          {error && <p className="error">{error}</p>}
        </div>
        {/* 로그인 전 앱 설명 + 개인정보처리방침 링크(Google OAuth 브랜딩 인증 요건). */}
        <footer className="auth-about">
          <p>kakebu는 월별 수입·지출, 자산, 저축 목표를 Google 스프레드시트에 기록하고 집계하는 가계부입니다. 혼자 쓰거나 가족·파트너와 함께 쓸 수 있습니다.</p>
          <a href="/about.html">앱 소개</a> · <a href="/privacy.html">개인정보처리방침</a>
        </footer>
      </main>
    )
  }

  return (
    <DataProvider>
      <Shell />
    </DataProvider>
  )
}

/** 첫 로딩 표시. 세션 복원 중에도 같은 자리·모양으로 써서 새로고침 때 대기 화면이 한 번만 보이게 한다. */
function InitialLoading() {
  return (
    <div className="initial-state initial-loading" role="status">
      <img className="loading-img" src="/img/char-head-v2.webp" alt="" />
      <p className="muted">불러오는 중…</p>
    </div>
  )
}

const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: 'goals', label: '목표', icon: 'target' },
  { key: 'monthly', label: '월별 입력', icon: 'calendar' },
  { key: 'assets', label: '자산', icon: 'wallet' },
  { key: 'dashboard', label: '대시보드', icon: 'chart' },
]

function Shell() {
  const { email, person, signOut, signIn } = useAuth()
  const { loaded, loading, error, needsSignIn, retryLoad, clearError } = useData()
  const [tab, setTab] = useState<Tab>('goals')
  const monthlyTab = useRef<HTMLButtonElement>(null)

  function goToMonthly() {
    setTab('monthly')
    monthlyTab.current?.focus()
  }

  async function retryLogin() {
    clearError()
    try {
      await signIn()
    } catch {
      /* 사용자가 로그인 취소 */
    }
  }

  const errorBanner = error ? (
    <div className={loaded ? 'error-banner' : 'error-banner initial-state initial-error'}>
      <span className="error" role="alert">오류: {error}</span>
      <span className="banner-actions">
        <button
          type="button"
          onClick={() => {
            void retryLoad()
          }}
        >
          새로고침
        </button>
        {needsSignIn && (
          <button type="button" onClick={retryLogin}>
            다시 로그인
          </button>
        )}
      </span>
    </div>
  ) : null

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <img className="brand-photo" src="/img/char-login-v2.webp" width="48" height="48" alt="" />
          <h1>가계부</h1>
        </div>
        <div className="userbar">
          <span>
            {email} {person}
          </span>
          <button type="button" onClick={signOut}>
            로그아웃
          </button>
        </div>
      </header>

      <nav className="tabs" aria-label="주 메뉴">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            ref={t.key === 'monthly' ? monthlyTab : undefined}
            className={tab === t.key ? 'active' : ''}
            aria-current={tab === t.key ? 'page' : undefined}
            onClick={() => setTab(t.key)}
          >
            <span className="tab-icon">
              <Icon name={t.icon} size={20} />
            </span>
            {t.label}
          </button>
        ))}
      </nav>

      {loaded && loading && <p className="muted">불러오는 중…</p>}
      {loaded && errorBanner}

      <main className="content">
        {/* 첫 로드 전에는 데이터 화면 대신 로딩 또는 오류를 보여준다. */}
        {loaded ? (
          <ErrorBoundary>
            {tab === 'goals' && <Goals />}
            {tab === 'monthly' && <MonthlyView />}
            {tab === 'dashboard' && (
              <Suspense fallback={<p className="muted">차트 로딩…</p>}>
                <Dashboard onGoToMonthly={goToMonthly} />
              </Suspense>
            )}
            {tab === 'assets' && <Assets />}
          </ErrorBoundary>
        ) : (
          errorBanner ?? <InitialLoading />
        )}
      </main>
    </div>
  )
}

export default App
