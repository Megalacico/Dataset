import { json } from "../_lib/auth.js";

// POST /api/analisis  (público) — guarda SOLO metadatos (nombre, filas, columnas), nunca el contenido del CSV.
export async function onRequestPost({ request, env }) {
  try {
    const b = await request.json();
    const archivo = String(b.archivo || "").slice(0, 120);
    const filas = Math.max(0, Math.min(Number(b.filas) || 0, 1e9));
    const columnas = Math.max(0, Math.min(Number(b.columnas) || 0, 1e6));
    await env.DB.prepare("INSERT INTO analisis (archivo, filas, columnas) VALUES (?, ?, ?)")
      .bind(archivo, filas, columnas).run();
    return json({ ok: true });
  } catch {
    return json({ ok: false }, 400);
  }
}
