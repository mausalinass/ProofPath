import { t } from '../i18n'
import { useEffect, useRef } from 'react'
/** Illustrated path that lights up as the visitor scrolls. */
export function ProgressPath() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const section = root.current!,
      path = section.querySelector<SVGPathElement>('.lit')!
    let frame = 0
    /** Draws the path according to the scroll position. */
    function paint() {
      frame = 0
      const top = section.getBoundingClientRect().top + window.scrollY
      const progress = Math.min(
        1,
        Math.max(
          0,
          (window.scrollY + window.innerHeight * 0.75 - top) /
            Math.max(1, section.offsetHeight + window.innerHeight * 0.2),
        ),
      )
      path.style.strokeDashoffset = String(1000 * (1 - progress))
      section.dataset.progress = String(progress)
    }
    /** Schedules at most one redraw per frame. */
    function update() {
      if (!frame) frame = requestAnimationFrame(paint)
    }
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    paint()
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  return (
    <div
      ref={root}
      className="journey"
      aria-label={t('Currículum y proyectos conectados con tu siguiente oportunidad')}
    >
      <svg viewBox="0 0 840 260" preserveAspectRatio="none" aria-hidden="true">
        <path
          className="route"
          d="M80 180H230Q270 180 270 140V100Q270 75 310 75H470Q515 75 515 120V170Q515 200 560 200H700Q750 200 750 80"
        />
        <path
          className="route lit"
          pathLength="1000"
          d="M80 180H230Q270 180 270 140V100Q270 75 310 75H470Q515 75 515 120V170Q515 200 560 200H700Q750 200 750 80"
        />
      </svg>
      <div className="float one" data-layer="resume">
        <strong>
          <span className="tick">✓</span>
          {t('Tu currículum')}
        </strong>
        <small>{t('Lo que sabes y has hecho.')}</small>
      </div>
      <div className="float two" data-layer="github">
        <strong>{t('⌘ &nbsp;Tus proyectos')}</strong>
        <small>{t('Lo que respalda tu código.')}</small>
      </div>
      <div className="float three" data-layer="goal">
        <strong>{t('↗ &nbsp;Tu siguiente paso')}</strong>
        <small>{t('Una oportunidad con contexto.')}</small>
      </div>
    </div>
  )
}
