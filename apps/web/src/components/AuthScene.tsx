import { t } from '../i18n'
import { ProgressPath } from './ProgressPath'
/** Illustration shown next to the account forms. */
export function AuthScene() {
  return (
    <aside className="auth-art">
      <h2>
        {t('Tu trabajo tiene')} <br />
        {t('mucho que contar.')}
      </h2>
      <p>{t('Dale contexto a tu siguiente oportunidad.')}</p>
      <ProgressPath />
    </aside>
  )
}
