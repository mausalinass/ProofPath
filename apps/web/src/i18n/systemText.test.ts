import { expect, it } from 'vitest'
import { setLanguage, t } from './index'
import { systemText } from './systemText'

it('localizes generated GitHub explanations without translating source content', () => {
  setLanguage('es')
  expect(systemText('GitHub reports Python in the repository snapshot.')).toBe(
    'GitHub identifica Python en la versión analizada del repositorio.',
  )
  expect(systemText('README claims React as project context.')).toBe(
    'El README menciona React como contexto del proyecto.',
  )
  expect(systemText('React is a direct package dependency.')).toBe('React es una dependencia directa del paquete.')
  expect(systemText('Custom project description — Python')).toBe('Custom project description — Python')
  setLanguage('en')
  expect(systemText('GitHub reports Python in the repository snapshot.')).toBe(
    'GitHub reports Python in the repository snapshot.',
  )
  expect(t('NeverScanned')).toBe('Not analyzed')
  expect(t('LowMatch')).toBe('Low fit')
  expect(t('NotEvaluated')).toBe('Not evaluated')
})
