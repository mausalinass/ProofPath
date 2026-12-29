import { t } from '../i18n'
import { systemText } from '../i18n/systemText'
import { BRAND_NAME } from '../brand'
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { github } from '../api/github'
import { ErrorNotice, Loading } from '../components/Feedback'
import './GitHubPage.css'

const terminal = ['Completed', 'PartiallyCompleted', 'Failed', 'Cancelled']
const scanMessages: Record<string, string> = {
  GITHUB_APP_CREDENTIALS: 'The GitHub App could not authenticate. Contact support.',
  GITHUB_ACCESS_LOST: 'Access was lost. Review the GitHub App installation and reconnect if needed.',
  GITHUB_PERMISSIONS_INVALID: 'Grant the GitHub App read access to Contents and Metadata, then try again.',
  GITHUB_REPOSITORY_NOT_GRANTED: 'Grant this repository to the GitHub App, refresh, and try again.',
  GITHUB_REPOSITORY_EMPTY: 'Add an initial commit on GitHub, then select Analyze selected again.',
  GITHUB_BRANCH_MISSING: 'Check that the default branch exists on GitHub, then refresh and analyze again.',
  GITHUB_OBJECT_MISSING: 'GitHub could not find part of this revision. Refresh and analyze again.',
  GITHUB_REPOSITORY_CONFLICT: 'GitHub could not read this repository. Check it on GitHub and analyze again.',
  GITHUB_RATE_LIMITED: 'GitHub is limiting requests. The next attempt will respect GitHub’s wait time.',
  GITHUB_NETWORK_ERROR: 'The connection to GitHub timed out or was interrupted.',
  GITHUB_UNAVAILABLE: 'GitHub returned a temporary server error.',
  GITHUB_INVALID_RESPONSE: 'GitHub returned an unexpected response. Contact support if this persists.',
  GITHUB_REQUEST_REJECTED: 'GitHub rejected the analysis request. Contact support if this persists.',
}
/** Text explaining why a GitHub connection did not complete. */
function connectionMessage(code: string) {
  const messages: Record<string, string> = {
    GITHUB_INSTALLATION_ALREADY_LINKED: t(
      'This GitHub account belongs to another Progress profile. Switch to your own GitHub account and connect again. Your existing connections are unchanged.',
    ),
    GITHUB_INSTALLATION_NOT_AUTHORIZED: t(
      'GitHub authorization was not completed for your account. Connect again using your own GitHub account.',
    ),
    GITHUB_STATE_INVALID: t('This GitHub connection request expired or was already used. Start again.'),
    GITHUB_STATE_REPLAYED: t('This GitHub connection request expired or was already used. Start again.'),
    GITHUB_PERMISSIONS_INVALID: t('The GitHub App must have read-only Contents and Metadata permissions.'),
  }
  return Object.hasOwn(messages, code)
    ? messages[code]
    : t('GitHub could not verify your authorization. Start again in a moment.')
}
/** Connects GitHub, selects up to five repositories, analyzes them and shows the evidence found. */
export function GitHubPage() {
  const client = useQueryClient(),
    [search, setSearch] = useState(''),
    [selectionOverride, setSelected] = useState<number[]>([]),
    [selectionTouched, setSelectionTouched] = useState(false),
    [jobs, setJobs] = useState<string[]>([])
  const callbackError = new URLSearchParams(window.location.search).get('github_error')
  const connectionNotice = callbackError ? <ErrorNotice message={connectionMessage(callbackError)} /> : null
  const status = useQuery({ queryKey: ['github-status'], queryFn: github.status })
  const repos = useQuery({
    queryKey: ['github-repositories'],
    queryFn: () => github.repositories(false),
    enabled: status.data?.connected === true,
  })
  const evidence = useQuery({
    queryKey: ['github-evidence'],
    queryFn: github.evidence,
    enabled: status.data?.connected === true,
  })
  const selected = selectionTouched
    ? selectionOverride
    : (repos.data?.filter((item) => item.includedForAnalysis).map((item) => item.gitHubId) ?? [])
  const progress = useQueries({
    queries: jobs.map((id) => ({
      queryKey: ['analysis-job', id],
      queryFn: () => github.job(id),
      refetchInterval: (query: { state: { data?: { state: string } } }) =>
        terminal.includes(query.state.data?.state ?? '') ? false : 1500,
    })),
  })
  const finished = progress.length > 0 && progress.every((item) => item.data && terminal.includes(item.data.state))
  useEffect(() => {
    if (finished) {
      void client.invalidateQueries({ queryKey: ['github-repositories'] })
      void client.invalidateQueries({ queryKey: ['github-evidence'] })
    }
  }, [finished, client])
  const connect = useMutation({ mutationFn: github.connect, onSuccess: (result) => window.location.assign(result.url) })
  const synchronize = useMutation({
    mutationFn: () => github.repositories(true),
    onSuccess: (result) => client.setQueryData(['github-repositories'], result),
  })
  const remove = useMutation({
    mutationFn: (id: number) => github.select(selected.filter((value) => value !== id)),
    onSuccess: (_, id) => {
      setSelectionTouched(true)
      setSelected(selected.filter((value) => value !== id))
      void client.invalidateQueries({ queryKey: ['github-repositories'] })
      void client.invalidateQueries({ queryKey: ['github-evidence'] })
    },
  })
  const save = useMutation({
    mutationFn: () => github.select(selected),
    onSuccess: () => client.invalidateQueries({ queryKey: ['github-repositories'] }),
  })
  const scan = useMutation({
    mutationFn: async () => {
      await github.select(selected)
      return github.scan()
    },
    onSuccess: (result) => {
      setJobs(result.analysisJobIds)
      void client.invalidateQueries({ queryKey: ['github-repositories'] })
    },
  })
  const retry = useMutation({
    mutationFn: github.retry,
    onSuccess: (_, id) => client.invalidateQueries({ queryKey: ['analysis-job', id] }),
  })
  const visible = useMemo(
    () => repos.data?.filter((item) => item.fullName.toLowerCase().includes(search.toLowerCase())) ?? [],
    [repos.data, search],
  )
  /** Adds or removes a repository from the pending selection. */
  function toggleRepository(gitHubId: number, checked: boolean) {
    setSelectionTouched(true)
    setSelected(checked ? [...selected, gitHubId] : selected.filter((id) => id !== gitHubId))
  }
  if (status.isPending) return <Loading message={t('Checking GitHub connection…')} />
  if (status.isError) return <ErrorNotice message={status.error.message} retry={() => void status.refetch()} />
  if (!status.data.connected)
    return (
      <section className="card github-connect">
        <h1>{t('GitHub evidence')}</h1>
        {connectionNotice}
        <p className="muted">
          {BRAND_NAME}{' '}
          {t(
            'requests read-only Metadata and Contents access. Public repositories are never analyzed until you select them here.',
          )}
        </p>
        {connect.isError && <ErrorNotice message={connect.error.message} />}
        <button onClick={() => connect.mutate()} disabled={connect.isPending}>
          {connect.isPending ? t('Preparing GitHub…') : t('Connect GitHub')}
        </button>
      </section>
    )
  return (
    <section className="github-workspace" aria-labelledby="github-title">
      {connectionNotice}
      <div className="page-heading">
        <h1 id="github-title">{t('Lo que construiste cuenta.')}</h1>
        <p className="muted">
          {t('Connected as')} {status.data.login} {t('· installation on')} {status.data.targetLogin}
          {t('. Analysis is deterministic and fixed to a commit SHA.')}
        </p>
      </div>
      <div className="approved-github-grid">
        <div className="card repository-picker">
          <div className="row-between">
            <div>
              <h3>{t('Select repositories')}</h3>
              <p className="hint">{t('Choose up to 5. GitHub access alone never counts as consent.')}</p>
            </div>
            <button className="secondary" onClick={() => synchronize.mutate()} disabled={synchronize.isPending}>
              {synchronize.isPending ? t('Refreshing…') : t('Refresh')}
            </button>
          </div>
          {repos.isPending ? (
            <Loading message={t('Loading authorized repositories…')} />
          ) : repos.isError ? (
            <ErrorNotice message={repos.error.message} retry={() => void repos.refetch()} />
          ) : (
            <>
              <label>
                {t('Search repositories')}
                <input
                  name="repositorySearch"
                  type="search"
                  autoComplete="off"
                  spellCheck={false}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t('owner/repository…')}
                />
              </label>
              <p className="selection-count">
                {selected.length} {t('of 5 selected')}
              </p>
              <div className="repository-list">
                {visible.length === 0 && (
                  <div role="status">
                    <p>
                      {search.trim()
                        ? t('No repositories match your search.')
                        : t('No authorized repositories yet. Manage your GitHub installation, then refresh.')}
                    </p>
                    {search.trim() && (
                      <button className="secondary" onClick={() => setSearch('')}>
                        {t('Clear search')}
                      </button>
                    )}
                  </div>
                )}
                {visible.map((repository) => (
                  <div className="approved-repository-row" key={repository.id}>
                    <label className="repository-option">
                      <input
                        type="checkbox"
                        name="selectedRepositories"
                        autoComplete="off"
                        value={String(repository.gitHubId)}
                        checked={selected.includes(repository.gitHubId)}
                        disabled={
                          remove.isPending ||
                          save.isPending ||
                          scan.isPending ||
                          (!selected.includes(repository.gitHubId) && selected.length >= 5)
                        }
                        onChange={(event) => toggleRepository(repository.gitHubId, event.target.checked)}
                      />
                      <span>
                        <strong>{repository.fullName}</strong>
                        <small>
                          {repository.private ? t('Private') : t('Public')} · {repository.defaultBranch} ·{' '}
                          {t(repository.scanStatus)}
                        </small>
                      </span>
                    </label>
                    {selected.includes(repository.gitHubId) && (
                      <button
                        className="secondary"
                        disabled={remove.isPending || scan.isPending || save.isPending}
                        onClick={() => remove.mutate(repository.gitHubId)}
                        aria-label={t('Remove {repository}', { repository: repository.fullName })}
                      >
                        {t('Quitar de mi selección')}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {save.isError && <ErrorNotice message={save.error.message} />}
              {remove.isError && <ErrorNotice message={remove.error.message} />}
              <p className="hint">
                {t('Para autorizar otro repositorio, administra la instalación en GitHub y después pulsa Actualizar.')}
              </p>
              <button className="secondary" onClick={() => connect.mutate()} disabled={connect.isPending}>
                {t('Gestionar repositorios en GitHub ↗')}
              </button>
              {connect.isError && <ErrorNotice message={connect.error.message} />}
              <div className="button-row">
                <button
                  className="secondary"
                  onClick={() => save.mutate()}
                  disabled={save.isPending || remove.isPending}
                >
                  {save.isPending ? t('Saving…') : t('Save selection')}
                </button>
                <button
                  onClick={() => scan.mutate()}
                  disabled={selected.length === 0 || scan.isPending || save.isPending || remove.isPending}
                >
                  {scan.isPending ? t('Queueing…') : t('Analyze selected')}
                </button>
              </div>
            </>
          )}
          {scan.isError && <ErrorNotice message={scan.error.message} />}
          {synchronize.isError && <ErrorNotice message={synchronize.error.message} />}
          {retry.isError && <ErrorNotice message={retry.error.message} />}
          {progress.length > 0 && (
            <div className="scan-progress" aria-live="polite">
              <h4>{t('Analysis progress')}</h4>
              {progress.map((item, index) => {
                const job = item.data
                const code = job?.errorCode
                const state = job?.state === 'Pending' && code ? t('Waiting to retry') : (job?.state ?? t('Pending…'))
                return (
                  <p key={jobs[index]}>
                    {item.isError ? t('Status unavailable') : t(state)}
                    {code && ` · ${t(scanMessages[code] ?? t('The analysis could not finish.'))} (${code})`}
                    {job?.state === 'Failed' && job.retryable && (
                      <button
                        className="link-button"
                        disabled={retry.isPending}
                        onClick={() => retry.mutate(jobs[index])}
                      >
                        {t('Retry')}
                      </button>
                    )}
                  </p>
                )
              })}
            </div>
          )}
        </div>
        <aside className="approved-github-aside">
          <div className="card">
            <h3>{t('GitHub evidence')}</h3>
            {evidence.isPending ? (
              <Loading />
            ) : evidence.isError ? (
              <ErrorNotice message={evidence.error.message} retry={() => void evidence.refetch()} />
            ) : evidence.data.length === 0 ? (
              <p className="muted">{t('No repository evidence yet. Save a selection and run analysis.')}</p>
            ) : (
              <div className="evidence-list">
                {evidence.data.map((item) => (
                  <article key={item.id} className="evidence-card">
                    <div className="row-between">
                      <strong>{item.originalTerm}</strong>
                      <span className={`badge ${item.lifecycle.toLowerCase()}`}>
                        {t(item.strength)} · {t(item.lifecycle)}
                      </span>
                    </div>
                    <p>{systemText(item.detail)}</p>
                    <small>
                      {item.repository} · {item.revisionSha.slice(0, 8)}
                      {item.sourcePath ? ` · ${item.sourcePath}` : ''} · {Math.round(item.extractionConfidence * 100)}
                      {t('% extraction confidence')}
                    </small>
                  </article>
                ))}
              </div>
            )}
          </div>
          <div className="card disconnect">
            <h3>{t('Disconnect GitHub')}</h3>
            <p className="muted">
              {t('New access and scans stop. Historical evidence remains marked stale until you delete your')}{' '}
              {BRAND_NAME} {t('account.')}
            </p>
            <a className="button secondary" href="/settings">
              {t('Administrar acceso y privacidad ↗')}
            </a>
          </div>
        </aside>
      </div>
    </section>
  )
}
