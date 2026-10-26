# DataLab — herramienta de análisis de datos CSV (Cloudflare Pages + Workers + D1)

Herramienta web pública para cargar, limpiar, analizar y graficar CSV, con un panel de administrador oculto en `/admin`.

En producción: https://bigdata-app.pages.dev

## Funciones
- **Cargar CSV**: validación (filas, columnas, nulos, duplicados), botones de datos de ejemplo y del dataset real de vinos (ver abajo), vista previa paginada con filtro y orden por columna, exportar.
- **Limpieza**: quitar duplicados o filas con vacíos, rellenar vacíos (media, mediana, moda o valor), quitar valores atípicos (IQR), renombrar/eliminar columnas, mayúsculas/minúsculas, historial con deshacer.
- **Estadística real**: media, mediana, desv. est., cuartiles, mín/máx, nulos, perfil de todas las columnas (tipo, únicos, moda), matriz de correlación con significancia (valor p de la prueba t de Pearson).
- **Gráficos**: histograma, barras, pastel, líneas, dispersión con recta de tendencia y R², y diagrama de caja (boxplot) opcionalmente agrupado por una categoría (Chart.js), descarga en PNG.
- **Modelos (machine learning en el navegador)**, todos con división 70/30 (semilla 42) y entradas numéricas o de texto (one-hot):
  - Regresión lineal: ecuación, R²/MAE/RMSE sobre los datos de prueba y R² de entrenamiento.
  - Árbol de decisión (criterio Gini o entropía) y Naive Bayes (gaussiano/Bernoulli): exactitud, precision/recall/F1 por clase, promedios macro y ponderado, matriz de confusión, reglas o parámetros por clase, entropía del objetivo y ganancia de información por variable.
  - Comparar clasificadores: árbol Gini, árbol entropía y Naive Bayes, cada uno con las variables originales y con PCA como preprocesamiento (componentes que explican ≥ 90 % de la varianza, ajustado solo con entrenamiento), más la clase mayoritaria como referencia, con las mismas filas de prueba.
  - En la comparación: validación cruzada de 5 particiones (F1 macro medio ± desviación; el mejor modelo se elige con ella) y prueba de McNemar (binomial exacta) entre el mejor modelo y cada uno de los demás en las filas de prueba.
  - Árbol: curva sesgo-varianza (error de entrenamiento y de validación cruzada para profundidades 1 a 10).
  - Predecir una fila nueva con el último árbol o Naive Bayes (este último con la probabilidad de cada clase).
  - Exportar los resultados de cualquier modelo (KPIs, tablas y conclusiones) a CSV, o imprimirlos / guardarlos como PDF.
  - Conclusiones automáticas en clasificadores y PCA: mejora frente a la referencia, sobreajuste (entrenamiento vs. prueba), efecto de PCA, clase más difícil, variable más informativa y aviso si hay pocas filas de prueba.
  - K-means (opción de añadir la columna `grupo`) y PCA (autovalores, varianza explicada, cargas, gráfico de sedimentación y proyección PC1/PC2).
- **Herramientas**: estadística rápida de una lista de números y calculadora.
- **Sugerencias**: formulario guardado en D1 (con campo trampa anti-bots).
- **Borrar datos**: quita el dataset cargado del navegador. Tema claro/oscuro.
- **/admin** (no enlazado, `noindex`): login con contraseña, ver/buscar/eliminar registros, exportar CSV y métricas de uso.

El CSV se procesa **en el navegador**; al servidor solo llegan metadatos (nombre, nº de filas y columnas).

## Dataset real: vinos (`public/datasets/vinos.csv`)
- **Fuente**: Aeberhard, S. y Forina, M. (1992). *Wine* [Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C5PC7J — licencia CC BY 4.0.
- **Contenido**: 178 vinos de una misma región de Italia, de tres cultivares (59, 71 y 48 filas), sin valores vacíos.
- **Objetivo**: `cultivar` (Cultivar 1, 2 o 3).
- **Variables (13, numéricas)**: `alcohol`, `acido_malico`, `ceniza`, `alcalinidad_ceniza`, `magnesio`, `fenoles_totales`, `flavonoides`, `fenoles_no_flavonoides`, `proantocianinas`, `intensidad_color`, `matiz`, `od280_od315` (absorbancia de vinos diluidos) y `prolina`.
- **Cambios respecto al original**: encabezados en español y la clase escrita como texto («Cultivar N»); los valores no se modificaron.

## Despliegue (una sola vez)
Requisitos: Node 18+ y una cuenta de Cloudflare (gratis).

```bash
cd bigdata-cloudflare
npx wrangler login

# 1) Base de datos
npx wrangler d1 create bigdata-db
#   -> copia el "database_id" que imprime y pégalo en wrangler.toml
npx wrangler d1 execute bigdata-db --remote --file=schema.sql   # se puede repetir sin perder datos

# 2) Proyecto de Pages
npx wrangler pages project create bigdata-app --production-branch=main

# 3) Secretos del admin (te pedirá el valor)
npx wrangler pages secret put ADMIN_PASSWORD --project-name=bigdata-app
npx wrangler pages secret put SESSION_SECRET --project-name=bigdata-app   # cadena larga y aleatoria

# 4) Publicar
npx wrangler pages deploy public --project-name=bigdata-app
```

Quedará en `https://bigdata-app.pages.dev` (y el panel en `/admin`).

> Si `bigdata-app` ya está tomado, cambia el nombre en los comandos y en `wrangler.toml`.
> Tras agregar secretos o la base D1 en el panel de Cloudflare, vuelve a ejecutar el paso 4.

## Pruebas
```bash
npm test     # pruebas de public/ml.js con node:test (sin dependencias)
```

## Probar en local
```bash
cp .dev.vars.example .dev.vars        # edita las claves
npx wrangler d1 execute bigdata-db --local --file=schema.sql
npx wrangler pages dev public --d1 DB=bigdata-db
```
Nota: en local la cookie `Secure` solo funciona en `http://localhost` en navegadores modernos; si no inicia sesión, prueba directamente en `pages.dev`.

## Seguridad
- Contraseña y secreto de sesión viven en **secretos de Cloudflare**, nunca en el código.
- Sesión por cookie `HttpOnly + Secure + SameSite=Strict` firmada (HMAC), 8 h de duración.
- Todo el texto se pinta con `textContent` (sin XSS) y el export CSV neutraliza fórmulas.
- El login bloquea una IP tras 5 intentos fallidos en 15 minutos (tabla `intentos_login` en D1).
- Recomendado además: en Cloudflare → Security → WAF, crea una regla de *Rate limiting* para `/api/admin/login`.
- Opcional: protege `/admin*` y `/api/admin/*` con **Cloudflare Access** (gratis hasta 50 usuarios) para una segunda capa.

## Estructura
```
public/            frontend estático (index, admin, app.js, style.css)
functions/api/     Workers (Pages Functions): registro, analisis, admin/*
functions/_lib/    autenticación compartida
schema.sql         tablas D1
wrangler.toml      configuración
```
