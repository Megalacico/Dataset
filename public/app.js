"use strict";
const $ = (id) => document.getElementById(id);
const POR_PAGINA = 50;
const MAX_HISTORIAL = 20;
const estado = {
  cab: [], filas: [], nombre: "", numericas: [], stats: [], archivo: null, grafico: null,
  historial: [], orden: { col: -1, asc: true }, pagina: 0, sucio: false,
};

/* ---------- Navegación ---------- */
const vistas = ["datos", "limpieza", "stats", "graficos", "modelos", "herramientas", "sugerencias"];
// guardar = true añade una entrada al historial, para que el botón Atrás vuelva a la pestaña anterior
function ir(v, guardar = true) {
  if (!vistas.includes(v)) v = "datos";
  vistas.forEach((x) => $("view-" + x).classList.toggle("oculto", x !== v));
  document.querySelectorAll(".nav[data-view]").forEach((b) => {
    const activa = b.dataset.view === v;
    b.classList.toggle("activo", activa);
    if (activa) { b.setAttribute("aria-current", "page"); b.scrollIntoView({ block: "nearest", inline: "nearest" }); }
    else b.removeAttribute("aria-current");
  });
  if (guardar && (location.hash.slice(1) || "datos") !== v) history.pushState(null, "", v === "datos" ? location.pathname : "#" + v);
  window.scrollTo({ top: 0 });
  marcarDesborde();
}
document.querySelectorAll(".nav[data-view]").forEach((b) => b.addEventListener("click", () => ir(b.dataset.view)));
// En pantallas angostas, un degradado indica que hay más pestañas a la derecha
const pestanas = $("pestanas");
function marcarDesborde() { pestanas.classList.toggle("desborde", pestanas.scrollLeft + pestanas.clientWidth < pestanas.scrollWidth - 4); }
pestanas.addEventListener("scroll", marcarDesborde, { passive: true });
window.addEventListener("resize", marcarDesborde);
// Enlaces internos (botones y <a data-ir>) y botón «Subir archivo» de los estados vacíos
document.addEventListener("click", (ev) => {
  if (ev.target.closest(".btn-subir")) { $("archivo").click(); return; }
  const el = ev.target.closest("[data-ir]");
  if (!el) return;
  ev.preventDefault();
  ir(el.dataset.ir);
});
// Confirmación con <dialog> (con confirm() como respaldo en navegadores sin soporte)
function confirmar(texto, si = "Aceptar") {
  const d = $("dialogo");
  if (typeof d.showModal !== "function") return Promise.resolve(confirm(texto));
  $("dialogoTexto").textContent = texto;
  $("dialogoSi").textContent = si;
  d.returnValue = "";
  d.showModal();
  return new Promise((res) => d.addEventListener("close", () => res(d.returnValue === "si"), { once: true }));
}
$("btnBorrar").addEventListener("click", async () => {
  if (!(await confirmar("¿Quitar los datos cargados de esta página? Los cambios no exportados se perderán.", "Borrar datos"))) return;
  limpiar();
  aviso("Se borraron los datos de este navegador.");
  ir("datos");
});
// Aviso al recargar o cerrar la pestaña si hay cambios de Limpieza sin exportar
window.addEventListener("beforeunload", (ev) => { if (estado.sucio) { ev.preventDefault(); ev.returnValue = ""; } });

/* ---------- Tema claro/oscuro ---------- */
const temaActual = () => document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
$("btnTema").addEventListener("click", () => {
  const t = temaActual() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("tema", t); } catch { /* sin almacenamiento */ }
  iconoTema();
  recolorearGraficos();
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (document.documentElement.dataset.theme) return;
  iconoTema();
  recolorearGraficos();
});
// El botón muestra el tema al que se cambia: luna en tema claro, sol en tema oscuro
function iconoTema() {
  const oscuro = temaActual() === "dark", txt = oscuro ? "Cambiar a tema claro" : "Cambiar a tema oscuro";
  $("icoTema").setAttribute("href", oscuro ? "#i-sol" : "#i-luna");
  $("btnTema").setAttribute("aria-label", txt);
  $("btnTema").title = txt;
}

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
// Un decimal para porcentajes y diferencias en puntos (los CSV de datos conservan todos los decimales)
const dec1 = (n) => (Number.isFinite(n) ? n.toLocaleString("es-PE", { maximumFractionDigits: 1 }) : "—");
const pct = (v) => `${dec1(v * 100)} %`;
// Tarjeta KPI; los valores que son texto (p. ej. el nombre de un modelo) usan una fuente menor
function kpi(valor, texto) {
  const d = document.createElement("div"), v = typeof valor === "number" ? fmt(valor) : String(valor);
  d.className = /[a-záéíóúñ]/i.test(v) ? "kpi texto" : "kpi";
  d.append(celda("b", v), celda("span", texto));
  return d;
}
function icono(id) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  svg.setAttribute("class", "ico"); svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#" + id); svg.append(use);
  return svg;
}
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
// acciones: [[texto del botón, vista], …] para ofrecer el siguiente paso
function aviso(texto, acciones = []) {
  const t = $("toast");
  t.replaceChildren(celda("div", texto));
  if (acciones.length) {
    const a = document.createElement("div");
    a.className = "acciones";
    acciones.forEach(([etq, vista]) => {
      const b = celda("button", etq, "btn sec");
      b.dataset.ir = vista;
      b.addEventListener("click", () => t.classList.add("oculto"));
      a.append(b);
    });
    t.append(a);
  }
  t.classList.remove("oculto");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("oculto"), acciones.length ? 8000 : 3000);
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
  Object.assign(estado, { cab: [], filas: [], nombre: "", numericas: [], stats: [], archivo: null, historial: [], orden: { col: -1, asc: true }, pagina: 0, sucio: false });
  if (estado.grafico) { estado.grafico.destroy(); estado.grafico = null; }
  $("archivo").value = "";
  $("buscar").value = "";
  const b = document.createElement("b"); b.textContent = "Elige un archivo CSV";
  $("dropTexto").replaceChildren(b, " o arrástralo aquí");
  $("btnProcesar").disabled = true;
  $("validacion").replaceChildren(celda("p", "Aún no se ha procesado ningún archivo.", "hint mb-0"));
  $("gMsg").textContent = "";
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
// Elegir o soltar un archivo lo procesa de inmediato
function elegir(f) {
  estado.archivo = f;
  $("dropTexto").replaceChildren(icono("i-archivo"), ` ${f.name} (${(f.size / 1024).toFixed(1)} KB)`);
  $("btnProcesar").disabled = false;
  procesar();
}
function validacionMsg(tipo, texto) { $("validacion").replaceChildren(celda("div", texto, "msg " + tipo)); }
// Bloque «Carga un CSV» de las vistas que necesitan datos
function pintarVacios() {
  document.querySelectorAll(".vacio-bloque").forEach((c) => {
    const a = document.createElement("div");
    a.className = "acciones";
    const ej = celda("button", "Datos de ejemplo", "btn sec btn-dataset"), vi = celda("button", "Vinos (UCI)", "btn sec btn-dataset");
    ej.dataset.url = "/sample.csv"; vi.dataset.url = "/datasets/vinos.csv";
    a.append(celda("button", "Subir archivo CSV", "btn btn-subir"), ej, vi);
    c.replaceChildren(celda("p", "Carga un archivo CSV para usar esta sección."), a);
  });
}
pintarVacios();
document.querySelectorAll(".btn-dataset").forEach((b) => b.addEventListener("click", async () => {
  const url = b.dataset.url;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error();
    elegir(new File([await r.text()], url.split("/").pop(), { type: "text/csv" }));
  } catch {
    validacionMsg("err", "No se pudo cargar el archivo de ejemplo.");
    aviso("No se pudo cargar el archivo de ejemplo.");
  }
}));

$("btnProcesar").addEventListener("click", procesar);
async function procesar() {
  const f = estado.archivo;
  if (!f) return;
  if (f.size > 25 * 1024 * 1024) { validacionMsg("err", "El archivo supera 25 MB."); return; }
  const btn = $("btnProcesar");
  btn.disabled = true; btn.textContent = "Procesando…";
  try {
    const { sep, filas } = parseCSV(await f.text());
    if (filas.length < 2) { validacionMsg("err", "El archivo está vacío o solo tiene encabezado."); return; }

    const cab = nombresUnicos(filas[0].map((h, i) => h.trim() || `columna_${i + 1}`));
    const datos = filas.slice(1);
    const irregulares = datos.filter((r) => r.length !== cab.length).length;
    const norm = datos.map((r) => cab.map((_, i) => (r[i] ?? "").trim()));

    Object.assign(estado, { cab, filas: norm, nombre: f.name, historial: [], orden: { col: -1, asc: true }, pagina: 0, sucio: false });
    $("buscar").value = "";
    calcular();

    const sepNombre = { ",": "coma", ";": "punto y coma", "\t": "tabulación", "|": "barra vertical" }[sep];
    const p = perfilGeneral();
    const k = document.createElement("div");
    k.className = "kpis";
    [[norm.length, "Filas de datos"], [cab.length, "Columnas"], [estado.numericas.length, "Numéricas"], [cab.length - estado.numericas.length, "Texto"],
      [p.vacios, "Celdas vacías"], [p.duplicadas, "Filas duplicadas"]].forEach(([v, t]) => k.append(kpi(num(v), t)));
    $("validacion").replaceChildren(celda("p", `Archivo válido: ${f.name} · separador: ${sepNombre}`, "hint"), k);
    if (irregulares) $("validacion").append(celda("div", `${num(irregulares)} fila(s) tenían distinto número de columnas; se rellenaron o recortaron.`, "msg warn"));

    prepararSelects();
    renderTodo();
    // Siguiente paso: desde Datos se ofrecen accesos directos; en otras vistas ya se ven los resultados
    if (!$("view-datos").classList.contains("oculto")) aviso(`Se cargó ${f.name}.`, [["Ver estadística", "stats"], ["Graficar", "graficos"], ["Entrenar modelo", "modelos"]]);
    // Solo metadatos al servidor (nunca el contenido)
    fetch("/api/analisis", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archivo: f.name, filas: norm.length, columnas: cab.length }) }).catch(() => {});
  } catch {
    validacionMsg("err", "No se pudo leer el archivo. ¿Es un CSV de texto?");
  } finally {
    btn.disabled = false; btn.textContent = "Volver a procesar";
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
// r de Pearson con las filas donde ambas columnas tienen número (n queda en pearson.n)
function pearson(a, b) {
  const xs = [], ys = [];
  for (let k = 0; k < a.length; k++) if (esFinito(a[k]) && esFinito(b[k])) { xs.push(a[k]); ys.push(b[k]); }
  const n = xs.length; pearson.n = n;
  if (n < 2) return NaN;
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
    [p.vacios, "Celdas vacías"], [p.duplicadas, "Filas duplicadas"]].forEach(([v, t]) => k.append(kpi(num(v), t)));
  $("statsVacio").classList.toggle("oculto", !hay || estado.stats.length > 0);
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
        pct(vac / estado.filas.length), m.unicos, m.valor ?? "—", m.veces], "num"));
    });
  }

  const c = $("tablaCorr"), cp = $("tablaCorrP"); c.replaceChildren(); cp.replaceChildren();
  if (estado.numericas.length < 2) {
    if (hay) c.append(fila("td", ["Se necesitan al menos dos columnas numéricas."]));
    return;
  }
  const cols = estado.numericas.map(columnaNum), k2 = estado.numericas.length;
  // r, n y valor p de cada par (se calcula una vez y se usa en las dos tablas)
  const pares = [], celdaPar = estado.numericas.map(() => Array(k2));
  for (let a = 0; a < k2; a++) for (let b = a + 1; b < k2; b++) {
    const r = pearson(cols[a], cols[b]), n = pearson.n, p = pValorPearson(r, n);
    celdaPar[a][b] = celdaPar[b][a] = { r, p };
    pares.push({ a: estado.cab[estado.numericas[a]], b: estado.cab[estado.numericas[b]], r, n, p });
  }
  const estrellas = (p) => (p < 0.01 ? " **" : p < 0.05 ? " *" : "");
  c.append(fila("th", ["Variable", ...estado.numericas.map((i) => estado.cab[i])]));
  estado.numericas.forEach((i, a) => {
    const r = document.createElement("tr"); r.append(celda("th", estado.cab[i]));
    estado.numericas.forEach((_, b) => {
      const v = a === b ? 1 : celdaPar[a][b].r;
      const td = celda("td", fmt(v) + (a === b ? "" : estrellas(celdaPar[a][b].p)), "num");
      if (esFinito(v)) td.style.background = v >= 0 ? `rgba(20,184,166,${Math.abs(v) * 0.55})` : `rgba(239,68,68,${Math.abs(v) * 0.5})`;
      r.append(td);
    });
    c.append(r);
  });
  cp.append(fila("th", ["Variable A", "Variable B", "r", "n", "t", "Valor p", "¿Significativa? (α = 0.05)"]));
  pares.sort((x, y) => (esFinito(x.p) ? x.p : 2) - (esFinito(y.p) ? y.p : 2)).forEach((q) => {
    const t = q.n > 2 && Math.abs(q.r) < 1 ? q.r * Math.sqrt((q.n - 2) / (1 - q.r * q.r)) : NaN;
    const pTxt = !esFinito(q.p) ? "—" : q.p < 1e-4 ? "< 0.0001" : fmt(q.p);
    cp.append(fila("td", [q.a, q.b, q.r, q.n, t, pTxt, !esFinito(q.p) ? "—" : q.p < 0.05 ? "Sí" : "No"], "num"));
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
    const activa = estado.orden.col === i, flecha = activa ? (estado.orden.asc ? " ▲" : " ▼") : "";
    const th = document.createElement("th"), b = celda("button", c + flecha, "orden-btn");
    b.type = "button";
    b.title = "Ordenar por " + c;
    th.setAttribute("aria-sort", activa ? (estado.orden.asc ? "ascending" : "descending") : "none");
    b.addEventListener("click", () => {
      estado.orden = { col: i, asc: estado.orden.col === i ? !estado.orden.asc : true };
      renderTabla();
      $("tablaDatos").querySelectorAll(".orden-btn")[i]?.focus();
    });
    th.append(b);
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
$("btnExportTabla").addEventListener("click", () => {
  descargar(`${baseNombre(estado.nombre)}_procesado.csv`, [estado.cab, ...filtradas()]);
  estado.sucio = false;
});

/* ---------- Limpieza ---------- */
function guardarHistorial(desc) {
  estado.historial.push({ cab: [...estado.cab], filas: estado.filas.map((r) => [...r]), desc });
  estado.sucio = true;
  if (estado.historial.length > MAX_HISTORIAL) estado.historial.shift();
}
function tras(cambio, desc) {
  calcular();
  if (estado.grafico) { estado.grafico.destroy(); estado.grafico = null; $("btnPng").disabled = true; }
  prepararSelects();
  renderTodo();
  mensajeLimpieza(cambio ? "ok" : "warn", desc);
}
function mensajeLimpieza(tipo, texto) {
  const m = $("lMsg");
  m.className = "msg " + tipo;
  m.textContent = texto;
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
$("lCol").addEventListener("change", actualizarOpLimpieza);
// Solo se ofrecen las operaciones válidas para la columna elegida (data-tipo="num" o "texto" en el HTML)
function actualizarOpLimpieza() {
  const sel = $("lOp"), hayCol = $("lCol").options.length > 0, i = +$("lCol").value, numerica = estado.numericas.includes(i);
  [...sel.options].forEach((o) => { o.disabled = hayCol && ((o.dataset.tipo === "num" && !numerica) || (o.dataset.tipo === "texto" && numerica)); });
  if (sel.selectedOptions[0]?.disabled) sel.value = [...sel.options].find((o) => !o.disabled).value;
  const op = sel.value;
  $("lValWrap").classList.toggle("oculto", op !== "valor" && op !== "renombrar");
  $("lValLabel").textContent = op === "renombrar" ? "Nuevo nombre" : "Valor de relleno";
  if (!hayCol) { $("lColInfo").textContent = ""; return; }
  const vacios = estado.filas.reduce((a, r) => a + (r[i] === "" ? 1 : 0), 0), st = estado.stats.find((x) => x.col === i);
  $("lColInfo").textContent = `«${estado.cab[i]}»: ${numerica ? "numérica" : "texto"} · ${num(vacios)} celda(s) vacía(s)` +
    (st ? ` · ${num(st.outliers)} valor(es) atípico(s)` : "") + ".";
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
  $("btnDeshacer").disabled = !estado.historial.length;
  actualizarOpLimpieza();
  if (!hay) $("lMsg").classList.add("oculto");

  const t = $("tablaOutliers"); t.replaceChildren();
  if (estado.stats.length) {
    t.append(fila("th", ["Columna", "Q1", "Q3", "Límite inferior", "Límite superior", "Atípicos", "% filas"]));
    estado.stats.forEach((s) => t.append(fila("td", [s.nombre, s.q1, s.q3, s.li, s.ls, s.outliers,
      pct(s.outliers / Math.max(1, s.n))], "num")));
  } else if (hay) t.append(fila("td", ["No hay columnas numéricas."]));

  const h = $("historial"); h.replaceChildren();
  $("historialVacio").classList.toggle("oculto", estado.historial.length > 0);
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
// Copia profunda de objetos y arreglos simples; funciones y demás objetos se comparten
const clonar = (v) => (Array.isArray(v) ? v.map(clonar)
  : v && Object.getPrototypeOf(v) === Object.prototype ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clonar(x)])) : v);
// Crea un gráfico guardando una copia intacta de su configuración (Chart.js modifica la que recibe
// y fija en ella los colores del tema), para poder redibujarlo al cambiar de tema
function crearGrafico(canvas, cfg) {
  coloresGrafico();
  const copia = clonar(cfg), g = new Chart(canvas, cfg);
  g.$cfg = copia;
  return g;
}
function rehacerGrafico(g) {
  if (!g) return g;
  const canvas = g.canvas;
  g.destroy();
  return crearGrafico(canvas, clonar(g.$cfg));
}
// Cambia los colores de los gráficos visibles sin volver a calcular nada (ni reentrenar modelos)
function recolorearGraficos() {
  if (!window.Chart) return;
  estado.grafico = rehacerGrafico(estado.grafico);
  modeloGrafico = rehacerGrafico(modeloGrafico);
  modeloGrafico2 = rehacerGrafico(modeloGrafico2);
  modeloGrafico3 = rehacerGrafico(modeloGrafico3);
}
// Llena un select con las columnas indicadas; conserva la elección previa si sigue siendo válida
function llenarSelect(id, indices, preferido) {
  const s = $(id), previo = s.value;
  s.replaceChildren(...indices.map((i) => new Option(estado.cab[i], i)));
  if (indices.map(String).includes(previo)) s.value = previo;
  else if (preferido !== undefined && indices.includes(preferido)) s.value = String(preferido);
}
function prepararSelects() {
  llenarSelect("lCol", estado.cab.map((_, i) => i));
  const g = $("gGrupo"), previoG = g.value;
  g.replaceChildren(new Option("(sin agrupar)", ""));
  columnasCategoricas().forEach((i) => g.append(new Option(estado.cab[i], i)));
  if ([...g.options].some((o) => o.value === previoG)) g.value = previoG;
  actualizarSelectsGrafico();
  prepararModelos();
}
// Cada tipo de gráfico solo ofrece columnas que puede dibujar (numéricas, o categorías primero en barras y pastel)
function actualizarSelectsGrafico() {
  const t = $("gTipo").value, nums = estado.numericas, todas = estado.cab.map((_, i) => i), cats = columnasCategoricas();
  const xs = ["hist", "caja", "disp"].includes(t) ? nums : t === "barras" || t === "pastel" ? [...cats, ...todas.filter((i) => !cats.includes(i))] : todas;
  llenarSelect("gX", xs);
  const x = +$("gX").value;
  llenarSelect("gY", nums, nums.find((i) => i !== x));
  $("gYwrap").classList.toggle("oculto", !["disp", "linea"].includes(t));
  $("gGrupoWrap").classList.toggle("oculto", t !== "caja");
  const falta = !$("gX").options.length || (["disp", "linea"].includes(t) && !$("gY").options.length);
  $("gMsg").textContent = !estado.filas.length ? "" : falta ? "No hay columnas numéricas para este tipo de gráfico." : "Elige las columnas y pulsa Graficar.";
  $("btnGraficar").disabled = falta;
}
$("gTipo").addEventListener("change", actualizarSelectsGrafico);
// Columnas de texto con entre 2 y 20 categorías (sirven para agrupar o como entrada one-hot)
function columnasCategoricas() {
  return estado.cab.map((_, i) => i).filter((i) => {
    if (estado.numericas.includes(i)) return false;
    const u = new Set();
    for (const r of estado.filas) if (r[i] !== "") { u.add(r[i]); if (u.size > 20) return false; }
    return u.size >= 2;
  });
}
// Dibuja mediana y bigotes sobre las cajas (barras flotantes Q1–Q3)
const pluginCaja = {
  id: "caja",
  afterDatasetsDraw(chart) {
    const cajas = chart.config.options.plugins.caja?.cajas;
    if (!cajas) return;
    const { ctx } = chart, y = chart.scales.y, meta = chart.getDatasetMeta(0);
    ctx.save();
    ctx.strokeStyle = cssVar("--texto"); ctx.lineWidth = 1.5;
    meta.data.forEach((barra, i) => {
      const c = cajas[i], x = barra.x, w = barra.width / 2, tapa = w / 2;
      const linea = (x0, y0, x1, y1) => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
      const py = (v) => y.getPixelForValue(v);
      linea(x, py(c.q3), x, py(c.bigoteSup)); linea(x - tapa, py(c.bigoteSup), x + tapa, py(c.bigoteSup));
      linea(x, py(c.q1), x, py(c.bigoteInf)); linea(x - tapa, py(c.bigoteInf), x + tapa, py(c.bigoteInf));
      ctx.lineWidth = 2.5; linea(x - w, py(c.mediana), x + w, py(c.mediana)); ctx.lineWidth = 1.5;
    });
    ctx.restore();
  },
};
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
  if (!window.Chart) { $("gMsg").textContent = "No se pudo cargar la librería de gráficos. Revisa tu conexión y recarga la página."; return; }
  if (!estado.filas.length || !$("gX").options.length) return;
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
  } else if (tipo === "caja") {
    if (!reqNum([x], "El diagrama de caja requiere una columna numérica (Columna X).")) return;
    const gv = $("gGrupo").value, g = gv === "" ? -1 : +gv;
    let grupos = [[nx, estado.filas]];
    if (g >= 0) {
      const m = new Map();
      estado.filas.forEach((r) => { if (r[g] !== "") { if (!m.has(r[g])) m.set(r[g], []); m.get(r[g]).push(r); } });
      grupos = [...m.entries()].sort((a, b) => b[1].length - a[1].length);
      if (grupos.length > 15) { grupos = grupos.slice(0, 15); nota = "Se muestran las 15 categorías más frecuentes."; }
    }
    const cajas = [], etiquetas = [];
    grupos.forEach(([nombre, filas]) => {
      const c = resumenCaja(filas.map((r) => aNum(r[x])).filter(esFinito));
      if (c) { cajas.push(c); etiquetas.push(`${nombre} (n=${num(c.n)})`); }
    });
    if (!cajas.length) { $("gMsg").textContent = "No hay valores numéricos para graficar."; return; }
    const [ymin] = extremos(cajas.map((c) => c.min)), [, ymax] = extremos(cajas.map((c) => c.max));
    const atip = cajas.flatMap((c, i) => c.atipicos.slice(0, 1000).map((v) => ({ x: etiquetas[i], y: v })));
    cfg = { type: "bar", data: { labels: etiquetas, datasets: [
      { label: "Q1 – Q3 (línea: mediana)", data: cajas.map((c) => [c.q1, c.q3]), backgroundColor: COLORES[0] + "55", borderColor: COLORES[0], borderWidth: 1.5, borderSkipped: false, barPercentage: 0.55 },
      { type: "scatter", label: "Atípicos", data: atip, backgroundColor: COLORES[3], pointRadius: 3 }] },
      options: { ...ejes(g >= 0 ? estado.cab[g] : "", nx),
        plugins: { caja: { cajas }, tooltip: { callbacks: { label: (it) => {
          if (it.datasetIndex === 1) return `Atípico: ${fmt(it.parsed.y)}`;
          const c = cajas[it.dataIndex];
          return [`Máx: ${fmt(c.max)}`, `Q3: ${fmt(c.q3)}`, `Mediana: ${fmt(c.mediana)}`, `Q1: ${fmt(c.q1)}`, `Mín: ${fmt(c.min)}`, `Atípicos: ${c.atipicos.length}`];
        } } } } },
      plugins: [pluginCaja] };
    const margen = (ymax - ymin) * 0.05 || 1;
    Object.assign(cfg.options.scales.y, { min: ymin - margen, max: ymax + margen });
  } else if (tipo === "barras" || tipo === "pastel") {
    const top = conteoCategorias(x, tipo === "pastel" ? 9 : 15);
    const ds = { label: `Frecuencia de ${nx}`, data: top.map((e) => e[1]) };
    if (tipo === "pastel") cfg = { type: "pie", data: { labels: top.map((e) => e[0]), datasets: [{ ...ds, backgroundColor: COLORES, borderColor: () => cssVar("--panel") }] } };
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
  estado.grafico = crearGrafico($("canvas"), cfg);
  $("canvas").setAttribute("aria-label", `${$("gTipo").selectedOptions[0].text}: ${nx}${["disp", "linea"].includes(tipo) ? ` frente a ${ny}` : ""}`);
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
let modeloGrafico = null, modeloGrafico2 = null, modeloGrafico3 = null, ultimosGrupos = null, ultimoClasif = null;
const CLASIFICADORES = ["arbol", "bayes", "comparar"];
const SIN_OBJETIVO = ["kmeans", "pca"];
function ocultarModelo() {
  [modeloGrafico, modeloGrafico2, modeloGrafico3].forEach((g) => g && g.destroy());
  modeloGrafico = modeloGrafico2 = modeloGrafico3 = null;
  ultimosGrupos = ultimoClasif = null;
  $("mGraf3Wrap").classList.add("oculto");
  $("mPred").classList.add("oculto");
  $("mRes").classList.add("oculto");
  $("mGraf2Wrap").classList.add("oculto");
  $("btnAddGrupo").classList.add("oculto");
  $("mMsg").classList.add("oculto");
}
function prepararModelos() {
  ocultarModelo();
  const tipo = $("mTipo").value, obj = $("mObj"), previo = obj.value;
  const clasif = CLASIFICADORES.includes(tipo);
  obj.replaceChildren();
  // Regresión: objetivo numérico. Clasificadores: objetivo con pocas categorías (≤ 20 valores distintos).
  const orden = estado.cab.map((_, i) => i);
  if (clasif) orden.sort((a, b) => estado.numericas.includes(a) - estado.numericas.includes(b)); // texto primero
  orden.forEach((i) => {
    const ok = tipo === "regresion" ? estado.numericas.includes(i)
      : new Set(estado.filas.map((r) => r[i]).filter((v) => v !== "")).size <= 20;
    if (ok) obj.append(new Option(estado.cab[i], i));
  });
  if ([...obj.options].some((o) => o.value === previo)) obj.value = previo;
  $("mObjWrap").classList.toggle("oculto", SIN_OBJETIVO.includes(tipo));
  $("mKWrap").classList.toggle("oculto", tipo !== "kmeans");
  $("mProfWrap").classList.toggle("oculto", tipo !== "arbol" && tipo !== "comparar");
  $("mCritWrap").classList.toggle("oculto", tipo !== "arbol");
  $("mEscWrap").classList.toggle("oculto", tipo !== "pca");
  pintarVariables();
}
function pintarVariables() {
  const caja = $("mVars"), marcadas = new Set([...caja.querySelectorAll("input:checked")].map((x) => +x.value));
  const objetivo = SIN_OBJETIVO.includes($("mTipo").value) ? -1 : +$("mObj").value;
  const cats = columnasCategoricas().filter((i) => i !== objetivo);
  const candidatas = [...estado.numericas.filter((i) => i !== objetivo), ...cats];
  const primeraVez = !caja.children.length || ![...marcadas].some((i) => candidatas.includes(i));
  caja.replaceChildren();
  let nNum = 0;
  candidatas.forEach((i) => {
    const l = document.createElement("label"), cb = document.createElement("input"), esCat = cats.includes(i);
    cb.type = "checkbox"; cb.value = i;
    cb.checked = primeraVez ? !esCat && nNum++ < 3 : marcadas.has(i); // por defecto, las tres primeras numéricas
    l.append(cb, estado.cab[i]);
    if (esCat) { l.append(celda("span", "texto", "etiqueta")); l.title = "Se codifica en one-hot"; }
    caja.append(l);
  });
  if (!candidatas.length && estado.filas.length) caja.append(celda("span", "No hay columnas disponibles.", "hint"));
  $("mVarsNota").classList.toggle("oculto", !cats.length);
}
$("mTipo").addEventListener("change", prepararModelos);
$("mObj").addEventListener("change", () => { ocultarModelo(); pintarVariables(); });
// Atajos para marcar variables de entrada
document.querySelectorAll("[data-marcar]").forEach((b) => b.addEventListener("click", () => {
  const modo = b.dataset.marcar;
  $("mVars").querySelectorAll("input").forEach((cb) => { cb.checked = modo === "todas" || (modo === "numericas" && estado.numericas.includes(+cb.value)); });
}));
function errorModelo(t) { const m = $("mMsg"); m.textContent = t; m.classList.remove("oculto"); }
function kpisModelo(lista) {
  const k = $("mKpis"); k.replaceChildren();
  lista.forEach(([v, t]) => k.append(kpi(v, t)));
}
// posicion: false/1 = primer gráfico, true/2 = segundo, 3 = tercero
function graficoModelo(titulo, cfg, posicion = false) {
  if (!window.Chart) return;
  coloresGrafico();
  const n = posicion === true ? 2 : posicion || 1, suf = n === 1 ? "" : String(n);
  $(`mGraf${suf}Tit`).textContent = titulo;
  $(`mCanvas${suf}`).setAttribute("aria-label", titulo);
  cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false, animation: false }, cfg.options);
  if (n > 1) $(`mGraf${n}Wrap`).classList.remove("oculto");
  if (n === 1) { if (modeloGrafico) modeloGrafico.destroy(); modeloGrafico = crearGrafico($("mCanvas"), cfg); }
  else if (n === 2) { if (modeloGrafico2) modeloGrafico2.destroy(); modeloGrafico2 = crearGrafico($("mCanvas2"), cfg); }
  else { if (modeloGrafico3) modeloGrafico3.destroy(); modeloGrafico3 = crearGrafico($("mCanvas3"), cfg); }
}
function tabla(cab, filas) {
  const t = document.createElement("table"), w = document.createElement("div");
  t.append(fila("th", cab));
  filas.forEach((f) => t.append(fila("td", f, "num")));
  w.className = "tabla-wrap"; w.tabIndex = 0; w.append(t);
  return w;
}
function seccion(det, titulo, ...nodos) {
  const h = celda("h3", titulo);
  if (det.children.length) h.classList.add("mt-md");
  det.append(h, ...nodos);
}
// Filas completas y matriz X. Las columnas de texto se expanden en one-hot;
// quitarPrimera deja una categoría de referencia (necesario en regresión por la colinealidad con el intercepto).
function matrizEntradas(vars, objetivoOk, quitarPrimera) {
  const esNum = (i) => estado.numericas.includes(i);
  const filas = estado.filas.filter((r) => vars.every((i) => (esNum(i) ? esFinito(aNum(r[i])) : r[i] !== "")) && objetivoOk(r));
  const nombres = [], dummies = [], codif = [], referencias = [];
  vars.forEach((i) => {
    if (esNum(i)) { nombres.push(estado.cab[i]); dummies.push(null); codif.push((r) => [aNum(r[i])]); return; }
    const oh = codificarOneHot(filas.map((r) => r[i]), { quitarPrimera });
    if (oh.referencia !== null) referencias.push(`${estado.cab[i]} = ${oh.referencia}`);
    oh.usadas.forEach((v) => { nombres.push(`${estado.cab[i]}=${v}`); dummies.push({ col: estado.cab[i], valor: v }); });
    codif.push((r) => oh.codificar(r[i]));
  });
  const codificar = (r) => codif.flatMap((f) => f(r));
  return { vars, filas, X: filas.map(codificar), codificar, nombres, dummies, referencias, descartadas: estado.filas.length - filas.length };
}
$("btnEntrenar").addEventListener("click", async () => {
  ocultarModelo();
  const tipo = $("mTipo").value, vars = [...$("mVars").querySelectorAll("input:checked")].map((x) => +x.value), obj = +$("mObj").value;
  if (!vars.length) return errorModelo("Marca al menos una variable de entrada.");
  if (!SIN_OBJETIVO.includes(tipo) && !$("mObj").options.length) return errorModelo(tipo === "regresion" ? "No hay columnas numéricas para predecir." : "No hay columnas con pocas categorías (≤ 20) para predecir.");
  const objetivoOk = SIN_OBJETIVO.includes(tipo) ? () => true : tipo === "regresion" ? (r) => esFinito(aNum(r[obj])) : (r) => r[obj] !== "";
  const E = matrizEntradas(vars, objetivoOk, tipo === "regresion");
  if (!E.filas.length) return errorModelo("No quedan filas completas con esas variables.");
  if (!E.nombres.length) return errorModelo("Las variables elegidas no aportan columnas (¿solo tienen una categoría?).");
  // Muestra «Entrenando…» antes del cálculo (que bloquea el navegador mientras dura)
  const btn = $("btnEntrenar");
  btn.disabled = true; btn.textContent = "Entrenando…";
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  const det = $("mDetalle"); det.replaceChildren();
  if (E.descartadas) det.append(celda("p", `Se descartaron ${num(E.descartadas)} fila(s) con vacíos o texto en las columnas usadas.`, "hint"));
  if (E.referencias.length) det.append(celda("p", `Categoría de referencia (one-hot): ${E.referencias.join("; ")}.`, "hint"));
  try {
    if (tipo === "regresion") entrenarRegresion(E, obj, det);
    else if (tipo === "kmeans") entrenarKmeans(E, det);
    else if (tipo === "pca") entrenarPCA(E, det);
    else entrenarClasificador(tipo, E, obj, det);
    $("mRes").classList.remove("oculto");
    if (!window.Chart) $("mGrafWrap").classList.add("oculto");
  } catch (e) {
    errorModelo(e.message || "No se pudo entrenar el modelo.");
  } finally {
    btn.disabled = false; btn.textContent = "Entrenar";
  }
});

function entrenarRegresion(E, obj, det) {
  const y = E.filas.map((r) => aNum(r[obj])), X = E.X, nombres = E.nombres;
  const { entreno, prueba } = dividir(X.length);
  const m = regresionLineal(entreno.map((i) => X[i]), entreno.map((i) => y[i]));
  const evalIdx = prueba.length ? prueba : entreno, suf = prueba.length ? "(prueba)" : "(sin datos de prueba)";
  const mt = metricasRegresion(evalIdx.map((i) => y[i]), evalIdx.map((i) => m.predecir(X[i])));
  kpisModelo([[mt.r2, `R² ${suf}`], [mt.mae, `MAE ${suf}`], [mt.rmse, `RMSE ${suf}`], [m.r2, "R² (entrenamiento)"],
    [`${num(entreno.length)} / ${num(prueba.length)}`, "Filas entrenamiento / prueba"]]);
  if (!prueba.length) det.append(celda("p", "Con menos de 10 filas se entrena y evalúa con los mismos datos.", "hint"));
  const terminos = m.pesos.map((w, j) => `${w < 0 ? "− " : "+ "}${fmt(Math.abs(w))}·${nombres[j]}`).join(" ");
  seccion(det, "Ecuación del modelo", celda("div", `${estado.cab[obj]} = ${fmt(m.intercepto)} ${terminos}`, "ecuacion"));
  const coef = tabla(["Variable", "Coeficiente"], [["(intercepto)", m.intercepto], ...m.pesos.map((w, j) => [nombres[j], w])]);
  coef.classList.add("mt-md"); det.append(coef);
  const puntos = (idx) => idx.map((i) => ({ x: y[i], y: m.predecir(X[i]) }));
  const [a, b] = extremos([...y, ...X.map(m.predecir)]);
  graficoModelo("Valores reales vs. predichos", { type: "scatter", data: { datasets: [
    { label: "Entrenamiento", data: puntos(entreno), backgroundColor: COLORES[0] + "66" },
    ...(prueba.length ? [{ label: "Prueba", data: puntos(prueba), backgroundColor: COLORES[3] }] : []),
    { type: "line", label: "Predicción perfecta", data: [{ x: a, y: a }, { x: b, y: b }], borderColor: COLORES[2], pointRadius: 0, borderDash: [6, 4] }] },
    options: ejes(`${estado.cab[obj]} real`, `${estado.cab[obj]} predicho`) });
}

function entrenarKmeans(E, det) {
  const k = Math.round(+$("mK").value), X = E.X, nombres = E.nombres;
  if (!(k >= 2 && k <= 10)) throw new Error("k debe estar entre 2 y 10.");
  const m = kmeans(X, k);
  kpisModelo([[k, "Grupos"], [num(X.length), "Filas agrupadas"], [m.inercia, "Inercia (menor = más compactos)"], [m.iteraciones, "Iteraciones"]]);
  seccion(det, "Resumen por grupo", tabla(["Grupo", "Filas", ...nombres.map((n) => `Media ${n}`)], m.resumen.map((g, i) => [`Grupo ${i + 1}`, g.tam, ...g.medias])));
  // Para añadir la columna al dataset se guarda el grupo de cada fila usada
  ultimosGrupos = new Map(E.filas.map((r, i) => [r, m.grupos[i] + 1]));
  $("btnAddGrupo").classList.remove("oculto");
  const ix = 0, iy = nombres.length > 1 ? 1 : 0;
  graficoModelo(nombres.length > 1 ? `Grupos según ${nombres[ix]} y ${nombres[iy]}` : `Grupos según ${nombres[0]}`, { type: "scatter", data: {
    datasets: m.resumen.map((g, gi) => ({ label: `Grupo ${gi + 1} (${g.tam})`, backgroundColor: COLORES[gi % COLORES.length],
      data: X.map((x, i) => (m.grupos[i] === gi ? { x: x[ix], y: nombres.length > 1 ? x[iy] : 0 } : null)).filter(Boolean) })) },
    options: ejes(nombres[ix], nombres.length > 1 ? nombres[iy] : "") });
}

function entrenarPCA(E, det) {
  const estandarizada = $("mEsc").value === "1", nombres = E.nombres;
  const m = pca(E.X, { estandarizar: estandarizada });
  const d = nombres.length, nc = Math.min(d, 8);
  kpisModelo([[d, "Variables"], [pct(m.explicada[0]), "Varianza explicada por PC1"], [pct(m.acumulada[1]), "Acumulada PC1 + PC2"],
    ...(estandarizada ? [[m.autovalores.filter((v) => v > 1).length, "Componentes con autovalor > 1"]] : []), [num(E.X.length), "Filas usadas"]]);
  seccion(det, `Autovalores de la matriz de ${estandarizada ? "correlación" : "covarianza"}`,
    tabla(["Componente", "Autovalor", "% varianza", "% acumulado"], m.autovalores.map((v, k) => [`PC${k + 1}`, v, pct(m.explicada[k]), pct(m.acumulada[k])])));
  seccion(det, "Cargas (autovectores)", tabla(["Variable", ...m.componentes.slice(0, nc).map((_, k) => `PC${k + 1}`)],
    nombres.map((n, j) => [n, ...m.componentes.slice(0, nc).map((c) => c[j])])));
  const k90 = m.acumulada.findIndex((v) => v >= 0.9 - 1e-12) + 1;
  const dominante = (c) => nombres[c.reduce((a, v, j) => (Math.abs(v) > Math.abs(c[a]) ? j : a), 0)];
  seccionConclusiones(det, [
    `${k90} de ${d} componentes explican al menos el 90 % de la varianza${k90 < d ? `, así que se pueden usar ${k90} dimensiones en lugar de ${d}` : ""}.`,
    `PC1 (${pct(m.explicada[0])} de la varianza) está dominado por «${dominante(m.componentes[0])}»${d > 2 ? ` y PC2 por «${dominante(m.componentes[1])}»` : ""}.`,
    ...(estandarizada ? [] : ["Sin estandarizar, las variables con valores más grandes dominan los componentes."]),
  ]);
  const etq = m.explicada.map((_, k) => `PC${k + 1}`);
  graficoModelo("Varianza explicada por componente", { type: "bar", data: { labels: etq, datasets: [
    { label: "% varianza", data: m.explicada.map((v) => v * 100), backgroundColor: COLORES[0] },
    { type: "line", label: "% acumulado", data: m.acumulada.map((v) => v * 100), borderColor: COLORES[2], backgroundColor: COLORES[2] }] },
    options: { scales: { y: { min: 0, max: 100, title: { display: true, text: "%" } } } } });
  let pts = m.puntajes.map((p) => ({ x: p[0], y: p[1] }));
  if (pts.length > 5000) pts = pts.slice(0, 5000);
  graficoModelo("Filas proyectadas en PC1 y PC2", { type: "scatter", data: { datasets: [{ label: `${num(pts.length)} filas`, data: pts, backgroundColor: COLORES[1] }] },
    options: ejes(`PC1 (${pct(m.explicada[0])})`, `PC2 (${pct(m.explicada[1])})`) }, true);
}

function entrenarModeloClasif(tipo, Xe, ye, profundidad, criterio) {
  if (tipo === "bayes") return naiveBayes(Xe, ye);
  if (tipo === "base") { const c = mayoritaria(ye); return { predecir: () => c }; }
  return arbolDecision(Xe, ye, { profundidad, criterio });
}
function evaluarClasif(modelo, X, y, entreno, prueba) {
  const evalIdx = prueba.length ? prueba : entreno;
  const cm = matrizConfusion(evalIdx.map((i) => y[i]), evalIdx.map((i) => modelo.predecir(X[i])));
  return { cm, exEntreno: entreno.filter((i) => modelo.predecir(X[i]) === y[i]).length / entreno.length };
}
function entrenarClasificador(tipo, E, obj, det) {
  const y = E.filas.map((r) => r[obj]);
  if (new Set(y).size < 2) throw new Error("La columna objetivo necesita al menos dos categorías distintas.");
  const { entreno, prueba } = dividir(y.length);
  const Xe = entreno.map((i) => E.X[i]), ye = entreno.map((i) => y[i]);
  const prof = +$("mProf").value, suf = prueba.length ? "(prueba)" : "(sin datos de prueba)";
  const filasEP = [`${num(entreno.length)} / ${num(prueba.length)}`, "Filas entrenamiento / prueba"];
  if (!prueba.length) det.append(celda("p", "Con menos de 10 filas se entrena y evalúa con los mismos datos.", "hint"));

  const base = evaluarClasif(entrenarModeloClasif("base", Xe, ye), E.X, y, entreno, prueba);
  if (tipo === "comparar") {
    // PCA como preprocesamiento: se ajusta solo con las filas de entrenamiento (estandarizado) y se
    // conservan los componentes que explican al menos el 90 % de la varianza.
    const k90 = (p) => Math.max(1, p.acumulada.findIndex((v) => v >= 0.9 - 1e-12) + 1);
    let infoPCA = null;
    if (E.nombres.length >= 2 && Xe.length >= 3) {
      const p = pca(Xe), k = k90(p);
      if (k < E.nombres.length) infoPCA = { k, d: E.nombres.length, varianza: p.acumulada[k - 1] };
    }
    const tipos = [["Árbol (Gini)", "arbol", "gini"], ["Árbol (entropía)", "arbol", "entropia"], ["Naive Bayes", "bayes"]];
    const configs = [...tipos.map(([etq, t, crit]) => ({ etq, t, crit, pca: false })),
      ...(infoPCA ? tipos.map(([etq, t, crit]) => ({ etq: `${etq} + PCA (${infoPCA.k} comp.)`, t, crit, pca: true })) : []),
      { etq: "Clase mayoritaria (referencia)", t: "base", base: true }];
    // Entrena una configuración con las filas «ent» y la evalúa en «pru» (PCA se reajusta con «ent»)
    const correr = (cfg, ent, pru) => {
      let X = E.X;
      if (cfg.pca) { const p = pca(ent.map((i) => E.X[i])), k = k90(p); X = E.X.map((x) => p.proyectar(x, k)); }
      const modelo = entrenarModeloClasif(cfg.t, ent.map((i) => X[i]), ent.map((i) => y[i]), prof, cfg.crit);
      const evalIdx = pru.length ? pru : ent, pred = evalIdx.map((i) => modelo.predecir(X[i]));
      return { cm: matrizConfusion(evalIdx.map((i) => y[i]), pred), aciertos: pred.map((v, j) => v === y[evalIdx[j]]),
        exEntreno: ent.filter((i) => modelo.predecir(X[i]) === y[i]).length / ent.length };
    };
    const modelos = configs.map((cfg) => ({ ...cfg, ...correr(cfg, entreno, prueba) }));
    // Validación cruzada de 5 particiones (con las mismas particiones para todos los modelos)
    const KCV = 5, hayCV = y.length >= 20 && y.length <= 20000;
    if (hayCV) {
      const folds = particionesK(y.length, KCV);
      modelos.forEach((m) => {
        const f1 = folds.map((f) => correr(m, f.entreno, f.prueba).cm.macro.f1), media = f1.reduce((a, v) => a + v, 0) / KCV;
        m.cv = { media, desv: Math.sqrt(f1.reduce((a, v) => a + (v - media) ** 2, 0) / (KCV - 1)) };
      });
    } else det.append(celda("p", y.length < 20 ? "La validación cruzada necesita al menos 20 filas." : `Con más de ${num(20000)} filas se omite la validación cruzada para no bloquear el navegador.`, "hint"));
    const reales = modelos.filter((m) => !m.base), puntaje = (m) => (hayCV ? m.cv.media : m.cm.macro.f1);
    const mejorDe = (lista) => lista.reduce((a, b) => (puntaje(b) > puntaje(a) ? b : a));
    const mejor = mejorDe(reales), criterio = hayCV ? `F1 macro medio en validación cruzada (${KCV} particiones)` : `F1 macro ${suf}`;
    kpisModelo([[mejor.etq, `Mejor modelo · ${criterio}`], [pct(puntaje(mejor)), "F1 macro del mejor"], ...(hayCV ? [[pct(mejor.cm.macro.f1), "F1 macro del mejor (prueba 70/30)"]] : []),
      [pct(mejor.cm.exactitud), `Exactitud del mejor ${suf}`], filasEP]);
    const masMenos = (cv) => `${pct(cv.media)} ± ${dec1(cv.desv * 100)}`;
    seccion(det, `Comparación ${suf} · árboles con profundidad ${prof}`, tabla(["Modelo", "Exactitud", "Precisión macro", "Recall macro", "F1 macro",
      ...(hayCV ? [`F1 macro CV (${KCV} part.)`] : []), "Exactitud (entrenamiento)"],
      modelos.map((m) => [m.etq, pct(m.cm.exactitud), pct(m.cm.macro.precision), pct(m.cm.macro.recall), pct(m.cm.macro.f1), ...(hayCV ? [masMenos(m.cv)] : []), pct(m.exEntreno)])));
    if (infoPCA) det.append(celda("p", `PCA ajustado con las filas de entrenamiento (variables estandarizadas): ${infoPCA.k} de ${infoPCA.d} componentes explican el ${pct(infoPCA.varianza)} de la varianza.${hayCV ? " En la validación cruzada se reajusta en cada partición con el mismo criterio (≥ 90 %)." : ""}`, "hint"));
    // McNemar: ¿el mejor modelo se equivoca en filas distintas que cada uno de los otros, más de lo esperable por azar?
    let pruebas = [];
    if (prueba.length) {
      pruebas = modelos.filter((m) => m !== mejor).map((m) => ({ m, ...mcnemar(mejor.aciertos, m.aciertos) }));
      seccion(det, `Prueba de McNemar · ${mejor.etq} frente a cada modelo (prueba)`, tabla(["Modelo", "Solo acierta el mejor", "Solo acierta el otro", "Valor p", "¿Diferencia significativa (p < 0.05)?"],
        pruebas.map((r) => [r.m.etq, r.b, r.c, valorP(r.p), r.p < 0.05 ? "Sí" : "No"])));
    }
    const ganancias = seccionGanancia(det, E, y, obj);
    const lineas = [
      `El mejor modelo según el ${criterio} es ${mejor.etq} (${pct(puntaje(mejor))}${hayCV ? `, desviación de ${dec1(mejor.cv.desv * 100)} puntos entre particiones` : ""}), frente a ${pct(puntaje(modelos.find((m) => m.base)))} de la clase mayoritaria.`,
      lineaSobreajuste(mejor),
    ];
    if (infoPCA) {
      const sin = mejorDe(reales.filter((m) => !m.pca)), con = mejorDe(reales.filter((m) => m.pca));
      lineas.push(`Reducir de ${infoPCA.d} a ${infoPCA.k} dimensiones con PCA ${efecto(puntaje(con), puntaje(sin))}: mejor F1 macro ${pct(puntaje(con))} con PCA y ${pct(puntaje(sin))} sin PCA${hayCV ? " (validación cruzada)" : ""}.`);
      const nb = reales.find((m) => m.pca && m.t === "bayes"), nb0 = reales.find((m) => !m.pca && m.t === "bayes");
      lineas.push(`En Naive Bayes, PCA ${efecto(puntaje(nb), puntaje(nb0))} (${pct(puntaje(nb0))} → ${pct(puntaje(nb))})${puntaje(nb) > puntaje(nb0) + 0.0005 ? "; los componentes no están correlacionados, lo que se acerca más a la hipótesis de independencia del modelo" : ""}.`);
    }
    if (pruebas.length) {
      const sig = pruebas.filter((r) => r.p < 0.05 && r.b > r.c).map((r) => r.m.etq), noSig = pruebas.filter((r) => r.p >= 0.05).map((r) => r.m.etq);
      lineas.push(sig.length ? `Según McNemar, ${mejor.etq} es significativamente mejor (p < 0.05) que: ${sig.join(", ")}.` : `Según McNemar, ${mejor.etq} no es significativamente mejor que ningún otro modelo en las filas de prueba.`);
      if (noSig.length) lineas.push(`La diferencia con ${noSig.join(", ")} no es significativa: con estos datos podrían rendir igual.`);
    }
    lineas.push(...lineasComunes(ganancias, obj, prueba.length));
    seccionConclusiones(det, lineas);
    graficoModelo(`Comparación de modelos ${suf}`, { type: "bar", data: { labels: modelos.map((m) => m.etq), datasets: [
      { label: "Exactitud", data: modelos.map((m) => m.cm.exactitud * 100), backgroundColor: COLORES[0] },
      { label: "F1 macro", data: modelos.map((m) => m.cm.macro.f1 * 100), backgroundColor: COLORES[1] }] },
      options: { scales: { y: { min: 0, max: 100, title: { display: true, text: "%" } } } } });
    return;
  }

  const modelo = entrenarModeloClasif(tipo, Xe, ye, prof, $("mCrit").value);
  const { cm, exEntreno } = evaluarClasif(modelo, E.X, y, entreno, prueba);
  kpisModelo([[pct(cm.exactitud), `Exactitud ${suf}`], [pct(cm.macro.f1), `F1 macro ${suf}`], [pct(exEntreno), "Exactitud (entrenamiento)"], filasEP]);
  const resumen = (nombre, p) => [nombre, pct(p.precision), pct(p.recall), pct(p.f1), cm.porClase.reduce((a, c) => a + c.soporte, 0)];
  seccion(det, `Métricas por clase ${suf}`, tabla(["Clase", "Precisión", "Recall", "F1", "Soporte"],
    [...cm.porClase.map((c) => [c.clase, pct(c.precision), pct(c.recall), pct(c.f1), c.soporte]), resumen("Promedio macro", cm.macro), resumen("Promedio ponderado", cm.ponderado)]));
  const tc = document.createElement("table");
  tc.append(fila("th", ["Real \\ Predicho", ...cm.clases]));
  cm.m.forEach((f, a) => { const tr = fila("td", [cm.clases[a], ...f], "num"); [...tr.children].slice(1).forEach((td, b) => a === b && td.classList.add("acierto")); tc.append(tr); });
  const wc = document.createElement("div"); wc.className = "tabla-wrap"; wc.tabIndex = 0; wc.append(tc);
  seccion(det, "Matriz de confusión", wc);
  if (tipo === "arbol") {
    seccion(det, `Reglas aprendidas (${modelo.criterio === "entropia" ? "entropía" : "Gini"})`, celda("pre", reglasArbol(modelo.raiz, E.nombres, fmt, E.dummies).join("\n"), "reglas"));
  } else {
    seccion(det, "Parámetros por clase", tabla(["Clase", "Filas", "P(clase)", ...E.nombres.map((n, j) => (modelo.binaria[j] ? `P(${n})` : `Media ${n}`))],
      modelo.porClase.map((pc) => [pc.clase, pc.n, pct(pc.prior), ...E.nombres.map((_, j) => (modelo.binaria[j] ? pct(pc.probUno[j]) : pc.medias[j]))])));
  }
  const ganancias = seccionGanancia(det, E, y, obj);
  const curva = tipo === "arbol" ? curvaSesgoVarianza(E, y, entreno, prueba, $("mCrit").value) : null;
  const peor = cm.porClase.filter((c) => c.soporte).reduce((a, b) => (b.f1 < a.f1 ? b : a), { f1: Infinity });
  seccionConclusiones(det, [
    `Exactitud de ${pct(cm.exactitud)} frente a ${pct(base.cm.exactitud)} de predecir siempre la clase mayoritaria (${difPuntos(cm.exactitud, base.cm.exactitud)}).`,
    lineaSobreajuste({ cm, exEntreno }),
    ...(Number.isFinite(peor.f1) && cm.porClase.length > 1 ? [`La clase más difícil es «${peor.clase}» (F1 ${pct(peor.f1)}).`] : []),
    ...(curva ? [lineaCurva(curva, prof)] : []),
    ...lineasComunes(ganancias, obj, prueba.length),
  ]);
  prepararPrediccion(tipo, modelo, E);
  graficoModelo(`Precisión, recall y F1 por clase ${suf}`, { type: "bar", data: { labels: cm.porClase.map((c) => c.clase), datasets: [
    { label: "Precisión", data: cm.porClase.map((c) => c.precision * 100), backgroundColor: COLORES[0] },
    { label: "Recall", data: cm.porClase.map((c) => c.recall * 100), backgroundColor: COLORES[1] },
    { label: "F1", data: cm.porClase.map((c) => c.f1 * 100), backgroundColor: COLORES[2] }] },
    options: { scales: { y: { min: 0, max: 100, title: { display: true, text: "%" } } } } });
  if (tipo === "arbol") {
    // Importancia simple: cuántas filas pasan por divisiones de cada variable
    const uso = E.nombres.map(() => 0);
    const rec = (n) => { if (!n.hoja) { uso[n.j] += n.n; rec(n.izq); rec(n.der); } };
    rec(modelo.raiz);
    graficoModelo("Variables más usadas por el árbol", { type: "bar", data: { labels: E.nombres, datasets: [{ label: "Filas evaluadas en sus divisiones", data: uso, backgroundColor: COLORES[0] }] },
      options: { indexAxis: "y" } }, true);
    graficoModelo(`Curva sesgo-varianza: error según la profundidad (${curva.etqVal})`, { type: "line", data: { labels: curva.profs, datasets: [
      { label: "Error de entrenamiento", data: curva.errEnt.map((v) => v * 100), borderColor: COLORES[0], backgroundColor: COLORES[0] },
      { label: `Error de ${curva.etqVal}`, data: curva.errVal.map((v) => v * 100), borderColor: COLORES[3], backgroundColor: COLORES[3] }] },
      options: ejes("Profundidad máxima del árbol", "Error (%)") }, 3);
  }
}
// Error de entrenamiento y de validación (cruzada si hay ≥ 20 filas; si no, prueba 70/30) para profundidades 1–10
function curvaSesgoVarianza(E, y, entreno, prueba, criterio) {
  const profs = Array.from({ length: 10 }, (_, i) => i + 1), n = y.length;
  const error = (ent, pru, p) => {
    const m = arbolDecision(ent.map((i) => E.X[i]), ent.map((i) => y[i]), { profundidad: p, criterio });
    const fallos = (idx) => idx.filter((i) => m.predecir(E.X[i]) !== y[i]).length / idx.length;
    return [fallos(ent), fallos(pru.length ? pru : ent)];
  };
  const usarCV = n >= 20 && n <= 20000, folds = usarCV ? particionesK(n, 5) : [{ entreno, prueba }];
  const errEnt = [], errVal = [];
  profs.forEach((p) => {
    const r = folds.map((f) => error(f.entreno, f.prueba, p));
    errEnt.push(r.reduce((a, v) => a + v[0], 0) / r.length);
    errVal.push(r.reduce((a, v) => a + v[1], 0) / r.length);
  });
  const mejor = profs[errVal.reduce((k, v, i) => (v < errVal[k] - 1e-12 ? i : k), 0)];
  return { profs, errEnt, errVal, mejor, etqVal: usarCV ? "validación cruzada" : prueba.length ? "prueba" : "entrenamiento" };
}
function lineaCurva(c, prof) {
  if (c.mejor === prof) return `En la curva sesgo-varianza, la profundidad ${prof} es la de menor error de ${c.etqVal} (${pct(c.errVal[prof - 1])}).`;
  return `En la curva sesgo-varianza, el menor error de ${c.etqVal} se logra con profundidad ${c.mejor} (${pct(c.errVal[c.mejor - 1])}), frente a ${pct(c.errVal[prof - 1])} con ${prof}` +
    (c.mejor < prof ? ": más profundidad solo se ajusta al ruido del entrenamiento (varianza)." : ": con menos profundidad el árbol es demasiado simple (sesgo).");
}
/* Predecir una fila nueva con el último árbol o Naive Bayes entrenado */
function prepararPrediccion(tipo, modelo, E) {
  ultimoClasif = { tipo, modelo, E };
  const caja = $("mPredCampos");
  caja.replaceChildren();
  $("mPredRes").replaceChildren();
  E.vars.forEach((i) => {
    const d = document.createElement("div"), id = `mPredV${i}`, lab = celda("label", estado.cab[i]);
    lab.htmlFor = id;
    let campo;
    if (estado.numericas.includes(i)) {
      const vals = Float64Array.from(E.filas.map((r) => aNum(r[i]))).sort();
      campo = document.createElement("input"); campo.type = "number"; campo.step = "any"; campo.value = String(+cuantil(vals, 0.5).toFixed(6));
    } else {
      campo = document.createElement("select");
      [...new Set(E.filas.map((r) => r[i]))].sort(ordenarClases).forEach((v) => campo.append(new Option(v, v)));
      campo.value = moda(E.filas.map((r) => r[i])).valor;
    }
    campo.id = id; campo.dataset.col = i;
    d.append(lab, campo); caja.append(d);
  });
  $("mPredNota").textContent = `Valores iniciales: mediana (numéricas) o moda (texto) de las filas usadas. Modelo: ${tipo === "bayes" ? "Naive Bayes" : "árbol de decisión"}.`;
  $("mPred").classList.remove("oculto");
}
$("btnPredecir").addEventListener("click", () => {
  if (!ultimoClasif) return;
  const { tipo, modelo, E } = ultimoClasif, fila = [], res = $("mPredRes");
  res.replaceChildren();
  for (const c of $("mPredCampos").querySelectorAll("[data-col]")) {
    const i = +c.dataset.col;
    if (estado.numericas.includes(i) && !esFinito(aNum(c.value))) { res.append(celda("p", `Escribe un número válido en «${estado.cab[i]}».`, "msg err")); return; }
    fila[i] = c.value;
  }
  const x = E.codificar(fila);
  res.append(celda("div", `Predicción: ${modelo.predecir(x)}`, "ecuacion"));
  if (tipo === "bayes") {
    const p = modelo.probabilidades(x), orden = modelo.clases.map((c, k) => [c, p[k]]).sort((a, b) => b[1] - a[1]);
    const t = tabla(["Clase", "Probabilidad"], orden.map(([c, v]) => [c, v < 0.0001 ? "< 0.01 %" : pct(v)]));
    t.classList.add("mt-md"); res.append(t);
  }
});
// Entropía del objetivo y ganancia de información de cada variable original (antes del one-hot)
function seccionGanancia(det, E, y, obj) {
  const filas = E.vars.map((i) => {
    const numerica = estado.numericas.includes(i);
    const g = gananciaInformacion(E.filas.map((r) => (numerica ? aNum(r[i]) : r[i])), y, numerica);
    return [estado.cab[i], numerica ? "Numérica" : "Texto", g.ganancia, numerica ? (esFinito(g.umbral) ? `≤ ${fmt(g.umbral)}` : "—") : `${g.ramas} categorías`];
  }).sort((a, b) => b[2] - a[2]);
  seccion(det, `Ganancia de información · entropía de «${estado.cab[obj]}» = ${fmt(entropia(y))} bits`,
    tabla(["Variable", "Tipo", "Ganancia (bits)", "Mejor división"], filas));
  return filas;
}
/* Conclusiones automáticas a partir de los resultados */
const valorP = (p) => (p < 0.001 ? "< 0.001" : fmt(p));
const difPuntos = (a, b) => { const d = (a - b) * 100; return Math.abs(d) < 0.05 ? "sin diferencia" : `${d > 0 ? "+" : "−"}${dec1(Math.abs(d))} puntos`; };
const efecto = (con, sin) => (Math.abs(con - sin) < 0.0005 ? "no cambia el resultado" : con > sin ? "mejora el resultado" : "empeora el resultado");
function lineaSobreajuste({ cm, exEntreno }) {
  const brecha = exEntreno - cm.exactitud;
  return brecha > 0.1 ? `Posible sobreajuste: exactitud de ${pct(exEntreno)} en entrenamiento y ${pct(cm.exactitud)} en prueba.`
    : `Sin señales de sobreajuste: exactitud de ${pct(exEntreno)} en entrenamiento y ${pct(cm.exactitud)} en prueba.`;
}
function lineasComunes(ganancias, obj, nPrueba) {
  const l = [];
  if (ganancias.length) l.push(`La variable más informativa sobre «${estado.cab[obj]}» es «${ganancias[0][0]}» (${fmt(ganancias[0][2])} bits de ganancia de información).`);
  if (nPrueba < 30) l.push(`Solo hay ${num(nPrueba)} filas de prueba, así que las métricas pueden variar mucho con otros datos.`);
  return l;
}
function seccionConclusiones(det, lineas) {
  const ul = document.createElement("ul");
  ul.className = "conclusiones";
  lineas.filter(Boolean).forEach((t) => ul.append(celda("li", t)));
  seccion(det, "Conclusiones", ul);
}
/* Exportar los resultados del último modelo: KPIs, tablas, notas y conclusiones */
$("btnExportModelo").addEventListener("click", () => {
  const filas = [["DataLab · resultados del modelo"], ["Dataset", estado.nombre], ["Modelo", $("mTipo").selectedOptions[0].text],
    ...(SIN_OBJETIVO.includes($("mTipo").value) ? [] : [["Columna objetivo", $("mObj").selectedOptions[0]?.text ?? ""]]), [],
    ...[...$("mKpis").children].map((k) => [k.querySelector("span").textContent, k.querySelector("b").textContent])];
  [...$("mDetalle").children].forEach((n) => {
    if (n.tagName === "H3") filas.push([], [n.textContent]);
    else if (n.classList.contains("tabla-wrap")) n.querySelectorAll("tr").forEach((tr) => filas.push([...tr.children].map((c) => c.textContent)));
    else if (n.tagName === "UL") n.querySelectorAll("li").forEach((li) => filas.push([li.textContent]));
    else if (n.tagName === "DIV" || n.tagName === "PRE") n.textContent.split("\n").forEach((l) => filas.push([l]));
    else filas.push([n.textContent]);
  });
  descargar(`resultados_${$("mTipo").value}_${baseNombre(estado.nombre)}.csv`, filas);
});
$("btnImprimirModelo").addEventListener("click", () => {
  // En tema oscuro se imprime con el claro (texto oscuro sobre papel blanco) y luego se restaura
  const raiz = document.documentElement, previo = raiz.dataset.theme, oscuro = temaActual() === "dark";
  if (oscuro) { raiz.dataset.theme = "light"; recolorearGraficos(); }
  window.print();
  if (oscuro) { if (previo) raiz.dataset.theme = previo; else delete raiz.dataset.theme; recolorearGraficos(); }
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
  // Vistas que necesitan datos: muestran el bloque «Carga un CSV» y su pestaña se atenúa
  ["limpieza", "stats", "graficos", "modelos"].forEach((v) => $("view-" + v).classList.toggle("sin-datos", !hay));
  document.querySelectorAll(".nav[data-req]").forEach((b) => b.classList.toggle("sin-datos", !hay));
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
    box.textContent = d.ok ? d.mensaje : d.error;
    if (d.ok) { ev.target.reset(); $("rObsCont").textContent = "0/500"; }
  } catch {
    box.className = "msg err"; box.textContent = "No se pudo conectar con el servidor.";
  }
  btn.disabled = false;
});

renderTodo();
iconoTema();
ir(location.hash.slice(1) || "datos", false);
window.addEventListener("popstate", () => ir(location.hash.slice(1), false));
