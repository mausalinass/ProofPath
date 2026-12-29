import { t } from '../../i18n'

/** Link to apply on the employer's site. */
export function ApplyPanel({ sourceUrl }: { sourceUrl?: string | null }) {
  const safeSourceUrl = sourceUrl ?? null
  return (
    <section className="card apply-panel">
      <h2>{t('La decisión es tuya.')}</h2>
      <p className="muted">
        {t('Puedes aplicar con cualquier resultado. Completa tu solicitud en el sitio del empleador.')}
      </p>
      {safeSourceUrl ? (
        <a className="button" href={safeSourceUrl} target="_blank" rel="noopener noreferrer">
          {t('Abrir oferta del empleador ↗')}
        </a>
      ) : (
        <p className="hint">{t('Añade la URL de origen para abrir la oferta desde aquí.')}</p>
      )}
    </section>
  )
}
