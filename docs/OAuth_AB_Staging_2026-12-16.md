# OAuth y aislamiento GitHub A/B verificados en staging

Fecha: 16 de diciembre de 2026. Entorno: Codespaces privado + Supabase staging.

## Recorrido real de Test B

- Se comprobó GitHub autenticado como locomaurcios y Progress mantuvo la sesión de Test B.
- Conectar GitHub completó el intercambio OAuth y regresó a Progress con la instalación verificada de locomaurcios. No fue necesario ampliar los permisos existentes de la App.
- La interfaz ofreció locomaurcios/proofpath-test-b, privado, rama main. Se seleccionó y analizó únicamente ese repositorio sintético.
- El Worker terminó en Completado. Evidencia visible: JavaScript, Débil/Activa, revisión 655ed8fd, confianza de extracción 96%. La explicación apareció en español.
- La conexión de A a mausalinass y su análisis previo de proofpath-test-a permanecieron disponibles. No se analizaron repositorios personales adicionales ni el repositorio principal de la aplicación.

## Comprobaciones cruzadas contra la API real

Resultado: **32/32 aprobadas**, con sesiones de Progress A/B independientes y secretos leídos exclusivamente dentro del Codespace.

- Login A/B y cookies Secure/HttpOnly.
- Identidad e instalación propias: A = mausalinass, B = locomaurcios.
- Listas de repositorios restringidas a la instalación correspondiente y solo el repositorio sintético propio seleccionado.
- Análisis sintéticos completados y evidencia activa del repositorio propio.
- Perfil profesional de cada cuenta conservado.
- El repositorio sintético de la otra cuenta no aparece en la lista; los identificadores de evidencia de A y B son disjuntos.
- PUT y DELETE de la selección de un repositorio ajeno rechazados con 404, en ambos sentidos.
- Selección masiva que incluye un repositorio ajeno rechazada, en ambos sentidos.
- Consulta del estado del análisis ajeno rechazada con 404, en ambos sentidos.
- Selecciones y evidencia propias iguales antes y después de los intentos rechazados.

Informe privado sin credenciales, cookies, códigos OAuth ni respuestas completas: `~/.local/share/progress-staging/oauth-ab-final.json`. Solo contiene nombres de comprobaciones y resultados booleanos.

## Resultado y límites

Se completa la validación OAuth propia A/B, el análisis de ambos repositorios sintéticos y el aislamiento de repositorios/evidencias/análisis en este entorno. Se complementa con el rechazo real ya documentado de la cuenta GitHub A al intentar vincularla desde Progress B (409 GITHUB_INSTALLATION_ALREADY_LINKED).

El navegador queda con Test B conectado, su análisis completado y el resultado visible. Puerto de staging privado, sin cambios de plan, pagos ni acceso a producción. Esta validación no equivale a aprobar todo el lanzamiento ni a garantizar alojamiento permanente en Codespaces. Sigue pendiente mejorar la presentación del conflicto OAuth, que actualmente muestra JSON en el callback; el control de acceso sí rechazó la vinculación.
