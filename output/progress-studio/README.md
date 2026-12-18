# Progress — Estudio de pantallas

Propuesta aislada, sin cambios en la aplicación, AWS, OAuth ni datos reales. Abrir index.html o servir esta carpeta. La tipografía Manrope usa Google Fonts con fallback Arial. El logo proviene de la imagen aportada por el propietario, sin redibujar su forma.

## Mezcla visual

- Capturas de empleo: tipografía sans serif de alta presencia, blanco ligeramente cálido, tarjeta Bento de borde fino, radio 24px y sombra difusa en capas ilustradas. Verde reservado para acciones y progreso, texto secundario de contraste legible. Se retiran de esta propuesta los contornos gruesos y sombras negras duras del Collage anterior.
- Video: transiciones al navegar, capas flotantes y un recorrido que se revela con scroll. La inclinación de toda la página del video se interpreta como presentación, no interacción que deba copiarse. No hay cambios automáticos de pantalla ni desplazamiento forzado. Se respeta prefers-reduced-motion.
- Logo: símbolo y nombre originales negros, proporciones conservadas. La presentación recorta solo el margen blanco mediante CSS.
- Identidad propia: currículum, proyectos y oportunidad como tres estaciones del camino. No se copian testimonios, logos de clientes, precios o estadísticas de la referencia.

## Pantallas y propósito

1. Inicio público: entender Progress y comenzar un perfil.
2. Acceso: entrar con correo y contraseña.
3. Registro: crear cuenta y aceptar privacidad.
4. Recuperación: solicitar enlace.
5. Nueva contraseña: completar recuperación.
6. Verificar correo: continuar la confirmación de cuenta.
7. Mi espacio: recuperar la siguiente acción, evidencia conectada, ofertas y plan.
8. Oportunidades: buscar y filtrar solo ofertas guardadas.
9. Agregar oferta: descripción requerida; URL como referencia, sin extracción web prometida.
10. Match y requisitos: fortalezas, Missing/Uncertain/NotEvaluated, fuentes y decisiones. El bloque de revisión de requisitos se expone en el estudio para revisar ambos momentos del flujo; en producción será previo al cálculo.
11. Mis evidencias: entrada unificada a currículum y GitHub.
12. Currículum: seleccionar archivo, revisar hechos y versiones.
13. GitHub: seleccionar/quitar repositorios y gestionar instalación.
14. Perfil: datos profesionales y acceso al historial.
15. Historial: evaluaciones y versiones, con filtros.
16. Configuración: idioma, movimiento y controles de acceso/datos.
17. Privacidad: resumen informativo para revisión del texto definitivo.

## Interacciones y límites

Menú superior de estudio y navegación por hash. Filtros de oportunidades e historial, búsqueda de ofertas, selección local de archivo, eliminación de repositorio solo del DOM, recorrido con scroll y vista de estados vacío/carga/error. Formularios y mensajes son simulaciones sin persistencia. Selector de idioma ilustra el control, no implementa traducción. Las fechas, personas, oportunidades, puntaje 72 y evidencias son sintéticos. No hay datos de la cuenta del usuario. Acciones sensibles no tienen efecto real.

El camino se revela al hacer scroll. Las tarjetas flotan suavemente de forma continua. No se anima el texto de datos mientras el usuario trabaja.

## Revisión

17 pantallas recorridas a 1440 y 390 px, sin errores JavaScript ni overflow horizontal detectados. Capturas desktop.png, home.png y mobile.png para revisión. Es una propuesta de pantallas, no una validación de integración con backend o staging. Requiere aprobación antes de integrarse a la aplicación.
