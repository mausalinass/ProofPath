# Progress: cierre de QA y puerta de producción portátil

Estado: **NO-GO**. Este documento prepara operaciones; no autoriza pagos, secretos, DNS, migraciones ni acciones de producción. Las pruebas A/B de staging usan únicamente datos sintéticos. El runbook AWS anterior es histórico y no describe el alojamiento actual.

## Evidencia de partida

- Commit de staging `bb1a98d`; seis trabajos de CI correctos en [Actions](https://github.com/mausalinass/ProofPath/actions/runs/51093563665). Puntuación de QA informada: 85,03 % (supera 80 %, no sustituye criterios operativos).
- Comprobación del 22 de diciembre: API, Worker, nginx y ClamAV activos; `/health/ready` saludable. Memoria observada: 78 MiB API, 77 MiB Worker, 958 MiB ClamAV, 3 MiB web. Es una muestra en reposo, no una prueba de carga.
- Cookies originales de A/B aceptadas; las 14 respuestas protegidas conservan el SHA-256 del archivo privado `ops95/rollback-baseline-95264cf.json`. No imprimir ese archivo ni `rollback-sessions-95264cf.json`.
- Ensayo anterior: imagen API mínima compatible `6c31bb8`, Worker anterior; la vuelta a `95264cf` preservó sesiones y huellas. Nginx necesitó reinicio después de **cada** sustitución del API para resolver la dirección del contenedor nuevo.

## 1. Alojamiento continuo

La composición actual (`infra/codespaces/compose.yml`) ya incluye API, Worker, antivirus y nginx. Para un host permanente debe conservarse el mismo aislamiento de red, las imágenes fijadas y los límites de memoria; añadir política de reinicio, ingreso HTTPS y monitor externo **sin** cambiar contratos ni esquema. Codespaces se apaga por inactividad y no cumple disponibilidad continua.

Se requiere un host con al menos **8 GiB RAM como punto de partida sujeto a carga**: [ClamAV recomienda 3–4 GiB](https://docs.clamav.net/) para sus firmas y los otros procesos requieren margen. El dato de 958 MiB observado en reposo no justifica reducir la capacidad a 512 MiB. La opción fija y verificable es una [VM básica DigitalOcean 4 vCPU/8 GiB por **US$48/mes**](https://www.digitalocean.com/pricing/droplets) antes de copias, transferencia adicional, impuestos, dominio, correo y uso de OpenAI. [Railway Free limita a 0,5 GiB por servicio](https://railway.com/pricing) y no sirve para ClamAV. [Render 8 GiB cuesta US$135/mes](https://render.com/pricing) para un servicio. Estos son precios publicados; confirmar en el carrito y no crear recursos antes de aprobación. En Louisville, comprobar región disponible y latencia antes de decidir.

**Aprobación requerida:** elección explícita de proveedor, región, límite mensual total y método de pago. Sin ella, no se crea host.

**Validación:** reinicio controlado de cada contenedor, cuatro servicios activos, ClamAV sano, HTTPS y cabeceras, lectura/escritura de prueba sintética, monitor externo durante 24 h con host activo. **Reversión:** conservar imágenes anteriores y volumen de firmas; restaurar imagen compatible sin revertir la base. No apagar el único host antes de verificar alternativa.

## 2. Producción separada

Crear proyecto de base/Storage **distinto** de `progress-staging`, bucket privado propio, roles API y Worker limitados propios, App GitHub propia, remitente propio y un certificado Data Protection propio. Guardar valores solo en gestor privado del host; API recibe únicamente sus secretos, Worker únicamente los suyos. Nunca copiar `runtime/api.env`, `worker.env`, el PFX ni credenciales de staging a producción. Mantener registro público cerrado hasta aprobación de privacidad y operación.

**Validación previa, sin imprimir valores:** comparar identificadores de proyecto/base/bucket/App, identidad del certificado y huellas no reversibles de secretos; todas deben diferir de staging. Verificar RLS, roles limitados, TLS VerifyFull, Storage privado y lectura cruzada denegada. **Reversión:** detener apertura pública y conservar copias del entorno nuevo; no revertir migraciones en la base en caliente. Crear credenciales/certificados o actuar sobre producción exige aprobación del propietario.

## 3. Correo y alertas

La prueba previa con remitente de prueba de Resend acredita entrega al propietario, no envío a usuarios de cualquier dominio. Elegir un dominio controlado por el propietario y verificar SPF/DKIM/DMARC según instrucciones del proveedor; habilitar remitente solo tras revisión DNS. Configurar un check externo del host y otro del Worker (latido periódico), con destinatario y suplente designados. Healthchecks que recibe pings desde Codespaces no demuestra cobertura cuando Codespaces está apagado.

**Validación:** desde staging, solicitar recuperación para una cuenta sintética y confirmar recepción, uso único y vencimiento del enlace; inducir una alerta de staging controlada, confirmar correo al destinatario, recuperación y cierre del incidente. No usar contraseñas A/B para el ensayo. **Reversión:** restaurar registros DNS anteriores y desactivar el remitente nuevo si falla la autenticación; mantener la ruta de acceso existente. Cambiar DNS/correo requiere aprobación.

## 4. Copia independiente de claves

El propietario tiene `key-protection-certificate.pfx` en `AppData/Local/Progress/Backups/staging-20261221` y `key-protection-password.txt` en `AppData/Local/Progress/RecoveryKeys/staging-20261221`. Ambos están en **el mismo equipo**. El PFX ya está cifrado con su contraseña. Copiar el PFX a un medio independiente cifrado y la contraseña a otro medio/gestor distinto; no subir ambos a una misma carpeta o servicio. Registrar SHA-256 del PFX en una nota sin secretos, comprobar que la copia tiene la misma huella y abrirla en un entorno aislado con la contraseña sin exportar la clave. Registrar fecha, custodio y prueba de descifrado; guardar ambos fuera del equipo. Repetir también para la copia de base de datos y su clave. No borrar originales hasta recuperación confirmada.

**Validación:** recuperación del PFX y la contraseña desde esos dos medios en una máquina/usuario aislado, verificación de huella y lectura de metadatos del certificado sin mostrar material privado. **Reversión:** conservar originales y suspender rotaciones si la copia no abre. Este paso depende del propietario.

## 5. Reversión API/Worker y nginx

**Precondiciones:** ventana de mantenimiento en staging, trabajo en cola en cero, imágenes por ID registradas, copia verificada y evidencia de cookies originales A/B y 14 huellas. Nunca volver a una API anterior a `6c31bb8`, incompatible con el registro de claves cifrado. No usar `docker compose down -v`, `prune`, `--build` ni migración de base en este ensayo.

1. Obtener los IDs de imagen y estado con `docker compose -f infra/codespaces/compose.yml -f "$HOME/.local/share/progress-staging/key-protection/compose-key-protection.json" ps -q api worker web`, seguido de `docker inspect` **solo de los IDs y estado**, no de `Config.Env`. Guardar referencias en archivo privado modo 600, fuera de Git.
2. Antes de cambiar versión, comprobar `/health/ready`, cookies A/B originales y las 14 huellas. Abortar ante cualquier diferencia. Confirmar cero tareas `Pending/Processing`.
3. Usar un override privado Compose con **IDs de imagen inmutables** para API/Worker compatibles. Aplicar `docker compose ... -f "$OVERRIDE" up -d --no-build --no-deps api worker`. Luego `docker compose ... restart web` para renovar resolución de API en nginx. Esperar `/health/ready` y ClamAV sano.
4. Repetir cookies y 14 huellas **antes** de generar tareas nuevas. Procesar una tarea nueva con un tercer usuario sintético aislado o una base restaurada aislada; registrar ID, `Completed`, versión del Worker y evidencia. No usar A/B porque alteraría sus huellas. Si el usuario C requiere un secreto nuevo, obtener aprobación antes de crearlo.
5. Repetir 3–4 con las imágenes candidatas y una **segunda** tarea nueva; el resultado debe ser `Completed`. Conservar IDs de las imágenes previas hasta cerrar el periodo de observación.
6. Si falla cualquier control, volver a los IDs anteriores con el override privado, **reiniciar web**, verificar salud, cookies, huellas, y detener la promoción. En un incidente de producción, no hacer rollback de la base sin restauración aislada revisada.

El ensayo anterior sólo acreditó cambio de imágenes y lectura; **la tarea nueva del Worker tras cada cambio sigue pendiente**. El script `staging-operations.py rollback-check` actual prueba únicamente el frontend; no usar su éxito como evidencia de reversión API/Worker.

## 6. Revisión independiente

Entregar al revisor commit e imágenes fijadas, los seis resultados de CI, reporte de seguridad y permisos, resultado de respaldo/restauración, prueba de alerta, evidencia sin datos privados de reversión y este runbook. Un revisor distinto del implementador debe recorrer en staging: portada ES/EN y movimiento accesible; login/recuperación; A/B perfiles y denegación cruzada; OAuth GitHub propio y rechazo de instalación ajena; PDF/DOCX válido, inválido y EICAR; oferta, análisis, match, historial y aplicación disponible sin importar porcentaje; cierre de sesión. Usar sólo datos sintéticos y no copiar cookies/tokens. Aprobar únicamente si todos los bloqueadores están cerrados y documentar defectos con reproducibilidad. Falta asignar revisor y obtener su dictamen; la autoevaluación no sustituye esto.

## Puerta GO/NO-GO

| Criterio | Estado actual | Evidencia requerida para GO |
|---|---|---|
| QA >=80 %, seis trabajos CI y controles 5/12 | Cumplido en último informe | Nuevo CI del commit final y regresión A/B |
| API/Worker/ClamAV continuos y alertados | Pendiente | 24 h activos, reinicios, salud y alarma recibida |
| Base, claves, App, Storage y correo de producción aislados | Pendiente | Comprobación de identificadores y permisos sin valores |
| Remitente verificado y recuperación externa | Pendiente | Entrega, enlace válido y alerta recibida |
| Copias independientes y restauración de claves | Pendiente | Prueba desde medios separados |
| Reversión con nginx y tareas nuevas Worker | Parcial | Dos tareas `Completed`, 14 huellas, cookies A/B |
| Revisión independiente y recorrido final | Pendiente | Dictamen firmado y defectos bloqueantes cero |
| Autorización explícita de producción | Pendiente | Mensaje del propietario después de todos los GO |

**Regla:** cualquier pendiente implica NO-GO, aunque QA >=80 %.

## Despliegue y observación, sólo después de GO y autorización

1. Congelar commit e imágenes por digest; confirmar respaldo íntegro y retorno a imagen anterior. Registrar responsables y ventana. Revisar privacidad y límite de gasto.
2. Aprovisionar **base/Storage nuevos** con roles separados y bucket privado; aplicar migraciones existentes una sola vez con cuenta de mantenimiento y verificar versión/filas iniciales/RLS. No importar datos sintéticos A/B.
3. Preparar las imágenes de API y Worker del commit aprobado sin abrir tráfico. Arrancar ClamAV y esperar `healthy` **antes** de iniciar los procesos porque API y Worker dependen de su análisis. Iniciar API con su certificado propio y verificar `/health/live`, `/health/ready`, cookies, HTTPS y 401 sin sesión. Iniciar Worker con su rol y procesar tarea sintética autorizada.
4. Desplegar frontend del mismo commit, reiniciar nginx o renovar upstream después de cualquier cambio de API, probar rutas y ES/EN. Sólo entonces habilitar ingreso público y OAuth de la App de producción.
5. Humo inmediato: login/logout, recuperación, GitHub propio/ajeno, PDF/DOCX, oferta, match, historial, alerta de incidente/recuperación. Si falla auth, cifrado, antivirus, RLS, error 5xx sostenido, 502, tarea atascada o entrega de correo, retirar ingreso y volver a imágenes compatibles, reiniciar frontend y comprobar salud. No restaurar la base en caliente.
6. Primeras 24–72 h: cada 5 min salud externa y latido Worker; vigilar 5xx/502, latencia p95, tareas Pending/Failed y antigüedad, ClamAV y edad de firmas, memoria/OOM/disco, conexión y cuota Supabase, errores Resend, entregas de alerta, cuota OpenAI, picos 429 y seguridad. Revisar a 1 h, 6 h, 24 h, 48 h y 72 h; pausar nuevas altas ante un bloqueo sin respuesta. Mantener imágenes y copias de reversión disponibles.

No hay despliegue productivo ejecutado.
