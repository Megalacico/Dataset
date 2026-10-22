# Sistema de Análisis Big Data — Cloudflare Pages + Workers + D1

App pública (cualquiera la usa) con un panel de administrador oculto en `/admin`.

## Funciones
- **Cargar CSV**: validación (filas, columnas, nulos, duplicados), vista previa con filtro, exportar.
- **Estadística real**: media, mediana, desv. est., cuartiles, mín/máx, nulos y matriz de correlación.
- **Gráficos**: histograma, barras de categorías y dispersión (Chart.js).
- **Calculadora**: suma, resta, multiplicación, división, potencia y módulo.
- **Registro de datos**: se guarda en D1 (público, con campo trampa anti-bots).
- **Salir del sistema**: limpia los datos del navegador.
- **/admin** (no enlazado, `noindex`): login con contraseña, ver/buscar/eliminar registros, exportar CSV y métricas de uso.

El CSV se procesa **en el navegador**; al servidor solo llegan metadatos (nombre, nº de filas y columnas).

## Despliegue (una sola vez)
Requisitos: Node 18+ y una cuenta de Cloudflare (gratis).

```bash
cd bigdata-cloudflare
npx wrangler login

# 1) Base de datos
npx wrangler d1 create bigdata-db
#   -> copia el "database_id" que imprime y pégalo en wrangler.toml
npx wrangler d1 execute bigdata-db --remote --file=schema.sql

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
- Recomendado: en Cloudflare → Security → WAF, crea una regla de *Rate limiting* para `/api/admin/login`.
- Opcional: protege `/admin*` y `/api/admin/*` con **Cloudflare Access** (gratis hasta 50 usuarios) para una segunda capa.

## Estructura
```
public/            frontend estático (index, admin, app.js, style.css)
functions/api/     Workers (Pages Functions): registro, analisis, admin/*
functions/_lib/    autenticación compartida
schema.sql         tablas D1
wrangler.toml      configuración
```
