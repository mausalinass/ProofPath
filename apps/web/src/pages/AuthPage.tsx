import { t } from '../i18n'
import { BRAND_NAME } from '../brand'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../api/client'
import { ErrorNotice } from '../components/Feedback'
import { ResendVerification } from '../components/ResendVerification'
import { AuthScene } from '../components/AuthScene'
import { navigate } from '../navigation'

/** Sign-in and registration form. */
export function AuthPage({ signup }: { signup: boolean }) {
  const queryClient = useQueryClient()
  const [values, setValues] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    acceptPrivacy: false,
    privacyVersion: '2026-10-30',
  })
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null)
  const [visible, setVisible] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const mutation = useMutation({
    mutationFn: async () => {
      if (signup && registeredEmail !== values.email) {
        const registration = await api.register(values)
        setRegisteredEmail(values.email)
        if (registration.requiresEmailConfirmation) return null
      }
      return await api.login(values.email, values.password)
    },
    onSuccess: (session) => {
      if (session) {
        queryClient.clear()
        navigate(signup ? '/sources' : '/home')
      }
    },
  })
  /** Checks that both passwords match when registering, then sends the form. */
  function submit(event: FormEvent) {
    event.preventDefault()
    if (signup && confirmation !== values.password) {
      const field = (event.currentTarget as HTMLFormElement).elements.namedItem('confirmPassword') as HTMLInputElement
      field.setCustomValidity(t('Las contraseñas no coinciden.'))
      field.reportValidity()
      return
    }
    mutation.mutate()
  }
  return (
    <section className="auth">
      <a className="brand" href="/">
        {BRAND_NAME}
        <span>{t('Evidence for your next step.')}</span>
      </a>
      <div className="auth-layout">
        <section className="card form-card">
          <h1>
            {signup ? (
              <>
                {t('Tu próximo paso')} <br />
                {t('empieza aquí.')}
              </>
            ) : (
              t('Vuelve a tu camino.')
            )}
          </h1>
          <p className="muted">
            {signup
              ? t('Tu próxima oportunidad empieza con lo que ya construiste.')
              : t('Entra a tu espacio y sigue construyendo tu próxima oportunidad.')}
          </p>
          {signup && registeredEmail && !mutation.isPending && !mutation.isError ? (
            <div role="status">
              <p>{t('Check your email to verify the account before signing in.')}</p>
              <ResendVerification email={registeredEmail} />
              <a href="/login">{t('Return to sign in')}</a>
            </div>
          ) : (
            <form onSubmit={submit}>
              {signup && (
                <div className="form-grid">
                  {(['firstName', 'lastName'] as const).map((field) => (
                    <label key={field}>
                      {field === 'firstName' ? t('First name') : t('Last name (optional)')}
                      <input
                        name={field}
                        autoComplete={field === 'firstName' ? 'given-name' : 'family-name'}
                        required={field === 'firstName'}
                        value={values[field]}
                        onChange={(e) => setValues({ ...values, [field]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
              )}
              <label>
                {t('Email')}
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  spellCheck={false}
                  required
                  value={values.email}
                  onChange={(e) => setValues({ ...values, email: e.target.value })}
                />
              </label>
              <div>
                <label htmlFor="account-password">{t('Password')}</label>
                <div className="password-field">
                  <input
                    id="account-password"
                    name="password"
                    type={visible ? 'text' : 'password'}
                    autoComplete={signup ? 'new-password' : 'current-password'}
                    required
                    value={values.password}
                    onChange={(e) => {
                      setValues({ ...values, password: e.target.value })
                      const field = e.target.form?.elements.namedItem('confirmPassword') as HTMLInputElement | null
                      field?.setCustomValidity('')
                    }}
                  />
                  <button type="button" aria-pressed={visible} onClick={() => setVisible(!visible)}>
                    {visible ? t('Ocultar') : t('Mostrar')}
                  </button>
                </div>
              </div>
              {signup && (
                <label style={{ marginTop: 20 }}>
                  {t('Confirm password')}
                  <input
                    name="confirmPassword"
                    type={visible ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmation}
                    onChange={(e) => {
                      setConfirmation(e.target.value)
                      e.target.setCustomValidity(
                        e.target.value === values.password ? '' : t('Las contraseñas no coinciden.'),
                      )
                    }}
                    onInput={(e) => e.currentTarget.setCustomValidity('')}
                    onBlur={(e) =>
                      e.currentTarget.setCustomValidity(
                        confirmation === values.password ? '' : t('Las contraseñas no coinciden.'),
                      )
                    }
                  />
                </label>
              )}
              {signup && (
                <p className="hint">
                  {t(
                    'Use at least 12 characters with uppercase, lowercase, a number and a symbol. Your profile is private.',
                  )}
                </p>
              )}
              {signup && (
                <label className="confirm-check">
                  <input
                    type="checkbox"
                    required
                    checked={values.acceptPrivacy}
                    onChange={(e) => setValues({ ...values, acceptPrivacy: e.target.checked })}
                  />
                  {t('I have read and accept the')}{' '}
                  <a href="/privacy" target="_blank" rel="noreferrer">
                    {t('Privacy Notice')}
                  </a>
                  .
                </label>
              )}
              {mutation.isError && <ErrorNotice message={mutation.error.message} />}
              {!signup && mutation.error instanceof ApiError && mutation.error.status === 403 && (
                <ResendVerification key={values.email} email={values.email} />
              )}
              <button disabled={mutation.isPending}>
                {mutation.isPending ? t('Please wait…') : signup ? t('Create account') : t('Sign in')}
              </button>
            </form>
          )}
          {!signup && (
            <p className="auth-switch">
              <a href="/forgot-password">{t('Forgot your password?')}</a>
            </p>
          )}
          <p className="auth-switch">
            {signup ? t('¿Ya tienes una cuenta?') : t('¿Es tu primera vez?')}{' '}
            <a
              href={
                signup
                  ? '/login'
                  : import.meta.env.DEV || import.meta.env.VITE_REGISTRATION_ENABLED === 'true'
                    ? '/signup'
                    : '/privacy'
              }
            >
              {signup
                ? t('Sign in')
                : import.meta.env.DEV || import.meta.env.VITE_REGISTRATION_ENABLED === 'true'
                  ? t('Crear cuenta')
                  : t('Consultar acceso y privacidad')}
            </a>
          </p>
        </section>
        <AuthScene />
      </div>
      <p className="footnote">{t('Tu trabajo, con contexto. Tu información, bajo tu control.')}</p>
    </section>
  )
}
