# Vercel y Codespaces: staging privado

Fecha: 2026-12-28. Estado: **staging desplegado, protegido y NO-GO de aceptación**. No hay lanzamiento público de Progress. Los apartados históricos inferiores describen los intentos anteriores.

## Actualización más reciente: proxy CSRF y despliegue privado

- La solución de CSRF quedó implementada en el middleware de servidor de Vercel y en el puente privado de Nginx: filtra sólo las cookies `__Host-ProofPath*`, reemplaza las cabeceras internas del cliente y rechaza la clave interna falsificada. Se validó anteriormente mediante el proxy con **60/60** comprobaciones iniciales A/B; las pruebas negativas sin token CSRF también fueron rechazadas.
- Se registró en GitHub el callback exacto `https://progress-staging.vercel.app/api/v1/github/callback` y se actualizó la configuración OAuth del backend de staging. OAuth A había completado el retorno y rechazado la repetición. El intento negativo de B no llegó a Vercel; no se cuenta como resultado de OAuth.
- Despliegue actual del proyecto exclusivamente de staging: `dpl_6MxcUxKtBKD99Vmy3Z5UNavV2Lav`, **READY**, con Vercel Authentication habilitada. El alias es `https://progress-staging.vercel.app`; sigue siendo privado. El destino Backend/Codespaces no está respondiendo, así que el smoke test posterior al despliegue devolvió 404/502 y no confirma conectividad de extremo a extremo.
- El Codespace fue encontrado apagado. Se pidió iniciarlo con la credencial privada existente y GitHub lo reportó como `Available`, pero el puerto del backend continuó devolviendo 502 y el editor siguió en “Setting up your codespace”. Se necesita que el entorno termine de arrancar antes de repetir las pruebas; esto no es un resultado de CSRF.
- La revisión previa del Worker A/B pasó **58/66**. Los seis trabajos nuevos fallaron con `PROVIDER_CONFIGURATION_ERROR`; según el mapeo del proveedor, la respuesta de OpenAI fue 401/403. No se puede saber si es una clave inválida, permisos del proyecto o acceso/modelo sin que el Worker vuelva a estar disponible. Como los trabajos no finalizaron, no se crearon matches y la comprobación de historial de matches no pasó.
- No se completó OAuth positivo de B ni el rechazo de su instalación ajena en esta ronda. No se alteraron contraseñas A/B ni datos preexistentes. No se contrató un plan ni se abrió el acceso público.

### Estado de cierre

1. CSRF en el proxy: **corregido y probado 60/60** en la versión anterior; pendiente repetir smoke test contra el último despliegue cuando Codespaces vuelva a responder.
2. Vercel `progress-staging`: **desplegado READY, protegido**; no es el lanzamiento público.
3. OAuth A: **retorno y replay probados**. OAuth B: **pendiente**, porque el Codespace estaba fuera de servicio.
4. Recorridos API/Worker A/B y matches: **pendientes de reejecución**; último review 58/66, bloqueado por proveedor OpenAI 401/403.
5. Prueba integral UI, idiomas, animaciones y QA de cierre: **pendiente**.
6. Fase 9: **NO-GO**. No iniciar Fase 10 ni quitar la protección de Vercel.

## Resultado del primer despliegue autorizado

- El propietario autorizó la etiqueta Production exclusivamente en el proyecto `progress-staging`.
- Se habilitó Vercel Authentication para **todos** los despliegues (`ssoProtection.deploymentType=all`) antes de publicar. La URL estable es `https://progress-staging.vercel.app`; el acceso anónimo devuelve redirección de autenticación, no acceso al frontend.
- Despliegue `dpl_4Dvzfbg1nfJNvLBS6jk2TjGngr8x`, estado READY. Imagen/infraestructura de backend sigue siendo Codespaces **Staging** con datos sintéticos, registro cerrado y roles limitados. No se contrató plan ni se creó una base productiva.
- El secreto temporal de Codespaces se añadió al entorno etiquetado Production de este proyecto de staging, además de Preview. Nunca se incluyó en VITE ni en los assets.
- Health/readiness y bootstrap CSRF responden HTTP 200 mediante el proxy privado. Vercel CLI creó una credencial de automatización para las pruebas; se guarda localmente con DPAPI y no en Git.
- Primer ensayo A/B: 55/57 comprobaciones pasaron. Se crearon ofertas sintéticas y se aceptaron PDF para A/B y DOCX para B. Se rechazaron archivos inválidos y múltiples lecturas cruzadas de documentos/evaluaciones devolvieron 404. El ensayo no acredita aceptación completa.
- Los siguientes ensayos reprodujeron **rechazos CSRF intermitentes** al iniciar sesión (HTTP 400 `CSRF_INVALID`) a través de Vercel/Codespaces con distintos clientes. La retransmisión introduce `.Tunnels.Relay.WebForwarding.Cookies` y su tratamiento varía por cliente. La causa raíz no está cerrada. No se debe atribuir todos los fallos al script de pruebas ni informar que el recorrido completo funciona.
- Los ensayos posteriores quedaron abortados: faltan DOCX de A, verificación final del Worker, extracción/confirmación y matches por la URL nueva, idiomas/movimiento en navegador, logout y nueva validación integral del aislamiento. Los recursos de prueba se conservan; no se cambiaron contraseñas A/B.
- La URL canónica de API se preparó para Vercel, con copia privada `api.before-vercel.env` para revertirla. GitHub exigió reautenticación en `https://github.com/settings/apps/proofpath-development-mausalinass`; falta actualizar/confirmar su callback. Para no dejar una URL de callback no registrada activa, se restauraron `GitHub__CallbackUrl` y `Frontend__GitHubReturnUrl` a sus valores previos y se reinició API/gateway con la misma imagen. La nueva conexión OAuth desde Vercel **no está validada**.
- Comprobación final antes del último reinicio: health 200/healthy, protección `all` y despliegue READY. El reinicio de API/gateway terminó correctamente; se vuelve a comprobar health al finalizar. No se presenta 55/57 como puntuación de Fase 9 ni como aprobación del lanzamiento.

### Lista vigente

1. CLI, proyecto y configuración: completados.
2. Despliegue de staging y protección de acceso: completados.
3. Transporte privado y salud de API: comprobados; estabilidad de sesiones pendiente.
4. Corregir rechazos CSRF en la cadena de proxies: pendiente, bloqueante.
5. Confirmar acceso en GitHub y completar el callback de staging: requiere intervención del propietario.
6. Repetir A/B completo y navegador ES/EN/movimientos en el despliegue final: pendiente.
7. Cierre de Fase 9 y producción pública: no autorizados por este resultado.

## Continuación: Vercel CLI autorizado

- Autorización de Vercel CLI completada.
- Proyecto nuevo y dedicado `progress-staging` creado y enlazado al checkout local de `apps/web`. La integración automática con GitHub falló por falta de instalación de la App; no se concedieron permisos adicionales y se continúa por CLI.
- `PROGRESS_CODESPACES_TOKEN` guardado como secreto sólo para **Preview**. Se usa el token temporal del Codespace; no es una credencial dedicada de larga duración y debe renovarse si deja de ser válido. El traslado al equipo local se cifró con RSA-OAEP SHA-256; las copias locales en claro y la clave privada temporal se eliminaron. El material de validación local está protegido con DPAPI CurrentUser fuera del repositorio.
- El intento explícito `vercel deploy --yes --target preview` fue rechazado con `first_deployment_production`. Vercel CLI exige que el primer despliegue del proyecto nuevo sea Production. **No se ejecutó `--prod`, no hay despliegue y no se ha probado el proxy en Vercel.**
- La etiqueta Production pertenecería exclusivamente al proyecto nuevo `progress-staging`; aun así, se requiere aclaración del propietario porque la instrucción actual prohíbe producción. No añadir el secreto al entorno Production ni desplegar allí hasta resolver esa condición.
- A/B: lectura autenticada directa del staging de Codespaces verificada, login HTTP 200 y siete rutas protegidas HTTP 200 para cada cuenta (14/14). Esto no sustituye los recorridos de Vercel ni una nueva prueba de denegación cruzada.

## Verificado

- Se recuperaron los contenedores existentes, arrancando primero ClamAV y comprobando `healthy`. API, Worker y web iniciaron sin reconstrucción ni migraciones.
- `/health/ready` indicó PostgreSQL saludable. API y Worker conservaron las imágenes candidatas `35a8ba0a29dd` y `b631678b189c`.
- Solicitud HTTPS al puerto privado de Codespaces con `X-Github-Token`: HTTP 200 y Content-Type JSON. La credencial se usó dentro de Codespaces y no se imprimió ni se transfirió a Vercel.
- El generador admite explícitamente `--codespaces` y sólo orígenes HTTPS del puerto 8080. Las rutas inyectan `PROGRESS_CODESPACES_TOKEN` desde una variable del servidor, sobrescribiendo cualquier cabecera del cliente. No se publica el puerto ni se incluyen credenciales literales.
- Tres pruebas del generador aprobadas; compilación React/Vite correcta.
- `apps/web/vercel.json` generado localmente y excluido de Git. No basta importar GitHub sin incorporar esta configuración.

## Siguiente ejecución

1. Completar autorización de Vercel CLI en el navegador; el acceso al panel no autentica automáticamente la CLI. Usar despliegue Preview dedicado a staging, nunca `--prod`.
2. Preparar una credencial con el mínimo acceso necesario al Codespace y autorización de transferencia a Vercel. No reutilizar silenciosamente el token del repositorio. Guardar sólo como variable de servidor para Preview, jamás como `VITE_*` ni en Git. Verificar acceso denegado sin token y rotación tras reinicio del Codespace.
3. Crear/vincular proyecto `progress-staging`, raíz `apps/web`; enviar desde el checkout local incluyendo el archivo generado. Verificar el esquema y las rutas en Vercel antes de promover el despliegue.
4. Fijar el origen HTTPS exacto de staging. Ajustar Frontend Origins/PublicUrl y el origen canónico del gateway sin aceptar cabeceras Host arbitrarias. Registrar la URL de callback correspondiente en la App de GitHub de staging.
5. Verificar que Vercel no exponga la credencial, no cachee respuestas privadas y no redirija a la autenticación del túnel. Comprobar cookies, CSRF, OAuth A/B, recuperación, PDF/DOCX incluyendo archivo cercano a 10 MiB, análisis, matches, historial, ES/EN y movimientos.

Codespaces se detiene por inactividad y tiene cuota de cómputo. Esta conexión sólo habilita sesiones de staging mientras esté activo; no acredita disponibilidad de producción. No se contrataron planes ni se modificaron contraseñas A/B.

Referencias: [puertos privados GitHub](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace), [cabeceras de origen en Vercel](https://vercel.com/docs/routing/rewrites#restricting-your-origin-to-vercel-traffic).
