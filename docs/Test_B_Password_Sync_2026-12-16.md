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
