import { AuthScene } from '../components/AuthScene'
import { t } from '../i18n'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../api/client'
import { ErrorNotice } from '../components/Feedback'

/** Form to verify an email, request a password reset or set a new password. */
export function AccountActionPage({ action }: { action: 'verify' | 'forgot' | 'reset' }) {
  const query = new URLSearchParams(window.location.search)
  const [email, setEmail] = useState(query.get('email') ?? '')
  const [password, setPassword] = useState('')
  const token = query.get('token') ?? ''
  const mutation = useMutation({
    mutationFn: async () => {
      if (action === 'verify') await api.confirmEmail(email, token)
      else if (action === 'forgot') await api.forgotPassword(email)
      else await api.resetPassword(email, token, password)
    },
  })
  /** Sends the form without reloading the page. */
  function submit(event: FormEvent) {
    event.preventDefault()
    mutation.mutate()
  }
  const title =
    action === 'verify' ? 'Revisa tu correo.' : action === 'forgot' ? 'Recupera tu acceso.' : 'Una nueva contraseña.'
  return (
    <section className="auth">
      <div className="auth-layout">
        <section className="card form-card">
          <h1>{t(title)}</h1>
          {mutation.isSuccess ? (
            <div role="status">
              <p>
                {action === 'forgot'
                  ? t('If that verified account exists, a reset link has been sent.')
                  : t('Done. You can now sign in.')}
              </p>
              <a href="/login">{t('Return to sign in')}</a>
            </div>
          ) : (
            <form onSubmit={submit}>
              <label>
                {t('Email')}
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  readOnly={action !== 'forgot'}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              {action === 'reset' && (
                <>
                  <label>
                    {t('New password')}
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={12}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                  </label>
                  <p className="hint">
                    {t('Use at least 12 characters with uppercase, lowercase, a number and a symbol.')}
                  </p>
                </>
              )}
              {mutation.isError && <ErrorNotice message={mutation.error.message} />}
              <button disabled={mutation.isPending || (action !== 'forgot' && !token)}>
                {mutation.isPending
                  ? t('Please wait…')
                  : action === 'verify'
                    ? t('Verify email')
                    : action === 'forgot'
                      ? t('Send reset link')
                      : t('Reset password')}
              </button>
            </form>
          )}
        </section>
        <AuthScene />
      </div>
    </section>
  )
}
