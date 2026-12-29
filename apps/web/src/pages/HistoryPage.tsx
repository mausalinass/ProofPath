import { t, formatDate } from '../i18n'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { request } from '../api/client'
import { ErrorNotice, Loading } from '../components/Feedback'

type Evaluation = {
  id: string
  kind: string
  resourceId: string
  state: string
  createdAt: string
  errorCode: string | null
}
type Match = {
  id: string
  jobId: string
  jobTitle: string | null
  company: string | null
  createdAt: string
  score: number | null
  status: string
  coverage: number
}
type Page<T> = { items: T[]; nextCursor: string | null }
/** Past analyses and match results, loaded page by page. */
export function HistoryPage() {
  const [tab, setTab] = useState<'matches' | 'evaluations'>('matches')
  const result = useInfiniteQuery({
    queryKey: ['profile-history', tab],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      request<Page<Match | Evaluation>>(
        `/api/v1/profile/history/${tab}?limit=20${pageParam ? '&cursor=' + encodeURIComponent(pageParam) : ''}`,
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  })
  const items = result.data?.pages.flatMap((page) => page.items) ?? []
  return (
    <>
      <div className="page-heading">
        <h1>{t('Tu recorrido, guardado.')}</h1>
        <p className="muted">{t('Evaluaciones y comparaciones de tu cuenta, con sus versiones de origen.')}</p>
      </div>
      <div className="filter-pills">
        <button aria-pressed={tab === 'matches'} onClick={() => setTab('matches')}>
          {t('Matches')}
        </button>
        <button aria-pressed={tab === 'evaluations'} onClick={() => setTab('evaluations')}>
          {t('Evaluaciones')}
        </button>
      </div>
      <section className="card history-list">
        {result.isPending ? (
          <Loading />
        ) : result.isError ? (
          <ErrorNotice message={result.error.message} retry={() => void result.refetch()} />
        ) : items.length ? (
          items.map((item) => (
            <article className="entry row" key={item.id}>
              <div>
                <h3>
                  {'jobId' in item
                    ? item.jobTitle || t('Oferta sin título')
                    : item.kind === 'Resume'
                      ? t('Análisis de currículum')
                      : item.kind === 'Repository'
                        ? t('Análisis de GitHub')
                        : t('Análisis de oferta')}
                </h3>
                <p className="hint">
                  {'company' in item ? item.company : t(item.state)} · {formatDate(item.createdAt, true)}
                </p>
                {'score' in item && (
                  <small>
                    {item.score === null ? t('Resultado limitado') : item.score.toFixed(1) + ' / 100'}{' '}
                    {t('· Cobertura')} {Math.round(item.coverage * 100)}%
                  </small>
                )}
              </div>
              <a
                className="button secondary"
                href={
                  'jobId' in item
                    ? '/jobs?job=' + encodeURIComponent(item.jobId) + '&match=' + encodeURIComponent(item.id)
                    : item.kind === 'Resume'
                      ? '/onboarding/resume?resume=' + encodeURIComponent(item.resourceId)
                      : item.kind === 'Repository'
                        ? '/onboarding/github'
                        : '/jobs?job=' + encodeURIComponent(item.resourceId)
                }
              >
                {t('Ver detalle ↗')}
              </a>
            </article>
          ))
        ) : (
          <div className="empty-state">
            <h2>{t('Tu recorrido comienza aquí.')}</h2>
            <p className="muted">{t('Cuando analices tus fuentes o calcules un match, aparecerán aquí.')}</p>
            <a className="button" href="/sources">
              {t('Conectar mis fuentes ↗')}
            </a>
          </div>
        )}
        {result.hasNextPage && (
          <button disabled={result.isFetchingNextPage} onClick={() => void result.fetchNextPage()}>
            {result.isFetchingNextPage ? t('Cargando…') : t('Cargar más')}
          </button>
        )}
        {result.isFetchNextPageError && (
          <ErrorNotice
            message={t('No se pudo cargar la siguiente página.')}
            retry={() => void result.fetchNextPage()}
          />
        )}
      </section>
    </>
  )
}
