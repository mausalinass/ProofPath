import { beforeEach, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setLanguage, t, useLanguage } from './index'
function Switch(){const lang=useLanguage();return <><label>Language<select aria-label="Language" value={lang} onChange={e=>setLanguage(e.target.value as 'en'|'es')}><option value="es">Español</option><option value="en">English</option></select></label><p>{t('Preferences')}</p></>}
beforeEach(()=>{localStorage.removeItem('progress.language');window.dispatchEvent(new Event('progress-language'))})
it('starts in Spanish even if no preference is stored and keeps unknown content intact',()=>{expect(t('Sign in')).toBe('Entrar');expect(t('Backend Engineer — Python')).toBe('Backend Engineer — Python');expect(t('constructor')).toBe('constructor')})
it('updates rendered text immediately and persists English',async()=>{render(<Switch/>);expect(screen.getByText('Preferencias')).toBeInTheDocument();await userEvent.setup().selectOptions(screen.getByLabelText('Language'),'en');expect(screen.getByText('Preferences')).toBeInTheDocument();expect(localStorage.getItem('progress.language')).toBe('en')})
it('preserves API enum values and numbers independently of their labels',()=>{expect(t('Required')).toBe('Obligatorio');setLanguage('en');expect(t('Required')).toBe('Required');expect(t('matching-v1')).toBe('matching-v1')})
