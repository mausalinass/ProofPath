import { systemText } from '../i18n/systemText'
import { t } from '../i18n'
import { progressUxEnabled } from '../features'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { github } from '../api/github'
import { resumes } from '../api/resumes'
import { jobs } from '../api/jobs'
import { ErrorNotice, Loading } from '../components/Feedback'

/** Dashboard with profile progress, evidence and next steps. */
export function HomePage() {
  const client = useQueryClient(),
    [filter, setFilter] = useState('all')
  const home = useQuery({ queryKey: ['home'], queryFn: api.home })
  const connection = useQuery({ queryKey: ['github-status'], queryFn: github.status })
  const repository = useQuery({
    queryKey: ['github-repositories'],
    queryFn: () => github.repositories(false),
    enabled: connection.data?.connected === true,
  })
  const resume = useQuery({ queryKey: ['resumes'], queryFn: resumes.list })
  const evidence = useQuery({ queryKey: ['github-evidence'], queryFn: github.evidence })
  const opportunities = useQuery({ queryKey: ['jobs'], queryFn: jobs.list })
  const activeResume = resume.data?.find((item) => item.active)
  const review = useQuery({
    queryKey: ['resume-review', activeResume?.id],
    queryFn: () => resumes.review(activeResume!.id),
    enabled: !!activeResume,
  })
  const selectedJob = opportunities.data
    ?.filter((j) => j.status === 'Confirmed')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const match = useQuery({
    queryKey: ['job-match', selectedJob?.id],
    queryFn: () => jobs.latestMatch(selectedJob!.id),
    enabled: !!selectedJob,
  })
  const recommendations = useQuery({
    queryKey: ['job-recommendations', selectedJob?.id],
    queryFn: () => jobs.recommendations(selectedJob!.id),
    enabled: !!selectedJob,
  })
  const update = useMutation({
    mutationFn: ({ id, selected }: { id: string; selected: boolean }) =>
      jobs.updateRecommendation(selectedJob!.id, id, selected ? 'Open' : 'InProgress'),
    onSuccess: () => client.invalidateQueries({ queryKey: ['job-recommendations', selectedJob?.id] }),
  })
  const activeEvidence = evidence.data?.filter((item) => item.lifecycle === 'Active') ?? []
  const skills = [...new Set(activeEvidence.map((e) => e.originalTerm))]
  const chosen = repository.data?.filter((r) => r.includedForAnalysis) ?? []
  const claims = review.data?.draft.skills ?? []
  const plan = recommendations.data?.filter((r) => r.status === 'InProgress') ?? []
  const recentJob = selectedJob ?? opportunities.data?.[0]
  const strengths = match.data?.result.requirements.filter((item) => item.isStrength) ?? []
  return (
    <>
      <div className="heading">
        <div>
          <h1>
            {t('Tu siguiente paso')}
            {home.data?.profile?.firstName ? ', ' + home.data.profile.firstName : ''}.
          </h1>
          <p className="muted">{t('Tu trabajo, con contexto.')}</p>
        </div>
        <a className="button" href="/jobs?new=1">
          {t('Agregar oferta +')}
        </a>
      </div>
      {home.isError && <ErrorNotice message={home.error.message} retry={() => void home.refetch()} />}
      <div className="approved-home-grid">
        <section className="card">
          <h2>{t('Continúa donde lo dejaste.')}</h2>
          <div className="divide" />
          {opportunities.isPending ? (
            <Loading />
          ) : opportunities.isError ? (
            <ErrorNotice message={opportunities.error.message} retry={() => void opportunities.refetch()} />
          ) : recentJob ? (
            <>
              <div className="job">
                <span className="company" aria-hidden="true">
                  {(recentJob.company || recentJob.title || '↗').slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <h3>{recentJob.title || t('Untitled role')}</h3>
                  <p className="hint">{recentJob.company || t('Company not specified')}</p>
                </div>
              </div>
              <div className="pair">
                <div>
                  <h3>{t('Tus puntos fuertes.')}</h3>
                  <p className="hint">
                    {match.isError
                      ? t('Revisar análisis')
                      : match.isPending && selectedJob
                        ? t('Loading…')
                        : strengths.length
                          ? strengths
                              .slice(0, 2)
                              .map((item) => item.originalWording)
                              .join(' · ')
                          : t('Revisa lo que respalda tu experiencia.')}
                  </p>
                </div>
                <div>
                  <h3>{t('Dónde puedes crecer.')}</h3>
                  <p className="hint">
                    {match.data?.result.gaps[0]?.requirement || t('Dale un objetivo a tu perfil.')}
                  </p>
                </div>
              </div>
              <a className="button" href={'/jobs?job=' + recentJob.id}>
                {t(match.data ? 'Entender mi match' : 'Continuar')} ↗
              </a>
            </>
          ) : (
            <div className="empty-state">
              <p>{t('Guarda tu primera oferta para comparar tu evidencia.')}</p>
              <a className="button" href="/jobs?new=1">
                {t('Agregar oferta +')}
              </a>
            </div>
          )}
        </section>
        <aside className="card">
          <h2>{t(activeResume || connection.data?.connected ? 'Tu evidencia está conectada.' : 'Tu evidencia')}</h2>
          <div className="entry row">
            <div>
              <strong>{t('Currículum')}</strong>
              <p className="hint">{activeResume ? activeResume.fileName : t('No résumé yet')}</p>
            </div>
            <span className="badge">{activeResume ? t('Activa') : t('Pending')}</span>
          </div>
          <div className="entry row">
            <div>
              <strong>GitHub</strong>
              <p className="hint">
                {connection.isPending
                  ? t('Checking GitHub connection…')
                  : connection.isError
                    ? t('Sin conexión activa')
                    : connection.data.connected
                      ? connection.data.login
                      : t('Sin conexión activa')}
              </p>
            </div>
            <span className="badge">
              {repository.data ? chosen.length + ' ' + t('repositorios seleccionados') : '—'}
            </span>
          </div>
          {resume.isError && <ErrorNotice message={resume.error.message} retry={() => void resume.refetch()} />}
          <a className="button secondary" href="/sources">
            {t('Revisar mis evidencias')}
          </a>
        </aside>
      </div>
      {progressUxEnabled && (
        <section className="card saved-opportunities">
          <div className="row-between">
            <h2>{t('Oportunidades guardadas')}</h2>
            <a href="/jobs">{t('Ver todas ↗')}</a>
          </div>
          {opportunities.isPending ? (
            <Loading />
          ) : opportunities.isError ? (
            <ErrorNotice message={opportunities.error.message} retry={() => void opportunities.refetch()} />
          ) : opportunities.data.length ? (
            opportunities.data.slice(0, 3).map((job) => (
              <article className="entry job" key={job.id}>
                <span className="company" aria-hidden="true">
                  {(job.company || job.title || '↗').slice(0, 1).toUpperCase()}
                </span>
                <div className="info">
                  <h3>{job.title || t('Untitled role')}</h3>
                  <p className="hint">{job.company || t('Company not specified')}</p>
                </div>
                <span className="badge">{t(job.status)}</span>
                <a className="button secondary" href={'/jobs?job=' + job.id}>
                  {t('Ver match')} ↗
                </a>
              </article>
            ))
          ) : (
            <p>{t('No jobs saved yet.')}</p>
          )}
        </section>
      )}
      <div className="approved-home-bottom">
        <section className="card">
          <h2>{t('Tu plan de mejora')}</h2>
          {recommendations.isError ? (
            <ErrorNotice message={recommendations.error.message} retry={() => void recommendations.refetch()} />
          ) : selectedJob && recommendations.isPending ? (
            <Loading />
          ) : recommendations.data?.length ? (
            <>
              <p className="hint">
                {plan.length} {t('acciones en curso. Recomendaciones de')} {selectedJob?.title}
              </p>
              {recommendations.data.map((r) => (
                <article className="entry" key={r.id}>
                  <h3>{systemText(r.title)}</h3>
                  <p className="muted">{systemText(r.action)}</p>
                  <button
                    className="secondary"
                    aria-pressed={r.status === 'InProgress'}
                    disabled={update.isPending || r.status === 'Completed' || r.status === 'Dismissed'}
                    onClick={() => update.mutate({ id: r.id, selected: r.status === 'InProgress' })}
                  >
                    {t(
                      r.status === 'InProgress'
                        ? 'En mi plan ✓'
                        : r.status === 'Completed'
                          ? 'Completada'
                          : r.status === 'Dismissed'
                            ? 'Descartada'
                            : 'Añadir a mi plan +',
                    )}
                  </button>
                </article>
              ))}
            </>
          ) : (
            <p className="muted">
              {t('Cuando calcules tu primer match, podrás guardar aquí las recomendaciones que quieres trabajar.')}
            </p>
          )}
          {update.isError && <ErrorNotice message={update.error.message} />}
        </section>
        <section className="card">
          <h2>{t('Tu trabajo, con contexto.')}</h2>
          <p className="muted">
            {home.data?.profile?.headline ||
              t(
                'Las habilidades declaradas y las señales del código conservan su fuente. Una mención en el currículum no demuestra por sí sola el dominio de una habilidad.',
              )}
          </p>
          <a className="button secondary" href="/profile">
            {t('Explorar mi perfil ↗')}
          </a>
          <p className="hint approved-signal-count">
            {evidence.data ? skills.length : '—'} {t('habilidades con señales activas')}
          </p>
        </section>
      </div>
      <details className="approved-evidence-details">
        <summary>{t('Lo que dicen tus fuentes')}</summary>{' '}
        <div className="dashboard-tools">
          <strong>{t('Lo que dicen tus fuentes')}</strong>
          <div className="filter-pills" role="group" aria-label={t('Filtrar por fuente')}>
            {[
              ['all', 'Todas'],
              ['github', 'GitHub'],
              ['resume', 'Currículum'],
            ].map(([value, label]) => (
              <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
                {t(label)}
              </button>
            ))}
          </div>
        </div>
        <div className="dashboard-grid">
          <section className="card">
            <h2>{t('Tus puntos fuertes.')}</h2>
            <p className="hint">{t('Señales con su fuente, no una certificación de dominio.')}</p>
            {filter !== 'resume' &&
              (evidence.isPending ? (
                <Loading />
              ) : evidence.isError ? (
                <ErrorNotice message={evidence.error.message} retry={() => void evidence.refetch()} />
              ) : activeEvidence.length ? (
                activeEvidence.map((item) => (
                  <details className="evidence-row" key={item.id}>
                    <summary>
                      <span>
                        <strong>{item.originalTerm}</strong>
                        <small>{item.repository}</small>
                      </span>
                      <span className="badge active">{t(item.strength)}</span>
                    </summary>
                    <p>{item.detail}</p>
                    <small>
                      {t('GitHub ·')} {item.sourcePath ?? 'Snapshot'} · {item.revisionSha.slice(0, 8)} <br />
                      {t('Confianza de extracción:')} {Math.round(item.extractionConfidence * 100)}%
                    </small>
                  </details>
                ))
              ) : (
                <p className="hint">{t('Todavía no hay señales activas de GitHub.')}</p>
              ))}
            {filter !== 'github' &&
              (resume.isError ? (
                <ErrorNotice message={resume.error.message} retry={() => void resume.refetch()} />
              ) : activeResume && review.isPending ? (
                <Loading />
              ) : review.isError ? (
                <ErrorNotice message={review.error.message} retry={() => void review.refetch()} />
              ) : claims.length ? (
                claims.map((item, i) => (
                  <details className="evidence-row" key={i}>
                    <summary>
                      <span>
                        <strong>{item.term}</strong>
                        <small>
                          {t('Currículum · versión')} {activeResume?.version}
                        </small>
                      </span>
                      <span className="badge">{t('Declarado')}</span>
                    </summary>
                    <p>{item.quote}</p>
                    <small>
                      {item.context} · {item.sourceBlockId}
                    </small>
                  </details>
                ))
              ) : (
                <p className="hint">{t('Confirma tu currículum para revisar las habilidades declaradas.')}</p>
              ))}
          </section>
          <aside className="card">
            <h2>{t('Dónde puedes crecer.')}</h2>
            <p className="hint">
              {selectedJob
                ? t('Based on your latest confirmed job: {title}', { title: selectedJob.title || t('Untitled') })
                : t('Compara una vacante para obtener mejoras basadas en sus requisitos.')}
            </p>
            {opportunities.isError ? (
              <ErrorNotice message={opportunities.error.message} retry={() => void opportunities.refetch()} />
            ) : selectedJob && match.isPending ? (
              <Loading />
            ) : match.isError ? (
              <ErrorNotice message={match.error.message} retry={() => void match.refetch()} />
            ) : match.data?.result.gaps.length ? (
              match.data.result.gaps.map((gap) => (
                <article className="next-action" key={gap.requirementId}>
                  <span className="badge">
                    {t(gap.type)} · {t(gap.priority)}
                  </span>
                  <h3 style={{ marginTop: 12 }}>{gap.requirement}</h3>
                  <p>{systemText(gap.reason)}</p>
                </article>
              ))
            ) : (
              <div className="next-action">
                <h3>{match.data ? t('Sin gaps en esta comparación.') : t('Dale un objetivo a tu perfil.')}</h3>
                <p>
                  {match.data
                    ? t(
                        'Comprueba también la cobertura y los requisitos no evaluados. Un resultado parcial no demuestra un encaje completo.',
                      )
                    : t('Los próximos pasos se generan al comparar evidencia con requisitos confirmados.')}
                </p>
              </div>
            )}
            <a className="button secondary" href={selectedJob ? '/jobs?job=' + selectedJob.id : '/jobs'}>
              {t('Comparar con una vacante ↗')}
            </a>
          </aside>
        </div>
      </details>
    </>
  )
}
