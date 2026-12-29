import { github } from '../api/github'
import { resumes } from '../api/resumes'
import { t } from '../i18n'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import type { Profile, ProfileInput } from '../api/client'
import { ErrorNotice, Loading } from '../components/Feedback'

/** Loads the profile and shows its form. */
export function ProfilePage() {
  const query = useQuery({ queryKey: ['profile'], queryFn: api.profile })
  if (query.isPending) return <Loading message={t('Loading your professional profile…')} />
  if (query.isError) return <ErrorNotice message={query.error.message} retry={() => void query.refetch()} />
  return <ProfileForm initial={query.data} />
}

/** Editable profile form. */
function ProfileForm({ initial }: { initial: Profile | null }) {
  const client = useQueryClient()
  const connection = useQuery({ queryKey: ['github-status'], queryFn: github.status })
  const versions = useQuery({ queryKey: ['resumes'], queryFn: resumes.list })
  const [values, setValues] = useState<ProfileInput>({
    firstName: initial?.firstName ?? '',
    lastName: initial?.lastName ?? '',
    headline: initial?.headline ?? '',
    location: initial?.location ?? '',
    workAuthorization: initial?.workAuthorization ?? '',
    educationSummary: initial?.educationSummary ?? '',
  })
  const mutation = useMutation({
    mutationFn: () => api.saveProfile(values),
    onSuccess: (profile) => {
      client.setQueryData(['profile'], profile)
      void client.invalidateQueries({ queryKey: ['home'] })
    },
  })
  /** Saves the profile without reloading the page. */
  function submit(event: FormEvent) {
    event.preventDefault()
    mutation.mutate()
  }
  return (
    <>
      <div className="page-heading">
        <h1>{t('Professional profile')}</h1>
        <p className="muted">{t('Keep your professional facts accurate. You can update them at any time.')}</p>
      </div>
      <div className="approved-profile-grid">
        <section className="card form-card">
          <div className="profile-identity">
            <span className="avatar" aria-hidden="true">
              {(values.firstName || 'P').slice(0, 1).toUpperCase()}
              {values.lastName?.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <h2>{[values.firstName, values.lastName].filter(Boolean).join(' ') || t('Tu perfil')}</h2>
              <p className="hint">{initial ? t('Edit your profile') : t('Set up your profile')}</p>
            </div>
          </div>
          <form onSubmit={submit}>
            <div className="form-grid">
              {(['firstName', 'lastName', 'headline', 'location', 'workAuthorization'] as const).map((field) => {
                const labels = {
                  firstName: 'First name',
                  lastName: 'Last name',
                  headline: 'Headline',
                  location: 'Location',
                  workAuthorization: 'Work authorization',
                }
                const autocomplete = {
                  firstName: 'given-name',
                  lastName: 'family-name',
                  headline: 'organization-title',
                  location: 'off',
                  workAuthorization: 'off',
                }
                return (
                  <label key={field}>
                    {t(labels[field])}
                    <input
                      name={field}
                      autoComplete={autocomplete[field]}
                      value={values[field] ?? ''}
                      onChange={(e) => {
                        mutation.reset()
                        setValues({ ...values, [field]: e.target.value })
                      }}
                    />
                  </label>
                )
              })}
            </div>
            <label>
              {t('Education summary')}
              <textarea
                name="educationSummary"
                autoComplete="off"
                rows={4}
                value={values.educationSummary ?? ''}
                onChange={(e) => {
                  mutation.reset()
                  setValues({ ...values, educationSummary: e.target.value })
                }}
              />
            </label>
            <p className="hint">
              {t('Work authorization is a contextual fact. It does not establish a technical skill.')}
            </p>
            {mutation.isError && <ErrorNotice message={mutation.error.message} />}
            {mutation.isSuccess && (
              <p className="notice success" role="status">
                {t('Profile saved. Your changes are private and persistent.')}
              </p>
            )}
            <button disabled={mutation.isPending}>{mutation.isPending ? t('Saving…') : t('Save profile')}</button>
          </form>
        </section>
        <aside className="stack">
          <section className="card">
            <h2>{t('Fuentes de tu perfil')}</h2>
            {connection.isPending ? (
              <Loading />
            ) : connection.isError ? (
              <ErrorNotice message={connection.error.message} retry={() => void connection.refetch()} />
            ) : (
              <div className="entry row">
                <strong>GitHub</strong>
                <span className="badge">{connection.data.connected ? t('Connected') : t('Sin conexión activa')}</span>
              </div>
            )}
            {versions.isPending ? (
              <Loading />
            ) : versions.isError ? (
              <ErrorNotice message={versions.error.message} retry={() => void versions.refetch()} />
            ) : (
              <div className="entry row">
                <strong>{t('Currículum')}</strong>
                <span className="badge">
                  {versions.data.find((v) => v.active) ? t('Confirmado') : t('No résumé yet')}
                </span>
              </div>
            )}
            <a className="button secondary" href="/sources">
              {t('Gestionar evidencia ↗')}
            </a>
          </section>
          <section className="card">
            <h2>{t('Tus evaluaciones')}</h2>
            <p className="muted">{t('Consulta qué evidencia y requisitos se usaron en cada comparación.')}</p>
            <a className="button secondary" href="/history">
              {t('Ver mi historial ↗')}
            </a>
          </section>
        </aside>
      </div>
    </>
  )
}
