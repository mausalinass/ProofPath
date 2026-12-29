import { t } from '../../i18n'
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ErrorNotice, Loading } from '../../components/Feedback'
import { jobs } from '../../api/jobs'
import type { ApplicationStage, JobTracking } from '../../api/jobs'

const applicationStages: ApplicationStage[] = [
  'Saved',
  'Preparing',
  'Applied',
  'Interviewing',
  'Offer',
  'Rejected',
  'Withdrawn',
]

/** Loads the application tracking of a job. */
export function TrackingPanel({ jobId }: { jobId: string }) {
  const tracking = useQuery({ queryKey: ['job-tracking', jobId], queryFn: () => jobs.tracking(jobId) })
  if (tracking.isPending) return <Loading message={t('Loading application tracking…')} />
  if (tracking.isError) return <ErrorNotice message={tracking.error.message} retry={() => void tracking.refetch()} />
  return <TrackingForm key={tracking.data.updatedAt} jobId={jobId} initial={tracking.data} />
}

/** Editable application stage and notes. */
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
