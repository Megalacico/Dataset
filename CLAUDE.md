# Proyecto: DataLab — herramienta de análisis de datos CSV (Cloudflare)

Proyecto universitario (UPC). Nació de una demo en Gradio del profesor, pero ahora tiene identidad propia
("DataLab"). Debe ser una herramienta directa (sin contenido didáctico, guías ni glosarios) y no parecerse visualmente a esa demo.

## Objetivo
App web pública (sin login para usuarios) + panel de administrador oculto en `/admin`.
Mismas funciones del demo (cargar CSV, estadística, registro de datos, salir, módulo extra) y más.

## Stack
- Frontend estático en `public/` (HTML/CSS/JS puro, tema claro por defecto + oscuro con botón/sistema, navegación por pestañas superiores, Chart.js por CDN).
- Backend: Cloudflare Pages Functions en `functions/` (Workers).
- Base de datos: Cloudflare D1 (SQLite), binding `DB`.
- Secretos: `ADMIN_PASSWORD`, `SESSION_SECRET` (nunca en el código).

## Estructura
- `public/index.html`, `app.js`, `style.css`: app pública con vistas (Datos, Limpieza, Estadística, Gráficos, Modelos, Herramientas, Sugerencias); abre en Datos; navegación por `#hash`.
- `public/ml.js`: machine learning y estadística sin dependencias (regresión lineal, k-means++, árbol CART Gini/entropía, ganancia de información, Naive Bayes gaussiano/Bernoulli, PCA por Jacobi, métricas de clasificación y regresión, validación cruzada k-fold, prueba de McNemar, one-hot, resumen de boxplot, valor p de Pearson; división 70/30 con semilla fija). La UI de Modelos está en `app.js`. Pruebas en `tests/ml.test.js` (`npm test`).
- `public/admin.html`: panel admin (login, ver/buscar/eliminar registros, exportar CSV, métricas). `noindex`, sin enlaces desde la app.
- `functions/api/registro.js` (POST público; en la UI es el formulario «Sugerencias»: nombre, carrera/área y comentario), `analisis.js` (POST público, solo metadatos).
- `functions/api/admin/*`: `login`, `logout`, `registros` (GET/DELETE/CSV), `resumen`. Todos validan cookie firmada con `esAdmin`.
- `functions/_lib/auth.js`: HMAC, cookie HttpOnly/Secure/SameSite=Strict, 8 h.
- `public/datasets/vinos.csv`: dataset real (UCI Wine, CC BY 4.0), documentado en `README.md`.
- `schema.sql`: tablas `registros`, `analisis` e `intentos_login` (idempotente, `IF NOT EXISTS`).

## Decisiones de diseño
- El CSV se procesa en el navegador; al servidor solo van nombre, nº de filas y columnas.
- Todo texto de usuario se pinta con `textContent` (sin `innerHTML` con datos) para evitar XSS.
- Exportaciones CSV neutralizan fórmulas (`=`, `+`, `-`, `@`).
- Campo trampa `web` en el registro como anti-bots.
- Celdas vacías o con texto valen `NaN` en columnas numéricas (nunca 0); una columna es numérica si ≥80 % de sus valores llenos lo son.
- Si Chart.js no carga desde el CDN, la app sigue funcionando y solo los gráficos muestran un aviso.
- Números con formato `es-PE` (punto decimal); los textos fijos también usan punto. Porcentajes con un decimal (`pct`).
- Accesibilidad: pestañas con `aria-current`, tablas con scroll enfocables, carga de archivos alcanzable con Tab, confirmaciones con `<dialog>`. Las vistas que requieren datos muestran el bloque `.vacio-bloque` (clase `sin-datos`).
- Al cambiar de tema los gráficos se redibujan desde una copia de su configuración (`crearGrafico`), sin reentrenar modelos.

## Curso
Es el TB2 de UPC 1ACC0273 (Fundamentos Estadísticos de Data Science): clasificación bayesiana, PCA y teoría de la información con preprocesamiento, evaluación y análisis crítico. La comparación de clasificadores incluye variantes con PCA y la app genera conclusiones automáticas.

## Estado
Desplegado en https://bigdata-app.pages.dev (proyecto Pages `bigdata-app`, D1 `bigdata-db`).

## Siguientes pasos sugeridos
1. Seguir `README.md` para crear D1, secretos y desplegar (`wrangler pages deploy public`).
2. Probar con `public/sample.csv` todas las vistas y el flujo `/admin`.
3. Opcional: regla WAF de rate limiting o Cloudflare Access sobre `/admin*` (el login ya limita 5 fallos/15 min por IP).
4. Ideas extra: gradiente descendente, ROC/AUC, más roles, i18n.
5. Personalizar título/branding según el tema del proyecto del curso.

## Comandos
```bash
npx wrangler pages dev public --d1 DB=bigdata-db   # local (requiere .dev.vars)
npx wrangler pages deploy public --project-name=bigdata-app
```

## Convenciones
- Idioma de la UI y comentarios: español.
- Sin dependencias de build; mantener HTML/JS plano.
