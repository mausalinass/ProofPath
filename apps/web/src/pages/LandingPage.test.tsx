import { setLanguage } from '../i18n'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LandingPage } from './LandingPage'
vi.mock('../components/ProgressPath', () => ({ ProgressPath: () => <div aria-label="Recorrido" /> }))

describe('LandingPage', () => {
  it('explains the product and provides clear entry points', () => {
    setLanguage('es')
    render(<LandingPage />)
    expect(
      screen.getByRole('heading', { name: /Tu próximo paso.*empieza con lo.*que ya construiste/ }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Construir mi perfil/ })).toHaveAttribute('href', '/signup')
    expect(screen.getByRole('link', { name: /Conocer la privacidad/ })).toHaveAttribute('href', '/privacy')
  })
})
