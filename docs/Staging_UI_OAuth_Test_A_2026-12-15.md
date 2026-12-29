# Revisión autenticada de staging — Test A

Fecha: 15 de diciembre de 2026. Entorno: Codespaces privado + Supabase staging.

## Resultado observado en navegador

- Sesión de Progress Test A activa; perfil Synthetic A y documentos sintéticos conservados.
- Selector Configuración: español → inglés; inglés y movimiento desactivado persistieron después de recargar. Se restauraron español y movimiento activado.
- Inglés revisado en portada, oportunidades, match guardado, fuentes, currículum confirmado, perfil, historial de matches/evaluaciones, configuración, privacidad y GitHub conectado.
- Español revisado en dashboard, portada, oportunidades, match guardado, configuración, privacidad y GitHub. Las descripciones y títulos originales de los datos sintéticos permanecen en su idioma de origen.
- La oferta A abre su comparación guardada desde Oportunidades y desde el historial. Resultado observado: 37/100, confianza 87%, cobertura 100%. No se creó otro match ni se cambió su puntuación.
- Las dos versiones sintéticas PDF/DOCX aparecen confirmadas en el historial de currículum; DOCX permanece activo.
- Portada: logo completo, tarjetas independientes y camino SVG. Al hacer scroll, el trazo iluminado pasó de stroke-dashoffset 1000 a 0. Las tres tarjetas tienen animación CSS float de 7 segundos activada; su desplazamiento utiliza la propiedad translate.
- Portada en vista móvil: ancho de contenido y ancho de scroll coincidentes (375 px), sin desbordamiento horizontal en esa vista. La vista temporal se restauró después de la prueba. Esto no acredita todos los tamaños y pantallas.

## GitHub real de Test A

- El flujo iniciado con Conectar GitHub regresó a staging con conexión confirmada como mausalinass e instalación de mausalinass.
- Solo se seleccionó y analizó mausalinass/proofpath-test-a. El repositorio principal ProofPath quedó sin seleccionar y sin analizar.
- El Worker terminó el análisis en Completado.
- Evidencia visible: Python, Débil/Activa, revisión 06d67436, confianza de extracción 96%.
- Tras navegar al dashboard, se muestran GitHub conectado, un repositorio seleccionado y una habilidad con señales activas.
- No se revocaron conexiones, no se borraron datos ni se ampliaron permisos de la App o la exposición del puerto.

## Hallazgos y límites

1. Pendiente de i18n: la explicación de evidencia de GitHub llega del backend en inglés y GitHubPage.tsx muestra item.detail directamente. En español sigue apareciendo “GitHub reports Python in the repository snapshot.” Se debe localizar la presentación de los mensajes generados sin alterar las citas ni los términos originales del repositorio.
2. Algunas etiquetas inglesas conservan identificadores técnicos como NeverScanned, LowMatch y NotEvaluated. No impidieron el recorrido, pero conviene sustituirlos por etiquetas legibles en inglés.
3. La revisión OAuth B y el rechazo real de una instalación ajena continúan pendientes. Esta prueba A no sustituye esa comprobación ni las pruebas de aislamiento con dos identidades GitHub.
4. No se ejecutaron acciones destructivas de privacidad ni un envío de candidatura a empleadores. Tampoco se realizó una auditoría exhaustiva de accesibilidad o todos los tamaños de pantalla.
5. La evidencia previa de 84 comprobaciones API y 18 comprobaciones de sincronización de contraseña no se volvió a ejecutar en esta revisión visual. No se presenta como nueva evidencia de OAuth B ni como una puntuación de preparación para producción.

Estado final: Test A permanece autenticado en Mi espacio, en español, con movimiento activado. Sin cambios de plan, pagos ni acceso a producción. No se modificó código de la aplicación durante esta revisión.

## Seguimiento: traducciones y preflight OAuth A/B

- Corrección 6f06583 aplicada únicamente al contenedor web de staging. Build/update finalizó con código 0 y readiness HTTP 200. API, Worker, base de datos y antivirus no se reconstruyeron ni se recrearon.
- Pruebas locales: 6 pruebas enfocadas aprobadas; comprobador de catálogo ES/EN (1455 entradas), lint y build aprobados.
- Verificado en navegador: explicación GitHub en español; al cambiar a inglés se muestra la explicación original y Not analyzed en lugar de NeverScanned. Preferencia restaurada a español.
- Se localizaron todas las explicaciones deterministas de detectores GitHub actuales mediante el traductor de texto del sistema. No se cambian citas ni nombres originales de tecnologías. También se hizo legible un conjunto de estados técnicos en inglés y se tradujo el estado transitorio Revoking.
- Preflight contra API real de staging: 16/16 comprobaciones aprobadas. Incluye login A/B y cookies Secure/HttpOnly, ausencia de conexión y evidencia prestada a B, rechazo 403 GITHUB_INSTALLATION_NOT_AUTHORIZED al sustituir instalación, rechazo de reutilización de estado y de estados de otro usuario (400 GITHUB_STATE_REPLAYED), y conservación de conexión/selección de A.
- Los estados de otro usuario no son visibles en esta configuración y responden GITHUB_STATE_REPLAYED. El primer borrador del verificador esperaba únicamente GITHUB_STATE_INVALID; se corrigió esa expectativa tras comprobar el rechazo efectivo. No se modificó la lógica de autorización.
- Informe privado sin cookies ni secretos: ~/.local/share/progress-staging/oauth-isolation-preflight.json.
- Este preflight usa callbacks manipulados y un código sintético inválido; no acredita el intercambio OAuth real de B ni la vinculación de locomaurcios. El recorrido manual de navegador B sigue pendiente: entrar a Progress como B, intentar vincular la identidad GitHub A y comprobar el conflicto; después cambiar GitHub a locomaurcios para completar OAuth propio y analizar solo proofpath-test-b.
- No se ha abierto el puerto 8080 al público ni se ha contratado ningún plan. Si la sesión GitHub B pierde acceso al túnel privado, habrá que resolver el acceso sin presentar esta prueba como completada.
