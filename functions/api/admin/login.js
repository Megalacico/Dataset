import { json, passwordOk, crearCookie } from "../../_lib/auth.js";

const MAX_INTENTOS = 5;    // fallos permitidos por IP...
const VENTANA_MIN = 15;    // ...en esta cantidad de minutos

// Cuenta los fallos recientes de la IP. Si la tabla aún no existe, no bloquea (devuelve 0).
async function fallosRecientes(env, ip) {
  try {
    const r = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM intentos_login WHERE ip = ? AND creado > datetime('now', ?)"
    ).bind(ip, `-${VENTANA_MIN} minutes`).first();
    return r?.n || 0;
  } catch {
    return 0;
  }
}

async function registrarFallo(env, ip) {
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO intentos_login (ip) VALUES (?)").bind(ip),
      env.DB.prepare("DELETE FROM intentos_login WHERE creado < datetime('now', '-1 day')"),
    ]);
  } catch { /* tabla inexistente: se ignora */ }
}

// POST /api/admin/login
export async function onRequestPost({ request, env }) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if ((await fallosRecientes(env, ip)) >= MAX_INTENTOS) {
    return json({ ok: false, error: `Demasiados intentos. Espera ${VENTANA_MIN} minutos e inténtalo de nuevo.` }, 429);
  }

  let body = {};
  try { body = await request.json(); } catch { /* vacío */ }

  const ok = await passwordOk(env, body.password || "");
  if (!ok) {
    await registrarFallo(env, ip);
    await new Promise((r) => setTimeout(r, 800)); // frena fuerza bruta
    return json({ ok: false, error: "Credenciales incorrectas." }, 401);
  }
  try { await env.DB.prepare("DELETE FROM intentos_login WHERE ip = ?").bind(ip).run(); } catch { /* ignorar */ }
  return json({ ok: true }, 200, { "Set-Cookie": await crearCookie(env) });
}
