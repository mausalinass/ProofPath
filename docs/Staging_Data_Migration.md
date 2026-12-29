# Progress — staging y datos sin reactivar AWS

Fecha: 2026-12-10. Estado: preparación local verificada; no publicado en proveedores. Esta etapa amplía `Portable_Staging_Migration.md`. No autoriza pago, reactivación AWS, eliminación de datos originales ni producción.

## Decisión y mapa

Se mantienen dos conjuntos separados:

1. **Local sintético disponible:** copia verificable que permite continuar QA y preparar el nuevo staging.
2. **Histórico de AWS inaccesible:** pendiente de una copia aportada por el propietario o recuperación permitida por AWS. No se considera borrado ni recuperado. El código en GitHub no sustituye la base de datos ni los PDF/DOCX que se guardaron solo en AWS.

Flujo: inventario → exportación consistente → restauración aislada → auditoría de relaciones/archivos → paquete cifrado → segunda restauración desde el paquete → proyecto nuevo y vacío → importación revisada → seguridad y prueba A/B → habilitación de procesamiento → URL de staging.

Nada se importa sobre una base que ya contiene cuentas o matches. No se fusionan usuarios por correo, no se regeneran UUID, no se recalculan resultados históricos y no se cambian hashes de contraseñas ni el key ring de Data Protection. El dominio nuevo puede exigir iniciar sesión y autorizar GitHub otra vez.

## Herramientas preparadas

- `scripts/prepare-local-migration-data.ps1`: solo acepta el contenedor local sintético conocido y su contexto de loopback. Comprueba cuentas @example.test, exporta `public` sin modificar filas del origen y restaura en un contenedor temporal sin red. Audita esa misma copia, recoge archivos por clave opaca y verifica tamaño/SHA-256. Cifra el paquete y lo restaura otra vez en una segunda base vacía. No utiliza AWS ni una conexión Supabase.
- `infra/portable/data-inventory.sql`: conteos de tablas, referencias a archivos, huérfanos de perfiles/currículums/ofertas y ownership de matches. Registra colas de análisis y borrado pendientes. Solo crea una función temporal en la restauración aislada.
- `scripts/migration-data.mjs`: contenedor de datos cifrado con AES-256-GCM, clave derivada con scrypt y sal/nonce aleatorios. Admite únicamente dump, auditoría y objetos opacos. Rechaza archivos faltantes/modificados, secretos ajenos, enlaces/junctions, rutas no permitidas, propietarios inconsistentes, destinos existentes y límites excesivos. Autentica el archivo completo antes de extraerlo. No ejecuta SQL ni conecta a la nube.
- `scripts/open-migration-data.ps1`: abre una copia en un directorio nuevo usando la clave protegida con DPAPI. No muestra la clave, sobrescribe datos ni importa a un servidor.
- `infra/portable/migration-status.json`: estado legible por herramientas; distingue preparación, bloqueos, recuperación y despliegue real.
- El perfil de migración fija `Analysis__ProcessingEnabled=false`: Worker no consume análisis ni la cola de borrado. Debe habilitarse explícitamente solo después de revisar y aprobar las tareas pendientes. Un Worker pausado no cumple la prueba de salud funcional.

## Ensayo realizado

Origen: exclusivamente el PostgreSQL local creado para pruebas. Se guardó el paquete cifrado y su informe en:

`C:/Users/mausa/AppData/Local/Progress/Migration/4682060a3446/`

| Registro | Conteo conservado |
| --- | ---: |
| Cuentas sintéticas | 15 |
| Perfiles | 15 |
| Repositorios registrados | 7 |
| Ofertas | 7 |
| Matches históricos | 7 |
| Evaluaciones | 7 |
| Registros del key ring | 1 |
| Currículums y archivos privados referenciados | 0 |

Ambas restauraciones coincidieron en los conteos y auditoría del snapshot; cero discrepancias de ownership y cero análisis pendientes. El dump extraído conserva el SHA-256 del archivo empaquetado. Esta copia **no contiene los currículums que pudieron existir en AWS**. El contrato de archivos se ensaya además con un documento sintético en los tests del empaquetador, incluyendo pérdida/modificación y cifrado alterado; no se afirma haber recuperado un PDF/DOCX de AWS.

Se conserva la copia privada de origen, la extraída, el archivo cifrado y el informe. El primer intento incompleto no tiene `result.json` de éxito y no debe usarse como paquete aceptado.

## Clave de recuperación y almacenamiento privado

La contraseña aleatoria del ensayo no se imprime ni se guarda en Git. El archivo `recovery-key.current-user.dpapi` está protegido por el usuario de Windows actual. **No es una clave portable por sí sola:** perder ese perfil/sistema sin una recuperación independiente impediría abrir el paquete. Antes de migrar o reinstalar la computadora, el propietario debe custodiar una copia recuperable de la clave en su gestor de contraseñas mediante un procedimiento privado; nunca pegarla en el chat ni enviarla con el paquete.

El archivo cifrado puede copiarse a un segundo destino privado elegido por el propietario, con verificación de su SHA-256. Las carpetas `source` y `verified-copy` contienen datos extraídos sin cifrado adicional de archivo: mantenerlas en el perfil local privado y fuera de carpetas públicas, Git y sincronización no autorizada. No se han enviado a ningún proveedor. Este ensayo no es una auditoría criptográfica independiente ni un backup de los datos originales de AWS.

Para abrir de nuevo, desde PowerShell y bajo el mismo usuario Windows:

```powershell
./scripts/open-migration-data.ps1 `
  -Archive "$env:LOCALAPPDATA/Progress/Migration/4682060a3446/local-synthetic.progressbundle" `
  -ProtectedKey "$env:LOCALAPPDATA/Progress/Migration/4682060a3446/recovery-key.current-user.dpapi" `
  -NewDirectory "$env:LOCALAPPDATA/Progress/Migration/4682060a3446/review-new-copy"
```

El destino debe ser nuevo. No copiar la clave protegida ni datos privados al repositorio.

## Orden para las nuevas plataformas

1. Iniciar sesión en las cuentas gratuitas de Supabase, Vercel y Railway. Usar solo un proyecto nuevo, dedicado y sin facturación activada. La falta de acceso no se resuelve creando recursos a nombre de otra cuenta.
2. Confirmar capacidad antes de desplegar: Railway Free publica 0.5 GB por servicio y ClamAV recomienda un mínimo de 3 GiB para Docker. **El runtime completo actual no cabe en ese perfil gratuito.** Las cuentas se pueden preparar, pero no aprobar su funcionamiento integral ni consumir un trial como si fuera disponibilidad gratuita permanente. Si no hay una alternativa gratuita verificable para el escaneo, continuar los procesos de QA localmente; no omitir antivirus ni aceptar archivos sin analizar. Fuentes: [Railway](https://railway.com/pricing), [ClamAV](https://docs.clamav.net/manual/Installing/Docker.html).
3. Elegir **un modo de datos**, sin mezclarlo con el otro:
   - **Staging nuevo mínimo:** aplicar migraciones, roles/lockdown y el bootstrap A/B preparados anteriormente. Comenzar con evidencias sintéticas nuevas.
   - **Importación de la copia verificada:** crear un destino dedicado que todavía no tenga tablas de Progress. Restaurar primero esquema/datos y después aplicar migraciones pendientes. No ejecutar bootstrap A/B ni crear tablas antes de restaurar; así se evitan colisiones. Precrear únicamente las identidades técnicas NOLOGIN que exijan las políticas del dump, sin conceder privilegios administrativos.
4. Para una importación, comprobar versión PostgreSQL y compatibilidad con Supabase **antes** del restore. El ensayo local fue PostgreSQL 18 → 18; no demuestra compatibilidad con otra versión. No copiar esquemas gestionados `auth`, `storage` u otros del proveedor. El dump limita el origen a `public`. Omitir solo el CREATE SCHEMA public que ya existe, usando la lista revisada del dump, sin `--clean`, sin `DROP SCHEMA` ni sobrescritura. Una base con tablas de Progress existentes detiene la importación; no intentar limpiarla automáticamente.
5. Mantener API cerrada al público y Worker pausado. Restaurar roles restringidos y lockdown para anon/authenticated/service_role. Verificar API sin contexto y denegación cruzada A/B. Nunca conectar la API o Worker como postgres/owner ni usar el transaction pooler para el contexto de tenant.
6. Subir los objetos necesarios al bucket privado con sus claves originales, tamaño y SHA-256. No upsert. Comparar primero si un objeto ya existe; si difiere, detenerse. Un registro de currículum sin su archivo no pasa como migración completa. Versiones históricas de S3 que no estén representadas en Resumes requieren preservación separada y revisión; el ensayo local no las contiene.
7. Revisar las colas pendientes antes de habilitar el Worker. No cambiar estados históricos automáticamente ni volver a ejecutar análisis antiguos: puede duplicar llamadas OpenAI o generar borrados. Aplicar una estrategia revisada de reanudación/idempotencia; conservar la lista de tareas antiguas. Poner `Analysis__ProcessingEnabled=true` solo tras esa revisión y demostrar una tarea sintética nueva completada.
8. Configurar proxy Vercel, HTTPS, cookies, callbacks GitHub y los secretos en sus proveedores. Probar login/logout, cada cuenta con sus repositorios, PDF/DOCX, límites y antivirus, extracción/confirmación, ofertas, matching, historial y seguimiento; luego ES/EN y movimientos en las 17 pantallas. El correo de verificación/recuperación sigue pendiente de remitente configurado y entrega probada.
9. Comparar conteos, claves/relaciones, ownership, key ring y objetos del destino contra el paquete. Mantener las versiones de código anteriores y ambas copias. No eliminar el origen ni declarar transferidos los datos que no se hayan podido recuperar. No pasar a producción.

## Datos de AWS y aceptación económica

No se ha iniciado sesión ni reactivado AWS, no se ha contratado un plan y no se ha solicitado un pago. Lo que esté exclusivamente en AWS sigue fuera del alcance técnico de esta ejecución. Si el propietario consigue un respaldo por un canal permitido, se verificará primero en aislamiento y se marcará como origen no verificado hasta completar la auditoría. El contenido accesible en GitHub y el ensayo local permiten seguir desarrollando, pero no reemplazan el historial de AWS.

Quedan como bloqueos de publicación: acceso a las tres cuentas, capacidad gratuita suficiente para todos los procesos y validación remota de seguridad/funciones. No se habilitó `apply` en IaC ni se creó un workflow de despliegue. Las pruebas y el cifrado reducen el riesgo de pérdida de la copia disponible; no garantizan pérdida cero del origen inaccesible.

## Verificaciones de esta ejecución

138 tests de backend y 8 tests Node (proxy y datos) aprobados; SDK IaC y sintaxis PowerShell correctos. El contenedor Worker actualizado se mantuvo vivo sin red con la pausa activada y registró que no consumiría trabajos ni limpieza. Se verificó además la apertura del paquete con la clave DPAPI del usuario actual y coincidencia SHA-256 del dump recuperado. El frontend no cambió en esta etapa; sus pruebas de pantallas/idiomas anteriores no son evidencia de despliegue remoto.

La compilación del contenedor detectó un aviso moderado nuevo de dependencias Identity: [GHSA-47j5-f64q-w7xc](https://github.com/advisories/GHSA-47j5-f64q-w7xc), cuya versión corregida publicada es 10.0.16. No se ha actualizado el runtime ni se considera el contenedor aprobado para exposición pública. Resolver y volver a escanear esa dependencia es un requisito adicional antes del despliegue; no se ha ignorado ni suprimido el aviso.
