import { navigate } from '../navigation'
import { systemText } from '../i18n/systemText'
import { t, formatDate } from '../i18n'
import { BRAND_NAME } from '../brand'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorNotice, Loading } from '../components/Feedback'
import { jobs } from '../api/jobs'
import type {
  ApplicationStage,
  JobInput,
  JobReview,
  JobSummary,
  JobTracking,
  MatchView,
  RecommendationStatus,
  RecommendationView,
  RequirementDraft,
  RequirementDraftSet,
  ScoreHistoryPoint,
  SkillOption,
} from '../api/jobs'
import './JobsPage.css'
import { api } from '../api/client'

const terminal = ['Completed', 'PartiallyCompleted', 'Failed', 'Cancelled']
const categories = ['TechnicalSkill', 'Experience', 'EducationCredential', 'Behavioral', 'Contextual'] as const
const levels = ['Required', 'Preferred', 'Unspecified'] as const
const importance = ['Critical', 'High', 'Medium', 'Low'] as const
const groupTypes = ['None', 'AnyOf', 'AllOf'] as const
const applicationStages: ApplicationStage[] = [
  'Saved',
  'Preparing',
  'Applied',
  'Interviewing',
  'Offer',
  'Rejected',
  'Withdrawn',
]
const recommendationStatuses: RecommendationStatus[] = ['Open', 'InProgress', 'Completed', 'Dismissed']
const labels: Record<string, string> = {
  TechnicalSkill: 'Technical skills',
  Experience: 'Experience',
  EducationCredential: 'Education & credentials',
  Behavioral: 'Behavioral evidence',
  Contextual: 'Context only',
}

const blank: JobInput = { company: '', title: '', description: '', sourceUrl: '' }
function cleaned(value: JobInput): JobInput {
  return {
    ...value,
    company: value.company?.trim() || null,
    title: value.title?.trim() || null,
    sourceUrl: value.sourceUrl?.trim() || null,
  }
}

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

function CandidateSnapshot({ title }: { title: string | null }) {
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

function JobForm({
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

function JobDetail({ job, refresh }: { job: JobSummary; refresh: () => void }) {
  const safeSourceUrl = (() => {
    try {
      const url = new URL(job.sourceUrl ?? '')
      return ['https:', 'http:'].includes(url.protocol) ? url.href : null
    } catch {
      return null
    }
  })()
  const [input, setInput] = useState<JobInput>({
    company: job.company,
    title: job.title,
    description: job.description,
    sourceUrl: job.sourceUrl,
    descriptionVersion: job.descriptionVersion,
  })
  const status = useQuery({
    queryKey: ['job-analysis', job.analysisJobId],
    queryFn: () => jobs.status(job.analysisJobId!),
    enabled: Boolean(job.analysisJobId) && job.status === 'Processing',
    refetchInterval: (query) => (terminal.includes(query.state.data?.state ?? '') ? false : 1500),
  })
  const update = useMutation({ mutationFn: () => jobs.update(job.id, cleaned(input)), onSuccess: refresh })
  const retry = useMutation({
    mutationFn: () => jobs.retry(job.analysisJobId!),
    onSuccess: () => void status.refetch(),
  })
  useEffect(() => {
    if (status.data && terminal.includes(status.data.state)) refresh()
  }, [status.data, refresh])
  return (
    <div className="job-detail">
      {job.status !== 'Confirmed' && !new URLSearchParams(window.location.search).get('match') && (
        <ApplyPanel sourceUrl={safeSourceUrl} />
      )}
      {job.status !== 'Confirmed' && (
        <>
          <div className="row-between">
            <div>
              <h2>{job.title || t('Untitled role')}</h2>
              <p className="muted">{job.company || t('Company not specified')}</p>
            </div>
            <span className="badge">{job.status === 'ReadyForReview' ? t('Ready for review') : t(job.status)}</span>
          </div>
          <details className="job-disclosure">
            <summary>{t('View or edit job description')}</summary>
            <JobForm
              title={t('Edit') + ' ' + (job.title || 'job')}
              input={input}
              setInput={setInput}
              submit={() => update.mutate()}
              pending={update.isPending}
              error={update.error?.message}
              submitLabel={t('Save changes')}
            />
          </details>
        </>
      )}
      {job.status === 'Processing' && (
        <section className="notice" role="status">
          <strong>{t('Requirement extraction is running.')}</strong>
          <p>
            {status.data
              ? t('Worker state: {state}', { state: t(status.data.state) }) +
                (status.data.errorCode ? ' · ' + status.data.errorCode : '')
              : t('Waiting for the worker…')}
          </p>
          {status.isError && <ErrorNotice message={status.error.message} retry={() => void status.refetch()} />}
          {status.data?.state === 'Failed' && status.data.retryable && (
            <button onClick={() => retry.mutate()} disabled={retry.isPending}>
              {t('Retry extraction')}
            </button>
          )}
        </section>
      )}
      {job.status === 'ReadyForReview' && <RequirementReview job={job} refresh={refresh} />}
      {job.status !== 'Confirmed' && new URLSearchParams(window.location.search).get('match') && (
        <MatchPanel jobId={job.id} sourceUrl={safeSourceUrl} />
      )}
      {job.status === 'Confirmed' && (
        <>
          <MatchPanel jobId={job.id} sourceUrl={safeSourceUrl} />
          <TrackingPanel jobId={job.id} />
          <details className="job-disclosure">
            <summary>{t('View or edit job description')}</summary>
            <JobForm
              title={t('Edit') + ' ' + (job.title || 'job')}
              input={input}
              setInput={setInput}
              submit={() => update.mutate()}
              pending={update.isPending}
              error={update.error?.message}
              submitLabel={t('Save changes')}
            />
          </details>
          <details className="job-disclosure">
            <summary>{t('Inspect confirmed requirements')}</summary>
            <RequirementReview job={job} refresh={refresh} />
          </details>
        </>
      )}
    </div>
  )
}

function TrackingPanel({ jobId }: { jobId: string }) {
  const tracking = useQuery({ queryKey: ['job-tracking', jobId], queryFn: () => jobs.tracking(jobId) })
  if (tracking.isPending) return <Loading message={t('Loading application tracking…')} />
  if (tracking.isError) return <ErrorNotice message={tracking.error.message} retry={() => void tracking.refetch()} />
  return <TrackingForm key={tracking.data.updatedAt} jobId={jobId} initial={tracking.data} />
}

function TrackingForm({ jobId, initial }: { jobId: string; initial: JobTracking }) {
  const [stage, setStage] = useState<ApplicationStage>(initial.stage)
  const [notes, setNotes] = useState(initial.notes ?? '')
  const [nextActionAt, setNextActionAt] = useState(initial.nextActionAt?.slice(0, 10) ?? '')
  const save = useMutation({
    mutationFn: () =>
      jobs.updateTracking(jobId, {
        stage,
        notes: notes.trim() || null,
        nextActionAt: nextActionAt ? new Date(nextActionAt + 'T12:00:00').toISOString() : null,
      }),
  })
  return (
    <section className="card tracking-panel" aria-labelledby="tracking-title">
      <div className="row-between">
        <div>
          <h2 id="tracking-title">{t('Keep the next step visible')}</h2>
        </div>
        <span className={'stage-badge ' + stage.toLowerCase()}>{t(stage)}</span>
      </div>
      <div className="tracking-grid">
        <label>
          {t('Status')}
          <select
            name="applicationStage"
            autoComplete="off"
            value={stage}
            onChange={(event) => setStage(event.target.value as ApplicationStage)}
          >
            {applicationStages.map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Next action date')}
          <input
            name="nextActionAt"
            aria-label={t('Next action date')}
            type="date"
            autoComplete="off"
            value={nextActionAt}
            onChange={(event) => setNextActionAt(event.target.value)}
          />
        </label>
      </div>
      <label>
        {t('Notes')}
        <textarea
          name="applicationNotes"
          aria-label={t('Application notes')}
          autoComplete="off"
          rows={3}
          maxLength={2000}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder={t('Contact, interview preparation, or follow-up details…')}
        />
      </label>
      <div className="row-between">
        <span className="hint">{notes.length.toLocaleString()} / 2,000</span>
        <button onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? t('Saving…') : t('Save tracking')}
        </button>
      </div>
      {save.isSuccess && (
        <p className="notice success" role="status">
          {t('Application tracking saved.')}
        </p>
      )}
      {save.isError && <ErrorNotice message={save.error.message} />}
    </section>
  )
}

function RequirementReview({ job, refresh }: { job: JobSummary; refresh: () => void }) {
  const review = useQuery({
    queryKey: ['job-review', job.id, job.descriptionVersion],
    queryFn: () => jobs.review(job.id),
  })
  if (review.isPending) return <Loading message={t('Loading extracted requirements…')} />
  if (review.isError) return <ErrorNotice message={review.error.message} retry={() => void review.refetch()} />
  return (
    <ReviewEditor
      key={review.data.revision + '-' + review.data.confirmedAt}
      review={review.data}
      onChanged={() => {
        void review.refetch()
        refresh()
      }}
    />
  )
}

export function ReviewEditor({ review, onChanged }: { review: JobReview; onChanged?: () => void }) {
  const [draft, setDraft] = useState<RequirementDraftSet>(review.draft)
  const [acknowledged, setAcknowledged] = useState(false)
  const [dirty, setDirty] = useState(false)
  const skills = useQuery({ queryKey: ['job-skills'], queryFn: jobs.skills })
  const locked = Boolean(review.confirmedAt)
  const save = useMutation({
    mutationFn: () => jobs.saveReview(review.jobId, review.revision, draft),
    onSuccess: () => {
      setDirty(false)
      setAcknowledged(false)
      onChanged?.()
    },
  })
  const confirm = useMutation({
    mutationFn: () => jobs.confirm(review.jobId, review.revision),
    onSuccess: () => onChanged?.(),
  })
  const grouped = useMemo(
    () =>
      categories
        .map((category) => ({
          category,
          items: draft.requirements
            .map((item, index) => ({ item, index }))
            .filter((entry) => entry.item.category === category),
        }))
        .filter((group) => group.items.length),
    [draft],
  )
  function change(index: number, value: RequirementDraft) {
    setDraft({ requirements: draft.requirements.map((item, itemIndex) => (itemIndex === index ? value : item)) })
    setAcknowledged(false)
    setDirty(true)
  }
  return (
    <section className="card requirement-review">
      <div className="row-between">
        <div>
          <h2>
            {t('Version')} {review.descriptionVersion}
          </h2>
        </div>
        <span className="badge">{review.confirmedAt ? t('Confirmed set') : t('Review required')}</span>
      </div>
      {review.machine.source.warnings.map((warning) => (
        <p className="notice" key={warning}>
          {warning}
        </p>
      ))}
      {locked && (
        <p className="notice success" role="status">
          {t('This requirement set is confirmed and immutable. Edit the job description to create a new version.')}
        </p>
      )}
      {!locked && (
        <p className="hint">
          {t(
            'Required/preferred and importance are separate. “Any of” records alternatives; “all of” records combined requirements. Excluded and unresolved items remain auditable and do not score.',
          )}
        </p>
      )}
      {grouped.map((group) => (
        <section className="requirement-group" key={group.category}>
          <h3>{t(labels[group.category])}</h3>
          {group.category === 'Behavioral' && (
            <p className="hint">{t('Visible for review, but behavioral scoring is disabled.')}</p>
          )}
          {group.category === 'Contextual' && (
            <p className="hint">{t('Context is retained without treating it as a candidate requirement.')}</p>
          )}
          {group.items.map(({ item, index }) => (
            <RequirementRow
              key={item.key}
              item={item}
              index={index}
              skills={skills.data ?? []}
              locked={locked}
              change={change}
            />
          ))}
        </section>
      ))}
      {!locked && (
        <>
          {dirty && <p className="notice">{t('Guarda los cambios antes de confirmar los requisitos.')}</p>}
          <label className="review-ack">
            <input
              type="checkbox"
              name="requirementReviewAcknowledged"
              autoComplete="off"
              disabled={dirty || save.isPending || confirm.isPending}
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            {t('I reviewed the source wording, alternatives, exclusions, and unresolved skills.')}
          </label>
          <div className="actions">
            <button className="secondary" onClick={() => save.mutate()} disabled={save.isPending || confirm.isPending}>
              {save.isPending ? t('Saving…') : t('Save review')}
            </button>
            <button
              onClick={() => confirm.mutate()}
              disabled={dirty || !acknowledged || confirm.isPending || save.isPending}
            >
              {confirm.isPending ? t('Confirming…') : t('Confirm requirement set')}
            </button>
          </div>
        </>
      )}
      {(save.isError || confirm.isError) && <ErrorNotice message={(save.error ?? confirm.error)!.message} />}
    </section>
  )
}

function RequirementRow({
  item,
  index,
  skills,
  locked,
  change,
}: {
  item: RequirementDraft
  index: number
  skills: SkillOption[]
  locked: boolean
  change: (index: number, item: RequirementDraft) => void
}) {
  const update = (values: Partial<RequirementDraft>) => change(index, { ...item, ...values })
  const unresolved = item.category === 'TechnicalSkill' && !item.skillId
  return (
    <article className={'requirement-row ' + (item.state === 'Excluded' ? 'excluded' : '')}>
      <div className="row-between">
        <strong>{item.originalWording}</strong>
        <span className={'normalization ' + (unresolved ? 'unresolved' : '')}>
          {unresolved ? t('Unresolved · not evaluated') : t(item.normalizationStatus)}
        </span>
      </div>
      <blockquote>
        “{item.quote}” <cite>{item.sourceBlockId}</cite>
      </blockquote>
      <div className="requirement-controls">
        <label>
          {t('Level')}
          <select
            name={`requirementLevel-${index}`}
            autoComplete="off"
            disabled={locked}
            value={item.level}
            onChange={(e) => update({ level: e.target.value as RequirementDraft['level'] })}
          >
            {levels.map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Importance')}
          <select
            name={`requirementImportance-${index}`}
            autoComplete="off"
            disabled={locked}
            value={item.importance}
            onChange={(e) => update({ importance: e.target.value as RequirementDraft['importance'] })}
          >
            {importance.map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('State')}
          <select
            name={`requirementState-${index}`}
            autoComplete="off"
            disabled={locked}
            value={item.state}
            onChange={(e) => update({ state: e.target.value as RequirementDraft['state'] })}
          >
            <option value="Extracted">{t('Extracted')}</option>
            <option value="Excluded">{t('Excluded')}</option>
          </select>
        </label>
      </div>
      {item.category === 'TechnicalSkill' && (
        <label>
          {t('Canonical skill')}
          <select
            name={`requirementSkill-${index}`}
            autoComplete="off"
            disabled={locked}
            value={item.skillId ?? ''}
            onChange={(e) =>
              update({
                skillId: e.target.value || null,
                normalizationStatus: e.target.value ? 'UserConfirmed' : 'Unresolved',
              })
            }
          >
            <option value="">{t('Unresolved / not evaluated')}</option>
            {skills.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.displayName}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="requirement-controls group-controls">
        <label>
          {t('Relationship')}
          <select
            name={`requirementRelationship-${index}`}
            autoComplete="off"
            disabled={locked}
            value={item.groupType}
            onChange={(e) =>
              update({
                groupType: e.target.value as RequirementDraft['groupType'],
                groupKey: e.target.value === 'None' ? null : item.groupKey || 'group-' + (index + 1),
              })
            }
          >
            {groupTypes.map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </label>
        {item.groupType !== 'None' && (
          <label>
            {t('Group key')}
            <input
              name={`requirementGroup-${index}`}
              autoComplete="off"
              disabled={locked}
              value={item.groupKey ?? ''}
              onChange={(e) => update({ groupKey: e.target.value })}
            />
          </label>
        )}
      </div>
      {item.qualifiers.length > 0 && (
        <p className="qualifiers">
          {t('Qualifiers:')} {item.qualifiers.join(' · ')}
        </p>
      )}
    </article>
  )
}
function MatchPanel({ jobId, sourceUrl }: { jobId: string; sourceUrl?: string | null }) {
  const queryClient = useQueryClient()
  const requestedMatch = new URLSearchParams(window.location.search).get('match')
  const latest = useQuery({
    queryKey: requestedMatch ? ['job-match-snapshot', jobId, requestedMatch] : ['job-match', jobId],
    queryFn: () => (requestedMatch ? jobs.match(jobId, requestedMatch) : jobs.latestMatch(jobId)),
  })
  const history = useQuery({ queryKey: ['job-match-history', jobId], queryFn: () => jobs.matches(jobId) })
  const recommendations = useQuery({
    queryKey: ['job-recommendations', jobId],
    queryFn: () => jobs.recommendations(jobId),
  })
  const scoreHistory = useQuery({ queryKey: ['job-score-history', jobId], queryFn: () => jobs.scoreHistory(jobId) })
  const calculate = useMutation({
    mutationFn: () => (latest.data ? jobs.rescan(jobId) : jobs.calculateMatch(jobId)),
    onSuccess: (result) => {
      queryClient.setQueryData(['job-match', jobId], result)
      void queryClient.invalidateQueries({ queryKey: ['profile-history'] })
      void queryClient.invalidateQueries({ queryKey: ['job-match-history', jobId] })
      void queryClient.invalidateQueries({ queryKey: ['job-recommendations', jobId] })
      void queryClient.invalidateQueries({ queryKey: ['job-score-history', jobId] })
    },
  })
  if (latest.isPending) return <Loading message={t('Loading latest match…')} />
  if (latest.isError) return <ErrorNotice message={latest.error.message} retry={() => void latest.refetch()} />
  return (
    <section className="match-panel" aria-labelledby="match-title">
      <div className="approved-match-grid">
        <section className="card approved-match-summary">
          <div className="row-between">
            <h2 id="match-title">{t('Candidate fit')}</h2>
            <button onClick={() => calculate.mutate()} disabled={calculate.isPending || !!requestedMatch}>
              {calculate.isPending ? t('Analyzing…') : latest.data ? t('Rescan evidence') : t('Calculate match')}
            </button>
          </div>
          {requestedMatch && <a href={'/jobs?job=' + jobId}>{t('Ver comparación actual ↗')}</a>}
          <p className="hint">
            {t(
              'Uses confirmed requirements and candidate evidence with matching-v1. AI does not set scores, gaps, or priorities.',
            )}
          </p>
          {history.isError && <ErrorNotice message={history.error.message} retry={() => void history.refetch()} />}{' '}
          {calculate.isError && <ErrorNotice message={calculate.error.message} />}{' '}
          {latest.data ? (
            <MatchResultView match={latest.data} historyCount={history.data?.length ?? 1} mode="overview" />
          ) : (
            <div className="empty-match">
              <h3>{t('No match calculated yet.')}</h3>
              <p>
                {t(
                  'A result is stored as an immutable snapshot so future evidence or requirement changes do not rewrite history.',
                )}
              </p>
            </div>
          )}
        </section>
        <aside className="approved-match-aside">
          <ApplyPanel sourceUrl={sourceUrl} />
          <section className="card">
            <h3>{t('Tu plan de mejora')}</h3>
            {recommendations.data?.[0] ? (
              <>
                <p>{systemText(recommendations.data[0].title)}</p>
                <a className="button secondary" href="#recommendations-title">
                  {t('Ver recomendaciones ↗')}
                </a>
              </>
            ) : (
              <p className="muted">{t('Calculate a match to generate recommendations.')}</p>
            )}
            <a href="#tracking-title">{t('Guardar seguimiento ↗')}</a>
          </section>
        </aside>
      </div>
      {latest.data && (
        <>
          <section className="card approved-match-details">
            <MatchResultView match={latest.data} historyCount={history.data?.length ?? 1} mode="details" />
          </section>
          <section className="card">
            {recommendations.isError ? (
              <ErrorNotice message={recommendations.error.message} retry={() => void recommendations.refetch()} />
            ) : (
              <RecommendationPanel
                jobId={jobId}
                items={recommendations.data ?? []}
                loading={recommendations.isPending}
              />
            )}{' '}
            {scoreHistory.isError ? (
              <ErrorNotice message={scoreHistory.error.message} retry={() => void scoreHistory.refetch()} />
            ) : (
              <ScoreHistory items={scoreHistory.data ?? []} loading={scoreHistory.isPending} />
            )}
          </section>
        </>
      )}
    </section>
  )
}

function ApplyPanel({ sourceUrl }: { sourceUrl?: string | null }) {
  const safeSourceUrl = sourceUrl ?? null
  return (
    <section className="card apply-panel">
      <h2>{t('La decisión es tuya.')}</h2>
      <p className="muted">
        {t('Puedes aplicar con cualquier resultado. Completa tu solicitud en el sitio del empleador.')}
      </p>
      {safeSourceUrl ? (
        <a className="button" href={safeSourceUrl} target="_blank" rel="noopener noreferrer">
          {t('Abrir oferta del empleador ↗')}
        </a>
      ) : (
        <p className="hint">{t('Añade la URL de origen para abrir la oferta desde aquí.')}</p>
      )}
    </section>
  )
}

function RecommendationPanel({
  jobId,
  items,
  loading,
}: {
  jobId: string
  items: RecommendationView[]
  loading: boolean
}) {
  const queryClient = useQueryClient()
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: RecommendationStatus }) =>
      jobs.updateRecommendation(jobId, id, status),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['job-recommendations', jobId] }),
  })
  return (
    <section className="recommendations" aria-labelledby="recommendations-title">
      <div className="row-between">
        <h3 id="recommendations-title">{t('Next best actions')}</h3>
        <span className="hint">{t('Ranked from the latest match')}</span>
      </div>
      {loading ? (
        <p className="muted">{t('Loading recommendations…')}</p>
      ) : items.length === 0 ? (
        <p className="muted">{t('Calculate a match to generate recommendations.')}</p>
      ) : (
        <ol>
          {items.map((item) => (
            <li key={item.id} className={'recommendation ' + item.status.toLowerCase()}>
              <span className="recommendation-rank">{item.rank}</span>
              <div>
                <div className="row-between">
                  <strong>{systemText(item.title)}</strong>
                  <select
                    name={`recommendationStatus-${item.id}`}
                    autoComplete="off"
                    aria-label={t('Status') + ': ' + systemText(item.title)}
                    value={item.status}
                    onChange={(event) =>
                      update.mutate({ id: item.id, status: event.target.value as RecommendationStatus })
                    }
                  >
                    {recommendationStatuses.map((value) => (
                      <option key={value} value={value}>
                        {t(value)}
                      </option>
                    ))}
                  </select>
                </div>
                <p>{systemText(item.rationale)}</p>
                <span className="recommendation-action">{systemText(item.action)}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
      {update.isError && <ErrorNotice message={update.error.message} />}
    </section>
  )
}

function ScoreHistory({ items, loading }: { items: ScoreHistoryPoint[]; loading: boolean }) {
  return (
    <section className="score-history" aria-labelledby="score-history-title">
      <div className="row-between">
        <h3 id="score-history-title">{t('Score history')}</h3>
        <span className="hint">{t('Immutable comparisons')}</span>
      </div>
      {loading ? (
        <p className="muted">{t('Loading score history…')}</p>
      ) : items.length === 0 ? (
        <p className="muted">{t('No saved results yet.')}</p>
      ) : (
        <div className="score-timeline">
          {items.map((item, index) => (
            <article key={item.matchResultId}>
              <span>{index === 0 ? t('Latest') : formatDate(item.createdAt, false)}</span>
              <strong>{item.score === null ? t('Limited') : Math.round(item.score) + '%'}</strong>
              <small className={item.delta === null ? '' : item.delta >= 0 ? 'positive' : 'negative'}>
                {item.delta === null
                  ? t('Baseline')
                  : (item.delta >= 0 ? '+' : '') + Math.round(item.delta) + ' ' + t('points')}{' '}
                {t('· coverage')} {Math.round(item.coverage * 100)}%
              </small>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

function MatchResultView({
  match,
  historyCount,
  mode = 'all',
}: {
  match: MatchView
  historyCount: number
  mode?: 'all' | 'overview' | 'details'
}) {
  const result = match.result
  const percent = (value: number) => Math.round(value * 100) + '%'
  return (
    <div className="match-result">
      {mode !== 'details' && (
        <>
          <div className={'match-hero ' + result.status.toLowerCase()}>
            <div>
              <span className="hint">{t('Overall result')}</span>
              <strong>
                {result.overallScore === null ? (
                  t('Limited')
                ) : (
                  <>
                    {Math.round(result.overallScore)}
                    <small> / 100</small>
                  </>
                )}
              </strong>
              <span>{(result.classification ? t(result.classification) : null) ?? t('Insufficient coverage')}</span>
            </div>
            <dl>
              <div>
                <dt>{t('Status')}</dt>
                <dd>{t(result.status)}</dd>
              </div>
              <div>
                <dt>{t('Confidence')}</dt>
                <dd>
                  {t(result.confidenceBand)} · {percent(result.overallConfidence)}
                </dd>
              </div>
              <div>
                <dt>{t('Coverage')}</dt>
                <dd>{percent(result.evaluationCoverage)}</dd>
              </div>
              <div>
                <dt>{t('Required coverage')}</dt>
                <dd>{result.requiredCoverage === null ? 'N/A' : percent(result.requiredCoverage)}</dd>
              </div>
              <div>
                <dt>{t('Version')}</dt>
                <dd>{result.scoringVersion}</dd>
              </div>
            </dl>
          </div>
          {result.status !== 'Complete' && (
            <p className="notice">
              {t('Coverage is')}{' '}
              {result.status === 'Limited'
                ? t('too limited for a reliable overall classification')
                : t('partial; review uncertain requirements before acting on this result')}
              .
            </p>
          )}
          {result.safeguards.length > 0 && (
            <p className="notice">
              {t('Safeguards:')} {result.safeguards.map((value) => t(value)).join(' · ')}
            </p>
          )}
        </>
      )}
      {mode !== 'overview' && (
        <>
          <div className="match-components">
            {result.components.map((component) => (
              <article key={component.name}>
                <span>{t(component.name)}</span>
                <strong>{component.score === null ? t(component.status) : Math.round(component.score) + '%'}</strong>
                <small>
                  {t('Coverage')} {percent(component.coverage)}
                </small>
              </article>
            ))}
          </div>
          <section>
            <h3>{t('Requirement trace')}</h3>
            <div className="match-key" aria-label={t('Estados de evaluación')}>
              <span className="match-state">{t('Respaldado')}</span>
              <span className="match-state missing">{t('Missing')}</span>
              <span className="match-state uncertain">{t('Uncertain')}</span>
              <span className="match-state notevaluated">{t('NotEvaluated')}</span>
            </div>
            {result.requirements.map((requirement) => (
              <details
                className={'match-requirement ' + requirement.evaluationStatus.toLowerCase()}
                key={requirement.requirementId}
              >
                <summary>
                  <span>
                    <strong>{requirement.originalWording}</strong>
                    <small>
                      {t(requirement.level)} · {t(requirement.importance)}
                    </small>
                  </span>
                  <span
                    className={
                      'match-state ' +
                      (requirement.evaluationStatus !== 'Evaluated'
                        ? requirement.evaluationStatus.toLowerCase()
                        : requirement.classification === 'Missing'
                          ? 'missing'
                          : 'supported')
                    }
                  >
                    {t(
                      requirement.evaluationStatus !== 'Evaluated'
                        ? requirement.evaluationStatus
                        : (requirement.classification ?? ''),
                    )}
                    {requirement.score === null ? '' : ' · ' + Math.round(requirement.score) + '%'}
                  </span>
                </summary>
                <p>{systemText(requirement.details)}</p>
                <p className="hint">
                  {requirement.reasonCode} {t('· Confidence')} {percent(requirement.confidence)}
                </p>
                {requirement.evidence.map((item) => (
                  <blockquote key={item.evidenceId}>
                    “{item.quote || t('Evidence recorded without a quote.')}”{' '}
                    <cite>
                      {item.sourceReference} · {t(item.strength)} {t('· contribution')} {percent(item.contribution)}
                    </cite>
                  </blockquote>
                ))}
              </details>
            ))}
          </section>
          <section>
            <div className="row-between">
              <h3>{t('Gaps and verification')}</h3>
              <span className="hint">
                {result.gaps.length} {t('identified')}
              </span>
            </div>
            {result.gaps.length === 0 ? (
              <p className="muted">{t('No scored gaps in this snapshot.')}</p>
            ) : (
              <ul className="match-gaps">
                {result.gaps.map((gap) => (
                  <li key={gap.requirementId}>
                    <strong>
                      {t(gap.priority)}: {gap.requirement}
                    </strong>
                    <span>
                      {t(gap.type)} · {systemText(gap.reason)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {result.behavioralAssessment.length > 0 && (
            <section>
              <h3>{t('Behavioral evidence')}</h3>
              <p className="hint">{t('Reported separately. It never changes the percentage.')}</p>
              {result.behavioralAssessment.map((item) => (
                <p key={t(item.themeKey)}>
                  <strong>{item.themeKey}:</strong> {item.summary}
                </p>
              ))}
            </section>
          )}
          <p className="match-history">
            {t('Result')} {match.id.slice(0, 8)} · {formatDate(match.createdAt, true)} ·{' '}
            {t('Saved immutable results: {count}', { count: historyCount })}
          </p>
        </>
      )}{' '}
    </div>
  )
}
