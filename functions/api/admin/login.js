import { json, passwordOk, crearCookie } from "../../_lib/auth.js";

// POST /api/admin/login
export async function onRequestPost({ request, env }) {
  let body = {};
  try { body = await request.json(); } catch { /* vacío */ }

  const ok = await passwordOk(env, body.password || "");
  if (!ok) {
    await new Promise((r) => setTimeout(r, 800)); // frena fuerza bruta
    return json({ ok: false, error: "Credenciales incorrectas." }, 401);
  }
  return json({ ok: true }, 200, { "Set-Cookie": await crearCookie(env) });
}
