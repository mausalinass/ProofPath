import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GitHubPage } from './GitHubPage'
import { github } from '../api/github'
import { setLanguage } from '../i18n'

vi.mock('../api/github', () => ({
  github: {
    status: vi.fn(),
    repositories: vi.fn(),
    evidence: vi.fn(),
    connect: vi.fn(),
    select: vi.fn(),
    scan: vi.fn(),
    disconnect: vi.fn(),
    job: vi.fn(),
    retry: vi.fn(),
  },
}))

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <GitHubPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('GitHub evidence workspace', () => {
  it('requires an explicit repository selection and enforces the five repository limit', async () => {
    vi.mocked(github.status).mockResolvedValue({
      connected: true,
      login: 'octocat',
      targetLogin: 'octocat',
      status: 'Active',
      connectedAt: '2026-09-29T00:00:00Z',
    })
    vi.mocked(github.repositories).mockResolvedValue(
      Array.from({ length: 6 }, (_, index) => ({
        id: `repository-${index + 1}`,
        gitHubId: index + 1,
        fullName: `octocat/repo-${index + 1}`,
        private: false,
        defaultBranch: 'main',
        htmlUrl: `https://github.test/octocat/repo-${index + 1}`,
        includedForAnalysis: false,
        scanStatus: 'NeverScanned',
        analysisJobId: null,
        lastRevisionSha: null,
        lastScanAt: null,
        coverageJson: '{}',
      })),
    )
    vi.mocked(github.evidence).mockResolvedValue([])
    vi.mocked(github.select).mockResolvedValue(undefined)
    const user = userEvent.setup()
    mount()

    const boxes = await screen.findAllByRole('checkbox')
    expect(screen.getByText('0 of 5 selected')).toBeInTheDocument()
    for (const box of boxes.slice(0, 5)) await user.click(box)
    expect(screen.getByText('5 of 5 selected')).toBeInTheDocument()
    expect(boxes[5]).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Save selection' }))
    expect(github.select).toHaveBeenCalledWith([1, 2, 3, 4, 5])
    await user.type(screen.getByRole('searchbox'), 'missing-repository')
    expect(screen.getByRole('status')).toHaveTextContent('No repositories match your search.')
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getAllByRole('checkbox')).toHaveLength(6)
    expect(screen.getByText('5 of 5 selected')).toBeInTheDocument()
  })

  it.each(['es', 'en'] as const)(
    'shows safe OAuth recovery copy in %s without reflecting query content',
    async (language) => {
      setLanguage(language)
      window.history.replaceState(
        null,
        '',
        '/onboarding/github?github_error=GITHUB_INSTALLATION_ALREADY_LINKED&error_description=never-echo-this',
      )
      vi.mocked(github.status).mockResolvedValue({
        connected: false,
        login: null,
        targetLogin: null,
        status: null,
        connectedAt: null,
      })
      mount()
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent(
        language === 'es' ? 'Cambia a tu propia cuenta de GitHub' : 'Switch to your own GitHub account',
      )
      expect(screen.queryByText('never-echo-this')).not.toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: language === 'es' ? 'Conectar GitHub' : 'Connect GitHub' }),
      ).toBeEnabled()
    },
  )

  it.each(['constructor', '__proto__', '<svg/onload=alert(1)>'])(
    'handles unknown OAuth codes safely: %s',
    async (code) => {
      window.history.replaceState(null, '', '/onboarding/github?github_error=' + encodeURIComponent(code))
      vi.mocked(github.status).mockResolvedValue({
        connected: false,
        login: null,
        targetLogin: null,
        status: null,
        connectedAt: null,
      })
      mount()
      expect(await screen.findByRole('alert')).toHaveTextContent('GitHub could not verify your authorization.')
      expect(document.querySelector('svg')).toBeNull()
    },
  )

  it.each([
    ['GITHUB_STATE_INVALID', 'caducó', 'expired'],
    ['GITHUB_STATE_REPLAYED', 'caducó', 'expired'],
    ['GITHUB_PERMISSIONS_INVALID', 'solo lectura', 'read-only'],
    ['GITHUB_INSTALLATION_NOT_AUTHORIZED', 'No se completó', 'was not completed'],
  ])('localizes the recovery path for %s in both languages', async (code, spanish, english) => {
    window.history.replaceState(null, '', '/onboarding/github?github_error=' + code)
    vi.mocked(github.status).mockResolvedValue({
      connected: false,
      login: null,
      targetLogin: null,
      status: null,
      connectedAt: null,
    })
    setLanguage('es')
    const view = mount()
    expect(await screen.findByRole('alert')).toHaveTextContent(spanish)
    view.unmount()
    setLanguage('en')
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent(english)
  })
})
