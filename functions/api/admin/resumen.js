import { json, esAdmin } from "../../_lib/auth.js";

// GET /api/admin/resumen — métricas de uso para el panel del administrador
export async function onRequestGet({ request, env }) {
  if (!(await esAdmin(request, env))) return json({ ok: false, error: "No autorizado" }, 401);

  const [reg, ana, ult, hoy] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM registros").first(),
    env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(filas),0) AS filas FROM analisis").first(),
    env.DB.prepare("SELECT archivo, filas, columnas, creado FROM analisis ORDER BY id DESC LIMIT 10").all(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM analisis WHERE date(creado) = date('now')").first(),
  ]);

  return json({
    ok: true,
    registros: reg.n,
    analisis: ana.n,
    filasProcesadas: ana.filas,
    analisisHoy: hoy.n,
    ultimos: ult.results,
  });
}
