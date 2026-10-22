// Utilidades de autenticación del administrador (sin dependencias externas).
const enc = new TextEncoder();
const COOKIE = "admin_session";
const DURACION_MS = 8 * 60 * 60 * 1000; // 8 horas

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Compara contraseñas hasheándolas primero (misma longitud, tiempo constante).
export async function passwordOk(env, intento) {
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) return false;
  const a = await hmac(env.SESSION_SECRET, "pw:" + String(intento));
  const b = await hmac(env.SESSION_SECRET, "pw:" + env.ADMIN_PASSWORD);
  return safeEqual(a, b);
}

export async function crearCookie(env) {
  const exp = Date.now() + DURACION_MS;
  const firma = await hmac(env.SESSION_SECRET, "s:" + exp);
  return `${COOKIE}=${exp}.${firma}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DURACION_MS / 1000}`;
}

export function cookieBorrar() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export async function esAdmin(request, env) {
  if (!env.SESSION_SECRET) return false;
  const header = request.headers.get("Cookie") || "";
  const par = header.split(";").map((c) => c.trim()).find((c) => c.startsWith(COOKIE + "="));
  if (!par) return false;
  const [exp, firma] = par.slice(COOKIE.length + 1).split(".");
  if (!exp || !firma || Number(exp) < Date.now()) return false;
  const esperada = await hmac(env.SESSION_SECRET, "s:" + exp);
  return safeEqual(firma, esperada);
}

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extraHeaders },
  });
}
