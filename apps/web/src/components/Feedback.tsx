import { t } from '../i18n'
/** Error message, one line per problem, with an optional retry button. */
export function ErrorNotice({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="notice error" role="alert">
      <p>
        {message.split('\n').map((line, index) => (
          <span className="error-line" key={index}>
            {t(line)}
          </span>
        ))}
      </p>
      {retry && (
        <button className="secondary" onClick={retry}>
          {t('Try again')}
        </button>
      )}
    </div>
  )
}
/** Loading message announced to assistive technology. */
export function Loading({ message = 'Loading your workspace…' }: { message?: string }) {
  return (
    <p className="notice" role="status">
      {t(message)}
    </p>
  )
}
