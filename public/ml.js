"use strict";
// Algoritmos de machine learning sin dependencias (se ejecutan en el navegador).
// Todas las funciones reciben matrices como arreglos de filas: X = [[x1, x2, ...], ...].

/* ---------- Utilidades ---------- */
// Generador pseudoaleatorio con semilla: mismos datos => mismos resultados.
function rngSemilla(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function barajar(n, rnd) {
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx;
}
// Divide índices en entrenamiento/prueba (por defecto 70/30).
function dividir(n, propPrueba = 0.3, semilla = 42) {
  const idx = barajar(n, rngSemilla(semilla));
  const nPrueba = n >= 10 ? Math.round(n * propPrueba) : 0; // con muy pocos datos se usa todo para entrenar
  return { prueba: idx.slice(0, nPrueba), entreno: idx.slice(nPrueba) };
}
// Resuelve A·x = b por eliminación gaussiana con pivoteo parcial.
function resolver(A, b) {
  const n = A.length, M = A.map((f, i) => [...f, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let f = c + 1; f < n; f++) if (Math.abs(M[f][c]) > Math.abs(M[p][c])) p = f;
    if (Math.abs(M[p][c]) < 1e-12) throw new Error("Las variables son redundantes (colineales). Quita alguna.");
    [M[c], M[p]] = [M[p], M[c]];
    for (let f = c + 1; f < n; f++) {
      const k = M[f][c] / M[c][c];
      for (let j = c; j <= n; j++) M[f][j] -= k * M[c][j];
    }
  }
  const x = Array(n).fill(0);
  for (let f = n - 1; f >= 0; f--) {
    let s = M[f][n];
    for (let j = f + 1; j < n; j++) s -= M[f][j] * x[j];
    x[f] = s / M[f][f];
  }
  return x;
}

/* ---------- Regresión lineal (mínimos cuadrados) ---------- */
function regresionLineal(X, y) {
  const n = X.length, p = X[0].length + 1;
  if (n <= p) throw new Error(`Se necesitan más de ${p} filas completas para ${p - 1} variable(s).`);
  // Ecuaciones normales: (XᵀX)·b = Xᵀy, con columna de 1 para el intercepto
  const XtX = Array.from({ length: p }, () => Array(p).fill(0)), Xty = Array(p).fill(0);
  for (let i = 0; i < n; i++) {
    const fila = [1, ...X[i]];
    for (let a = 0; a < p; a++) {
      Xty[a] += fila[a] * y[i];
      for (let b = 0; b < p; b++) XtX[a][b] += fila[a] * fila[b];
    }
  }
  const coef = resolver(XtX, Xty);
  const predecir = (x) => coef[0] + x.reduce((s, v, j) => s + v * coef[j + 1], 0);
  const pred = X.map(predecir);
  const media = y.reduce((a, b) => a + b, 0) / n;
  let ssRes = 0, ssTot = 0, abs = 0;
  for (let i = 0; i < n; i++) { const e = y[i] - pred[i]; ssRes += e * e; ssTot += (y[i] - media) ** 2; abs += Math.abs(e); }
  return { intercepto: coef[0], pesos: coef.slice(1), pred, r2: ssTot ? 1 - ssRes / ssTot : NaN, mae: abs / n, rmse: Math.sqrt(ssRes / n), predecir };
}

/* ---------- K-means (con inicialización k-means++) ---------- */
function estandarizar(X) {
  const d = X[0].length, n = X.length;
  const medias = Array(d).fill(0), desv = Array(d).fill(0);
  X.forEach((f) => f.forEach((v, j) => (medias[j] += v / n)));
  X.forEach((f) => f.forEach((v, j) => (desv[j] += (v - medias[j]) ** 2 / n)));
  for (let j = 0; j < d; j++) desv[j] = Math.sqrt(desv[j]) || 1;
  return { Z: X.map((f) => f.map((v, j) => (v - medias[j]) / desv[j])), medias, desv };
}
const dist2 = (a, b) => a.reduce((s, v, j) => s + (v - b[j]) ** 2, 0);
function kmeans(X, k, semilla = 7, maxIter = 100) {
  const n = X.length;
  if (k < 2) throw new Error("k debe ser al menos 2.");
  if (n < k) throw new Error(`Hay ${n} filas completas; se necesitan al menos ${k}.`);
  const { Z } = estandarizar(X); // misma escala para todas las variables
  const rnd = rngSemilla(semilla);
  const centros = [Z[Math.floor(rnd() * n)]];
  while (centros.length < k) {
    const d = Z.map((z) => Math.min(...centros.map((c) => dist2(z, c))));
    const total = d.reduce((a, b) => a + b, 0);
    let r = rnd() * total, i = 0;
    while (i < n - 1 && (r -= d[i]) > 0) i++;
    centros.push(Z[i]);
  }
  let grupos = Array(n).fill(-1), iter = 0;
  for (; iter < maxIter; iter++) {
    let cambios = 0;
    for (let i = 0; i < n; i++) {
      let mejor = 0, md = Infinity;
      centros.forEach((c, g) => { const dd = dist2(Z[i], c); if (dd < md) { md = dd; mejor = g; } });
      if (grupos[i] !== mejor) { grupos[i] = mejor; cambios++; }
    }
    for (let g = 0; g < k; g++) {
      const miembros = Z.filter((_, i) => grupos[i] === g);
      if (miembros.length) centros[g] = miembros[0].map((_, j) => miembros.reduce((s, m) => s + m[j], 0) / miembros.length);
    }
    if (!cambios) break;
  }
  const inercia = Z.reduce((s, z, i) => s + dist2(z, centros[grupos[i]]), 0);
  // Centros y tamaños en la escala original
  const resumen = Array.from({ length: k }, (_, g) => {
    const m = X.filter((_, i) => grupos[i] === g);
    return { tam: m.length, medias: X[0].map((_, j) => (m.length ? m.reduce((s, f) => s + f[j], 0) / m.length : NaN)) };
  });
  return { grupos, resumen, inercia, iteraciones: iter + 1 };
}

/* ---------- Árbol de decisión (CART, índice de Gini) ---------- */
function gini(etiquetas) {
  const c = new Map();
  etiquetas.forEach((e) => c.set(e, (c.get(e) || 0) + 1));
  let s = 1;
  c.forEach((v) => (s -= (v / etiquetas.length) ** 2));
  return s;
}
function mayoritaria(etiquetas) {
  const c = new Map();
  let mejor, max = 0;
  etiquetas.forEach((e) => { const v = (c.get(e) || 0) + 1; c.set(e, v); if (v > max) { max = v; mejor = e; } });
  return mejor;
}
function arbolDecision(X, y, { profundidad = 4, minHoja = 2 } = {}) {
  const construir = (idx, nivel) => {
    const ys = idx.map((i) => y[i]), g = gini(ys);
    const hoja = { hoja: true, clase: mayoritaria(ys), n: idx.length };
    if (nivel >= profundidad || idx.length < 2 * minHoja || g === 0) return hoja;
    let mejor = null;
    for (let j = 0; j < X[0].length; j++) {
      const valores = [...new Set(idx.map((i) => X[i][j]))].sort((a, b) => a - b);
      // Umbrales candidatos: puntos medios (máx. ~40 para que sea rápido)
      const paso = Math.max(1, Math.floor(valores.length / 40));
      for (let v = paso; v < valores.length; v += paso) {
        const umbral = (valores[v - 1] + valores[v]) / 2;
        const izq = [], der = [];
        idx.forEach((i) => (X[i][j] <= umbral ? izq : der).push(i));
        if (izq.length < minHoja || der.length < minHoja) continue;
        const imp = (izq.length * gini(izq.map((i) => y[i])) + der.length * gini(der.map((i) => y[i]))) / idx.length;
        if (!mejor || imp < mejor.imp) mejor = { j, umbral, izq, der, imp };
      }
    }
    if (!mejor || mejor.imp >= g) return hoja;
    return { hoja: false, j: mejor.j, umbral: mejor.umbral, n: idx.length,
      izq: construir(mejor.izq, nivel + 1), der: construir(mejor.der, nivel + 1) };
  };
  const raiz = construir(X.map((_, i) => i), 0);
  const predecir = (x) => { let nodo = raiz; while (!nodo.hoja) nodo = x[nodo.j] <= nodo.umbral ? nodo.izq : nodo.der; return nodo.clase; };
  return { raiz, predecir };
}
// Convierte el árbol en reglas legibles "SI ... ENTONCES ..."
function reglasArbol(raiz, nombres, fmt) {
  const out = [];
  const recorrer = (nodo, conds) => {
    if (nodo.hoja) { out.push(`SI ${conds.length ? conds.join(" Y ") : "(siempre)"} ENTONCES ${nodo.clase}  [${nodo.n} filas]`); return; }
    recorrer(nodo.izq, [...conds, `${nombres[nodo.j]} ≤ ${fmt(nodo.umbral)}`]);
    recorrer(nodo.der, [...conds, `${nombres[nodo.j]} > ${fmt(nodo.umbral)}`]);
  };
  recorrer(raiz, []);
  return out;
}
function matrizConfusion(reales, predichas) {
  const clases = [...new Set([...reales, ...predichas])].sort((a, b) => String(a).localeCompare(String(b), "es"));
  const m = clases.map(() => clases.map(() => 0));
  reales.forEach((r, i) => m[clases.indexOf(r)][clases.indexOf(predichas[i])]++);
  const aciertos = reales.filter((r, i) => r === predichas[i]).length;
  return { clases, m, precision: reales.length ? aciertos / reales.length : NaN };
}

if (typeof module !== "undefined") module.exports = { rngSemilla, dividir, resolver, regresionLineal, estandarizar, kmeans, arbolDecision, reglasArbol, matrizConfusion };
