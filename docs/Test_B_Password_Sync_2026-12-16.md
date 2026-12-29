# Recuperación de acceso de Test B en staging

Fecha: 16 de diciembre de 2026. Codespaces privado + Supabase staging.

- Se reanudó el Codespace existente después de su suspensión; el secret privado de B estaba presente y tenía formato válido. No se leyó ni imprimió su valor.
- Se aplicó fe714e9 y se compiló la imagen API para el comando de recuperación. Las pruebas locales previas del cambio aprobaron 7 casos de integración y 7 comprobaciones de configuración Python.
- Se ejecutó sync-test-b-password con salida privada. Código 0; las comprobaciones transaccionales de conservación de perfil, currículums, extracciones, ofertas, análisis, matches y evidencia de B, y de identidad de A, aprobaron.
- El comando recupera únicamente la cuenta existente progress-test-b@example.test. No crea ni elimina usuarios; invalida las sesiones anteriores de B. Las credenciales se entregan mediante un archivo temporal privado que se elimina al terminar, sin exponerlas en argumentos ni registros.
- La verificación posterior contra la API real aprobó 25/25 comprobaciones: login con la contraseña nueva de B, login de A con su contraseña existente, cookies Secure/HttpOnly, perfiles y ofertas originales, matches originales, aislamiento de matches, los cuatro PDF/DOCX originales idénticos byte a byte, extracciones confirmadas, historiales de evaluaciones y matches, y conexión GitHub de A conservada.
- Informe privado de comprobaciones: ~/.local/share/progress-staging/test-b-password-sync.json. Contiene únicamente nombres de comprobaciones y resultados booleanos.
- API, Worker, web y ClamAV quedaron activos; ClamAV healthy. Los cuatro contenedores mostraron OOM=false y Restarts=0. El puerto 8080 permanece vinculado a loopback y reenviado de forma privada. Se conservaron todos los volúmenes.
- El navegador mostró el formulario de acceso de Progress en español, con el correo de B preparado y el campo de contraseña vacío para entrada privada del usuario.

Pendiente: login manual de B en el navegador y continuación del OAuth real. Mantener inicialmente GitHub en mausalinass para verificar que B no puede apropiarse de la conexión de A; cambiar luego a locomaurcios para autorizar su instalación y analizar únicamente proofpath-test-b. Esta recuperación de contraseña no acredita OAuth B completado.

No se contrataron planes, no se hicieron pagos y no se accedió a producción.

## OAuth real: rechazo de la identidad GitHub de A desde Progress B

- Con la sesión de Progress autenticada como Synthetic B y la sesión GitHub en mausalinass, se inició Conectar GitHub desde Evidencia.
- El intercambio OAuth real regresó al callback de staging y fue rechazado con HTTP 409, código GITHUB_INSTALLATION_ALREADY_LINKED. No se guardan el código OAuth, el estado ni la URL del callback en este informe.
- Después del rechazo se comprobó en Configuración el correo progress-test-b@example.test y Sin conexión activa. B no adquirió la instalación de A.
- Se dejó B en la pantalla Evidencia de GitHub, lista para una conexión nueva. El siguiente paso es cambiar únicamente la sesión de GitHub a locomaurcios y reiniciar Conectar GitHub; no reutilizar el callback fallido ni revocar la instalación de A.
- Observación de UX pendiente: el rechazo se mostró como respuesta JSON del callback en vez de una pantalla de error traducida. El control de autorización funcionó; conviene presentar el conflicto dentro del frontend.
- La autorización propia de locomaurcios y el análisis de proofpath-test-b permanecen pendientes hasta completar el cambio de identidad GitHub en el navegador.

Actualización posterior del mismo día: OAuth propio de B y el análisis de proofpath-test-b se completaron; 32/32 comprobaciones de aislamiento aprobaron. Ver [informe final OAuth A/B](OAuth_AB_Staging_2026-12-16.md). Los puntos anteriores conservan el estado observado en cada etapa.
