import { t, formatDate, useLanguage, setLanguage } from '../i18n'
import { setMotionPreference, useMotionPreference } from '../preferences'
import { BRAND_NAME } from '../brand'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import type { Session } from '../api/client'
import { github } from '../api/github'
import { resumes } from '../api/resumes'
import { ErrorNotice, Loading } from '../components/Feedback'
import { navigate } from '../navigation'

/** Language, motion, GitHub access and account deletion settings. */
export function SettingsPage({ session }: { session: Session }) {
  const client = useQueryClient()
  const language = useLanguage()
  const motionEnabled = useMotionPreference()
  const [confirm, setConfirm] = useState(false),
    [revoke, setRevoke] = useState(false)
  const [password, setPassword] = useState('')
  const connection = useQuery({ queryKey: ['github-status'], queryFn: github.status })
  const versions = useQuery({ queryKey: ['resumes'], queryFn: resumes.list })
  const disconnect = useMutation({
    mutationFn: github.disconnect,
    onSuccess: () => {
      setRevoke(false)
      client.removeQueries({ queryKey: ['github-repositories'] })
      void client.invalidateQueries({ queryKey: ['github-status'] })
      void client.invalidateQueries({ queryKey: ['github-evidence'] })
      void client.invalidateQueries({ queryKey: ['job-match'] })
    },
  })
  const deletion = useMutation({
    mutationFn: () => api.deleteAccount(password),
    onSuccess: () => {
      client.clear()
      navigate('/login')
    },
  })
  return (
    <>
      <div className="page-heading">
        <h1>{t('Tu espacio. A tu manera.')}</h1>
        <p className="muted">{t('Configura el idioma y controla conexiones y datos.')}</p>
      </div>
      <div className="approved-settings-grid">
        <div>
          {' '}
          <section className="card preference-panel">
            <h2>{t('Preferencias')}</h2>
            <label>
              {t('Language')}
              <select
                aria-label={t('Language')}
                name="language"
                value={language}
                onChange={(event) => setLanguage(event.target.value as 'es' | 'en')}
              >
                <option value="es">Español</option>
                <option value="en">English</option>
              </select>
            </label>
            <p className="hint">{t('Spanish is the default. Your choice is remembered in this browser.')}</p>
            <label className="confirm-check">
              <input
                type="checkbox"
                checked={motionEnabled}
                onChange={(event) => setMotionPreference(event.target.checked)}
              />
              {t('Movimiento de las ilustraciones')}
            </label>
            <p className="hint">
              {t(
                'La preferencia se recuerda en este navegador. También respetamos el movimiento reducido de tu dispositivo.',
              )}
            </p>
            <a href="/profile">{t('Editar mi perfil ↗')}</a>
          </section>
          <details className="card version-details">
            <summary>{t('La historia de tus datos.')}</summary>
            <section className="card yellow">
              <h2>{t('La historia de tus datos.')}</h2>
              <p>
                {t(
                  'Versiones reales de tu currículum. Las revisiones del código y las comparaciones conservan sus propios snapshots.',
                )}
              </p>
              {versions.isPending ? (
                <Loading />
              ) : versions.isError ? (
                <ErrorNotice message={versions.error.message} retry={() => void versions.refetch()} />
              ) : versions.data.length ? (
                <ol className="version-history">
                  {versions.data.map((v) => (
                    <li key={v.id}>
                      <strong>
                        {t('v')}
                        {v.version} · {v.active ? t('Activa') : t(v.status)}
                      </strong>
                      <p>
                        {v.fileName} <br />
                        {formatDate(v.createdAt, true)}
                      </p>
                      <a href={'/onboarding/resume?resume=' + v.id}>{t('Revisar versión ↗')}</a>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>
                  {t('No hay versiones guardadas.')} <a href="/sources">{t('Añade tu primera fuente.')}</a>
                </p>
              )}
              <div className="actions">
                <a href="/history">{t('Historial de comparaciones ↗')}</a>
                <a href="/privacy">{t('Retención y privacidad ↗')}</a>
              </div>
            </section>
          </details>
        </div>
        <aside>
          <section className="card">
            <h2>{t('Tu conexión GitHub.')}</h2>
            <p className="hint">{session.email}</p>
            {connection.isPending ? (
              <Loading />
            ) : connection.isError ? (
              <ErrorNotice message={connection.error.message} retry={() => void connection.refetch()} />
            ) : (
              <>
                <span className={'badge ' + (connection.data.connected ? 'active' : 'stale')}>
                  {connection.data.connected
                    ? t('Connected · {login}', { login: connection.data.login ?? '' })
                    : t('Sin conexión activa')}
                </span>
                <article className="next-action">
                  <h3>{t('Solo lectura.')}</h3>
                  <p>
                    {t('Metadata y contenido de los repositorios que autorizas y seleccionas.')} {BRAND_NAME}{' '}
                    {t('no escribe código ni crea commits en tu cuenta.')}
                  </p>
                </article>
                <article className="next-action">
                  <h3>{t('Revocar no es borrar.')}</h3>
                  <p>
                    {t(
                      'Desconectar detiene nuevas lecturas y análisis. La evidencia histórica se conserva marcada como obsoleta hasta que elimines tu cuenta.',
                    )}
                  </p>
                </article>
                <div className="actions">
                  <button
                    className="secondary"
                    disabled={!connection.data.connected || disconnect.isPending}
                    onClick={() => setRevoke(true)}
                  >
                    {t('Revocar acceso')}
                  </button>
                  <a href="/onboarding/github">{t('Ver repositorios ↗')}</a>
                </div>
              </>
            )}
            {revoke && (
              <div className="privacy-confirm">
                <h3>{t('¿Revocar el acceso?')}</h3>
                <p>{t('Se detendrá la conexión real con GitHub. Tus repositorios no se modificarán.')}</p>
                <div className="actions">
                  <button onClick={() => disconnect.mutate()} disabled={disconnect.isPending}>
                    {disconnect.isPending ? t('Revoking…') : t('Confirmar revocación')}
                  </button>
                  <button
                    className="secondary"
                    disabled={disconnect.isPending}
                    onClick={() => {
                      setRevoke(false)
                      disconnect.reset()
                    }}
                  >
                    {t('Conservar conexión')}
                  </button>
                </div>
              </div>
            )}
            {disconnect.isError && <ErrorNotice message={disconnect.error.message} />}
            {disconnect.isSuccess && (
              <p className="notice success" role="status">
                {t('Acceso revocado. La evidencia anterior queda marcada como obsoleta.')}
              </p>
            )}
          </section>{' '}
          <section className="card danger-zone">
            <h2>{t('Borrar mi cuenta e información.')}</h2>
            <p>
              {t(
                'Elimina permanentemente tu cuenta, perfil, currículums, evidencias, comparaciones y seguimiento. La limpieza de los archivos privados se procesa automáticamente; las copias de seguridad expiran según su política de retención. No se puede deshacer.',
              )}
            </p>
            {!confirm ? (
              <button className="danger" onClick={() => setConfirm(true)}>
                {t('Delete my account')}
              </button>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  deletion.mutate()
                }}
              >
                <p role="alert">{t('Confirma la eliminación permanente con tu contraseña actual.')}</p>
                <label>
                  {t('Current password')}
                  <input
                    type="password"
                    name="currentPassword"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <p className="hint">
                  {t(
                    'También retiramos el acceso a GitHub. Si GitHub no responde, quita la instalación desde la configuración de tu cuenta de GitHub.',
                  )}
                </p>
                {deletion.isError && <ErrorNotice message={deletion.error.message} />}
                <div className="actions">
                  <button className="danger" disabled={deletion.isPending}>
                    {deletion.isPending ? t('Deleting…') : t('Permanently delete account')}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={deletion.isPending}
                    onClick={() => {
                      setConfirm(false)
                      setPassword('')
                      deletion.reset()
                    }}
                  >
                    {t('Cancel')}
                  </button>
                </div>
              </form>
            )}
          </section>
        </aside>
      </div>
    </>
  )
}
