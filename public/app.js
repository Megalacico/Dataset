"use strict";
const $ = (id) => document.getElementById(id);
const estado = { cab: [], filas: [], nombre: "", numericas: [], stats: [], archivo: null, grafico: null };

/* ---------- Navegación ---------- */
const vistas = ["csv", "stats", "graficos", "calc", "registro", "salir"];
function ir(v) {
  vistas.forEach((x) => $("view-" + x).classList.toggle("oculto", x !== v));
  document.querySelectorAll(".nav[data-view]").forEach((b) => b.classList.toggle("activo", b.dataset.view === v));
}
document.querySelectorAll(".nav[data-view]").forEach((b) => b.addEventListener("click", () => ir(b.dataset.view)));
$("btnSalir").addEventListener("click", () => {
  limpiar();
  document.querySelectorAll(".nav[data-view]").forEach((b) => b.classList.remove("activo"));
  ir("salir");
});
$("btnVolver").addEventListener("click", () => ir("csv"));

/* ---------- Utilidades ---------- */
function celda(tag, texto, clase) {
  const e = document.createElement(tag);
  e.textContent = texto;
  if (clase) e.className = clase;
  return e;
}
function fmt(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return Math.abs(n) >= 1e6 || (Math.abs(n) < 1e-3 && n !== 0) ? n.toExponential(3) : (+n.toFixed(4)).toLocaleString("es-PE");
}
function csvCelda(v) {
  let s = String(v ?? "");
  if (/^[=+\-@]/.test(s) && Number.isNaN(Number(s))) s = "'" + s;
  return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function descargar(nombre, filas) {
  const blob = new Blob(["﻿" + filas.map((f) => f.map(csvCelda).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function limpiar() {
  Object.assign(estado, { cab: [], filas: [], nombre: "", numericas: [], stats: [], archivo: null });
  if (estado.grafico) { estado.grafico.destroy(); estado.grafico = null; }
  $("archivo").value = "";
  $("dropTexto").innerHTML = "Arrastra tu archivo CSV aquí<br>o haz clic para cargarlo";
  $("btnProcesar").disabled = true;
  $("btnExportTabla").disabled = true;
  $("btnExportStats").disabled = true;
  $("validacion").textContent = "Aún no se ha procesado ningún archivo.";
  ["tablaDatos", "tablaStats", "tablaCorr", "kpis"].forEach((id) => ($(id).innerHTML = ""));
  $("infoPreview").textContent = "";
  $("statsVacio").classList.remove("oculto");
  $("gMsg").textContent = "Carga y procesa un CSV para graficar.";
}

/* ---------- Parser CSV ---------- */
function detectarSeparador(texto) {
  const linea = texto.split(/\r?\n/, 1)[0] || "";
  const cand = [",", ";", "\t", "|"];
  return cand.map((c) => [c, linea.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
}
function parseCSV(texto) {
  if (texto.charCodeAt(0) === 0xfeff) texto = texto.slice(1);
  const sep = detectarSeparador(texto);
  const filas = [];
  let fila = [], campo = "", comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else comillas = false; }
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      fila.push(campo); campo = "";
      if (fila.length > 1 || fila[0] !== "") filas.push(fila);
      fila = [];
    } else campo += c;
  }
  if (campo !== "" || fila.length) { fila.push(campo); filas.push(fila); }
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

$("btnProcesar").addEventListener("click", async () => {
  const f = estado.archivo;
  if (!f) return;
  if (f.size > 25 * 1024 * 1024) { $("validacion").textContent = "❌ El archivo supera 25 MB."; return; }
  const texto = await f.text();
  const { sep, filas } = parseCSV(texto);
  if (filas.length < 2) { $("validacion").textContent = "❌ El archivo está vacío o solo tiene encabezado."; return; }

  const cab = filas[0].map((h, i) => (h.trim() || `columna_${i + 1}`));
  const datos = filas.slice(1);
  const avisos = [];
  const irregulares = datos.filter((r) => r.length !== cab.length).length;
  if (irregulares) avisos.push(`⚠️ ${irregulares} fila(s) con distinto número de columnas (se rellenaron/recortaron).`);
  const norm = datos.map((r) => cab.map((_, i) => (r[i] ?? "").trim()));

  estado.cab = cab; estado.filas = norm; estado.nombre = f.name;
  calcular();

  const vacios = norm.reduce((a, r) => a + r.filter((v) => v === "").length, 0);
  const dup = norm.length - new Set(norm.map((r) => r.join("\u0001"))).size;
  const sepNombre = { ",": "coma", ";": "punto y coma", "\t": "tabulación", "|": "barra vertical" }[sep];
  $("validacion").textContent = [
    `✅ Archivo válido: ${f.name}`,
    `• Filas de datos: ${norm.length.toLocaleString("es-PE")}`,
    `• Columnas: ${cab.length} (separador: ${sepNombre})`,
    `• Columnas numéricas: ${estado.numericas.length} | categóricas: ${cab.length - estado.numericas.length}`,
    `• Celdas vacías: ${vacios.toLocaleString("es-PE")}`,
    `• Filas duplicadas: ${dup}`,
    ...avisos,
  ].join("\n");

  renderTabla();
  renderStats();
  prepararGraficos();
  $("btnExportTabla").disabled = false;
  $("btnExportStats").disabled = estado.stats.length === 0;
  // Solo metadatos al servidor (nunca el contenido)
  fetch("/api/analisis", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ archivo: f.name, filas: norm.length, columnas: cab.length }) }).catch(() => {});
});

/* ---------- Estadística ---------- */
function esNumerica(i) {
  const vals = estado.filas.map((r) => r[i]).filter((v) => v !== "");
  if (!vals.length) return false;
  const ok = vals.filter((v) => v !== "" && !Number.isNaN(Number(v.replace(",", ".")))).length;
  return ok / vals.length >= 0.8;
}
const aNum = (v) => Number(String(v).replace(",", "."));
function cuantil(ord, q) {
  const pos = (ord.length - 1) * q, b = Math.floor(pos), r = pos - b;
  return ord[b + 1] !== undefined ? ord[b] + r * (ord[b + 1] - ord[b]) : ord[b];
}
function calcular() {
  estado.numericas = estado.cab.map((_, i) => i).filter(esNumerica);
  estado.stats = estado.numericas.map((i) => {
    const vals = estado.filas.map((r) => aNum(r[i])).filter((v) => r_ok(v));
    const ord = [...vals].sort((a, b) => a - b), n = vals.length;
    const media = vals.reduce((a, b) => a + b, 0) / n;
    const sd = n > 1 ? Math.sqrt(vals.reduce((a, b) => a + (b - media) ** 2, 0) / (n - 1)) : 0;
    return { col: i, nombre: estado.cab[i], n, nulos: estado.filas.length - n, media, mediana: cuantil(ord, 0.5), sd,
      min: ord[0], q1: cuantil(ord, 0.25), q3: cuantil(ord, 0.75), max: ord[n - 1] };
  });
}
const r_ok = (v) => Number.isFinite(v);
function pearson(a, b) {
  const xs = [], ys = [];
  for (let k = 0; k < a.length; k++) if (r_ok(a[k]) && r_ok(b[k])) { xs.push(a[k]); ys.push(b[k]); }
  const n = xs.length; if (n < 2) return NaN;
  const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let k = 0; k < n; k++) { sxy += (xs[k] - mx) * (ys[k] - my); sxx += (xs[k] - mx) ** 2; syy += (ys[k] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : NaN;
}
function renderStats() {
  const k = $("kpis"); k.innerHTML = "";
  [[estado.filas.length, "Filas"], [estado.cab.length, "Columnas"], [estado.stats.length, "Numéricas"],
   [estado.stats.reduce((a, s) => a + s.nulos, 0), "Valores nulos (num.)"]].forEach(([v, t]) => {
    const d = document.createElement("div"); d.className = "kpi";
    d.append(celda("b", v.toLocaleString("es-PE")), celda("span", t)); k.append(d);
  });
  $("statsVacio").classList.toggle("oculto", estado.stats.length > 0);
  const t = $("tablaStats"); t.innerHTML = "";
  const heads = ["Columna", "n", "Nulos", "Media", "Mediana", "Desv. est.", "Mín", "Q1", "Q3", "Máx"];
  const tr = document.createElement("tr"); heads.forEach((h) => tr.append(celda("th", h))); t.append(tr);
  estado.stats.forEach((s) => {
    const r = document.createElement("tr");
    r.append(celda("td", s.nombre));
    [s.n, s.nulos, s.media, s.mediana, s.sd, s.min, s.q1, s.q3, s.max].forEach((v) => r.append(celda("td", fmt(v), "num")));
    t.append(r);
  });
  // Correlación
  const c = $("tablaCorr"); c.innerHTML = "";
  if (estado.numericas.length < 2) return;
  const cols = estado.numericas.map((i) => estado.filas.map((r) => aNum(r[i] === "" ? NaN : r[i])));
  const h = document.createElement("tr"); h.append(celda("th", ""));
  estado.numericas.forEach((i) => h.append(celda("th", estado.cab[i]))); c.append(h);
  estado.numericas.forEach((i, a) => {
    const r = document.createElement("tr"); r.append(celda("th", estado.cab[i]));
    estado.numericas.forEach((_, b) => {
      const v = a === b ? 1 : pearson(cols[a], cols[b]);
      const td = celda("td", fmt(v), "num");
      if (r_ok(v)) td.style.background = v >= 0 ? `rgba(99,102,241,${Math.abs(v) * 0.7})` : `rgba(248,113,113,${Math.abs(v) * 0.7})`;
      r.append(td);
    });
    c.append(r);
  });
}
$("btnExportStats").addEventListener("click", () => {
  const filas = [["columna", "n", "nulos", "media", "mediana", "desv_est", "min", "q1", "q3", "max"]];
  estado.stats.forEach((s) => filas.push([s.nombre, s.n, s.nulos, s.media, s.mediana, s.sd, s.min, s.q1, s.q3, s.max]));
  descargar("reporte_estadistico.csv", filas);
});

/* ---------- Tabla ---------- */
function filtradas() {
  const q = $("buscar").value.trim().toLowerCase();
  return q ? estado.filas.filter((r) => r.some((v) => v.toLowerCase().includes(q))) : estado.filas;
}
function renderTabla() {
  const t = $("tablaDatos"); t.innerHTML = "";
  const f = filtradas(), mostrar = f.slice(0, 100);
  const h = document.createElement("tr"); h.append(celda("th", "#")); estado.cab.forEach((c) => h.append(celda("th", c))); t.append(h);
  mostrar.forEach((r, i) => {
    const tr = document.createElement("tr"); tr.append(celda("td", i + 1, "num"));
    r.forEach((v) => tr.append(celda("td", v))); t.append(tr);
  });
  $("infoPreview").textContent = `Mostrando ${mostrar.length} de ${f.length.toLocaleString("es-PE")} filas.`;
}
$("buscar").addEventListener("input", () => estado.filas.length && renderTabla());
$("btnExportTabla").addEventListener("click", () => descargar("datos_filtrados.csv", [estado.cab, ...filtradas()]));

/* ---------- Gráficos ---------- */
function prepararGraficos() {
  ["gX", "gY"].forEach((id) => { $(id).innerHTML = ""; estado.cab.forEach((c, i) => $(id).append(new Option(c, i))); });
  $("gMsg").textContent = "Elige tipo y columnas, luego pulsa Graficar.";
}
$("gTipo").addEventListener("change", () => $("gYwrap").classList.toggle("oculto", $("gTipo").value !== "disp"));
$("btnGraficar").addEventListener("click", () => {
  if (!estado.filas.length) { $("gMsg").textContent = "Primero carga y procesa un CSV."; return; }
  const tipo = $("gTipo").value, x = +$("gX").value, y = +$("gY").value;
  let cfg;
  if (tipo === "hist") {
    if (!estado.numericas.includes(x)) { $("gMsg").textContent = "El histograma requiere una columna numérica."; return; }
    const v = estado.filas.map((r) => aNum(r[x])).filter(r_ok);
    const min = Math.min(...v), max = Math.max(...v), k = Math.max(5, Math.min(30, Math.ceil(Math.sqrt(v.length))));
    const w = (max - min) / k || 1, bins = Array(k).fill(0);
    v.forEach((a) => bins[Math.min(k - 1, Math.floor((a - min) / w))]++);
    cfg = { type: "bar", data: { labels: bins.map((_, i) => fmt(min + i * w)), datasets: [{ label: estado.cab[x], data: bins, backgroundColor: "#6366f1" }] } };
  } else if (tipo === "barras") {
    const cuenta = new Map();
    estado.filas.forEach((r) => cuenta.set(r[x] || "(vacío)", (cuenta.get(r[x] || "(vacío)") || 0) + 1));
    const top = [...cuenta.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
    cfg = { type: "bar", data: { labels: top.map((e) => e[0]), datasets: [{ label: `Frecuencia de ${estado.cab[x]} (top 15)`, data: top.map((e) => e[1]), backgroundColor: "#818cf8" }] } };
  } else {
    if (!estado.numericas.includes(x) || !estado.numericas.includes(y)) { $("gMsg").textContent = "La dispersión requiere dos columnas numéricas."; return; }
    const pts = estado.filas.map((r) => ({ x: aNum(r[x]), y: aNum(r[y]) })).filter((p) => r_ok(p.x) && r_ok(p.y)).slice(0, 5000);
    cfg = { type: "scatter", data: { datasets: [{ label: `${estado.cab[x]} vs ${estado.cab[y]}`, data: pts, backgroundColor: "#34d399" }] },
      options: { scales: { x: { title: { display: true, text: estado.cab[x], color: "#94a3b8" } }, y: { title: { display: true, text: estado.cab[y], color: "#94a3b8" } } } } };
  }
  cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false, animation: false }, cfg.options);
  Chart.defaults.color = "#cbd5e1"; Chart.defaults.borderColor = "#263248";
  if (estado.grafico) estado.grafico.destroy();
  estado.grafico = new Chart($("canvas"), cfg);
  $("gMsg").textContent = "";
});

/* ---------- Calculadora ---------- */
$("btnCalc").addEventListener("click", () => {
  const a = parseFloat($("vA").value), b = parseFloat($("vB").value), op = $("op").value;
  let r;
  if (Number.isNaN(a) || Number.isNaN(b)) r = "Ingresa valores numéricos válidos.";
  else if ((op === "/" || op === "%") && b === 0) r = "Error: no se puede dividir entre cero.";
  else r = fmt({ "+": a + b, "-": a - b, "*": a * b, "/": a / b, "^": a ** b, "%": a % b }[op]);
  $("resCalc").textContent = "Resultado: " + r;
});

/* ---------- Registro ---------- */
$("formRegistro").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const box = $("resRegistro"), btn = ev.submitter;
  btn.disabled = true;
  try {
    const res = await fetch("/api/registro", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: $("rNombre").value, grado: $("rGrado").value, observacion: $("rObs").value, web: $("rWeb").value }) });
    const d = await res.json();
    box.className = "msg " + (d.ok ? "ok" : "err");
    box.textContent = d.ok ? "✅ " + d.mensaje : "❌ " + d.error;
    if (d.ok) ev.target.reset();
  } catch {
    box.className = "msg err"; box.textContent = "❌ No se pudo conectar con el servidor.";
  }
  btn.disabled = false;
});
