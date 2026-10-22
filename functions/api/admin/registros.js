import { json, esAdmin } from "../../_lib/auth.js";

function csvCelda(v) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita inyección de fórmulas en Excel
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// GET /api/admin/registros            -> JSON
// GET /api/admin/registros?format=csv -> descarga CSV
export async function onRequestGet({ request, env }) {
  if (!(await esAdmin(request, env))) return json({ ok: false, error: "No autorizado" }, 401);

  const { results } = await env.DB.prepare(
    "SELECT id, nombre, grado, observacion, creado FROM registros ORDER BY id DESC LIMIT 5000"
  ).all();

  const url = new URL(request.url);
  if (url.searchParams.get("format") === "csv") {
    const cab = "id,nombre,grado,observacion,creado";
    const filas = results.map((r) => [r.id, r.nombre, r.grado, r.observacion, r.creado].map(csvCelda).join(","));
    return new Response("﻿" + [cab, ...filas].join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="registros.csv"',
        "Cache-Control": "no-store",
      },
    });
  }
  return json({ ok: true, registros: results });
}

// DELETE /api/admin/registros?id=123
export async function onRequestDelete({ request, env }) {
  if (!(await esAdmin(request, env))) return json({ ok: false, error: "No autorizado" }, 401);
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "ID inválido" }, 400);
  const r = await env.DB.prepare("DELETE FROM registros WHERE id = ?").bind(id).run();
  if (!r.meta?.changes) return json({ ok: false, error: "El registro ya no existe." }, 404);
  return json({ ok: true });
}
