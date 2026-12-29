import { t } from '../../i18n'
import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ErrorNotice } from '../../components/Feedback'
import { jobs } from '../../api/jobs'
import type { JobInput, JobSummary } from '../../api/jobs'
import { cleaned } from './shared'
import { JobForm } from './JobForm'
import { ApplyPanel } from './ApplyPanel'
import { TrackingPanel } from './TrackingPanel'
import { RequirementReview } from './RequirementReview'
import { MatchPanel } from './MatchPanel'

const terminal = ['Completed', 'PartiallyCompleted', 'Failed', 'Cancelled']

/** One job across its stages: extraction, requirement review, match and tracking. */
export function JobDetail({ job, refresh }: { job: JobSummary; refresh: () => void }) {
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
  const analyzing = job.status === 'Processing' || job.status === 'Failed'
  const status = useQuery({
    queryKey: ['job-analysis', job.analysisJobId],
    queryFn: () => jobs.status(job.analysisJobId!),
    enabled: Boolean(job.analysisJobId) && analyzing,
    refetchInterval: (query) => (terminal.includes(query.state.data?.state ?? '') ? false : 1500),
  })
  const update = useMutation({ mutationFn: () => jobs.update(job.id, cleaned(input)), onSuccess: refresh })
  const retry = useMutation({
    mutationFn: () => jobs.retry(job.analysisJobId!),
    onSuccess: async () => {
      await status.refetch()
      refresh()
    },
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
      {analyzing && (
        <section className="notice" role="status">
          <strong>
            {job.status === 'Failed'
              ? t('The requirements could not be extracted. Try again or edit the job description.')
              : t('Requirement extraction is running.')}
          </strong>
          <p>
            {status.data
              ? t('Worker state: {state}', { state: t(status.data.state) }) +
                (status.data.errorCode ? ' · ' + status.data.errorCode : '')
              : t('Waiting for the worker…')}
          </p>
          {status.isError && <ErrorNotice message={status.error.message} retry={() => void status.refetch()} />}
          {retry.isError && <ErrorNotice message={retry.error.message} />}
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
