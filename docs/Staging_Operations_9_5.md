# Paso 9.5: controles operativos del staging actual

Este procedimiento solo admite el Codespace sintético existente y el proyecto Supabase `mwpnhippwihxdkggdlko`. No tiene modo producción, no contrata servicios y nunca restaura contra Supabase. El objetivo de la restauración es un PostgreSQL local temporal sin red ni puertos.

## Comandos

Desde la raíz del repositorio en el Codespace:

```bash
python3 scripts/staging-operations.py monitor
python3 scripts/staging-operations.py storage-backup
python3 scripts/staging-operations.py rollback-check
python3 scripts/staging-operations.py alert-check
python3 scripts/staging-operations.py database-backup
```

El último comando solicita la contraseña **existente** de `postgres` mediante entrada oculta. No debe guardarse en Git, pegarse en el chat ni pasarse como argumento. El cliente exige TLS con el certificado revisado y conexiones de origen de solo lectura. Tras autenticar al propietario y comprobar ausencia de análisis pendientes, detiene temporalmente API y Worker para obtener una copia consistente de datos y archivos; los reactiva incluso si la verificación falla. No cambia contraseñas, roles ni filas en Supabase.

## Alcance de respaldo y restauración

- `storage-backup` descarga el prefijo privado `resumes`, cifra la copia con AES-256-GCM, descifra en un destino aislado y compara SHA-256 de todos los archivos. **No equivale a un respaldo de la base de datos.**
- `database-backup` incluye el esquema `public` de la aplicación, tablas Identity, claves Data Protection, datos y archivos privados. Verifica hashes completos de filas, posiciones de secuencias, definiciones RLS y cada referencia de archivo después de restaurar. No incluye los esquemas gestionados de Supabase (`auth`, `storage`, etc.) ni contraseñas globales de roles. Progress usa Identity propio; los permisos de runtime y la configuración del bucket se reconstruyen con los procedimientos revisados de `infra/portable` y `infra/postgres-runtime-security.sql`.
- Los clientes e imágenes utilizados son PostgreSQL 18 y Node 22 oficiales. El destino temporal se elimina al terminar; la base original no se usa como destino de restauración. No se ejecutan migraciones inversas.
- Los archivos descifrados temporales se retiran después de verificar el archivo cifrado y la restauración. Los fallos se detienen con un diagnóstico sin datos sensibles.
- Resultados, archivos `.aesgcm` y claves separadas se guardan en `~/.local/share/progress-staging/ops95/`, fuera de Git, con permisos privados. El backup no contiene las claves de otros proveedores ni los archivos `runtime/*.env`.
- **Puerta pendiente obligatoria:** copiar el archivo cifrado fuera del Codespace y guardar su clave por separado en un gestor privado. Una copia y una clave en la misma VM no cubren la pérdida del Codespace. El informe no marca copia externa verificada automáticamente.

## Reversión

`rollback-check` verifica por SHA-256 el artefacto anterior retenido `12c63a1`, lo activa brevemente como frontend de staging y restaura la imagen que estaba activa antes del ensayo. Comprueba salud y huellas A/B de perfiles, repositorios, evidencia, currículums, ofertas e historiales antes/después. No revierte esquema ni datos; no inicia análisis ni amplía accesos. Si no encuentra el artefacto exacto, se detiene. Una migración futura incompatible requiere un procedimiento distinto.

## Alertas

El monitor comprueba la disponibilidad real y los cuatro servicios, el antivirus y OOM. Tres fallos consecutivos generan un incidente privado y una recuperación lo cierra una sola vez. `watch` repite cada minuto. No envía correos si no existe proveedor configurado, y **no puede detectar su propia VM apagada**. Deben verificarse tanto un destinatario externo real como un monitor independiente antes de acreditar alertas operativas completas. Los avisos anteriores de AWS no cubren este entorno.

`alert-check` detiene brevemente solo el contenedor web de staging y lo vuelve a iniciar en un bloque de recuperación obligatorio. Comprueba tres fallos reales, un incidente y una recuperación sin duplicados en un registro aislado. No detiene base de datos ni Worker. No acredita entrega de correo externa.

## Recuperación por correo

La configuración actual tiene `Email__Enabled=false`. Un HTTP 202 de `forgot-password` no prueba entrega. El backend ya admite Resend; requiere cuenta gratuita, credencial de envío y remitente/destinatario de prueba verificados. No habilitar ni simular una entrega exitosa sin comprobar el mensaje y el enlace de un solo uso. Las pruebas automatizadas del mecanismo Identity en una base aislada se registran por separado de la entrega real. No cambiar las contraseñas de A/B como parte de este ensayo.

Las cuentas A/B usan direcciones reservadas `@example.test`. `Email__StagingRecipient` permite enviarlas al buzón privado verificado del propietario únicamente con el perfil Codespaces + staging + datos sintéticos. Rechaza producción y cuentas con correo real. No modifica la dirección de A/B, la cuenta asociada al enlace ni sus contraseñas. El valor y la clave del proveedor no deben escribirse en este documento. La entrega sigue sin verificarse hasta configurar ese buzón y recibir el mensaje.

## Cierre

## Configuración gratuita de correo y alertas externas

Preparación del 21 de diciembre: el propietario confirmó que conserva respaldo y clave por separado. La copia descargada se restauró offline con 37 tablas, 256 filas y 8 archivos coincidentes. Los controles de correo y alertas externas siguen abiertos hasta comprobar recepción real.

- **Resend Free:** crear/iniciar sesión con un correo que el propietario pueda consultar. El remitente de prueba `onboarding@resend.dev` solo puede enviar a ese correo de cuenta; no hace falta comprar dominio para este ensayo. Crear una API key con **Sending access** para staging; no conceder acceso completo. No contratar Pro ni activar sobrecostes.
- **Healthchecks.io Hobbyist:** un check `Progress staging`, período **1 minuto**, margen **3 minutos** y notificación por correo habilitada/verificada. La señal contiene únicamente éxito/fallo; no envía cuerpos HTTP, datos de A/B, registros o credenciales. Si se apaga el Codespace o el observador deja de funcionar, el proveedor detecta que faltan señales. Los apagados intencionales también pueden generar avisos.
- Fuentes oficiales: https://resend.com/pricing, https://resend.com/docs/knowledge-base/403-error-resend-dev-domain, https://healthchecks.io/, https://healthchecks.io/docs/http_api/.

Cuando existan las cuentas, desde la raíz del repositorio en Codespaces:

```bash
python3 scripts/staging-notifications.py configure-email
python3 scripts/staging-notifications.py configure-alerts
python3 scripts/staging-notifications.py request-recovery
python3 scripts/staging-notifications.py heartbeat
python3 scripts/staging-notifications.py watch
```

Las dos primeras operaciones solicitan las credenciales con entrada oculta y las guardan únicamente en `runtime/`, fuera de Git, con permisos privados. La primera activa solo el remitente de pruebas del API y recrea exclusivamente ese contenedor sin compilar ni cambiar usuarios o contraseñas. El origen del enlace debe coincidir exactamente con la URL HTTPS del Codespace actual. La segunda guarda solo la Ping URL de un check, no una clave administrativa de Healthchecks.

No ejecutar observadores duplicados: `watch` usa un bloqueo exclusivo. El envío es cada minuto cuando los cuatro servicios están sanos; tres fallos consecutivos generan una señal de fallo. El proveedor externo mantiene el temporizador aunque la VM desaparezca. La aceptación de una señal NO prueba recepción del correo.

Ensayo pendiente: recibir el correo de recuperación y revisar un enlace válido; probar el cambio de contraseña y el uso único con una cuenta sintética dedicada, preservando A/B. Para alertas, comprobar recepción de fallo y recuperación y después detener solo el observador durante más de cuatro minutos para verificar una señal ausente, sin apagar servicios ni la base. Confirmar la llegada de ambos correos antes de acreditar cierre. La dirección privada, API key, Ping URL y tokens de recuperación nunca se pegan en chat ni se imprimen.

9.5 permanece abierto mientras falten la restauración del respaldo actual, una copia externa recuperable, correo real y alertas con entrega y supervisión independientes. Los ensayos parciales no acreditan esas condiciones. Después siguen la métrica 9.6 y la preparación aislada de producción.
