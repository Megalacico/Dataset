import { json } from "../_lib/auth.js";

// POST /api/registro  (público: cualquiera puede registrar datos)
export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "JSON inválido" }, 400); }

  // Campo trampa anti-bots: si viene lleno, fingimos éxito y no guardamos.
  if (body.web) return json({ ok: true, mensaje: "Registro guardado." });

  const nombre = String(body.nombre || "").trim();
  const grado = String(body.grado || "").trim();
  const observacion = String(body.observacion || "").trim();

  if (nombre.length < 2 || nombre.length > 100) return json({ ok: false, error: "El nombre debe tener entre 2 y 100 caracteres." }, 400);
  if (grado.length < 2 || grado.length > 80) return json({ ok: false, error: "La carrera o curso debe tener entre 2 y 80 caracteres." }, 400);
  if (observacion.length > 500) return json({ ok: false, error: "El comentario no puede superar 500 caracteres." }, 400);

  try {
    await env.DB.prepare("INSERT INTO registros (nombre, grado, observacion) VALUES (?, ?, ?)")
      .bind(nombre, grado, observacion).run();
  } catch {
    return json({ ok: false, error: "No se pudo guardar el registro. Inténtalo más tarde." }, 500);
  }

  return json({ ok: true, mensaje: `¡Gracias, ${nombre}! Recibimos tu sugerencia.` });
}
