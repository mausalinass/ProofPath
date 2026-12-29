import { navigate } from '../navigation'
import { t } from '../i18n'
import { useCallback, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorNotice, Loading } from '../components/Feedback'
import { jobs } from '../api/jobs'
import type { JobInput } from '../api/jobs'
import { cleaned } from './jobs/shared'
import { CandidateSnapshot, JobForm } from './jobs/JobForm'
import { JobDetail } from './jobs/JobDetail'
import './JobsPage.css'

const blank: JobInput = { company: '', title: '', description: '', sourceUrl: '' }

/** Lists, filters and adds saved jobs, and opens the detail of the selected one. */
export function JobsPage() {
  const queryClient = useQueryClient()
  const listing = useQuery({
    queryKey: ['jobs'],
    queryFn: jobs.list,
    refetchInterval: (query) => (query.state.data?.some((job) => job.status === 'Processing') ? 1800 : false),
  })
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(window.location.search).get('job'))
  const [input, setInput] = useState<JobInput>(blank)
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(() => new URLSearchParams(window.location.search).get('new') === '1')
  const [filter, setFilter] = useState('all')
  const create = useMutation({
    mutationFn: () => jobs.create(cleaned(input)),
    onSuccess: (result) => {
      setInput(blank)
      setSelected(result.job.id)
      setAdding(false)
      void queryClient.invalidateQueries({ queryKey: ['jobs'] })
      navigate('/jobs?job=' + result.job.id)
    },
  })
  const active = listing.data?.find((job) => job.id === selected) ?? null
  const refreshJobs = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['jobs'] })
  }, [queryClient])
  if (listing.isPending) return <Loading message={t('Loading saved jobs…')} />
  if (listing.isError) return <ErrorNotice message={listing.error.message} retry={() => void listing.refetch()} />
  const showAdd = adding || (listing.data.length === 0 && !selected)
  const visible = listing.data.filter(
    (job) =>
      ((job.title ?? '') + ' ' + (job.company ?? '')).toLowerCase().includes(search.toLowerCase()) &&
      (filter === 'all' || job.status === filter),
  )
  return (
    <section className="jobs-workspace" aria-labelledby="jobs-title">
      <div className="heading">
        <div>
          <h1 id="jobs-title">
            {t(
              showAdd
                ? 'Dale un objetivo a tu perfil.'
                : selected
                  ? 'Entiende tu encaje.'
                  : 'Oportunidades con contexto.',
            )}
          </h1>
          <p className="muted">
            {active
              ? [active.title, active.company].filter(Boolean).join(' — ')
              : t(
                  showAdd
                    ? 'Guarda la descripción y revisa los requisitos antes de comparar.'
                    : 'Guarda, compara y decide tu siguiente paso.',
                )}
          </p>
        </div>
        {selected || showAdd ? (
          <a
            className="button secondary"
            href="/jobs"
            onClick={() => {
              setSelected(null)
              setAdding(false)
            }}
          >
            {t('Ver todas ↗')}
          </a>
        ) : (
          <button
            onClick={() => {
              setAdding(true)
              navigate('/jobs?new=1')
            }}
          >
            {t('Agregar oferta +')}
          </button>
        )}
      </div>
      {showAdd ? (
        <div className="matcher-entry approved-add-grid">
          <JobForm
            title={t('La oportunidad.')}
            input={input}
            setInput={setInput}
            submit={() => create.mutate()}
            pending={create.isPending}
            error={create.error?.message}
          />
          <CandidateSnapshot title={input.title} />
        </div>
      ) : selected ? (
        <>
          {active ? (
            <JobDetail
              key={active.id + '-' + active.descriptionVersion + '-' + active.updatedAt}
              job={active}
              refresh={refreshJobs}
            />
          ) : listing.isFetching ? (
            <Loading />
          ) : (
            <ErrorNotice message={t('The job was not found.')} />
          )}
        </>
      ) : (
        <>
          <div className="approved-job-tools">
            <label className="sr-only" htmlFor="saved-job-search">
              {t('Buscar ofertas guardadas')}
            </label>
            <input
              id="saved-job-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('Puesto o empresa…')}
            />
            <div className="filter-pills" role="group" aria-label={t('Filtrar oportunidades')}>
              {[
                ['all', 'Todas'],
                ['Confirmed', 'Listas para comparar'],
                ['ReadyForReview', 'Por revisar'],
              ].map(([value, label]) => (
                <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
          <section className="card approved-job-list" aria-label={t('Saved jobs')}>
            {visible.length ? (
              visible.map((job) => (
                <button
                  key={job.id}
                  className="approved-job-row"
                  onClick={() => {
                    setSelected(job.id)
                    navigate('/jobs?job=' + job.id)
                  }}
                >
                  <span className="company" aria-hidden="true">
                    {(job.company || job.title || '↗').slice(0, 1).toUpperCase()}
                  </span>
                  <span className="info">
                    <strong>{job.title || t('Untitled role')}</strong>
                    <small>{job.company || t('Company not specified')}</small>
                  </span>
                  <span className="badge">{t(job.status)}</span>
                  <span className="button secondary">
                    {t(job.status === 'Confirmed' ? 'Ver match' : 'Continuar')} ↗
                  </span>
                </button>
              ))
            ) : (
              <div className="empty-state">
                <h2>{t('No jobs saved yet.')}</h2>
                <p>{t('Guarda tu primera oferta para comparar tu evidencia.')}</p>
                <button onClick={() => setAdding(true)}>{t('Agregar oferta +')}</button>
              </div>
            )}
          </section>
        </>
      )}
    </section>
  )
}
