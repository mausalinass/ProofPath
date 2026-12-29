import { systemText } from '../../i18n/systemText'
import { t, formatDate } from '../../i18n'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorNotice, Loading } from '../../components/Feedback'
import { jobs } from '../../api/jobs'
import type { RecommendationStatus, RecommendationView, ScoreHistoryPoint } from '../../api/jobs'
import { ApplyPanel } from './ApplyPanel'
import { MatchResultView } from './MatchResultView'

const recommendationStatuses: RecommendationStatus[] = ['Open', 'InProgress', 'Completed', 'Dismissed']

/** Calculates and shows the match of a job with its recommendations and score history. */
export function MatchPanel({ jobId, sourceUrl }: { jobId: string; sourceUrl?: string | null }) {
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

/** Ranked recommendations with an editable status. */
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

/** Timeline of saved scores. */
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
