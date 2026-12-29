import { t } from '../i18n'
import { CollageArt } from '../components/CollageArt'
import { ProgressPath } from '../components/ProgressPath'
/** Public presentation of the product. */
export function LandingPage() {
  const destination = import.meta.env.DEV || import.meta.env.VITE_REGISTRATION_ENABLED === 'true' ? '/signup' : '/login'
  return (
    <div className="landing">
      <section className="hero">
        <div className="eyebrow">{t('TU TALENTO. CON EVIDENCIA.')}</div>
        <h1>
          {t('Tu próximo paso')} <br />
          {t('empieza con lo')} <br />
          <span>{t('que ya construiste.')}</span>
        </h1>
        <p>{t('Conecta tu currículum y GitHub. Entiende cómo encajas en la oportunidad que te interesa.')}</p>
        <a className="button" href={destination}>
          {t('Construir mi perfil ↗')}
        </a>
        <p className="hero-note">{t('Tú eliges qué compartir. El resultado te orienta; la decisión es tuya.')}</p>
        <ProgressPath />
      </section>
      <h2 className="section-title" id="how-it-works">
        {t('Menos dudas.')} <br />
        {t('Más claridad para avanzar.')}
      </h2>
      <div className="bento">
        {(
          [
            [
              'github',
              'Tu código también habla.',
              'Relaciona tus proyectos seleccionados con habilidades que puedes explicar.',
              '/onboarding/github',
              'Explorar conexión GitHub',
            ],
            [
              'evidence',
              'Tu experiencia, en orden.',
              'Revisa lo que extraemos de tu currículum antes de incorporarlo a tu perfil.',
              '/onboarding/resume',
              'Ver cómo funciona',
            ],
            [
              'matching',
              'Un match que puedes entender.',
              'Fortalezas, brechas y requisitos que aún no tienen suficiente evidencia.',
              '/jobs',
              'Explorar mis oportunidades',
            ],
            [
              'privacy',
              'Tu camino. Tus permisos.',
              'Elige repositorios y controla cuándo conectar, revocar o eliminar tus datos.',
              '/privacy',
              'Conocer la privacidad',
            ],
          ] as const
        ).map(([kind, title, text, href, label]) => (
          <article className="card" key={kind}>
            <CollageArt kind={kind} />
            <h2>{t(title)}</h2>
            <p className="muted">{t(text)}</p>
            <a href={href}>{t(label)} ↗</a>
          </article>
        ))}
      </div>
      <h2 className="section-title">{t('De tu trabajo a tu siguiente oportunidad.')}</h2>
      <div className="steps">
        {[
          ['Reúne tu evidencia.', 'Currículum y proyectos que tú seleccionas.'],
          ['Elige una oportunidad.', 'Guarda la descripción de la oferta que te interesa.'],
          ['Decide con contexto.', 'Revisa el match y elige si quieres aplicar.'],
        ].map(([title, text], i) => (
          <div key={title}>
            <strong className="num">0{i + 1}</strong>
            <h3>{t(title)}</h3>
            <p className="muted">{t(text)}</p>
          </div>
        ))}
      </div>
      <section className="cta">
        <h2>{t('El siguiente paso es tuyo.')}</h2>
        <a className="button" href={destination}>
          {t('Empezar mi camino ↗')}
        </a>
      </section>
      <details>
        <summary>{t('¿Se envía mi candidatura?')}</summary>
        <p>{t('Tú decides si aplicar y completas la solicitud en el sitio del empleador.')}</p>
      </details>
      <details>
        <summary>{t('¿Un resultado bajo me impide aplicar?')}</summary>
        <p>{t('Puedes aplicar con cualquier resultado. La comparación describe la evidencia disponible.')}</p>
      </details>
    </div>
  )
}
