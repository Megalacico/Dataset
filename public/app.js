"use strict";
const $ = (id) => document.getElementById(id);
const POR_PAGINA = 50;
const MAX_HISTORIAL = 20;
const estado = {
  cab: [], filas: [], nombre: "", numericas: [], stats: [], archivo: null, grafico: null,
  historial: [], orden: { col: -1, asc: true }, pagina: 0,
};

/* ---------- Navegación ---------- */
const vistas = ["datos", "limpieza", "stats", "graficos", "modelos", "herramientas", "sugerencias"];
function ir(v) {
  if (!vistas.includes(v)) v = "datos";
  vistas.forEach((x) => $("view-" + x).classList.toggle("oculto", x !== v));
  document.querySelectorAll(".nav[data-view]").forEach((b) => b.classList.toggle("activo", b.dataset.view === v));
  if (location.hash !== "#" + v) history.replaceState(null, "", v === "datos" ? location.pathname : "#" + v);
  window.scrollTo({ top: 0 });
}
document.querySelectorAll(".nav[data-view]").forEach((b) => b.addEventListener("click", () => ir(b.dataset.view)));
// Enlaces internos (botones y <a data-ir>)
document.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-ir]");
  if (!el) return;
  ev.preventDefault();
  ir(el.dataset.ir);
});
$("btnBorrar").addEventListener("click", () => {
  if (!confirm("¿Quitar los datos cargados de esta página? Los cambios no exportados se perderán.")) return;
  limpiar();
  aviso("Se borraron los datos de este navegador.");
  ir("datos");
});

/* ---------- Tema claro/oscuro ---------- */
const temaActual = () => document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
$("btnTema").addEventListener("click", () => {
  const t = temaActual() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("tema", t); } catch { /* sin almacenamiento */ }
  if (estado.grafico) $("btnGraficar").click(); // redibuja con los colores del tema
  if (modeloGrafico && !$("mRes").classList.contains("oculto")) $("btnEntrenar").click();
});

/* ---------- Utilidades ---------- */
function celda(tag, texto, clase) {
  const e = document.createElement(tag);
  e.textContent = texto ?? "";
  if (clase) e.className = clase;
  return e;
}
function fila(tag, valores, claseNum) {
  const tr = document.createElement("tr");
  valores.forEach((v) => tr.append(celda(tag, typeof v === "number" ? fmt(v) : v, typeof v === "number" ? claseNum : "")));
  return tr;
}
function fmt(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  if (!Number.isFinite(n)) return String(n);
  return Math.abs(n) >= 1e9 || (Math.abs(n) < 1e-3 && n !== 0) ? n.toExponential(3) : (+n.toFixed(4)).toLocaleString("es-PE");
}
const num = (n) => n.toLocaleString("es-PE");
function csvCelda(v) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s))) s = "'" + s; // evita inyección de fórmulas
  return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function descargarBlob(nombre, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function descargar(nombre, filas) {
  descargarBlob(nombre, new Blob(["﻿" + filas.map((f) => f.map(csvCelda).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
}
let toastTimer;
function aviso(texto) {
  const t = $("toast");
  t.textContent = texto;
  t.classList.remove("oculto");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("oculto"), 3000);
}
function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
// Mín/máx sin spread (Math.min(...v) revienta la pila con cientos de miles de valores)
function extremos(v) {
  let min = Infinity, max = -Infinity;
  for (const x of v) { if (x < min) min = x; if (x > max) max = x; }
  return [min, max];
}
const baseNombre = (n) => n.replace(/\.[^.]+$/, "") || "datos";

function limpiar() {
  Object.assign(estado, { cab: [], filas: [], nombre: "", numericas: [], stats: [], archivo: null, historial: [], orden: { col: -1, asc: true }, pagina: 0 });
  if (estado.grafico) { estado.grafico.destroy(); estado.grafico = null; }
  $("archivo").value = "";
  $("buscar").value = "";
  const b = document.createElement("b"); b.textContent = "Elige un archivo CSV";
  $("dropTexto").replaceChildren(b, " o arrástralo aquí");
  $("btnProcesar").disabled = true;
  $("validacion").textContent = "Aún no se ha procesado ningún archivo.";
  $("gMsg").textContent = "Primero carga un archivo en Datos.";
  ["gX", "gY", "lCol"].forEach((id) => $(id).replaceChildren());
  renderTodo();
}

/* ---------- Parser CSV ---------- */
function detectarSeparador(texto) {
  // Cuenta separadores en las primeras líneas, fuera de comillas, y elige el más constante.
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
  let mejor = ",", puntaje = 0;
  for (const c of [",", ";", "\t", "|"]) {
    const cuentas = lineas.map((l) => l.replace(/"[^"]*"/g, "").split(c).length - 1);
    const minimo = Math.min(...cuentas);
    if (minimo > puntaje) { mejor = c; puntaje = minimo; }
  }
  return mejor;
}
function parseCSV(texto) {
  if (texto.charCodeAt(0) === 0xfeff) texto = texto.slice(1);
  const sep = detectarSeparador(texto);
  const filas = [];
  let f = [], campo = "", comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else comillas = false; }
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { f.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      f.push(campo); campo = "";
      if (f.length > 1 || f[0] !== "") filas.push(f);
      f = [];
    } else campo += c;
  }
  if (campo !== "" || f.length) { f.push(campo); filas.push(f); }
  return { sep, filas };
}

/* ---------- Carga ---------- */
const drop = $("drop");
["dragover", "dragenter"].forEach((e) => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((e) => drop.addEventListener(e, () => drop.classList.remove("over")));
drop.addEventListener("drop", (ev) => { ev.preventDefault(); if (ev.dataTransfer.files[0]) elegir(ev.dataTransfer.files[0]); });
$("archivo").addEventListener("change", (ev) => { if (ev.target.files[0]) elegir(ev.target.files[0]); });
function elegir(f) {
  estado.archivo = f;
  $("dropTexto").textContent = `📄 ${f.name} (${(f.size / 1024).toFixed(1)} KB)`;
  $("btnProcesar").disabled = false;
}
$("btnEjemplo").addEventListener("click", async () => {
  try {
    const r = await fetch("/sample.csv");
    if (!r.ok) throw new Error();
    elegir(new File([await r.text()], "sample.csv", { type: "text/csv" }));
    procesar();
  } catch {
    $("validacion").textContent = "❌ No se pudo cargar el archivo de ejemplo.";
  }
});

$("btnProcesar").addEventListener("click", procesar);
async function procesar() {
  const f = estado.archivo;
  if (!f) return;
  if (f.size > 25 * 1024 * 1024) { $("validacion").textContent = "❌ El archivo supera 25 MB."; return; }
  const btn = $("btnProcesar");
  btn.disabled = true; btn.textContent = "Procesando…";
  try {
    const { sep, filas } = parseCSV(await f.text());
    if (filas.length < 2) { $("validacion").textContent = "❌ El archivo está vacío o solo tiene encabezado."; return; }

    const cab = nombresUnicos(filas[0].map((h, i) => h.trim() || `columna_${i + 1}`));
    const datos = filas.slice(1);
    const irregulares = datos.filter((r) => r.length !== cab.length).length;
    const norm = datos.map((r) => cab.map((_, i) => (r[i] ?? "").trim()));

    Object.assign(estado, { cab, filas: norm, nombre: f.name, historial: [], orden: { col: -1, asc: true }, pagina: 0 });
    $("buscar").value = "";
    calcular();

    const sepNombre = { ",": "coma", ";": "punto y coma", "\t": "tabulación", "|": "barra vertical" }[sep];
    const p = perfilGeneral();
    $("validacion").textContent = [
      `✅ Archivo válido: ${f.name}`,
      `• Filas de datos: ${num(norm.length)}`,
      `• Columnas: ${cab.length} (separador: ${sepNombre})`,
      `• Columnas numéricas: ${estado.numericas.length} | categóricas: ${cab.length - estado.numericas.length}`,
      `• Celdas vacías: ${num(p.vacios)}`,
      `• Filas duplicadas: ${num(p.duplicadas)}`,
      ...(irregulares ? [`⚠️ ${irregulares} fila(s) con distinto número de columnas (se rellenaron/recortaron).`] : []),
    ].join("\n");

    prepararSelects();
    renderTodo();
    // Solo metadatos al servidor (nunca el contenido)
    fetch("/api/analisis", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archivo: f.name, filas: norm.length, columnas: cab.length }) }).catch(() => {});
  } catch {
    $("validacion").textContent = "❌ No se pudo leer el archivo. ¿Es un CSV de texto?";
  } finally {
    btn.disabled = false; btn.textContent = "Procesar";
  }
}
// Evita encabezados repetidos (edad, edad -> edad, edad_2)
function nombresUnicos(cab) {
  const vistos = new Map();
  return cab.map((h) => {
    const n = (vistos.get(h) || 0) + 1;
    vistos.set(h, n);
    return n === 1 ? h : `${h}_${n}`;
  });
}

/* ---------- Números ---------- */
// Acepta "3.5", "3,5", "-1e3" y "1,234.5"; las celdas vacías o con texto son NaN (no 0).
function aNum(v) {
  let s = String(v ?? "").trim();
  if (s === "") return NaN;
  if (s.includes(",")) s = s.includes(".") ? s.replace(/,/g, "") : s.replace(",", ".");
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? Number(s) : NaN;
}
const esFinito = (v) => Number.isFinite(v);
const columnaNum = (i) => estado.filas.map((r) => aNum(r[i]));
function esNumerica(i) {
  let llenos = 0, ok = 0;
  for (const r of estado.filas) if (r[i] !== "") { llenos++; if (esFinito(aNum(r[i]))) ok++; }
  return llenos > 0 && ok / llenos >= 0.8;
}
function cuantil(ord, q) {
  const pos = (ord.length - 1) * q, b = Math.floor(pos), r = pos - b;
  return ord[b + 1] !== undefined ? ord[b] + r * (ord[b + 1] - ord[b]) : ord[b];
}
function moda(vals) {
  const c = new Map();
  let mejor, max = 0;
  for (const v of vals) { const n = (c.get(v) || 0) + 1; c.set(v, n); if (n > max) { max = n; mejor = v; } }
  return { valor: mejor, veces: max, unicos: c.size };
}

/* ---------- Estadística ---------- */
function calcular() {
  estado.numericas = estado.cab.map((_, i) => i).filter(esNumerica);
  estado.stats = estado.numericas.map((i) => {
    const vals = columnaNum(i).filter(esFinito);
    const ord = Float64Array.from(vals).sort(), n = vals.length;
    const media = vals.reduce((a, b) => a + b, 0) / n;
    const sd = n > 1 ? Math.sqrt(vals.reduce((a, b) => a + (b - media) ** 2, 0) / (n - 1)) : 0;
    const q1 = cuantil(ord, 0.25), q3 = cuantil(ord, 0.75), iqr = q3 - q1;
    const li = q1 - 1.5 * iqr, ls = q3 + 1.5 * iqr;
    return { col: i, nombre: estado.cab[i], n, nulos: estado.filas.length - n, media, mediana: cuantil(ord, 0.5), sd,
      min: ord[0], q1, q3, max: ord[n - 1], li, ls, outliers: vals.filter((v) => v < li || v > ls).length };
  });
}
function perfilGeneral() {
  let vacios = 0;
  for (const r of estado.filas) for (const v of r) if (v === "") vacios++;
  const duplicadas = estado.filas.length - new Set(estado.filas.map((r) => r.join("\u0001"))).size;
  return { vacios, duplicadas };
}
function pearson(a, b) {
  const xs = [], ys = [];
  for (let k = 0; k < a.length; k++) if (esFinito(a[k]) && esFinito(b[k])) { xs.push(a[k]); ys.push(b[k]); }
  const n = xs.length; if (n < 2) return NaN;
  const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let k = 0; k < n; k++) { sxy += (xs[k] - mx) * (ys[k] - my); sxx += (xs[k] - mx) ** 2; syy += (ys[k] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : NaN;
}
function renderStats() {
  const hay = estado.filas.length > 0;
  const p = hay ? perfilGeneral() : { vacios: 0, duplicadas: 0 };
  const k = $("kpis"); k.replaceChildren();
  if (hay) [[estado.filas.length, "Filas"], [estado.cab.length, "Columnas"], [estado.stats.length, "Numéricas"],
    [p.vacios, "Celdas vacías"], [p.duplicadas, "Filas duplicadas"]].forEach(([v, t]) => {
    const d = document.createElement("div"); d.className = "kpi";
    d.append(celda("b", num(v)), celda("span", t)); k.append(d);
  });
  $("statsVacio").classList.toggle("oculto", estado.stats.length > 0);
  $("btnExportStats").disabled = estado.stats.length === 0;

  const t = $("tablaStats"); t.replaceChildren();
  if (estado.stats.length) {
    t.append(fila("th", ["Columna", "n", "Nulos", "Media", "Mediana", "Desv. est.", "Mín", "Q1", "Q3", "Máx"]));
    estado.stats.forEach((s) => t.append(fila("td", [s.nombre, s.n, s.nulos, s.media, s.mediana, s.sd, s.min, s.q1, s.q3, s.max], "num")));
  }

  // Perfil de todas las columnas (incluye categóricas)
  const pf = $("tablaPerfil"); pf.replaceChildren();
  if (hay) {
    pf.append(fila("th", ["Columna", "Tipo", "Vacíos", "% vacíos", "Únicos", "Valor más frecuente", "Veces"]));
    estado.cab.forEach((c, i) => {
      const llenos = estado.filas.map((r) => r[i]).filter((v) => v !== "");
      const m = moda(llenos), vac = estado.filas.length - llenos.length;
      pf.append(fila("td", [c, estado.numericas.includes(i) ? "Numérica" : "Texto", vac,
        `${fmt((vac / estado.filas.length) * 100)} %`, m.unicos, m.valor ?? "—", m.veces], "num"));
    });
  }

  const c = $("tablaCorr"); c.replaceChildren();
  if (estado.numericas.length < 2) {
    if (hay) c.append(fila("td", ["Se necesitan al menos dos columnas numéricas."]));
    return;
  }
  const cols = estado.numericas.map(columnaNum);
  c.append(fila("th", ["", ...estado.numericas.map((i) => estado.cab[i])]));
  estado.numericas.forEach((i, a) => {
    const r = document.createElement("tr"); r.append(celda("th", estado.cab[i]));
    estado.numericas.forEach((_, b) => {
      const v = a === b ? 1 : pearson(cols[a], cols[b]);
      const td = celda("td", fmt(v), "num");
      if (esFinito(v)) td.style.background = v >= 0 ? `rgba(20,184,166,${Math.abs(v) * 0.55})` : `rgba(239,68,68,${Math.abs(v) * 0.5})`;
      r.append(td);
    });
    c.append(r);
  });
}
$("btnExportStats").addEventListener("click", () => {
  const filas = [["columna", "n", "nulos", "media", "mediana", "desv_est", "min", "q1", "q3", "max", "atipicos_iqr"]];
  estado.stats.forEach((s) => filas.push([s.nombre, s.n, s.nulos, s.media, s.mediana, s.sd, s.min, s.q1, s.q3, s.max, s.outliers]));
  descargar(`reporte_${baseNombre(estado.nombre)}.csv`, filas);
});

/* ---------- Tabla ---------- */
function filtradas() {
  const q = $("buscar").value.trim().toLowerCase();
  let f = q ? estado.filas.filter((r) => r.some((v) => v.toLowerCase().includes(q))) : estado.filas;
  const { col, asc } = estado.orden;
  if (col >= 0) {
    const numerica = estado.numericas.includes(col), dir = asc ? 1 : -1;
    const cmp = numerica
      ? (a, b) => { const x = aNum(a[col]), y = aNum(b[col]); return esFinito(x) ? (esFinito(y) ? (x - y) * dir : -1) : (esFinito(y) ? 1 : 0); }
      : (a, b) => a[col].localeCompare(b[col], "es", { numeric: true }) * dir;
    f = [...f].sort(cmp);
  }
  return f;
}
function renderTabla() {
  const t = $("tablaDatos"); t.replaceChildren();
  $("btnExportTabla").disabled = !estado.filas.length;
  if (!estado.filas.length) {
    $("infoPreview").textContent = "";
    $("pagAnt").disabled = $("pagSig").disabled = true;
    return;
  }
  const f = filtradas();
  const paginas = Math.max(1, Math.ceil(f.length / POR_PAGINA));
  estado.pagina = Math.min(estado.pagina, paginas - 1);
  const desde = estado.pagina * POR_PAGINA, mostrar = f.slice(desde, desde + POR_PAGINA);

  const h = document.createElement("tr"); h.append(celda("th", "#"));
  estado.cab.forEach((c, i) => {
    const flecha = estado.orden.col === i ? (estado.orden.asc ? " ▲" : " ▼") : "";
    const th = celda("th", c + flecha, "ordenable");
    th.title = "Ordenar por " + c;
    th.addEventListener("click", () => {
      estado.orden = { col: i, asc: estado.orden.col === i ? !estado.orden.asc : true };
      renderTabla();
    });
    h.append(th);
  });
  t.append(h);
  mostrar.forEach((r, k) => {
    const tr = document.createElement("tr"); tr.append(celda("td", desde + k + 1, "num"));
    r.forEach((v, i) => tr.append(celda("td", v === "" ? "∅" : v, v === "" ? "vacio" : estado.numericas.includes(i) ? "num" : "")));
    t.append(tr);
  });
  $("infoPreview").textContent = f.length
    ? `Filas ${num(desde + 1)}–${num(desde + mostrar.length)} de ${num(f.length)} · página ${estado.pagina + 1}/${paginas}`
    : "Ninguna fila coincide con el filtro.";
  $("pagAnt").disabled = estado.pagina === 0;
  $("pagSig").disabled = estado.pagina >= paginas - 1;
}
$("buscar").addEventListener("input", debounce(() => { estado.pagina = 0; renderTabla(); }, 200));
$("pagAnt").addEventListener("click", () => { estado.pagina--; renderTabla(); });
$("pagSig").addEventListener("click", () => { estado.pagina++; renderTabla(); });
$("btnExportTabla").addEventListener("click", () => descargar(`${baseNombre(estado.nombre)}_procesado.csv`, [estado.cab, ...filtradas()]));

/* ---------- Limpieza ---------- */
function guardarHistorial(desc) {
  estado.historial.push({ cab: [...estado.cab], filas: estado.filas.map((r) => [...r]), desc });
  if (estado.historial.length > MAX_HISTORIAL) estado.historial.shift();
}
function tras(cambio, desc) {
  calcular();
  if (estado.grafico) { estado.grafico.destroy(); estado.grafico = null; $("btnPng").disabled = true; }
  prepararSelects();
  renderTodo();
  mensajeLimpieza(cambio ? "ok" : "err", desc);
  aviso(desc);
}
function mensajeLimpieza(tipo, texto) {
  const m = $("lMsg");
  m.className = "msg " + tipo;
  m.textContent = (tipo === "ok" ? "✅ " : "ℹ️ ") + texto;
}
$("btnDup").addEventListener("click", () => {
  const vistos = new Set(), antes = estado.filas.length;
  guardarHistorial("Quitar duplicados");
  estado.filas = estado.filas.filter((r) => { const k = r.join("\u0001"); if (vistos.has(k)) return false; vistos.add(k); return true; });
  const q = antes - estado.filas.length;
  if (!q) estado.historial.pop();
  tras(q > 0, q ? `Se quitaron ${num(q)} fila(s) duplicada(s).` : "No había filas duplicadas.");
});
$("btnVacias").addEventListener("click", () => {
  const antes = estado.filas.length;
  guardarHistorial("Quitar filas con vacíos");
  estado.filas = estado.filas.filter((r) => !r.includes(""));
  const q = antes - estado.filas.length;
  if (!q) estado.historial.pop();
  tras(q > 0, q ? `Se quitaron ${num(q)} fila(s) con celdas vacías.` : "No había filas con celdas vacías.");
});
$("btnDeshacer").addEventListener("click", () => {
  const h = estado.historial.pop();
  if (!h) return;
  estado.cab = h.cab; estado.filas = h.filas;
  if (estado.orden.col >= estado.cab.length) estado.orden = { col: -1, asc: true };
  tras(true, `Se deshizo: ${h.desc}.`);
});
$("lOp").addEventListener("change", actualizarOpLimpieza);
function actualizarOpLimpieza() {
  const op = $("lOp").value;
  $("lValWrap").classList.toggle("oculto", op !== "valor" && op !== "renombrar");
  $("lValLabel").textContent = op === "renombrar" ? "Nuevo nombre" : "Valor de relleno";
}
$("btnAplicar").addEventListener("click", () => {
  const i = +$("lCol").value, op = $("lOp").value, nombre = estado.cab[i], val = $("lVal").value.trim();
  if (!(i >= 0 && i < estado.cab.length)) return;
  const necesitaNum = ["media", "mediana", "outliers"].includes(op);
  if (necesitaNum && !estado.numericas.includes(i)) return mensajeLimpieza("err", `"${nombre}" no es una columna numérica.`);
  const st = estado.stats.find((s) => s.col === i);
  const rellenar = (v) => {
    const vacios = estado.filas.filter((r) => r[i] === "").length;
    if (!vacios) return mensajeLimpieza("err", `"${nombre}" no tiene celdas vacías.`);
    guardarHistorial(`Rellenar vacíos de ${nombre}`);
    estado.filas.forEach((r) => { if (r[i] === "") r[i] = v; });
    tras(true, `Se rellenaron ${num(vacios)} celda(s) vacía(s) de "${nombre}" con "${v}".`);
  };

  switch (op) {
    case "media": return rellenar(String(+st.media.toFixed(4)));
    case "mediana": return rellenar(String(+st.mediana.toFixed(4)));
    case "moda": {
      const m = moda(estado.filas.map((r) => r[i]).filter((v) => v !== ""));
      return m.valor === undefined ? mensajeLimpieza("err", `"${nombre}" está completamente vacía.`) : rellenar(m.valor);
    }
    case "valor":
      return val ? rellenar(val) : mensajeLimpieza("err", "Escribe el valor de relleno.");
    case "outliers": {
      if (!st.outliers) return mensajeLimpieza("err", `"${nombre}" no tiene valores atípicos.`);
      guardarHistorial(`Quitar atípicos de ${nombre}`);
      const antes = estado.filas.length;
      estado.filas = estado.filas.filter((r) => { const v = aNum(r[i]); return !esFinito(v) || (v >= st.li && v <= st.ls); });
      return tras(true, `Se quitaron ${num(antes - estado.filas.length)} fila(s) con valores atípicos en "${nombre}".`);
    }
    case "renombrar": {
      if (!val) return mensajeLimpieza("err", "Escribe el nuevo nombre.");
      if (estado.cab.includes(val)) return mensajeLimpieza("err", `Ya existe una columna llamada "${val}".`);
      guardarHistorial(`Renombrar ${nombre}`);
      estado.cab[i] = val;
      return tras(true, `"${nombre}" ahora se llama "${val}".`);
    }
    case "mayus":
    case "minus": {
      guardarHistorial(`Cambiar mayúsculas de ${nombre}`);
      estado.filas.forEach((r) => { r[i] = op === "mayus" ? r[i].toLocaleUpperCase("es") : r[i].toLocaleLowerCase("es"); });
      return tras(true, `Se convirtió el texto de "${nombre}" a ${op === "mayus" ? "mayúsculas" : "minúsculas"}.`);
    }
    case "eliminar": {
      if (estado.cab.length === 1) return mensajeLimpieza("err", "No puedes eliminar la única columna.");
      guardarHistorial(`Eliminar ${nombre}`);
      estado.cab.splice(i, 1);
      estado.filas.forEach((r) => r.splice(i, 1));
      estado.orden = { col: -1, asc: true };
      return tras(true, `Se eliminó la columna "${nombre}".`);
    }
  }
});
function renderLimpieza() {
  const hay = estado.filas.length > 0;
  document.querySelectorAll(".req-datos").forEach((b) => (b.disabled = !hay));
  document.querySelector("#view-limpieza .vacio-aviso").classList.toggle("oculto", hay);
  $("btnDeshacer").disabled = !estado.historial.length;
  if (!hay) $("lMsg").classList.add("oculto");

  const t = $("tablaOutliers"); t.replaceChildren();
  if (estado.stats.length) {
    t.append(fila("th", ["Columna", "Q1", "Q3", "Límite inferior", "Límite superior", "Atípicos", "% filas"]));
    estado.stats.forEach((s) => t.append(fila("td", [s.nombre, s.q1, s.q3, s.li, s.ls, s.outliers,
      `${fmt((s.outliers / Math.max(1, s.n)) * 100)} %`], "num")));
  } else if (hay) t.append(fila("td", ["No hay columnas numéricas."]));

  const h = $("historial"); h.replaceChildren();
  if (!estado.historial.length) h.append(celda("li", hay ? "Sin cambios: estás viendo los datos originales." : "—", "hint"));
  estado.historial.forEach((x) => h.append(celda("li", x.desc)));
}

/* ---------- Gráficos ---------- */
const COLORES = ["#0d9488", "#2563eb", "#f59e0b", "#e11d48", "#7c3aed", "#0891b2", "#ea580c", "#65a30d", "#64748b"];
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
// Ajusta Chart.js a los colores del tema actual (se llama antes de cada gráfico).
function coloresGrafico() {
  Chart.defaults.color = cssVar("--chart-texto");
  Chart.defaults.borderColor = cssVar("--chart-rejilla");
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
}
function prepararSelects() {
  const llenar = (id, solo) => {
    const s = $(id), previo = s.value;
    s.replaceChildren();
    estado.cab.forEach((c, i) => { if (!solo || solo.includes(i)) s.append(new Option(c, i)); });
    if ([...s.options].some((o) => o.value === previo)) s.value = previo;
  };
  llenar("gX"); llenar("gY"); llenar("lCol");
  prepararModelos();
  $("gMsg").textContent = estado.filas.length ? "Elige tipo y columnas, luego pulsa Graficar." : "Primero carga un archivo en Datos.";
}
$("gTipo").addEventListener("change", () => $("gYwrap").classList.toggle("oculto", !["disp", "linea"].includes($("gTipo").value)));
const ejes = (x, y) => ({ scales: { x: { title: { display: true, text: x } }, y: { title: { display: true, text: y } } } });
function conteoCategorias(x, limite) {
  const cuenta = new Map();
  estado.filas.forEach((r) => { const k = r[x] || "(vacío)"; cuenta.set(k, (cuenta.get(k) || 0) + 1); });
  const ord = [...cuenta.entries()].sort((a, b) => b[1] - a[1]);
  if (ord.length <= limite) return ord;
  const resto = ord.slice(limite - 1).reduce((a, e) => a + e[1], 0);
  return [...ord.slice(0, limite - 1), [`Otros (${ord.length - limite + 1})`, resto]];
}
$("btnGraficar").addEventListener("click", () => {
  if (!window.Chart) { $("gMsg").textContent = "❌ No se pudo cargar la librería de gráficos. Revisa tu conexión y recarga la página."; return; }
  if (!estado.filas.length) { $("gMsg").textContent = "Primero carga un archivo en Datos."; return; }
  coloresGrafico();
  const tipo = $("gTipo").value, x = +$("gX").value, y = +$("gY").value;
  const nx = estado.cab[x], ny = estado.cab[y];
  const reqNum = (cols, txt) => { if (cols.every((c) => estado.numericas.includes(c))) return true; $("gMsg").textContent = txt; return false; };
  let cfg, nota = "";
  if (tipo === "hist") {
    if (!reqNum([x], "El histograma requiere una columna numérica.")) return;
    const v = columnaNum(x).filter(esFinito);
    const [min, max] = extremos(v), k = Math.max(5, Math.min(30, Math.ceil(Math.sqrt(v.length))));
    const w = (max - min) / k || 1, bins = Array(k).fill(0);
    v.forEach((a) => bins[Math.min(k - 1, Math.floor((a - min) / w))]++);
    cfg = { type: "bar", data: { labels: bins.map((_, i) => `${fmt(min + i * w)} – ${fmt(min + (i + 1) * w)}`), datasets: [{ label: nx, data: bins, backgroundColor: COLORES[0] }] },
      options: ejes(nx, "Frecuencia") };
  } else if (tipo === "barras" || tipo === "pastel") {
    const top = conteoCategorias(x, tipo === "pastel" ? 9 : 15);
    const ds = { label: `Frecuencia de ${nx}`, data: top.map((e) => e[1]) };
    if (tipo === "pastel") cfg = { type: "pie", data: { labels: top.map((e) => e[0]), datasets: [{ ...ds, backgroundColor: COLORES, borderColor: cssVar("--panel") }] } };
    else cfg = { type: "bar", data: { labels: top.map((e) => e[0]), datasets: [{ ...ds, backgroundColor: COLORES[5] }] }, options: ejes(nx, "Frecuencia") };
  } else if (tipo === "linea") {
    if (!reqNum([y], "El gráfico de líneas requiere una columna Y numérica.")) return;
    let pts = estado.filas.map((r) => ({ x: r[x], y: aNum(r[y]) })).filter((p) => esFinito(p.y));
    if (estado.numericas.includes(x)) pts = pts.filter((p) => esFinito(aNum(p.x))).sort((a, b) => aNum(a.x) - aNum(b.x));
    if (pts.length > 2000) { pts = pts.slice(0, 2000); nota = "Se muestran los primeros 2000 puntos."; }
    cfg = { type: "line", data: { labels: pts.map((p) => p.x), datasets: [{ label: ny, data: pts.map((p) => p.y), borderColor: COLORES[4], backgroundColor: COLORES[4], pointRadius: pts.length > 200 ? 0 : 3, tension: 0.2 }] },
      options: ejes(nx, ny) };
  } else {
    if (!reqNum([x, y], "La dispersión requiere dos columnas numéricas.")) return;
    let pts = estado.filas.map((r) => ({ x: aNum(r[x]), y: aNum(r[y]) })).filter((p) => esFinito(p.x) && esFinito(p.y));
    const datasets = [];
    // Recta de mínimos cuadrados con todos los puntos
    const n = pts.length, mx = pts.reduce((a, p) => a + p.x, 0) / n, my = pts.reduce((a, p) => a + p.y, 0) / n;
    const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0), sxy = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0);
    if (n > 1 && sxx) {
      const m = sxy / sxx, b = my - m * mx, [x0, x1] = extremos(pts.map((p) => p.x));
      const r = pearson(pts.map((p) => p.x), pts.map((p) => p.y));
      datasets.push({ type: "line", label: `Tendencia: y = ${fmt(m)}x ${b < 0 ? "−" : "+"} ${fmt(Math.abs(b))}`, data: [{ x: x0, y: m * x0 + b }, { x: x1, y: m * x1 + b }],
        borderColor: COLORES[2], pointRadius: 0, borderWidth: 2 });
      nota = `r = ${fmt(r)} · R² = ${fmt(r * r)}`;
    }
    if (pts.length > 5000) { pts = pts.slice(0, 5000); nota += " · Se muestran 5000 puntos."; }
    datasets.unshift({ label: `${nx} vs ${ny}`, data: pts, backgroundColor: COLORES[1] });
    cfg = { type: "scatter", data: { datasets }, options: ejes(nx, ny) };
  }
  cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false, animation: false }, cfg.options);
  if (estado.grafico) estado.grafico.destroy();
  estado.grafico = new Chart($("canvas"), cfg);
  $("gMsg").textContent = nota;
  $("btnPng").disabled = false;
});
$("btnPng").addEventListener("click", () => {
  if (!estado.grafico) return;
  // Fondo oscuro sólido para que el PNG no salga transparente
  const src = $("canvas"), c = document.createElement("canvas");
  c.width = src.width; c.height = src.height;
  const ctx = c.getContext("2d");
  ctx.fillStyle = cssVar("--panel"); ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(src, 0, 0);
  c.toBlob((b) => b && descargarBlob(`grafico_${baseNombre(estado.nombre)}.png`, b));
});

/* ---------- Modelos (machine learning, ver ml.js) ---------- */
let modeloGrafico = null, ultimosGrupos = null;
function ocultarModelo() {
  if (modeloGrafico) { modeloGrafico.destroy(); modeloGrafico = null; }
  ultimosGrupos = null;
  $("mRes").classList.add("oculto");
  $("btnAddGrupo").classList.add("oculto");
  $("mMsg").classList.add("oculto");
}
function prepararModelos() {
  ocultarModelo();
  const tipo = $("mTipo").value, obj = $("mObj"), previo = obj.value;
  obj.replaceChildren();
  // Regresión: objetivo numérico. Árbol: objetivo con pocas categorías (≤ 20 valores distintos).
  const orden = estado.cab.map((_, i) => i);
  if (tipo === "arbol") orden.sort((a, b) => estado.numericas.includes(a) - estado.numericas.includes(b)); // texto primero
  orden.forEach((i) => {
    const ok = tipo === "regresion" ? estado.numericas.includes(i)
      : new Set(estado.filas.map((r) => r[i]).filter((v) => v !== "")).size <= 20;
    if (ok) obj.append(new Option(estado.cab[i], i));
  });
  if ([...obj.options].some((o) => o.value === previo)) obj.value = previo;
  ["mObjWrap"].forEach((id) => $(id).classList.toggle("oculto", tipo === "kmeans"));
  $("mKWrap").classList.toggle("oculto", tipo !== "kmeans");
  $("mProfWrap").classList.toggle("oculto", tipo !== "arbol");
  pintarVariables();
}
function pintarVariables() {
  const caja = $("mVars"), marcadas = new Set([...caja.querySelectorAll("input:checked")].map((x) => +x.value));
  const objetivo = $("mTipo").value === "kmeans" ? -1 : +$("mObj").value;
  const candidatas = estado.numericas.filter((i) => i !== objetivo);
  const primeraVez = !caja.children.length || ![...marcadas].some((i) => candidatas.includes(i));
  caja.replaceChildren();
  candidatas.forEach((i, k) => {
    const l = document.createElement("label"), cb = document.createElement("input");
    cb.type = "checkbox"; cb.value = i;
    cb.checked = primeraVez ? k < 3 : marcadas.has(i); // por defecto, las tres primeras
    l.append(cb, estado.cab[i]); caja.append(l);
  });
  if (!candidatas.length && estado.filas.length) caja.append(celda("span", "No hay columnas numéricas disponibles.", "hint"));
}
$("mTipo").addEventListener("change", prepararModelos);
$("mObj").addEventListener("change", () => { ocultarModelo(); pintarVariables(); });
function errorModelo(t) { const m = $("mMsg"); m.textContent = t; m.classList.remove("oculto"); }
function kpisModelo(lista) {
  const k = $("mKpis"); k.replaceChildren();
  lista.forEach(([v, t]) => { const d = document.createElement("div"); d.className = "kpi"; d.append(celda("b", typeof v === "number" ? fmt(v) : v), celda("span", t)); k.append(d); });
}
function graficoModelo(titulo, cfg) {
  coloresGrafico();
  $("mGrafTit").textContent = titulo;
  if (modeloGrafico) modeloGrafico.destroy();
  cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false, animation: false }, cfg.options);
  modeloGrafico = new Chart($("mCanvas"), cfg);
}
$("btnEntrenar").addEventListener("click", () => {
  ocultarModelo();
  const tipo = $("mTipo").value, vars = [...$("mVars").querySelectorAll("input:checked")].map((x) => +x.value);
  const obj = +$("mObj").value, nombres = vars.map((i) => estado.cab[i]);
  if (!vars.length) return errorModelo("Marca al menos una variable de entrada.");
  if (tipo !== "kmeans" && !$("mObj").options.length) return errorModelo(tipo === "regresion" ? "No hay columnas numéricas para predecir." : "No hay columnas con pocas categorías (≤ 20) para predecir.");
  // Solo se usan filas con todas las variables (y el objetivo) completas
  const filas = estado.filas.filter((r) => vars.every((i) => esFinito(aNum(r[i]))) && (tipo === "kmeans" || (tipo === "regresion" ? esFinito(aNum(r[obj])) : r[obj] !== "")));
  const X = filas.map((r) => vars.map((i) => aNum(r[i])));
  const det = $("mDetalle"); det.replaceChildren();
  try {
    if (tipo === "regresion") {
      const y = filas.map((r) => aNum(r[obj])), m = regresionLineal(X, y);
      kpisModelo([[m.r2, "R²"], [m.mae, "Error medio absoluto"], [m.rmse, "RMSE"], [num(filas.length), "Filas usadas"]]);
      const terminos = m.pesos.map((w, j) => `${w < 0 ? "− " : "+ "}${fmt(Math.abs(w))}·${nombres[j]}`).join(" ");
      det.append(celda("h3", "Ecuación del modelo"), celda("div", `${estado.cab[obj]} = ${fmt(m.intercepto)} ${terminos}`, "ecuacion"));
      const t = document.createElement("table"); t.append(fila("th", ["Variable", "Coeficiente"]));
      t.append(fila("td", ["(intercepto)", m.intercepto], "num")); m.pesos.forEach((w, j) => t.append(fila("td", [nombres[j], w], "num")));
      const w = document.createElement("div"); w.className = "tabla-wrap"; w.style.marginTop = "12px"; w.append(t); det.append(w);
      const pts = y.map((v, i) => ({ x: v, y: m.pred[i] })), [a, b] = extremos([...y, ...m.pred]);
      graficoModelo("Valores reales vs. predichos", { type: "scatter", data: { datasets: [
        { label: "Filas", data: pts, backgroundColor: COLORES[0] },
        { type: "line", label: "Predicción perfecta", data: [{ x: a, y: a }, { x: b, y: b }], borderColor: COLORES[2], pointRadius: 0, borderDash: [6, 4] }] },
        options: ejes(`${estado.cab[obj]} real`, `${estado.cab[obj]} predicho`) });
    } else if (tipo === "kmeans") {
      const k = Math.round(+$("mK").value);
      if (!(k >= 2 && k <= 10)) return errorModelo("k debe estar entre 2 y 10.");
      const m = kmeans(X, k);
      kpisModelo([[k, "Grupos"], [num(filas.length), "Filas agrupadas"], [m.inercia, "Inercia (menor = más compactos)"], [m.iteraciones, "Iteraciones"]]);
      const t = document.createElement("table"); t.append(fila("th", ["Grupo", "Filas", ...nombres.map((n) => `Media ${n}`)]));
      m.resumen.forEach((g, i) => t.append(fila("td", [`Grupo ${i + 1}`, g.tam, ...g.medias], "num")));
      const w = document.createElement("div"); w.className = "tabla-wrap"; w.append(t);
      det.append(celda("h3", "Resumen por grupo"), w);
      // Para añadir la columna al dataset se guarda el grupo de cada fila usada
      ultimosGrupos = new Map(filas.map((r, i) => [r, m.grupos[i] + 1]));
      $("btnAddGrupo").classList.remove("oculto");
      const ix = 0, iy = nombres.length > 1 ? 1 : 0;
      graficoModelo(nombres.length > 1 ? `Grupos según ${nombres[ix]} y ${nombres[iy]}` : `Grupos según ${nombres[0]}`, { type: "scatter", data: {
        datasets: m.resumen.map((g, gi) => ({ label: `Grupo ${gi + 1} (${g.tam})`, backgroundColor: COLORES[gi % COLORES.length],
          data: X.map((x, i) => (m.grupos[i] === gi ? { x: x[ix], y: nombres.length > 1 ? x[iy] : 0 } : null)).filter(Boolean) })) },
        options: ejes(nombres[ix], nombres.length > 1 ? nombres[iy] : "") });
    } else {
      const y = filas.map((r) => r[obj]);
      if (new Set(y).size < 2) return errorModelo("La columna objetivo necesita al menos dos categorías distintas.");
      const { entreno, prueba } = dividir(filas.length);
      const m = arbolDecision(entreno.map((i) => X[i]), entreno.map((i) => y[i]), { profundidad: +$("mProf").value });
      const evalIdx = prueba.length ? prueba : entreno;
      const cm = matrizConfusion(evalIdx.map((i) => y[i]), evalIdx.map((i) => m.predecir(X[i])));
      const accEnt = entreno.filter((i) => m.predecir(X[i]) === y[i]).length / entreno.length;
      kpisModelo([[`${fmt(cm.precision * 100)} %`, prueba.length ? "Precisión (datos de prueba)" : "Precisión (sin datos de prueba)"],
        [`${fmt(accEnt * 100)} %`, "Precisión (entrenamiento)"], [num(entreno.length), "Filas de entrenamiento"], [num(prueba.length), "Filas de prueba"]]);
      if (!prueba.length) det.append(celda("p", "Con menos de 10 filas se entrena y evalúa con los mismos datos.", "hint"));
      const t = document.createElement("table");
      t.append(fila("th", ["Real \\ Predicho", ...cm.clases]));
      cm.m.forEach((f, a) => { const tr = fila("td", [cm.clases[a], ...f], "num"); [...tr.children].slice(1).forEach((td, b) => a === b && td.classList.add("acierto")); t.append(tr); });
      const w = document.createElement("div"); w.className = "tabla-wrap"; w.append(t);
      det.append(celda("h3", "Matriz de confusión"), w, celda("h3", "Reglas aprendidas"));
      det.lastChild.style.marginTop = "16px";
      det.append(celda("pre", reglasArbol(m.raiz, nombres, fmt).join("\n"), "reglas"));
      // Importancia simple: cuántas filas pasan por divisiones de cada variable
      const uso = nombres.map(() => 0);
      const rec = (n) => { if (!n.hoja) { uso[n.j] += n.n; rec(n.izq); rec(n.der); } };
      rec(m.raiz);
      graficoModelo("Variables más usadas por el árbol", { type: "bar", data: { labels: nombres, datasets: [{ label: "Filas evaluadas en sus divisiones", data: uso, backgroundColor: COLORES[0] }] },
        options: { indexAxis: "y" } });
    }
    $("mRes").classList.remove("oculto");
    if (!window.Chart) $("mGrafWrap").classList.add("oculto");
  } catch (e) {
    errorModelo(e.message || "No se pudo entrenar el modelo.");
  }
});
$("btnAddGrupo").addEventListener("click", () => {
  if (!ultimosGrupos) return;
  let nombre = "grupo", n = 2;
  while (estado.cab.includes(nombre)) nombre = `grupo_${n++}`;
  guardarHistorial(`Añadir columna ${nombre}`);
  estado.cab.push(nombre);
  estado.filas.forEach((r) => r.push(ultimosGrupos.has(r) ? String(ultimosGrupos.get(r)) : ""));
  calcular(); prepararSelects(); renderTodo();
  aviso(`Se añadió la columna "${nombre}". Puedes deshacerlo en Limpieza.`);
});

/* ---------- Render general ---------- */
function renderTodo() {
  const hay = estado.filas.length > 0;
  $("btnBorrar").classList.toggle("oculto", !hay);
  $("dsInfo").textContent = hay
    ? `${estado.nombre} · ${num(estado.filas.length)} filas × ${estado.cab.length} col.${estado.historial.length ? " (modificado)" : ""}`
    : "Sin datos cargados";
  renderTabla();
  renderStats();
  renderLimpieza();
  document.querySelector("#view-modelos .vacio-aviso").classList.toggle("oculto", hay);
  if (!hay) { ocultarModelo(); $("mVars").replaceChildren(); $("mObj").replaceChildren(); }
}

/* ---------- Estadística rápida ---------- */
$("formQs").addEventListener("submit", (ev) => {
  ev.preventDefault();
  // Con ";" o saltos de línea, la coma se toma como decimal (3,5); si no, la coma separa valores.
  const texto = $("qsDatos").value;
  const partes = (/[;\n]/.test(texto) ? texto.split(/[;\n\t]+/) : texto.split(/[,\s]+/)).map((x) => x.trim()).filter(Boolean);
  const vals = partes.map(aNum), malos = partes.filter((_, i) => !esFinito(vals[i]));
  const nums = vals.filter(esFinito);
  const msg = $("qsMsg"), wrap = $("qsWrap");
  if (nums.length < 1) { msg.textContent = "Escribe al menos un número."; msg.classList.remove("oculto"); wrap.classList.add("oculto"); return; }
  const ord = Float64Array.from(nums).sort(), n = nums.length, media = nums.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(nums.reduce((a, b) => a + (b - media) ** 2, 0) / (n - 1)) : 0;
  const m = moda(nums);
  const filas = [["Cantidad (n)", n], ["Suma", nums.reduce((a, b) => a + b, 0)], ["Media", media], ["Mediana", cuantil(ord, 0.5)],
    ["Moda", m.veces > 1 ? m.valor : "—"], ["Desviación estándar (muestral)", sd], ["Varianza (muestral)", sd * sd],
    ["Mínimo", ord[0]], ["Q1", cuantil(ord, 0.25)], ["Q3", cuantil(ord, 0.75)], ["Máximo", ord[n - 1]], ["Rango", ord[n - 1] - ord[0]]];
  const t = $("tablaQs"); t.replaceChildren(fila("th", ["Medida", "Valor"]));
  filas.forEach((f) => t.append(fila("td", f, "num")));
  wrap.classList.remove("oculto");
  msg.textContent = malos.length ? `Se ignoraron ${malos.length} valor(es) no numéricos: ${malos.slice(0, 5).join(", ")}${malos.length > 5 ? "…" : ""}` : "";
  msg.classList.toggle("oculto", !malos.length);
});

/* ---------- Calculadora ---------- */
$("formCalc").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const a = parseFloat($("vA").value), b = parseFloat($("vB").value), op = $("op").value;
  let r;
  if (Number.isNaN(a) || Number.isNaN(b)) r = "Ingresa valores numéricos válidos.";
  else if ((op === "/" || op === "%") && b === 0) r = "Error: no se puede dividir entre cero.";
  else r = fmt({ "+": a + b, "-": a - b, "*": a * b, "/": a / b, "^": a ** b, "%": a % b }[op]);
  $("resCalc").textContent = "Resultado: " + r;
});

/* ---------- Registro ---------- */
$("rObs").addEventListener("input", () => ($("rObsCont").textContent = `${$("rObs").value.length}/500`));
$("formRegistro").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const box = $("resRegistro"), btn = ev.submitter;
  btn.disabled = true;
  try {
    const res = await fetch("/api/registro", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: $("rNombre").value, grado: $("rGrado").value, observacion: $("rObs").value, web: $("rWeb").value }) });
    const d = await res.json().catch(() => ({ ok: false, error: `El servidor respondió con un error (${res.status}).` }));
    box.className = "msg " + (d.ok ? "ok" : "err");
    box.textContent = d.ok ? "✅ " + d.mensaje : "❌ " + d.error;
    if (d.ok) { ev.target.reset(); $("rObsCont").textContent = "0/500"; }
  } catch {
    box.className = "msg err"; box.textContent = "❌ No se pudo conectar con el servidor.";
  }
  btn.disabled = false;
});

actualizarOpLimpieza();
renderTodo();
ir(location.hash.slice(1) || "datos");
window.addEventListener("hashchange", () => ir(location.hash.slice(1)));
