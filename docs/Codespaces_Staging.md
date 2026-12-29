# Progress — staging temporal en GitHub Codespaces

Estado (2026-12-15): staging privado reactivado; cuentas sintéticas A/B creadas y autenticadas. La ronda API inicial guardada aprobó 54/54 controles y la ronda de análisis, confirmación, matches e historial aprobó 30/30. Los seis análisis terminaron en Completed. Pendientes: OAuth real GitHub A/B y revisión visual autenticada ES/EN/movimientos. No equivale a autorización de producción. Supabase mantiene el esquema existente y sus permisos; no se ejecutaron migraciones, pagos ni operaciones en AWS.

Entorno creado el 2026-12-10 desde el commit `14da700`: **psychic-computing-machine-5g6xrgq5r74v2vpgv**, US East, 2-core/8 GB/32 GB de disco asignado (la cuota mensual gratuita de almacenamiento es independiente de esa capacidad). Editor: https://psychic-computing-machine-5g6xrgq5r74v2vpgv.github.dev/. Aplicación: https://psychic-computing-machine-5g6xrgq5r74v2vpgv-8080.app.github.dev/. Puerto 8080 privado y servicios activos durante la validación del 15 de diciembre. El presupuesto existente de Codespaces sigue en US$0 con gasto adicional bloqueado; no se modificó.

Verificación local final: tres imágenes Docker compiladas; runtime API/Worker 10.0.16; 144 pruebas backend y 19 frontend; lint/build; catálogo ES/EN (1433 aliases); 7 pruebas de configuración privada; resolución Compose; gateway nginx real con upstream sintético y rechazo de Host/cabeceras falsificadas. Auditorías NuGet y npm: cero vulnerabilidades reportadas. No equivale a recorridos alojados A/B.

## 1. Acceso y cuota gratuita

### Reanudación y aceptación API del 2026-12-15

#### Sincronización privada posterior de Test A

El propietario cambió únicamente `PROGRESS_TEST_A_PASSWORD` en Codespaces y autorizó sincronizar la cuenta existente sin perder sus datos. Se recargó Codespaces para tomar el secret más reciente y se ejecutó `bash infra/codespaces/staging.sh sync-test-a-password` mediante un contenedor efímero de API, sin publicar una ruta de administración ni pasar la contraseña como argumento.

- La operación solo admite `progress-test-a@example.test`, exige Staging/Codespaces/datos sintéticos y confirmación explícita. No crea ni elimina cuentas y no altera el aprovisionamiento normal `seed-accounts`, que continúa rechazando contraseñas diferentes de cuentas existentes.
- Usa Identity para validar y hashear la contraseña y recuperar, si existe, un bloqueo de Test A por intentos fallidos. Un cambio efectivo de contraseña invalida sus sesiones anteriores mediante el security stamp; no se desactiva ninguna protección global.
- Antes de confirmar la transacción compara perfil, currículums/extracciones, ofertas, análisis, matches y evidencia de A, además de la identidad de B. Si cambia el contenido protegido, revierte la operación. Archivos Storage y filas de prueba no se borran ni se recrean.
- Pruebas locales: 7/7 de cuentas sintéticas, incluyendo rechazo de producción/contextos inseguros, cambio de A conservando perfil/archivo y B, idempotencia, desbloqueo y reversión por contraseña inválida; 7/7 de configuración privada. El script Python también compiló correctamente.
- Sincronización real terminada con salida 0. Verificación posterior 18/18: login con los secrets privados A/B, perfiles, IDs de currículums/ofertas/evaluaciones/matches conservados, los cuatro archivos PDF/DOCX idénticos byte a byte y rechazo de matches ajenos. Informe privado: `~/.local/share/progress-staging/test-a-password-sync.json`, permisos 600, sin contraseñas, cookies ni tokens.
- No se imprimieron credenciales, no se amplió acceso, no se contrataron planes y no se tocó producción. El login queda listo para que el propietario introduzca en privado el secret nuevo de A.

#### Verificaciones de la ronda A/B

- Se recuperó `~/.local/share/progress-staging/acceptance.json`: fase `prepare` 54/54 aprobada, sin fallos, con dos currículums por cuenta. No se repitió la creación de cuentas ni de archivos/ofertas.
- Las contraseñas A/B ya habían superado longitud de 16 caracteres, complejidad, una sola línea y distinción. El aprovisionador confirmó las dos cuentas en la sesión anterior, sin restablecer contraseñas existentes. El inicio de sesión A/B se volvió a verificar en esta sesión.
- Se recrearon solo los cuatro contenedores de ejecución para recuperar Docker tras el reinicio del Codespace. Se conservaron imágenes, volúmenes, datos de Supabase y el informe privado. Worker habilitado para el conjunto sintético existente, con registro público deshabilitado.
- Seis análisis en Completed: dos ofertas, dos PDF y dos DOCX. La oferta A terminó en su segundo intento; los otros cinco en el primero. Todos finalizaron sin error residual. La revisión API confirmó extracciones y requisitos; se generó un match por cuenta.
- Fase `review`: 30/30 controles aprobados. Incluye cookies Secure/HttpOnly, acceso a análisis propios, extracción/confirmación PDF y DOCX, requisitos, generación de match, rechazo del match ajeno y contenido positivo de los historiales de evaluaciones/matches sin registros de la otra cuenta.
- Resultado combinado: 84/84 controles API de estas dos rondas. No es el porcentaje de preparación productiva de la Fase 9: faltan OAuth real, UI autenticada, pruebas de carga y el resto de criterios del roadmap.
- El 403 anterior corresponde únicamente a GET `/v1/models`: falta `api.model.read`. POST `/v1/responses` con la misma clave y `gpt-6-luna` devolvió HTTP 200/completed (prueba sintética anterior: 13 tokens de entrada, 31 de salida). Las seis extracciones reales del Worker acreditan ahora la integración de análisis. No se ampliaron permisos de OpenAI ni se contrató un plan; el uso de su API existente se factura aparte.
- No se conectaron instalaciones GitHub mediante atajos ni se simuló OAuth en la base. Los listados de repositorios permanecen protegidos mientras la cuenta no esté conectada; la autorización real de `mausalinass/proofpath-test-a` y `locomaurcios/proofpath-test-b` y el rechazo de instalación ajena siguen pendientes.
- El frontend privado carga en español. Para cerrar revisión visual ES/EN/movimientos y OAuth se requiere iniciar sesión en el navegador con las cuentas sintéticas. Las pruebas HTTP usan el salto local del gateway y no sustituyen la revisión de cookies/HTTPS en navegador.
- Sin migraciones, cambios de plan/presupuesto, pagos, producción, datos reales ni borrado de volúmenes. Los controles del 11 de diciembre que siguen abajo son históricos y quedan complementados por esta actualización.

### Comprobación remota del 2026-12-11

- Los once secretos esperados están presentes en el entorno; el PEM usa `PROGRESS_GITHUB_PRIVATE_KEY_PEM` y el nombre abreviado ya no aparece en GitHub. No se imprimieron valores privados.
- Presupuesto de Codespaces existente: US$0, gasto adicional bloqueado. Sin contratación ni cambios de facturación.
- Siete pruebas Python de configuración aprobadas; imágenes API/Worker/web construidas. Se corrigió la raíz de resolución Compose en los comandos normales y en el aprovisionador sintético.
- API, Worker pausado, web y ClamAV activos; cero reinicios/OOM en la comprobación. PostgreSQL readiness saludable. Memoria aproximada inicial: API 102 MiB, Worker 21 MiB, ClamAV 962 MiB, web 10 MiB; disco 5.5 GiB utilizados y 25 GiB disponibles. No acredita capacidad bajo carga.
- Gateway privado: frontend HTTP 200; permite el Host canónico y `localhost` reescrito por el túnel, rechaza un Host ajeno y conserva las cabeceras canónicas hacia API. Se ajustó el tamaño del mapa nginx para el dominio largo. Puerto 8080 permanece privado y ligado a loopback; ningún servicio interno se hizo público.
- Portada y pantalla de acceso renderizadas en español. Configuración requiere autenticación: aún no se verificó allí el cambio ES/EN ni el recorrido completo con movimientos.
- Storage de Supabase autenticado HTTP 200 para los metadatos del bucket privado. ClamAV aceptó un flujo sintético limpio y rechazó el flujo de prueba EICAR. Escritura/lectura de documentos vía API pendientes.
- Sin sesión, perfil y listado de currículums responden 401. El endpoint CSRF devuelve cookies Secure/HttpOnly y cabeceras CSP/HSTS/nosniff. La comprobación interna envió cabeceras de proxy falsas sin perder las protecciones. El aislamiento A/B aún no está probado en este despliegue.
- Firma PEM válida y GitHub `/app` HTTP 200 con slug coincidente. Homepage/Setup/callback de la App de staging actualizados a Codespaces; callback localhost conservado y permisos sin ampliar. El client secret OAuth sigue pendiente de una autorización completa.
- OpenAI `/v1/models` respondió 403 con referencia a permisos de consulta de modelos. No acredita clave inválida ni fallo de Responses; no se ejecutaron generaciones ni se validó disponibilidad del modelo configurado.
- Test A/B: secretos distintos, en una sola línea, de al menos 12 caracteres, pero ambos carecen de símbolo y al menos uno tiene menos de 16 caracteres. No se ejecutó `seed-accounts` ni se habilitó el Worker. El usuario debe corregirlos en privado (16+ caracteres, mayúscula, minúscula, número y símbolo), reiniciar Codespaces y continuar.
- Sin producción, pagos, cambios de plan, migraciones, importación de AWS ni borrado de datos/volúmenes.

1. Inicia sesión en https://github.com con **mausalinass**, propietario de ProofPath, no con la cuenta sintética B.
2. Consulta https://github.com/settings/billing y la cuota de Codespaces. GitHub Free personal incluye 120 core-hours (aproximadamente 60 horas de una máquina de 2 núcleos) y 15 GB-mes de almacenamiento. Comprueba el saldo real de tu cuenta antes de crear el entorno. No añadas tarjeta ni habilites gasto adicional. Si ya existe un método de pago, confirma que Codespaces tiene un presupuesto que bloquea el uso adicional; no basta con una alerta.
3. Una vez publicada esta preparación en su rama, abre https://github.com/mausalinass/ProofPath y selecciona la rama **staging-portable-preparation**. Code > Codespaces > menú > New with options. Selecciona la configuración Progress, máquina **2-core / 8 GB**, y, si se ofrece, **US East** para las pruebas dirigidas a Louisville. No selecciones un plan o una máquina de pago fuera de la cuota.
4. No hay autoarranque: crear el entorno consume cuota de cómputo mientras esté activo. El almacenamiento también cuenta mientras esté detenido. Si la cuota de almacenamiento disponible no alcanza para las imágenes, detente sin activar facturación.

Fuentes: [cuotas](https://docs.github.com/en/billing/reference/product-usage-included), [uso incluido](https://docs.github.com/en/codespaces/troubleshooting/troubleshooting-included-usage).

## 2. Secretos privados — nunca en el chat, Git, VITE_* ni capturas

Preferido: Settings de tu cuenta GitHub > Codespaces > Secrets > New secret (https://github.com/settings/codespaces). Autoriza únicamente el repositorio ProofPath. Estos secretos son para **Codespaces**, no Actions ni Dependabot. Reinicia el Codespace después de añadirlos. Alternativa: el comando configure solicita valores con entrada oculta en su terminal privada.

| Nombre | Valor que introduces tú |
|---|---|
| `PROGRESS_DB_API_PASSWORD` | Contraseña existente de `progress_api` en Supabase |
| `PROGRESS_DB_WORKER_PASSWORD` | Contraseña distinta de `progress_worker` |
| `PROGRESS_SUPABASE_SECRET_KEY` | Clave secreta del servidor del proyecto staging (`sb_secret_…` o service-role legacy), nunca anon/publishable |
| `PROGRESS_OPENAI_API_KEY` | Clave del proyecto OpenAI de pruebas; su consumo se factura aparte |
| `PROGRESS_GITHUB_APP_ID` | ID de la App GitHub de **staging** |
| `PROGRESS_GITHUB_APP_SLUG` | Slug de esa App |
| `PROGRESS_GITHUB_CLIENT_ID` | OAuth client ID de esa App |
| `PROGRESS_GITHUB_CLIENT_SECRET` | OAuth client secret de esa App |
| `PROGRESS_GITHUB_PRIVATE_KEY_PEM` | PEM completo existente de esa App (multilínea o con `\n`) |
| `PROGRESS_TEST_A_PASSWORD` | Contraseña fuerte nueva para la cuenta sintética A, mínimo 12 caracteres y política Identity |
| `PROGRESS_TEST_B_PASSWORD` | Contraseña fuerte diferente para B |

No se pueden recuperar contraseñas desde Supabase. No cambies la contraseña de postgres ni des privilegios administrativos a los usuarios runtime. API y Worker usan su propia conexión de sesión 5432 con VerifyFull y CA fijada por hash; no el pooler transaccional 6543. El dominio del pooler contiene `aws` por la infraestructura interna de Supabase y no reactiva tu cuenta AWS.

`configure.py` guarda archivos privados fuera del repositorio en `~/.local/share/progress-staging/runtime` (directorio 700, secretos 600); Docker los utiliza al arrancar. No guardes esa carpeta en copias compartidas. El secreto Storage es potente: permanece solo en API/Worker y se mantiene el bucket privado; el acceso de cada candidato sigue pasando por la autorización del backend.

## 3. Preparar y arrancar

En la terminal del Codespace, en la raíz del repositorio:

```bash
bash infra/codespaces/staging.sh configure
bash infra/codespaces/staging.sh build
bash infra/codespaces/staging.sh start
bash infra/codespaces/staging.sh check
```

No uses `docker compose config` sin `--quiet`: podría imprimir secretos. No uses `set -x`. Build es secuencial para limitar RAM. ClamAV tiene 4 GiB; API y Worker tienen 768 MiB cada uno. Son límites iniciales de staging pendientes de medición con documentos válidos/límite de 10 MiB. Si hay OOM, no se debe desactivar antivirus ni cambiar a una máquina que exceda la cuota sin revisar.

El único puerto reenviado es **8080 privado**: frontend compilado, API bajo `/api/`, mismo origen HTTPS, cookies Secure y CSRF. PostgreSQL, API directa y ClamAV no publican puertos. Nginx descarta cabeceras de proxy recibidas y establece las del único ingreso. La limitación por IP puede agrupar usuarios detrás del proxy de Codespaces; no es una configuración de escala productiva.

No se migran/importan datos, no se inicia ningún proceso contra AWS ni se crean cuentas automáticamente. **Worker permanece pausado** al principio; readiness de DB no acredita análisis funcionando.

## 4. GitHub y cuentas A/B

`configure` muestra la URL exacta. En la App de STAGING del propietario, revisa y configura:

- Homepage y Setup URL: `https://NOMBRE-8080.app.github.dev/onboarding/github` (Homepage también puede usar la raíz).
- OAuth callback: `https://NOMBRE-8080.app.github.dev/api/v1/github/callback`.
- Conserva los permisos read-only y las instalaciones sintéticas `mausalinass/proofpath-test-a` y `locomaurcios/proofpath-test-b`.
- No cambies ninguna App de producción. Los cambios de acceso/URL se revisan antes de guardarlos. Este documento no los aplica automáticamente.
- Si eliminas y recreas el Codespace cambia el nombre/URL: vuelve a configure y revisa callbacks. No elimines el entorno durante una prueba activa.

Desde la terminal privada:

```bash
bash infra/codespaces/staging.sh seed-accounts
bash infra/codespaces/staging.sh enable-synthetic-processing
bash infra/codespaces/staging.sh check
```

El comando crea únicamente `progress-test-a@example.test` y `progress-test-b@example.test`, con el aprovisionador ya existente. No restablece contraseñas existentes y rechaza credenciales diferentes para una cuenta ya creada. La API no permite registro público. Los secretos de contraseñas de prueba solo se pasan al contenedor efímero, no al servicio API/Worker permanente.

Para sincronizar una contraseña olvidada de una cuenta sintética existente, actualiza primero únicamente su secret privado, reinicia el Codespace para recibir el valor nuevo y usa `bash infra/codespaces/staging.sh sync-test-a-password` o `bash infra/codespaces/staging.sh sync-test-b-password`. Cada comando limita el destino a la dirección fija de esa cuenta, exige staging sintético en Codespaces, verifica que la contraseña sea distinta de la otra cuenta y preserva sus datos dentro de una transacción. No crea usuarios ni cambia la otra cuenta. La contraseña nueva debe tener 16–256 caracteres en una sola línea y cumplir la política Identity; no se imprime. El cambio invalida las sesiones anteriores de la cuenta recuperada.

El puerto privado requiere la sesión del propietario de Codespaces. Para comparar usuarios **de Progress** A/B se usan sesiones de aplicación distintas, pero para autorizar las instalaciones GitHub se necesitan los titulares correctos. La segunda cuenta GitHub puede no tener acceso al puerto privado: para un recorrido externo con B hará falta revisar una compartición autorizada o una apertura temporal del único puerto 8080. **Esta preparación no hace público ningún puerto.** No afirmar validación OAuth B hasta resolver ese acceso y comprobar la instalación ajena rechazada.

## 5. Aceptación pendiente en el entorno real

- Readiness + cookies Secure/HttpOnly/SameSite + CSRF + rechazo de cabeceras Host/proxy falsificadas.
- Roles API/Worker, RLS y aislamiento HTTP A/B en perfil, repositorios, currículums, evaluaciones e historial/matches.
- Subir PDF/DOCX sintéticos válidos y cerca del límite, rechazar inválidos y EICAR, comprobar revisión/confirmación y análisis terminado por Worker.
- OAuth propio A/B y rechazo de instalación ajena, análisis de repositorios y revocación controlada.
- Extracción de oferta, match y recuperación del historial, español por defecto/inglés y movimientos.
- Medir memoria/disco y cuota remanente; comprobar contenedores sin reinicios/OOM. No se garantiza 24/7.
- Correo de recuperación/verificación permanece desactivado como en staging previo. Requiere remitente probado para habilitarlo; la funcionalidad no se elimina del código.

## 6. Detener sin perder los datos de Supabase

```bash
bash infra/codespaces/staging.sh stop
```

Después, en https://github.com/codespaces, menú del Codespace > **Stop codespace**. Detener solo los contenedores no detiene el cobro de cuota de cómputo del Codespace. No usar `down -v`, prune, borrado de volúmenes ni comandos de eliminación de Supabase. Los datos persistentes siguen en Supabase; el almacenamiento del Codespace consume cuota mientras exista. Antes de borrarlo o de su eliminación por retención, conserva los cambios en Git y los secretos en un gestor privado. Es staging temporal, no alojamiento de producción.
