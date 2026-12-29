import { t } from '../i18n'
import { BRAND_NAME } from '../brand'
export function Brand() {
  return (
    <a className="logo" translate="no" href="/" aria-label={`${BRAND_NAME}, ${t('Home')}`}>
      <img src="/progress-logo.png" alt={BRAND_NAME} width="2172" height="724" />
    </a>
  )
}
