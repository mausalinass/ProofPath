import { t, useLanguage } from './i18n'
import { useMotionPreference } from './preferences'
import { progressUxEnabled } from './features'
import { BRAND_NAME } from './brand'
import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api/client'
import { navigate, usePath } from './navigation'
import { ErrorNotice, Loading } from './components/Feedback'
import { AuthPage } from './pages/AuthPage'
import { ResumePage } from './pages/ResumePage'
import { GitHubPage } from './pages/GitHubPage'
import { JobsPage } from './pages/JobsPage'
import { ProfilePage } from './pages/ProfilePage'
import { HomePage } from './pages/HomePage'
import { LandingPage } from './pages/LandingPage'
import { SettingsPage } from './pages/SettingsPage'
import { SourcesPage } from './pages/SourcesPage'
import { AccountActionPage } from './pages/AccountActionPage'
import { PrivacyPage } from './pages/PrivacyPage'
import { Brand } from './components/Brand'
import { HistoryPage } from './pages/HistoryPage'
import './App.css'
import './Progress.css'
import './ApprovedScreens.css'

/** Application shell: picks the page for the current path, guards private pages and draws the navigation. */
export default function App() {
  const location = usePath(),
    path = location.split('?')[0]
  const client = useQueryClient()
  const language = useLanguage()
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])
  const motionEnabled = useMotionPreference()
  const previousLocation = useRef(location)
  useEffect(() => {
    if (previousLocation.current !== location)
      document.getElementById('workspace-content')?.focus({ preventScroll: true })
    document.querySelector('details.account-menu')?.removeAttribute('open')
    previousLocation.current = location
  }, [location])
  const session = useQuery({ queryKey: ['session'], queryFn: api.session, retry: false })
  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      client.clear()
      navigate('/login')
    },
  })
  useEffect(() => {
    document.title =
      BRAND_NAME +
      ' · ' +
      t(
        {
          '/': 'Tu trabajo habla por ti',
          '/home': 'Mi espacio',
          '/jobs': 'Oportunidades',
          '/settings': 'Configuración',
          '/history': 'Historial',
          '/profile': 'Perfil',
          '/sources': 'Tus fuentes',
          '/login': 'Acceso',
          '/signup': 'Registro',
        }[path] ?? 'Tu espacio',
      )
  }, [path, language])
  useEffect(() => {
    /** Turns clicks on same-site links into in-app navigation, leaving modified clicks and downloads to the browser. */
    function follow(event: globalThis.MouseEvent) {
      const target = event.target instanceof Element ? event.target : null
      const anchor = target?.closest('a')
      if (
        !anchor ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        anchor.target ||
        anchor.hasAttribute('download')
      )
        return
      const url = new URL(anchor.href)
      if (url.origin !== window.location.origin || url.hash || url.pathname.startsWith('/api/')) return
      event.preventDefault()
      navigate(url.pathname + url.search)
    }
    document.addEventListener('click', follow)
    return () => document.removeEventListener('click', follow)
  }, [])
  let page
  const publicPage = [
    '/',
    '/login',
    '/signup',
    '/privacy',
    '/verify-email',
    '/forgot-password',
    '/reset-password',
  ].includes(path)
  if (path === '/') page = <LandingPage />
  else if (path === '/login' || path === '/signup') page = <AuthPage key={path} signup={path === '/signup'} />
  else if (path === '/privacy') page = <PrivacyPage />
  else if (path === '/verify-email') page = <AccountActionPage action="verify" />
  else if (path === '/forgot-password') page = <AccountActionPage action="forgot" />
  else if (path === '/reset-password') page = <AccountActionPage action="reset" />
  else if (session.isPending) page = <Loading message={t('Comprobando tu sesión…')} />
  else if (session.isError)
    page = (
      <ErrorNotice
        message={t('No pudimos conectar con tu espacio. Comprueba tu conexión y vuelve a intentar.')}
        retry={() => void session.refetch()}
      />
    )
  else if (!session.data) page = <AuthPage signup={false} />
  else if (path === '/settings') page = <SettingsPage session={session.data} />
  else if (path === '/sources') page = <SourcesPage />
  else if (path === '/history') page = <HistoryPage />
  else if (path === '/profile' || path === '/evidence' || path === '/onboarding/profile') page = <ProfilePage />
  else if (path === '/onboarding/resume') page = <ResumePage key={location} />
  else if (path === '/onboarding/github') page = <GitHubPage />
  else if (path === '/jobs') page = <JobsPage key={location} />
  else if (path === '/home' || path === '/dashboard') page = <HomePage />
  else
    page = (
      <section className="card">
        <h1>{t('Página no encontrada.')}</h1>
        <a href="/home">{t('Volver a tu dossier ↗')}</a>
      </section>
    )
  const nav =
    publicPage || !session.data
      ? [
          { href: '/', label: 'Cómo funciona' },
          { href: '/sources', label: 'Tu evidencia' },
          { href: '/privacy', label: 'Privacidad' },
        ]
      : [
          { href: '/home', label: 'Mi espacio' },
          { href: '/jobs', label: 'Oportunidades' },
          { href: '/sources', label: 'Evidencia' },
          ...(progressUxEnabled ? [{ href: '/history', label: 'Historial' }] : []),
        ]
  return (
    <div className="collage" data-paused={!motionEnabled}>
      <a className="skip-link" href="#workspace-content">
        {t('Saltar al contenido')}
      </a>
      <header className="app-nav">
        <Brand />
        <nav aria-label={t('Main navigation')}>
          {nav.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-current={
                path === item.href ||
                (item.href === '/home' && path === '/dashboard') ||
                (item.href === '/sources' && path.startsWith('/onboarding/'))
                  ? 'page'
                  : undefined
              }
            >
              {t(item.label)}
            </a>
          ))}
        </nav>
        <div className="nav-account">
          {session.data ? (
            <details className="account-menu">
              <summary className="avatar" aria-label={t('Abrir mi perfil')}>
                {session.data.email.slice(0, 1).toUpperCase()}
              </summary>
              <div className="account-menu-panel">
                <a href="/profile">{t('Perfil')}</a>
                <a href="/settings">{t('Configuración')}</a>
                <button className="secondary" onClick={() => logout.mutate()} disabled={logout.isPending}>
                  {t('Salir')}
                </button>
              </div>
            </details>
          ) : (
            <>
              <a className="button secondary" href="/login">
                {t('Entrar')}
              </a>
              <a
                className="button dark"
                href={
                  import.meta.env.DEV || import.meta.env.VITE_REGISTRATION_ENABLED === 'true' ? '/signup' : '/login'
                }
              >
                {t('Empezar ↗')}
              </a>
            </>
          )}
        </div>
      </header>
      <main className="content" id="workspace-content" tabIndex={-1} key={publicPage ? path : 'workspace'}>
        {logout.isError && <ErrorNotice message={t(logout.error.message)} />}
        {!publicPage && session.data && path.startsWith('/onboarding/') && (
          <a className="source-backlink" href="/sources">
            {t('Volver a mis fuentes ↗')}
          </a>
        )}
        {page}
      </main>
      <footer className="app-footer">
        <Brand />
        <span>{t('Tu trabajo, con contexto.')}</span>
        <a href="/privacy">{t('Privacidad')}</a>
        <a href="/settings">{t('Configuración')}</a>
      </footer>
    </div>
  )
}
