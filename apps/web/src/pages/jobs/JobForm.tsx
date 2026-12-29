import { t } from '../../i18n'
import { BRAND_NAME } from '../../brand'
import { useQuery } from '@tanstack/react-query'
import { ErrorNotice, Loading } from '../../components/Feedback'
import type { JobInput } from '../../api/jobs'
import { api } from '../../api/client'

/** Summary of the candidate evidence available for comparison. */
export function CandidateSnapshot({ title }: { title: string | null }) {
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile })
  return (
    <aside className="stack">
      <section className="card">
        <h2>{t('Tu evidencia para comparar.')}</h2>
        {profile.isPending ? (
          <Loading />
        ) : profile.isError ? (
          <ErrorNotice message={profile.error.message} retry={() => void profile.refetch()} />
        ) : (
          <>
            <h3>
              {profile.data
                ? [profile.data.firstName, profile.data.lastName].filter(Boolean).join(' ')
                : t('Tu perfil')}
            </h3>
            <p className="muted">
              {profile.data?.headline || t('Las evidencias activas de tu currículum y tus proyectos.')}
            </p>
          </>
        )}
        <a className="button secondary" href="/sources">
          {t('Revisar mis fuentes ↗')}
        </a>
      </section>
      <section className="card">
        <h3>{title || t('Tú confirmas los requisitos.')}</h3>
        <p className="muted">{t('Primero revisas lo extraído. Después generamos la comparación.')}</p>
        <p className="hint">
          {t('La confianza describe el respaldo de la evidencia. No es una probabilidad de contratación.')}
        </p>
      </section>
    </aside>
  )
}

/** Form to add or edit a job description. */
export function JobForm({
  title,
  input,
  setInput,
  submit,
  pending,
  error,
  submitLabel = 'Save and analyze',
}: {
  title: string
  input: JobInput
  setInput: (value: JobInput) => void
  submit: () => void
  pending: boolean
  error?: string
  submitLabel?: string
}) {
  const valid = input.description.trim().length >= 100 && input.description.trim().length <= 50000
  return (
    <section className="card job-form">
      <h2>{title}</h2>
      <div className="form-grid">
        <label>
          {t('Company')} <span className="hint">{t('Recommended')}</span>
          <input
            name="company"
            autoComplete="off"
            value={input.company ?? ''}
            maxLength={255}
            onChange={(e) => setInput({ ...input, company: e.target.value })}
          />
        </label>
        <label>
          {t('Role title')} <span className="hint">{t('Recommended')}</span>
          <input
            name="title"
            autoComplete="off"
            value={input.title ?? ''}
            maxLength={255}
            onChange={(e) => setInput({ ...input, title: e.target.value })}
          />
        </label>
      </div>
      <label>
        {t('Source URL')}{' '}
        <span className="hint">
          {t('Optional metadata;')} {BRAND_NAME} {t('does not scrape this page.')}
        </span>
        <input
          name="sourceUrl"
          type="url"
          autoComplete="off"
          spellCheck={false}
          value={input.sourceUrl ?? ''}
          maxLength={2048}
          placeholder={t('https://…')}
          onChange={(e) => setInput({ ...input, sourceUrl: e.target.value })}
        />
      </label>
      <label>
        {t('Job description')} <span className="hint">{t('Required · 100–50,000 characters')}</span>
        <textarea
          name="description"
          autoComplete="off"
          rows={10}
          value={input.description}
          onChange={(e) => setInput({ ...input, description: e.target.value })}
        />
      </label>
      <div className="row-between">
        <span className={'character-count ' + (valid ? '' : 'invalid')}>
          {input.description.trim().length.toLocaleString()} / 50,000
        </span>
        <button disabled={!valid || pending} onClick={submit}>
          {pending ? t('Saving…') : t(submitLabel)}
        </button>
      </div>
      {error && <ErrorNotice message={error} />}
    </section>
  )
}
