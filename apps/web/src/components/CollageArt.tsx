import { t } from '../i18n'
/** Decorative collage artwork. */
export function CollageArt({
  kind,
  className = '',
}: {
  kind: 'evidence' | 'github' | 'matching' | 'privacy'
  className?: string
}) {
  return (
    <div className={`art pp-art ${className}`} aria-hidden="true">
      {kind === 'evidence' && (
        <>
          <span className="paper" data-layer="pdf">
            {t('PDF')}
          </span>
          <span className="paper" data-layer="resume">
            {t('CV')}
          </span>
          <span className="paper" data-layer="docx">
            {t('DOCX')}
          </span>
        </>
      )}
      {kind === 'github' && (
        <div className="node" data-layer="github-signal">
          <strong>{t('GitHub → Evidencia')}</strong>
          <br />
          <small>{t('Proyectos que tú seleccionas')}</small>
        </div>
      )}
      {kind === 'matching' && (
        <>
          <span className="big" data-layer="candidate">
            {t('Tú')}
          </span>
          <span className="exchange" data-layer="exchange">
            ⇄
          </span>
          <span className="big" data-layer="job">
            {t('Puesto')}
          </span>
        </>
      )}
      {kind === 'privacy' && (
        <>
          <span className="node" data-layer="access">
            {t('Solo lectura')}
          </span>
          <span className="pill good" data-layer="permission">
            {t('Tú decides')}
          </span>
        </>
      )}
    </div>
  )
}
