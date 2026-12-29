import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { AuthPage } from './AuthPage'
import { api, ApiError } from '../api/client'

const mount = (signup: boolean) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthPage signup={signup} />
    </QueryClientProvider>,
  )
beforeEach(() => vi.restoreAllMocks())

it('offers a new verification email when an unverified account signs in', async () => {
  vi.spyOn(api, 'login').mockRejectedValue(new ApiError(403, 'Verify your email before signing in.'))
  const resend = vi.spyOn(api, 'resendVerification').mockResolvedValue({ message: '' })
  const user = userEvent.setup()
  mount(false)
  await user.type(screen.getByLabelText('Email'), 'ada@example.test')
  await user.type(screen.getByLabelText('Password'), 'Synthetic.P4ssword!')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  await user.click(await screen.findByRole('button', { name: 'Send the verification email again' }))
  expect(resend).toHaveBeenCalledWith('ada@example.test')
  expect(await screen.findByText('If that account still needs verification, a new link has been sent.')).toBeVisible()
})

it('does not offer it for wrong credentials', async () => {
  vi.spyOn(api, 'login').mockRejectedValue(new ApiError(401, 'Invalid credentials.'))
  const user = userEvent.setup()
  mount(false)
  await user.type(screen.getByLabelText('Email'), 'ada@example.test')
  await user.type(screen.getByLabelText('Password'), 'Synthetic.P4ssword!')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Send the verification email again' })).not.toBeInTheDocument()
})
