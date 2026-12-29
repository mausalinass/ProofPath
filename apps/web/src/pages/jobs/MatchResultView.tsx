import { systemText } from '../../i18n/systemText'
import { t, formatDate } from '../../i18n'
import type { MatchView } from '../../api/jobs'

/** Shows a match result: overview, details or both. */
export function MatchResultView({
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
