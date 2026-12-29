import { t } from '../i18n'
import { BRAND_NAME } from '../brand'
/** Privacy notice. */
export function PrivacyPage() {
  return (
    <section className="approved-privacy">
      <div className="page-heading">
        <h1>{t('Tu información tiene un propósito.')}</h1>
        <p className="muted">{t('Entiende qué compartes y qué puedes controlar.')}</p>
      </div>
      <article className="card form-card privacy-notice">
        <p>
          {BRAND_NAME}{' '}
          {t(
            'stores the account details, professional profile, résumé files, extracted résumé facts, selected GitHub evidence, job descriptions, matches, recommendations, and application tracking information needed to provide the workspace.',
          )}
        </p>
        <h2>{t('How information is used')}</h2>
        <p>
          {t(
            'Résumé text and job descriptions may be sent to OpenAI for structured analysis. Original document binaries are not sent. Email addresses and phone numbers are removed from résumé text before provider processing. API content may be retained by the provider for abuse monitoring for up to 30 days unless a separately approved data-retention control applies.',
          )}
        </p>
        <h2>{t('Storage and retention')}</h2>
        <p>
          {t(
            'Private résumé files are encrypted and are not public. Current data is retained while the account is active. Older résumé versions remain in private history. Deleting the account removes database records and queues private file deletion; encrypted database backups expire under the documented backup schedule.',
          )}
        </p>
        <h2>{t('Your choices')}</h2>
        <p>
          {t(
            'You select GitHub repositories explicitly, may disconnect GitHub, and may permanently delete the account from Settings. Production registration remains closed until the owner separately approves processing real personal data.',
          )}
        </p>
        <p>
          <a href="/login">{t('Return to sign in')}</a>
        </p>
      </article>
    </section>
  )
}
