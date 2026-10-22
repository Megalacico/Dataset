import { json, cookieBorrar } from "../../_lib/auth.js";

// POST /api/admin/logout
export async function onRequestPost() {
  return json({ ok: true }, 200, { "Set-Cookie": cookieBorrar() });
}
