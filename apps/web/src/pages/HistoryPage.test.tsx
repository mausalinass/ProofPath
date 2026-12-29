import { setLanguage } from '../i18n'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { request } from '../api/client'
import { HistoryPage } from './HistoryPage'
vi.mock('../api/client', () => ({ request: vi.fn() }))
function mount() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HistoryPage />
    </QueryClientProvider>,
  )
}
beforeEach(() => {
  vi.resetAllMocks()
  setLanguage('es')
})
it('opens the immutable result and paginates only with the server cursor', async () => {
  vi.mocked(request)
    .mockResolvedValueOnce({
      items: [
        {
          id: 'match-old',
          jobId: 'job-a',
          jobTitle: 'Python role',
          company: 'Synthetic',
          createdAt: '2026-12-07T00:00:00Z',
          score: 50,
          coverage: 1,
        },
      ],
      nextCursor: '123.cursor',
    })
    .mockResolvedValueOnce({ items: [], nextCursor: null })
  mount()
  expect(await screen.findByRole('link', { name: /Ver detalle/ })).toHaveAttribute(
    'href',
    '/jobs?job=job-a&match=match-old',
  )
  await userEvent.setup().click(screen.getByRole('button', { name: 'Cargar más' }))
  expect(request).toHaveBeenLastCalledWith('/api/v1/profile/history/matches?limit=20&cursor=123.cursor')
})
it('does not replace a history access failure with another account or fabricated data', async () => {
  vi.mocked(request).mockRejectedValue(new Error('Access denied'))
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('Access denied')
  expect(screen.queryByRole('link', { name: /Ver detalle/ })).not.toBeInTheDocument()
})
it('shows evaluations from the dedicated endpoint after switching tabs', async () => {
  vi.mocked(request).mockResolvedValue({ items: [], nextCursor: null })
  mount()
  await screen.findByText('Tu recorrido comienza aquí.')
  await userEvent.setup().click(screen.getByRole('button', { name: 'Evaluaciones' }))
  expect(request).toHaveBeenLastCalledWith('/api/v1/profile/history/evaluations?limit=20')
})
